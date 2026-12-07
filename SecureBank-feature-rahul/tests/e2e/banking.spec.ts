import { test, expect } from '@playwright/test';

test('customer login, dashboard, transfer, and admin login flow', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: /Sign in to SecureBank/i })).toBeVisible();

  await page.getByRole('button', { name: /Customer \(Alice\)/i }).click();
  await page.getByRole('button', { name: /Sign In/i }).click();

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText(/Total Net Balance/i)).toBeVisible();

  await page.getByRole('link', { name: /Transfers/i }).click();
  await expect(page).toHaveURL(/\/transfers/);
  await page.getByPlaceholder('Invoice / Rent / Family').fill('Playwright E2E transfer');
  await page.getByRole('button', { name: /Execute Transfer/i }).click();
  await expect(page.getByText(/Transfer COMPLETED/i)).toBeVisible();

  await page.getByRole('button', { name: /Sign out/i }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.getByRole('button', { name: /Administrator/i }).click();
  await page.getByRole('button', { name: /Sign In/i }).click();
  await expect(page).toHaveURL(/\/admin/);
  await expect(page.getByText(/Fraud Alerts Queue/i)).toBeVisible();
});
