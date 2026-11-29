import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";
import { DECKS, PHRASES, GAME_URL, optionsFor, roundFor, phrasesInDeck } from "../public/c-drama-fandom/fandom-games/say-it/phrases.js";

const base = "public/c-drama-fandom/fandom-games/say-it/";
const read = (path) => readFileSync(path, "utf8");

function seeded(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

test("say-it phrase list has nine unique, complete phrases per deck", () => {
  assert.equal(DECKS.length, 4);
  assert.equal(PHRASES.length, 36);
  assert.equal(new Set(PHRASES.map((p) => p.id)).size, 36);
  assert.equal(new Set(PHRASES.map((p) => p.zh)).size, 36);
  for (const deck of DECKS) assert.equal(phrasesInDeck(deck.id).length, 9, deck.id);
  for (const p of PHRASES) {
    for (const key of ["id", "deck", "zh", "pinyin", "meaning", "scene", "deng"]) {
      assert.ok(typeof p[key] === "string" && p[key].trim().length > 0, `${p.id} is missing ${key}`);
    }
    assert.match(p.zh, /\p{Script=Han}/u, `${p.id} has Chinese characters`);
    assert.doesNotMatch(p.pinyin, /\d/, `${p.id} pinyin uses tone marks, not numbers`);
    assert.ok(DECKS.some((d) => d.id === p.deck), `${p.id} names a known deck`);
  }
});

test("say-it options always contain the answer plus three same-deck distractors", () => {
  const rand = seeded(7);
  for (const p of PHRASES) {
    for (let i = 0; i < 5; i++) {
      const options = optionsFor(p, rand);
      assert.equal(options.length, 4);
      assert.equal(new Set(options.map((o) => o.id)).size, 4);
      assert.ok(options.some((o) => o.id === p.id));
      assert.ok(options.every((o) => o.deck === p.deck));
    }
  }
});

test("say-it rounds draw five distinct phrases from the chosen deck", () => {
  const rand = seeded(11);
  for (const deck of [...DECKS.map((d) => d.id), "all"]) {
    const round = roundFor(deck, 5, rand);
    assert.equal(round.length, 5);
    assert.equal(new Set(round.map((p) => p.id)).size, 5);
    if (deck !== "all") assert.ok(round.every((p) => p.deck === deck));
  }
});

test("say-it page is registered, linked and self-describing", () => {
  const html = read(`${base}index.html`);
  assert.ok(html.includes(`<link rel="canonical" href="${GAME_URL}">`));
  assert.ok(html.includes("say-it-og.jpg"));
  assert.ok(html.includes('src="/c-drama-fandom/fandom-games/say-it/game.js"'));
  assert.ok(existsSync("public/assets/c-drama-fandom/say-it-og.jpg"));
  for (const pose of ["chacha-scene", "deng-hearts", "deng-villain", "deng-happy"]) {
    assert.ok(existsSync(`public/assets/c-drama-fandom/say-it/${pose}.svg`), pose);
  }
  assert.match(read("shared/public-routes.js"), /sayIt: "\/c-drama-fandom\/fandom-games\/say-it\/"/);
  assert.match(read("netlify.toml"), /from = "\/c-drama-fandom\/fandom-games\/say-it"\s+to = "\/c-drama-fandom\/fandom-games\/say-it\/index\.html"/);
  assert.ok(read("public/c-drama-fandom/fandom-games/index.html").includes('href="/c-drama-fandom/fandom-games/say-it/"'));
});

test("say-it game keeps the deck in this browser only and guards storage", () => {
  const js = read(`${base}game.js`);
  assert.ok(js.includes("localStorage"));
  assert.match(js, /try \{ return new Set\(JSON\.parse\(localStorage/);
  assert.doesNotMatch(js, /innerHTML/, "game text is rendered with textContent");
});
