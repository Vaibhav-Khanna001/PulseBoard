import { expect, test } from '@playwright/test'

test('the header goes Live once the event stream delivers', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('header').getByRole('status')).toHaveText('Live')
})

test('dashboard filters narrow the list and live in the URL', async ({ page }) => {
  await page.goto('/')
  const cards = page.locator('main a[href^="/monitors/"]')
  await expect(cards.first()).toBeVisible()
  const total = await cards.count()

  await page.getByLabel('Search monitors').fill('zzzz-no-such-monitor')
  await expect(page).toHaveURL(/\?q=zzzz-no-such-monitor$/)
  await expect(page.getByText('No monitors match these filters')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(cards).toHaveCount(total)

  const name = (await cards.first().locator('h2').textContent())?.trim() ?? ''
  await page.goto(`/?q=${encodeURIComponent(name)}`)
  await expect(page.getByLabel('Search monitors')).toHaveValue(name)
  await expect(cards.filter({ hasText: name }).first()).toBeVisible()
})

test('the theme toggle switches to dark and remembers it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  const toggle = page.getByRole('button', { name: /^Theme:/ })
  await expect(toggle).toHaveText('Auto')
  await toggle.click()
  await toggle.click()
  await expect(toggle).toHaveText('Dark')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(16, 16, 16)')
})

// Needs the admin password to create a monitor whose status we control.
const password = process.env.E2E_ADMIN_PASSWORD
test('a status change arrives as a toast without a reload', async ({ page, request }) => {
  test.skip(!password, 'set E2E_ADMIN_PASSWORD to run the admin tests')
  const { token } = (await (await request.post('/api/auth/login', { data: { password } })).json()) as { token: string }
  const headers = { authorization: `Bearer ${token}` }
  const name = `e2e toast ${Date.now()}`
  // The demo endpoints are on the server itself: /api/health is up, /api/demo/down always fails.
  const created = await request.post('/api/monitors', {
    headers,
    data: { name, type: 'HTTP', url: 'http://localhost:3000/api/health', intervalSeconds: 10, failureThreshold: 1 },
  })
  const { id } = (await created.json()) as { id: string }
  try {
    await expect
      .poll(async () => ((await (await request.get(`/api/monitors/${id}`)).json()) as { status: string }).status, { timeout: 30_000 })
      .toBe('UP')
    await page.goto('/')
    await expect(page.locator('header').getByRole('status')).toHaveText('Live')
    await request.patch(`/api/monitors/${id}`, { headers, data: { url: 'http://localhost:3000/api/demo/down' } })
    await expect(page.locator('[data-toast]').filter({ hasText: `${name} is down` })).toBeVisible({ timeout: 30_000 })
  } finally {
    await request.delete(`/api/monitors/${id}`, { headers })
  }
})
