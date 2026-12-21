import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTOR_PACKS } from '../netlify/functions/lib/actor-packs.js';
import { THIRST_CARDS, thirstCardFor, thirstCardKey, type Bilingual } from '../src/data/thirstCards.ts';
import { SPELL_GLOSSARY, spellChips } from '../src/data/spellGlossary.ts';

type Pack = { id: string; name: string; vibes: Array<{ label: string; label_en: string; queries?: string[] }> };
const packs = ACTOR_PACKS as unknown as Pack[];

function assertBilingual(value: Bilingual, where: string) {
  assert.ok(value.en.trim(), `${where} needs English`);
  assert.ok(value.zh.trim(), `${where} needs Chinese`);
  assert.match(value.zh, /\p{Script=Han}/u, `${where} Chinese copy should be Chinese`);
}

test('every published vibe has an authored, bilingual Thirst Card', () => {
  for (const pack of packs) {
    for (const vibe of pack.vibes) {
      const key = thirstCardKey(pack.id, vibe.label_en);
      const card = THIRST_CARDS[key];
      assert.ok(card, `missing Thirst Card copy for ${key}`);
      assert.ok(card.thirst >= 100 && card.thirst <= 999, `${key} thirst`);
      assertBilingual(card.evolves, `${key} evolves`);
      assertBilingual(card.dex, `${key} dex`);
      assertBilingual(card.weakness, `${key} weakness`);
      assertBilingual(card.resistance, `${key} resistance`);
      card.moves.forEach((move, index) => {
        assertBilingual(move.name, `${key} move ${index}`);
        assertBilingual(move.text, `${key} move ${index} text`);
        assert.match(move.damage, /^\d+\+?$/u);
      });
      card.stats.forEach((stat, index) => assertBilingual(stat.label, `${key} stat ${index}`));
    }
  }
});

test('no orphaned cards for vibes that no longer exist', () => {
  const live = new Set(packs.flatMap(pack => pack.vibes.map(vibe => thirstCardKey(pack.id, vibe.label_en))));
  for (const key of Object.keys(THIRST_CARDS)) assert.ok(live.has(key), `${key} has no matching vibe`);
});

test('a new vibe still gets a card built from its own name', () => {
  const card = thirstCardFor('new-actor', 'Brand New Vibe', '全新氛围');
  assert.equal(card.moves[1].name.en, 'Brand New Vibe');
  assert.equal(card.moves[1].name.zh, '全新氛围');
});

test('every spell word has an English gloss, and the actor name glosses to the card name', () => {
  for (const pack of packs) {
    for (const vibe of pack.vibes) {
      for (const query of vibe.queries || []) {
        const chips = spellChips(query, { zh: pack.name, en: 'Actor' });
        for (const chip of chips) {
          if (!/\p{Script=Han}/u.test(chip.word)) continue;
          assert.ok(chip.gloss, `no English gloss for spell word ${chip.word} in "${query}"`);
        }
      }
    }
  }
  assert.deepEqual(spellChips('宋威龙 生活照 温柔', { zh: '宋威龙', en: 'Song Weilong' }), [
    { word: '宋威龙', gloss: 'Song Weilong' },
    { word: '生活照', gloss: 'everyday photos' },
    { word: '温柔', gloss: 'gentle' },
  ]);
  assert.equal(spellChips('Zhang Linghe doctor')[0].gloss, null, 'English words need no gloss');
  assert.ok(Object.keys(SPELL_GLOSSARY).length > 100);
});
