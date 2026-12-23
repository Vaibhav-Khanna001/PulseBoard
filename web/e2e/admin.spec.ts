import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

// Needs the stack's admin password; skipped when it is not provided.
const password = process.env.E2E_ADMIN_PASSWORD
// The owner the server creates from ADMIN_PASSWORD (ADMIN_EMAIL, or this default).
const ownerEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin@pulseboard.local'
test.skip(!password, 'set E2E_ADMIN_PASSWORD to run the admin tests')

async function logIn(page: Page, pass: string, email = ownerEmail) {
  await page.locator('header').getByRole('button', { name: 'Log in' }).click()
  const form = page.getByRole('form', { name: 'Log in' })
  await form.getByLabel('Email').fill(email)
  await form.getByLabel('Password').fill(pass)
  await form.getByRole('button', { name: 'Log in' }).click()
}

test('a wrong password is refused', async ({ page }) => {
  await page.goto('/')
  await logIn(page, 'definitely-not-the-password')
  await expect(page.getByText('Wrong email or password')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add monitor' })).toHaveCount(0)
})

test('admin creates, opens and deletes a monitor', async ({ page }) => {
  const name = `e2e ${Date.now()}`
  await page.goto('/')
  await logIn(page, password!)
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()

  await page.getByRole('button', { name: 'Add monitor' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('URL').fill('not a url')
  await page.getByRole('button', { name: 'Create monitor' }).click()
  await expect(page.getByText(/must be a URL/i)).toBeVisible()

  await page.getByLabel('URL').fill('https://example.com')
  await page.getByRole('button', { name: 'Create monitor' }).click()
  await page.getByRole('link', { name: new RegExp(name) }).click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('heading', { name: 'Monitors' })).toBeVisible()
  await expect(page.getByRole('link', { name: new RegExp(name) })).toHaveCount(0)
})

test('a heartbeat monitor shows its ping URL and turns up when pinged', async ({ page }) => {
  const name = `e2e heartbeat ${Date.now()}`
  await page.goto('/')
  await logIn(page, password!)
  await page.getByRole('button', { name: 'Add monitor' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Check type').selectOption('HEARTBEAT')
  await expect(page.getByLabel('URL')).toHaveCount(0)
  await page.getByLabel('Group (optional)').fill('E2E jobs')
  await page.getByRole('button', { name: 'Create monitor' }).click()

  await expect(page.getByRole('heading', { name: /E2E jobs/ })).toBeVisible()
  await page.getByRole('link', { name: new RegExp(name) }).click()
  const command = await page.getByTestId('heartbeat-url').textContent()
  const url = command?.match(/https?:\/\/\S+/)?.[0]
  expect(url).toMatch(/\/api\/heartbeat\/[\w-]{32}$/)

  const ping = await page.request.post(url!)
  expect(ping.ok()).toBe(true)
  // The ping makes the scheduler check it at once; the page refreshes every 10 s.
  await expect(page.locator('h1 + [data-status]')).toHaveAttribute('data-status', 'UP', { timeout: 30_000 })

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('link', { name: new RegExp(name) })).toHaveCount(0)
})

test('admin schedules and cancels a maintenance window', async ({ page }) => {
  const title = `e2e window ${Date.now()}`
  await page.goto('/')
  await logIn(page, password!)
  await page.getByRole('link', { name: 'Maintenance' }).click()
  await page.getByRole('button', { name: 'Schedule maintenance' }).click()
  await page.getByLabel('Title').fill(title)
  // A future window, so the shared demo monitors keep being checked.
  const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
  const start = new Date(Date.now() + 2 * 86_400_000)
  await page.getByLabel('Starts').fill(local(start))
  await page.getByLabel('Ends').fill(local(new Date(start.getTime() + 3_600_000)))
  await page.getByRole('button', { name: 'Schedule', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText(/monitorIds/)
  await page.getByLabel('Docker Hub').check()
  await page.getByRole('button', { name: 'Schedule', exact: true }).click()

  const row = page.locator('[data-window]', { hasText: title })
  await expect(page.getByRole('region', { name: 'Scheduled' }).locator('[data-window]', { hasText: title })).toBeVisible()
  await page.goto('/status')
  await expect(page.locator('[data-maintenance]', { hasText: title })).toBeVisible()

  await page.goto('/maintenance')
  page.once('dialog', (dialog) => dialog.accept())
  await row.getByRole('button', { name: 'Cancel' }).click()
  await expect(row).toHaveCount(0)
})

test('admin posts an incident update that visitors see, then deletes it', async ({ page }) => {
  const stamp = Date.now()
  const message = `e2e update ${stamp}`
  // An always-failing public monitor with threshold 1: one check opens an incident.
  const login = await page.request.post('/api/auth/login', { data: { password } })
  const { token } = (await login.json()) as { token: string }
  const headers = { authorization: `Bearer ${token}` }
  const created = await page.request.post('/api/monitors', {
    headers,
    data: { name: `e2e incident ${stamp}`, url: 'http://localhost:3000/api/demo/down', failureThreshold: 1, intervalSeconds: 3600 },
  })
  expect(created.ok()).toBe(true)
  const { id } = (await created.json()) as { id: string }
  try {
    expect((await page.request.post(`/api/monitors/${id}/check`, { headers })).ok()).toBe(true)

    await page.goto('/')
    await logIn(page, password!)
    await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible() // token stored before navigating
    await page.goto(`/monitors/${id}`)
    const form = page.locator('details', { hasText: 'Post an update' }).first()
    await form.locator('summary').click()
    await form.getByLabel('Status').selectOption('IDENTIFIED')
    await form.getByLabel('Message').fill(message)
    await form.getByRole('button', { name: 'Post update' }).click()
    await expect(page.locator('[data-update-status="IDENTIFIED"]', { hasText: message })).toBeVisible()

    await page.goto('/status/history')
    await expect(page.getByText(message)).toBeVisible()

    await page.goto(`/monitors/${id}`)
    page.once('dialog', (dialog) => dialog.accept())
    await page.locator('[data-update-status]', { hasText: message }).getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByText(message)).toHaveCount(0)
  } finally {
    await page.request.delete(`/api/monitors/${id}`, { headers })
  }
})

test('admin adds a webhook channel, links it to a monitor and removes both', async ({ page }) => {
  const channel = `e2e hook ${Date.now()}`
  const monitor = `e2e alerts ${Date.now()}`
  await page.goto('/channels')
  await logIn(page, password!)
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()

  await page.getByRole('button', { name: 'Add channel' }).click()
  await page.getByLabel('Name').fill(channel)
  await page.getByLabel('Type').selectOption('webhook')
  await page.getByLabel('Webhook URL').fill('http://localhost:3000/api/health')
  await page.getByRole('button', { name: 'Add channel' }).click()

  const secret = page.locator('[data-signing-secret]')
  await expect(secret).toHaveText(/^whsec_[0-9a-f]{64}$/)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(secret).toHaveCount(0)

  const row = page.locator(`[data-channel="${channel}"]`)
  await row.getByRole('button', { name: 'Send test' }).click()
  // The receiver here rejects POSTs; the point is the round trip, not the outcome.
  await expect(row.getByRole('status')).toHaveText(/Test alert (delivered|failed after)/)

  await page.goto('/')
  await page.getByRole('button', { name: 'Add monitor' }).click()
  await page.getByLabel('Name').fill(monitor)
  await page.getByLabel('URL').fill('https://example.com')
  await page.getByRole('checkbox', { name: new RegExp(channel) }).check()
  await page.getByRole('button', { name: 'Create monitor' }).click()
  await page.getByRole('link', { name: new RegExp(monitor) }).click()
  await expect(page.getByText(`alerts to ${channel}`)).toBeVisible()

  page.on('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('heading', { name: 'Monitors' })).toBeVisible()
  await page.goto('/channels')
  await page.locator(`[data-channel="${channel}"]`).getByRole('button', { name: 'Delete' }).click()
  await expect(page.locator(`[data-channel="${channel}"]`)).toHaveCount(0)
})

test('the owner invites an editor, who joins, makes a change and shows up in the audit log', async ({ page, browser }) => {
  const stamp = Date.now()
  const email = `e2e-${stamp}@example.com`
  const monitorName = `e2e audited ${stamp}`
  const person = `Erin ${stamp}`
  await page.goto('/team')
  await logIn(page, password!)
  await page.getByLabel('Invite by email').fill(email)
  await page.getByLabel('Role', { exact: true }).selectOption('EDITOR')
  await page.getByRole('button', { name: 'Create invite link' }).click()
  const link = (await page.locator('[data-invite-link]').textContent())!.trim()
  expect(link).toMatch(/\/invite\/[\w-]{43}$/)

  // The invitee, in a separate browser session with no login.
  const invitee = await (await browser.newContext()).newPage()
  await invitee.goto(link)
  await expect(invitee.getByText(`You were invited as editor with ${email}.`)).toBeVisible()
  await invitee.getByLabel('Your name').fill(person)
  await invitee.getByLabel('Password').fill('a long enough password')
  await invitee.getByRole('button', { name: 'Create account' }).click()
  await expect(invitee.getByRole('heading', { name: 'Monitors' })).toBeVisible()
  await expect(invitee.locator('header')).toContainText(person)
  await invitee.getByRole('button', { name: 'Add monitor' }).click()
  await invitee.getByLabel('Name').fill(monitorName)
  await invitee.getByLabel('URL').fill('https://example.com')
  await invitee.getByRole('button', { name: 'Create monitor' }).click()
  await expect(invitee.getByRole('link', { name: new RegExp(monitorName) })).toBeVisible()
  // An editor sees the team but cannot manage it.
  await invitee.goto('/team')
  await expect(invitee.locator(`[data-member="${email}"]`)).toContainText('Editor')
  await expect(invitee.getByRole('button', { name: 'Create invite link' })).toHaveCount(0)

  await page.goto('/audit')
  await expect(page.getByText(`${person} created monitor ${monitorName}`)).toBeVisible()
  await expect(page.getByText(`${person} joined as editor`)).toBeVisible()

  // Clean up: the owner removes the monitor and the person.
  await page.goto('/')
  await page.getByRole('link', { name: new RegExp(monitorName) }).click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('heading', { name: 'Monitors' })).toBeVisible()
  await page.goto('/team')
  page.once('dialog', (dialog) => dialog.accept())
  await page.locator(`[data-member="${email}"]`).getByRole('button', { name: 'Remove' }).click()
  await expect(page.locator(`[data-member="${email}"]`)).toHaveCount(0)
})
