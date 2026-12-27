import { createHmac } from 'node:crypto'
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { API_BASE } from './env'

const PLATFORM_EMAIL =
  process.env.APP_PLATFORM_ADMIN_EMAIL?.trim() || 'platform.admin@vrevium.local'
const PLATFORM_PASSWORD = process.env.APP_PLATFORM_ADMIN_PASSWORD ?? ''
let cachedSecret = process.env.APP_PLATFORM_ADMIN_MFA_SECRET ?? ''

function base32Decode(secret: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const normalized = secret.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '')
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of normalized) {
    const index = alphabet.indexOf(char)
    if (index < 0) continue
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

/** RFC 6238 TOTP (SHA-1, 30 s, 6 digits) for the platform admin test login. */
export function totpCode(secret: string): string {
  const key = base32Decode(secret)
  const counter = Math.floor(Date.now() / 30000)
  const buffer = Buffer.alloc(8)
  buffer.writeUInt32BE(Math.floor(counter / 0x100000000), 0)
  buffer.writeUInt32BE(counter >>> 0, 4)
  const hmac = createHmac('sha1', key).update(buffer).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1000000
  return code.toString().padStart(6, '0')
}

/**
 * Ensures the disposable platform administrator has MFA enrolled (the first
 * login is a pending token that may only enroll/verify), then signs the browser
 * in through the normal login + MFA challenge UI. The secret stays in memory
 * and is never logged.
 */
export async function loginAsPlatformAdmin(
  page: Page,
  request: APIRequestContext,
  expectedHeading = 'Platform dashboard',
): Promise<string> {
  expect(PLATFORM_PASSWORD, 'APP_PLATFORM_ADMIN_PASSWORD is required').not.toBe('')
  let secret = cachedSecret
  const probe = await request.post(`${API_BASE}/auth/login`, {
    data: { email: PLATFORM_EMAIL, password: PLATFORM_PASSWORD },
  })
  expect(probe.status(), await probe.text()).toBe(200)
  const probeBody = (await probe.json()) as {
    accessToken?: string | null
    mfaRequired?: boolean
    mfaEnrollmentRequired?: boolean
  }

  if (probeBody.mfaEnrollmentRequired && probeBody.accessToken) {
    const enroll = await request.post(`${API_BASE}/auth/mfa/enroll`, {
      headers: { Authorization: `Bearer ${probeBody.accessToken}` },
    })
    expect(enroll.status(), await enroll.text()).toBe(200)
    const enrolled = (await enroll.json()) as { secret: string }
    secret = enrolled.secret
    cachedSecret = secret
    const verify = await request.post(`${API_BASE}/auth/mfa/verify`, {
      headers: { Authorization: `Bearer ${probeBody.accessToken}` },
      data: { code: totpCode(secret) },
    })
    expect(verify.status(), await verify.text()).toBe(200)
  } else if (probeBody.mfaRequired && !secret) {
    throw new Error(
      'Platform admin MFA is already enrolled; set APP_PLATFORM_ADMIN_MFA_SECRET for this disposable stack.',
    )
  }

  await page.goto('/login')
  await page.getByLabel('Email Address').fill(PLATFORM_EMAIL)
  await page.locator('#password').fill(PLATFORM_PASSWORD)
  await page.getByRole('button', { name: 'Sign In' }).click()

  const mfaField = page.locator('#mfaCode')
  const heading = page.locator(`h1:has-text("${expectedHeading}")`)
  await Promise.race([
    mfaField.waitFor({ state: 'visible', timeout: 15000 }),
    heading.waitFor({ state: 'visible', timeout: 15000 }),
  ]).catch(() => undefined)
  if (await mfaField.isVisible().catch(() => false)) {
    expect(secret, 'MFA secret is required for the platform challenge').not.toBe('')
    await mfaField.fill(totpCode(secret))
    await page.getByRole('button', { name: 'Verify' }).click()
  }
  await expect(page).toHaveURL(/\/dashboard(\/|$)/, { timeout: 30000 })
  await expect(heading).toBeVisible({ timeout: 20000 })
  return secret
}

/** Returns a platform access token for API setup calls in the disposable stack. */
export async function getPlatformAccessToken(request: APIRequestContext): Promise<string> {
  expect(PLATFORM_PASSWORD, 'APP_PLATFORM_ADMIN_PASSWORD is required').not.toBe('')
  let secret = cachedSecret
  let login = await request.post(`${API_BASE}/auth/login`, {
    data: { email: PLATFORM_EMAIL, password: PLATFORM_PASSWORD },
  })
  expect(login.status(), await login.text()).toBe(200)
  let body = (await login.json()) as {
    accessToken?: string | null
    mfaRequired?: boolean
    mfaChallengeToken?: string | null
    mfaEnrollmentRequired?: boolean
  }
  if (body.mfaEnrollmentRequired && body.accessToken) {
    const enroll = await request.post(`${API_BASE}/auth/mfa/enroll`, {
      headers: { Authorization: `Bearer ${body.accessToken}` },
    })
    expect(enroll.status(), await enroll.text()).toBe(200)
    secret = ((await enroll.json()) as { secret: string }).secret
    cachedSecret = secret
    const verify = await request.post(`${API_BASE}/auth/mfa/verify`, {
      headers: { Authorization: `Bearer ${body.accessToken}` },
      data: { code: totpCode(secret) },
    })
    expect(verify.status(), await verify.text()).toBe(200)
    login = await request.post(`${API_BASE}/auth/login`, {
      data: { email: PLATFORM_EMAIL, password: PLATFORM_PASSWORD },
    })
    body = (await login.json()) as typeof body
  }
  if (body.mfaRequired && body.mfaChallengeToken) {
    expect(secret, 'MFA secret is required for the platform challenge').not.toBe('')
    const challenge = await request.post(`${API_BASE}/auth/mfa/challenge`, {
      data: { challengeToken: body.mfaChallengeToken, code: totpCode(secret) },
    })
    expect(challenge.status(), await challenge.text()).toBe(200)
    return ((await challenge.json()) as { accessToken: string }).accessToken
  }
  expect(body.accessToken).toBeTruthy()
  return body.accessToken ?? ''
}
