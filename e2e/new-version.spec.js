// After a deploy, a tab still on the old version asks for page files Hosting
// no longer has. The app reloads once into the new version instead of showing
// the crash screen (src/utils/chunkReload.js). Here the Settings page's file
// fails to load the first time, as it would for that tab.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go } from './helpers.js';

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
});

test('a page file from the previous deploy is gone: the app reloads and opens the page', async ({ page }) => {
  await signIn(page, 'boss');
  let blocked = 0;
  await page.route(/\/src\/pages\/Settings\.jsx/, (route) => {
    if (blocked++ === 0) return route.fulfill({ status: 404, contentType: 'text/html', body: '<!doctype html>' });
    return route.continue();
  });
  const reloaded = page.waitForEvent('load');
  await go(page, '/app/settings'); // an in-app move, like a menu tap
  await reloaded;
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
  expect(blocked).toBeGreaterThanOrEqual(2);
});
