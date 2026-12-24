import { chromium, request } from '@playwright/test'
import { API_BASE, APP_BASE, DEV_API_PORT, DEV_APP_PORT } from './env'

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase()
}

function portOf(url: string): number {
  const parsed = new URL(url)
  if (parsed.port) {
    return Number(parsed.port)
  }
  return parsed.protocol === 'https:' ? 443 : 80
}

/**
 * Refuses to start the Playwright suite unless it targets a verified disposable
 * stack. The persistent dev backend (8080), dev frontend (5173) and any
 * non-loopback host are always rejected.
 */
export default async function globalSetup(): Promise<void> {
  if (process.env.PLAYWRIGHT_DISPOSABLE_STACK !== 'true') {
    throw new Error(
      'Refusing to run Playwright tests: set PLAYWRIGHT_DISPOSABLE_STACK=true only for a disposable stack.'
    )
  }
  const apiHost = hostOf(API_BASE)
  const appHost = hostOf(APP_BASE)
  if (!LOOPBACK_HOSTS.has(apiHost) || !LOOPBACK_HOSTS.has(appHost)) {
    throw new Error(
      `Refusing to run Playwright tests: API (${API_BASE}) and app (${APP_BASE}) must use loopback hosts.`
    )
  }
  const apiPort = portOf(API_BASE)
  const appPort = portOf(APP_BASE)
  if (apiPort === DEV_API_PORT) {
    throw new Error(
      `Refusing to run Playwright tests: API port ${DEV_API_PORT} is the persistent dev backend. Use an alternate port.`
    )
  }
  if (appPort === DEV_APP_PORT) {
    throw new Error(
      `Refusing to run Playwright tests: app port ${DEV_APP_PORT} is the persistent dev frontend. Use an alternate port.`
    )
  }
  if (apiPort === appPort) {
    throw new Error('Refusing to run Playwright tests: API and app ports must differ.')
  }

  const client = await request.newContext()
  try {
    const healthResponse = await client.get(`${API_BASE}/health`, { timeout: 10_000 })
    if (!healthResponse.ok()) {
      throw new Error(
        `Refusing to run Playwright tests: disposable backend health check failed with HTTP ${healthResponse.status()} at ${API_BASE}/health.`
      )
    }
    const health = (await healthResponse.json()) as {
      status?: string
      disposable?: string | boolean
    }
    if (health.status !== 'UP') {
      throw new Error('Refusing to run Playwright tests: backend health status is not UP.')
    }
    if (health.disposable !== true && health.disposable !== 'true') {
      throw new Error(
        'Refusing to run Playwright tests: backend is not marked disposable. Start the backend with DISPOSABLE_STACK=true.'
      )
    }
    const appResponse = await client.get(APP_BASE, { timeout: 15_000 }).catch(() => null)
    if (!appResponse || !appResponse.ok()) {
      throw new Error(
        `Refusing to run Playwright tests: app is not reachable at ${APP_BASE}.`
      )
    }
  } finally {
    await client.dispose()
  }

  // Prove the running frontend calls only the disposable API. The login page
  // sends one failed login with a synthetic account; any request to the dev
  // backend (or another API origin) fails the guard before tests start.
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext()
    const page = await context.newPage()
    const apiRequests: string[] = []
    const loginBase = `${API_BASE}/auth/login`
    page.on('request', (browserRequest) => {
      const url = browserRequest.url()
      const path = new URL(url).pathname
      if (path.startsWith('/api/')) {
        apiRequests.push(url)
      }
    })
    await page.goto(`${APP_BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
    await page.getByLabel('Email Address').fill(`guard-${Date.now()}@example.invalid`)
    await page.locator('#password').fill('GuardCheck#2026')
    await page.getByRole('button', { name: 'Sign In' }).click()
    await page.waitForResponse(
      (response) => response.url().includes('/auth/login'),
      { timeout: 15_000 }
    )
    await page.waitForTimeout(500)
    if (apiRequests.length === 0) {
      throw new Error(
        'Refusing to run Playwright tests: the frontend did not call any API during the login probe.'
      )
    }
    const apiOrigin = new URL(API_BASE).origin
    const unexpected = apiRequests.filter((url) => {
      if (!url.startsWith(`${API_BASE}/`)) {
        return true
      }
      return new URL(url).origin !== apiOrigin
    })
    if (unexpected.length > 0) {
      throw new Error(
        `Refusing to run Playwright tests: frontend called an unexpected API (${unexpected[0]}). Configure VITE_API_BASE_URL to ${API_BASE}.`
      )
    }
    if (!apiRequests.some((url) => url.startsWith(loginBase))) {
      throw new Error(
        `Refusing to run Playwright tests: frontend login did not call ${loginBase}.`
      )
    }
    await context.close()
  } finally {
    await browser.close()
  }
}
