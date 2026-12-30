import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect, type Page } from '@playwright/test';
import {
  BROWSER_ENGINES, closeBrowserAndServer, gotoTestPage,
  launchPageForServer, startViteTestServer,
} from './browserEngines.ts';

const DATE = '2026-09-25';
const FIXTURE_IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#b89155"/></svg>';
// Longer than the old two-second toast, so a vanished printing message would fail this test.
const PRINT_ASSET_DELAY_MS = 3_000;
const board = {
  actorId: 'thirst-actor', actorName: '测试演员', actorShortNameEn: 'Thirst Actor',
  actorAccentColor: '#b89155', vibeIdx: 1, vibeEmoji: '',
  vibeLabel: '月下氛围', vibeLabelEn: 'Moonlit mood',
  vibeSubtitle: '中文氛围说明', vibeSubtitleEn: 'English vibe description',
  date: DATE, generatedAt: `${DATE}T12:00:00.000Z`,
  rankedBatches: [{
    query: 'thirst fixture', provider: 'primary', count: 9, distinctSources: 4,
    results: Array.from({ length: 9 }, (_, index) => ({
      imageId: `thirst-image-${index}`, title: `Thirst image ${index}`,
      thumbnail: `https://images.thirst-test/${index}.png`,
      link: `https://source.thirst-test/${index}`, source: `Publisher ${index % 4}`,
    })),
  }],
};

async function installFixtures(page: Page, slowPrint: { enabled: boolean }) {
  await page.route('**/api/membership/status', route => route.fulfill({
    json: { state: 'inactive', isMember: false, capabilities: [] },
  }));
  await page.route('**/api/auth/session', route => route.fulfill({ json: { user: null } }));
  await page.route('**/.netlify/functions/public-archive-inventory**', route => route.fulfill({
    status: 404, json: { fallback: 'legacy_unverified_edition' },
  }));
  await page.route('**/.netlify/functions/star-of-day**', route => route.fulfill({ json: board }));
  await page.route('**/.netlify/functions/public-released-pack-preview**', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/.netlify/functions/image-proxy**', route => route.fulfill({
    contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: FIXTURE_IMAGE,
  }));
  // The board's photos are already loaded by print time; the card's mascot art is fetched for the print.
  await page.route('**/assets/c-drama-fandom/say-it/**', async route => {
    if (slowPrint.enabled) await new Promise(resolve => setTimeout(resolve, PRINT_ASSET_DELAY_MS));
    await route.fulfill({ contentType: 'image/svg+xml', headers: { 'cache-control': 'no-store' }, body: FIXTURE_IMAGE });
  });
  await page.route('https://images.thirst-test/**', route => route.fulfill({ contentType: 'image/svg+xml', body: FIXTURE_IMAGE }));
}

for (const engine of BROWSER_ENGINES) {
  test(`Thirst Card keeps its printing state until the file arrives and lets a second photo be printed in ${engine.name} at phone width`, { timeout: 90_000, concurrency: false }, async () => {
    const { server, origin } = await startViteTestServer();
    const { browser, page } = await launchPageForServer(server, engine.type);
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.clock.setFixedTime(new Date(`${DATE}T12:00:00.000Z`));
      const slowPrint = { enabled: false };
      await installFixtures(page, slowPrint);
      await gotoTestPage(page, `${origin}/vibe-atlas`);

      const maker = page.locator('section[aria-labelledby="thirst-card-maker-title"]');
      const photos = maker.getByRole('radio');
      const download = maker.getByRole('button', { name: 'Download Thirst Card' });
      await expect(photos).toHaveCount(9);
      await expect(download).toBeEnabled({ timeout: 20_000 });

      // Every photo is a comfortable touch target and none spills out of the maker.
      const sizes = await photos.evaluateAll(nodes => nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return { width: rect.width, height: rect.height, right: rect.right };
      }));
      for (const size of sizes) {
        assert.ok(size.width >= 44 && size.height >= 44, `photo target is ${size.width}×${size.height}`);
        assert.ok(size.right <= 390, 'photo stays inside the phone viewport');
      }

      await photos.nth(5).click();
      await expect(photos.nth(5)).toHaveAttribute('aria-checked', 'true');
      await expect(maker.getByText('Photo 6 of 9 selected. Tap another to switch.')).toBeVisible();

      slowPrint.enabled = true;
      const firstFile = page.waitForEvent('download');
      await download.click();
      const printing = maker.getByRole('status');
      await expect(printing).toContainText('Printing photo 6');
      await expect(maker.getByRole('button', { name: 'Printing…' })).toBeDisabled();
      // Still printing well past the two seconds the old toast lasted.
      await page.waitForTimeout(2_500);
      await expect(printing).toContainText('Printing photo 6');
      assert.match((await firstFile).suggestedFilename(), /^thirst-card_.*\.png$/);
      await expect(printing).toContainText('Photo 6 downloaded ✓');
      await expect(download).toBeEnabled();

      // The picker is not locked after a download: a second photo prints as its own card.
      slowPrint.enabled = false;
      await photos.nth(1).click();
      await expect(photos.nth(1)).toHaveAttribute('aria-checked', 'true');
      await expect(photos.nth(5)).toHaveAttribute('aria-checked', 'false');
      await expect(maker.getByRole('status')).toHaveCount(0);
      const secondFile = page.waitForEvent('download');
      await download.click();
      await secondFile;
      await expect(maker.getByRole('status')).toContainText('Photo 2 downloaded ✓');
    } finally {
      await closeBrowserAndServer(browser, server);
    }
  });
}
