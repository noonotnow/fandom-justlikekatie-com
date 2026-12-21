import test from 'node:test';
import assert from 'node:assert/strict';
import { isInternalSpellMarker, publicSearchSpell, spellFromResults } from '../src/utils/publicSpell.ts';
import { fanRationaleBrief, type GridRationale } from '../src/utils/gridBuilder.ts';

test('internal markers are never shown to fans as spells', () => {
  for (const marker of [
    'verified-publication-manifest',
    'whole saved collection',
    'Legendary Misprints',
    '8cc211b9-4854-40f9-87c5-8b8a78f0aa11',
    '',
    '   ',
    null,
    undefined,
  ]) {
    assert.equal(isInternalSpellMarker(marker), true, String(marker));
    assert.equal(publicSearchSpell(marker), null, String(marker));
  }
  assert.equal(publicSearchSpell(' 宋威龙 随拍 温柔 '), '宋威龙 随拍 温柔');
  assert.equal(publicSearchSpell('王鹤棣 综艺 表情包'), '王鹤棣 综艺 表情包');
});

test('the real spell is the most frequent per-result batch key', () => {
  const results = [
    { batchKey: '宋威龙 随拍 温柔' },
    { batchKey: '宋威龙 生活照 温柔' },
    { batchKey: '宋威龙 生活照 温柔' },
    { batchKey: 'verified-publication-manifest' },
    {},
  ];
  assert.equal(spellFromResults(results, 'verified-publication-manifest'), '宋威龙 生活照 温柔');
});

test('a real batch query is the fallback, a marker is not', () => {
  assert.equal(spellFromResults([], '王鹤棣 综艺 表情包'), '王鹤棣 综艺 表情包');
  assert.equal(spellFromResults([{ batchKey: null }], 'verified-publication-manifest'), '');
});

test('fans get a short plain brief in their language', () => {
  const base: GridRationale = {
    compositionSize: 9,
    aestheticRead: 'internal',
    whyTogether: 'internal',
    motifs: [],
    suggestedStance: 'internal',
    lens: 'internal',
    slotReasons: [],
    manualSwaps: [],
  };
  const compiled = fanRationaleBrief({ ...base, editorialMode: 'compiled' }, false, 'en');
  const event = fanRationaleBrief({ ...base, editorialMode: 'event' }, false, 'en');
  const manual = fanRationaleBrief(base, true, 'en');
  const zh = fanRationaleBrief({ ...base, editorialMode: 'event' }, false, 'zh-CN');
  assert.match(compiled, /range/);
  assert.match(event, /One look/);
  assert.match(manual, /yours/);
  assert.match(zh, /同一场造型/);
  for (const text of [compiled, event, manual, zh]) assert.doesNotMatch(text, /internal|contract|manifest/i);
});
