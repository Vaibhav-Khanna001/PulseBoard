import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

// Needs the stack's admin password; skipped when it is not provided.
const password = process.env.E2E_ADMIN_PASSWORD
test.skip(!password, 'set E2E_ADMIN_PASSWORD to run the admin tests')

async function logIn(page: Page, pass: string) {
  await page.getByRole('button', { name: 'Admin login' }).click()
  await page.locator('#admin-password').fill(pass)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
}

test('a wrong password is refused', async ({ page }) => {
  await page.goto('/')
  await logIn(page, 'definitely-not-the-password')
  await expect(page.getByText('Wrong password')).toBeVisible()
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
