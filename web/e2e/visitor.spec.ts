import { expect, test } from '@playwright/test'

// What anyone sees without logging in. Runs on desktop and phone sizes.

test('dashboard lists the demo monitors, read-only', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Monitors' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Payments API \(demo\)/ })).toBeVisible()
  await expect(page.locator('header').getByRole('button', { name: 'Log in' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add monitor' })).toHaveCount(0)
})

test('detail page shows stats and the latency chart', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Payments API \(demo\)/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Payments API (demo)' })).toBeVisible()
  await expect(page.getByText('P95 response')).toBeVisible()
  await expect(page.locator('.recharts-surface').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0)
})

test('public status page shows a banner and hides private monitors', async ({ page }) => {
  await page.goto('/status')
  await expect(
    page.getByText(/All systems operational|Degraded performance|Partial outage|Major outage|Under maintenance/),
  ).toBeVisible()
  // Scoped to the service rows: the name can also appear under Recent incidents.
  const payments = page.locator('[data-monitor-row="Payments API (demo)"]')
  await expect(payments).toBeVisible()
  await expect(page.getByText('Legacy reports (demo)')).toHaveCount(0)
  // 90 daily segments per service, today last.
  await expect(payments.locator('[data-day]')).toHaveCount(90)
  await expect(payments.locator('[data-day]').last()).toHaveAttribute('title', /uptime|no data/)
})

test('detail page offers 90 days of history and a working badge', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Payments API \(demo\)/ }).click()
  await page.getByRole('button', { name: '90d', exact: true }).click()
  await expect(page).toHaveURL(/range=90d/)
  await expect(page.getByText('estimated from hourly histograms')).toHaveCount(3) // p50, p95, p99
  const badge = page.getByRole('img', { name: /status badge/ })
  await expect(badge).toBeVisible()
  expect(await badge.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
})

test('a monitor with an SLO shows its error budget and latency percentiles', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Payments API \(demo\)/ }).click()
  await expect(page.getByRole('heading', { name: 'Error budget' })).toBeVisible()
  await expect(page.getByRole('meter', { name: 'Error budget left' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Last 1h' })).toBeVisible()
  await expect(page.getByText('P99 response')).toBeVisible()
  await expect(page.locator('.recharts-line')).toHaveCount(3)
})

test('status page groups services and links to the incident history', async ({ page }) => {
  await page.goto('/status')
  for (const group of ['Acme platform (simulated)', 'Developer tools', 'Internet infrastructure']) {
    await expect(page.getByRole('heading', { level: 3, name: group })).toBeVisible()
  }
  // The demo always keeps one upcoming window.
  await expect(page.locator('[data-maintenance]').getByText('Inventory database upgrade (demo)')).toBeVisible()
  await page.getByRole('link', { name: 'Incident history' }).click()
  await expect(page).toHaveURL(/\/status\/history$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Incident history' })).toBeVisible()
  // A freshly started stack may have no incidents yet.
  await expect(page.locator('[data-incident]').first().or(page.getByText('No incidents reported.'))).toBeVisible()
})

test('unknown pages show a not-found message', async ({ page }) => {
  await page.goto('/no-such-page')
  await expect(page.getByText('Page not found')).toBeVisible()
})
