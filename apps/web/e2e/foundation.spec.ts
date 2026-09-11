import { expect, test } from '@playwright/test';

test('foundation web talks to the real API health endpoint', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'SupportHub' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Online');
});
