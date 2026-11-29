/**
 * CAD Studio design pictures (design_image_v1) were hidden from history
 * because the backend labels them source_type "unknown". On the production
 * build they must show in their own "Jewelry Designs" section, as cards with
 * their picture, like Product Shots. Every backend call is mocked.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Route } from '@playwright/test';

import { USER } from '../fixtures';

const SHA = 'cd'.repeat(32);
const RUN = 'state-8ecec10d56574b789b20eab8a66002c9';
const picture = readFileSync('public/hero-diamond-choker.webp');
const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

test('design pictures show under Jewelry Designs in history', async ({ page }) => {
  await page.addInitScript((user) => {
    localStorage.setItem('formanova_auth_token', 'e2e-token');
    localStorage.setItem('formanova_auth_user', JSON.stringify(user));
    localStorage.setItem(`formanova_onboarding_${user.id}`, 'true');
  }, USER);
  await page.route((url) => url.hostname !== '127.0.0.1' || /^\/(api|auth|billing|history|credits)\b/.test(url.pathname), async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (url.hostname !== '127.0.0.1') return route.fulfill({ status: 204, body: '' });
    if (path === '/auth/users/me') return json(route, USER);
    if (path.endsWith('/history/workflows/me')) {
      return json(route, [{
        workflow_id: RUN, name: 'design_image_v1', status: 'completed', source_type: 'unknown',
        input: { prompt: 'a ring' }, started_at: '2026-11-28T10:00:00Z', finished_at: '2026-11-28T10:01:00Z',
      }]);
    }
    if (path.endsWith(`/history/workflow/${RUN}/details`)) {
      return json(route, {
        summary: { id: RUN, name: 'design_image_v1', status: 'completed', created_at: '2026-11-28T10:00:00Z', finished_at: null },
        steps: [{ tool: 'design_image', output: { result: { image_artifact: { uri: `https://formanova.ai/api/artifacts/${SHA}`, sha256: SHA, type: 'image/jpeg' } } } }],
      });
    }
    if (path.endsWith(`/artifacts/${SHA}`)) return route.fulfill({ status: 200, contentType: 'image/webp', body: picture });
    if (path.includes('credits/balance')) return json(route, { balance: 5000, available: 5000 });
    if (path.endsWith('/user/profile')) return json(route, { user_id: USER.id, role: 'jewelry_brand', brand_name: 'E2E', onboarding_complete: true });
    if (path.includes('/assets')) return json(route, { items: [], total: 0 });
    if (path.endsWith('/cad/models')) return json(route, { items: [] });
    return json(route, {}, 404);
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/generations');
  const section = page.locator('section', { has: page.getByText('Jewelry Designs', { exact: true }) });
  await expect(section).toBeVisible();
  await expect(section.getByText('Jewelry Design', { exact: true })).toBeVisible();
  const img = section.locator('img').first();
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  await section.screenshot({ path: 'test-results/jewelry-designs-section.png' });
});
