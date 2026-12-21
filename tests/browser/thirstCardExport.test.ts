import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BROWSER_ENGINES,
  closeBrowserAndServer,
  gotoTestPage,
  launchPageForServer,
  startViteTestServer,
} from './browserEngines.ts';

const MEDIA_ORIGIN = 'https://thirst-card.example.test';

function solidSvg(color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${color}"/></svg>`;
}

for (const engine of BROWSER_ENGINES) {
  for (const locale of ['en', 'zh'] as const) {
    test(`Thirst Cards render every rarity in bounds in ${locale} on ${engine.name}`, { timeout: 90_000 }, async () => {
      const { server, origin } = await startViteTestServer();
      const { browser, page } = await launchPageForServer(server, engine.type);
      try {
        await page.addInitScript({ content: 'globalThis.__name = target => target;' });
        await page.route('**/.netlify/functions/image-proxy?*', route => route.fulfill({
          contentType: 'image/svg+xml',
          headers: { 'access-control-allow-origin': '*' },
          body: solidSvg('#8fb3a8'),
        }));
        await page.route('**/.netlify/functions/media-focus*', route => route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ focus: {}, pending: [] }),
        }));
        await gotoTestPage(page, `${origin}${locale === 'zh' ? '/zh-cn' : ''}/vibe-atlas`, { waitUntil: 'domcontentloaded' });

        const result = await page.evaluate(async ({ mediaOrigin }) => {
          const modulePath = '/src/utils/thirstCardCanvas.ts';
          const module = await import(/* @vite-ignore */ modulePath) as {
            renderThirstCardCanvas: (data: unknown, options: { heroIndex: number; misprintReason: string }) => Promise<HTMLCanvasElement>;
          };
          const base = {
            actorId: 'song-weilong',
            actorName: '宋威龙',
            actorShortNameEn: 'Song Weilong',
            actorAccentColor: '#7ecfb3',
            vibeEmoji: '🛋️',
            vibeLabel: '居家男友',
            vibeLabelEn: 'Domestic Boyfriend',
            vibeSubtitle: '随便一坐，像你手机里的私藏照片',
            vibeSubtitleEn: 'Casually sits there — feels like your secret phone folder',
            date: '2026-12-21',
          };
          const batch = (extra: Record<string, unknown>) => ({
            query: 'verified-publication-manifest',
            results: Array.from({ length: 9 }, (_, index) => ({
              title: `still ${index}`,
              thumbnail: `${mediaOrigin}/fixture-${index}.svg`,
              link: `https://publisher.example.test/${index}`,
              source: 'sina.cn',
              batchKey: '宋威龙 生活照 温柔',
            })),
            ...extra,
          });
          const calls: Array<{ text: string; left: number; right: number }> = [];
          const texts: string[] = [];
          const native = CanvasRenderingContext2D.prototype.fillText;
          CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
            texts.push(String(text));
            const transform = this.getTransform();
            const width = this.measureText(String(text)).width;
            const left = this.textAlign === 'center' ? x - width / 2 : this.textAlign === 'right' ? x - width : x;
            // Only upright text can be checked against the canvas edges directly.
            if (transform.b === 0 && transform.c === 0) {
              calls.push({ text: String(text), left: left + transform.e, right: left + width + transform.e });
            }
            return maxWidth === undefined ? native.call(this, text, x, y) : native.call(this, text, x, y, maxWidth);
          };
          try {
            const sizes = [];
            for (const extra of [{}, { misprint: true }, { legendary: true }]) {
              const canvas = await module.renderThirstCardCanvas({ ...base, rankedBatches: [batch(extra)] }, {
                heroIndex: 4,
                misprintReason: 'wrong_actor',
              });
              sizes.push([canvas.width, canvas.height]);
            }
            return { sizes, calls, texts };
          } finally {
            CanvasRenderingContext2D.prototype.fillText = native;
          }
        }, { mediaOrigin: MEDIA_ORIGIN });

        assert.deepEqual(result.sizes, [[1080, 1620], [1080, 1620], [1080, 1620]]);
        for (const call of result.calls) {
          assert.ok(call.left >= -1 && call.right <= 1081, `text stays on the card: ${call.text}`);
        }
        const texts = result.texts.join('\n');
        if (locale === 'zh') {
          assert.match(texts, /心动集换卡/u);
          assert.match(texts, /居家男友/u);
          assert.doesNotMatch(texts, /verified-publication-manifest/u);
        } else {
          assert.match(texts, /THIRST TRAP TRADING CARDS/u);
          assert.match(texts, /Just Sits There/u);
          assert.match(texts, /summoned with: 宋威龙 · 生活照 · 温柔/u, 'the spell is shown as cast');
        }
      } finally {
        await closeBrowserAndServer(browser, server);
      }
    });
  }
}
