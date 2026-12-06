import { test, expect } from '@playwright/test'

const API_BASE = 'http://localhost:8080/api/v1'
const PASSWORD = 'StrongPass#2026'

/**
 * Local-only Phase 6 attendance smoke test. Tagged @smoke and not CI-gated.
 *
 * Requires the backend on :8080 with the dev profile (email capture enabled).
 * The employee uses the administrator's sign-in email as its official email so
 * self-service attendance and regularization resolve for the signed-in account.
 */
test.describe('@smoke Phase 6 attendance management', () => {
  test('checks in and out, submits a regularization, and reviews the queue', async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000)
    const health = await request.get(`${API_BASE}/health`).catch(() => null)
    test.skip(!health || !health.ok(), 'Backend is not running on :8080 with the dev profile')

    const suffix = Date.now().toString(36)
    const email = `attendance-smoke-${suffix}@example.com`
    const slug = `attendance-smoke-${suffix}`
    const organizationName = `Attendance Smoke ${suffix}`

    const registration = await request.post(`${API_BASE}/auth/register`, {
      data: {
        organizationName,
        slug,
        businessEmail: `hello-${slug}@example.com`,
        contactPerson: 'Attendance Smoke Contact',
        contactNumber: '+91 90000 00000',
        adminFullName: 'Attendance Smoke Admin',
        adminEmail: email,
        adminPassword: PASSWORD,
      },
    })
    expect(registration.status()).toBe(201)

    const captured = await request.get(
      `${API_BASE}/auth/dev/email-links?email=${encodeURIComponent(email)}`
    )
    expect(captured.ok()).toBeTruthy()
    const links = (await captured.json()) as Array<{ type: string; token: string }>
    const verification = links.find((link) => link.type === 'EMAIL_VERIFICATION')
    expect(verification).toBeTruthy()
    const verified = await request.post(`${API_BASE}/auth/verify-email`, {
      data: { token: verification!.token },
    })
    expect(verified.status()).toBe(204)

    await page.goto('/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(PASSWORD)
    await page.click('button:has-text("Sign In")')
    await expect(page.locator('h1:has-text("Welcome, Attendance Smoke Admin")')).toBeVisible({
      timeout: 10000,
    })

    // Create an employee linked to the signed-in account for self-service.
    await page.getByRole('link', { name: 'Employees', exact: true }).click()
    await expect(page.locator('h1:has-text("Employees")')).toBeVisible()
    await page.getByRole('link', { name: 'New employee' }).click()
    await expect(page.locator('h1:has-text("New employee")')).toBeVisible()
    await page.getByLabel('First name *').fill('Smoke')
    await page.getByLabel('Last name *').fill('Attendee')
    await page.getByLabel('Official email *').fill(email)
    await page.getByRole('button', { name: 'Create employee' }).click()
    await expect(page.locator('h1:has-text("Smoke Attendee")')).toBeVisible({
      timeout: 10000,
    })

    // Self check-in then check-out from My Attendance.
    await page.getByRole('link', { name: 'My Attendance', exact: true }).click()
    await expect(page.locator('h1:has-text("My Attendance")')).toBeVisible()
    await page.getByRole('button', { name: 'Check in' }).click()
    await expect(page.getByRole('button', { name: 'Check out' })).toBeVisible({
      timeout: 10000,
    })
    await page.getByRole('button', { name: 'Check out' }).click()
    await expect(page.getByRole('button', { name: 'Check out' })).toHaveCount(0, {
      timeout: 10000,
    })
    await expect(
      page.locator('tbody').getByText('Half day', { exact: true })
    ).toBeVisible()

    // Submit a regularization request.
    await page.getByRole('link', { name: 'My Regularizations', exact: true }).click()
    await expect(page.locator('h1:has-text("My Regularizations")')).toBeVisible()

    const today = new Date()
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(today.getDate()).padStart(2, '0')}`
    await page.getByLabel('Requested check-in').fill(`${todayIso}T09:00`)
    await page.getByLabel('Requested check-out').fill(`${todayIso}T18:00`)
    await page.getByLabel('Reason').fill('Smoke test missed punch correction')
    await page.getByRole('button', { name: 'Submit request' }).click()
    await expect(
      page.locator('text=Regularization request submitted for review.')
    ).toBeVisible({ timeout: 10000 })
    await expect(page.locator('text=Smoke test missed punch correction')).toBeVisible()

    // The tenant admin can see the request in the HR review queue.
    await page.getByRole('link', { name: 'Review Requests', exact: true }).click()
    await expect(page.locator('h1:has-text("Regularization Requests")')).toBeVisible()
    await expect(page.locator('text=Smoke test missed punch correction')).toBeVisible({
      timeout: 10000,
    })
    await page.getByRole('button', { name: 'Review' }).click()
    await expect(page.getByRole('button', { name: 'Approve' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Reject' })).toBeVisible()
    await page.getByRole('button', { name: 'Close' }).click()

    // HR attendance list and policy are reachable with the seeded permissions.
    await page.getByRole('link', { name: 'Attendance Records', exact: true }).click()
    await expect(page.locator('h1:has-text("Attendance Records")')).toBeVisible()
    await expect(page.locator('td').getByText('Smoke Attendee').first()).toBeVisible({
      timeout: 10000,
    })

    await page.getByRole('link', { name: 'Attendance Policy', exact: true }).click()
    await expect(page.locator('h1:has-text("Attendance Policy")')).toBeVisible()
    await expect(page.getByLabel('Policy name')).toHaveValue('Default Attendance Policy')
  })
})
