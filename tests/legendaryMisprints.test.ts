import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { LEGENDARY_MISPRINTS } from '../src/data/legendaryMisprints.ts';

const bilingual = (value: { en: string; zh: string }, where: string) => {
  assert.ok(value.en.trim(), `${where} needs English`);
  assert.ok(value.zh.trim(), `${where} needs Chinese`);
};

test('every Legendary Misprint card is complete in both languages', () => {
  assert.deepEqual(LEGENDARY_MISPRINTS.map(m => m.id), ['man-becoming-melon', 'you-shall-not-pass', 'liu-xueyi-auditions']);
  for (const m of LEGENDARY_MISPRINTS) {
    for (const key of ['name', 'starring', 'evolvesFrom', 'dex', 'weakness', 'resistance', 'flavor', 'origin'] as const) {
      bilingual(m[key], `${m.id}.${key}`);
    }
    m.moves.forEach((move, i) => { bilingual(move.name, `${m.id}.moves[${i}].name`); bilingual(move.text, `${m.id}.moves[${i}].text`); });
    m.stats.forEach((stat, i) => { bilingual(stat.label, `${m.id}.stats[${i}]`); assert.ok(stat.hearts >= 0 && stat.hearts <= 5); });
    assert.match(m.code, /^\d{4}-\d{2}$/);
    assert.ok(m.specimen, `${m.id} keeps its original grid`);
    assert.ok(existsSync(`public${m.specimen!.src}`), `${m.id} specimen exists`);
  }
});

test('the Oops Hall of Fame page ships each card in both languages', () => {
  for (const m of LEGENDARY_MISPRINTS) {
    for (const locale of ['en', 'zh']) {
      assert.ok(existsSync(`public/assets/c-drama-fandom/legendary-misprints/${m.id}-${locale}.webp`), `${m.id}-${locale} card image`);
    }
  }
});
