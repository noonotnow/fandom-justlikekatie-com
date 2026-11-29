import { GAME_ID, DECKS, PHRASES, roundFor, optionsFor } from "./phrases.js";

const ASSETS = "/assets/c-drama-fandom/say-it/";
const STORE_KEY = "fv-say-it-deck-v1";
const MEANINGS_KEY = "fv-say-it-meanings-v1";
const SHOP_URL = "https://shop.justlikekatie.com/products/say-it-like-a-drama-phrase-journal?utm_source=fandom_vibes&utm_medium=referral&utm_campaign=say_it_like_a_drama";
const ROUND_SIZE = 5;

const view = document.querySelector("#view");
const controls = document.querySelector("#controls");
const progress = document.querySelector("#progress");
const status = document.querySelector("#action-status");

let round = [], index = 0, score = 0, earned = [], deckId = null, phase = "pick", generation = 0;

// Browser storage is a per-viewer convenience: it can be unavailable or throw.
function loadSet(key) {
  try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch { return new Set(); }
}
function saveSet(key, set) {
  try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* stays in memory */ }
}
let collected = loadSet(STORE_KEY);
let showMeanings = (() => { try { return localStorage.getItem(MEANINGS_KEY) !== "off"; } catch { return true; } })();

function track(event, extra = {}) {
  const payload = { event, batchKey: "c-drama-fandom-say-it", contentId: GAME_ID, ...extra };
  try {
    window.__audienceGate?.run(() => {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ ...payload });
    });
    const host = location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".replit.dev")) return;
    fetch("/.netlify/functions/log-engagement", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", keepalive: true, body: JSON.stringify(payload) }).catch(() => {});
  } catch { /* Telemetry never affects play. */ }
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of children) if (child != null) node.append(child);
  return node;
}
const img = (name, alt = "") => el("img", { src: `${ASSETS}${name}.svg`, alt, width: "160", height: "120" });
let firstRender = true;
function heading(text) {
  const h = el("h2", { class: "sayit-heading", id: "sayit-heading", tabindex: "-1", text });
  view.append(h);
  // Move focus for screen readers after each step, but not on first page load.
  if (!firstRender) h.focus({ preventScroll: false });
  firstRender = false;
}
function clear() { view.replaceChildren(); controls.replaceChildren(); status.textContent = ""; }
const deckOf = (id) => DECKS.find((d) => d.id === id);
const countIn = (id) => PHRASES.filter((p) => p.deck === id && collected.has(p.id)).length;

let zhVoice = null;
function findVoice() {
  try { zhVoice = speechSynthesis.getVoices().find((v) => /^zh(-|_)?(CN|Hans)?/i.test(v.lang)) || null; } catch { zhVoice = null; }
}
if ("speechSynthesis" in window) { findVoice(); speechSynthesis.addEventListener?.("voiceschanged", findVoice); }
function speak(text) {
  try {
    if (!("speechSynthesis" in window)) throw new Error("none");
    findVoice();
    if (!zhVoice) { status.textContent = "Your device doesn't have a Chinese voice installed, so there's no audio. The pinyin shows how to say it."; return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = zhVoice.lang; u.voice = zhVoice; u.rate = 0.8;
    speechSynthesis.speak(u);
  } catch { status.textContent = "Audio isn't available in this browser. The pinyin shows how to say it."; }
}

function phraseCard(p) {
  const card = el("div", { class: "sayit-card", lang: "en" },
    el("div", { class: "deck", text: `${deckOf(p.deck).zh} · ${deckOf(p.deck).name}` }),
    el("div", { class: "zh", lang: "zh-CN", text: p.zh }),
    el("div", { class: "py", text: p.pinyin }),
    el("div", { class: "en", text: p.meaning }),
    el("p", { class: "note" }, el("b", { text: "Deng says" }), p.deng),
  );
  card.append(el("button", { class: "sayit-hear", type: "button", "aria-label": `Hear ${p.pinyin}`, text: "🔊 Hear it", onclick: () => speak(p.zh) }));
  return card;
}

function renderPick() {
  phase = "pick"; clear();
  progress.textContent = `Your deck: ${collected.size} of ${PHRASES.length} cards`;
  heading(collected.size ? "Pick a deck for the next round." : "Pick a deck to play.");
  view.append(el("p", { text: "Each round is five scenes from one deck. Wrong answers are fine: Deng explains every line either way." }));
  const grid = el("div", { class: "sayit-decks" });
  for (const d of DECKS) {
    grid.append(el("button", { class: "sayit-deck", type: "button", onclick: () => start(d.id) },
      el("b", { lang: "zh-CN", text: d.zh }), el("strong", { text: d.name }), el("span", { text: d.blurb }),
      el("small", { text: `${countIn(d.id)} of 9 collected` })));
  }
  grid.append(el("button", { class: "sayit-deck", type: "button", onclick: () => start("all") },
    el("b", { lang: "zh-CN", text: "全部" }), el("strong", { text: "Mixed" }), el("span", { text: "Five scenes from any deck" }),
    el("small", { text: `${collected.size} of ${PHRASES.length} collected` })));
  view.append(grid);
  if (collected.size) controls.append(el("button", { class: "button button--secondary", type: "button", text: "See your deck", onclick: renderDeck }));
}

function start(id) {
  generation++; deckId = id; round = roundFor(id, ROUND_SIZE); index = 0; score = 0; earned = []; phase = "scene";
  track("say_it_start", { deck: id });
  renderScene();
}

function renderScene() {
  clear(); const token = generation; const p = round[index];
  progress.textContent = `Scene ${index + 1} of ${round.length} · ${deckOf(p.deck).name}`;
  heading("What would they say?");
  view.append(el("div", { class: "sayit-scene" }, img("chacha-scene", "Cha Cha the teacup, acting out the scene"),
    el("div", { class: "sayit-bubble" }, el("small", { text: "Cha Cha, acting it out" }), p.scene)));
  const toggle = el("input", { type: "checkbox", id: "sayit-meanings" });
  toggle.checked = showMeanings;
  toggle.addEventListener("change", () => {
    showMeanings = toggle.checked;
    try { localStorage.setItem(MEANINGS_KEY, showMeanings ? "on" : "off"); } catch { /* memory only */ }
    view.querySelectorAll(".sayit-option .en").forEach((n) => { n.hidden = !showMeanings; });
  });
  view.append(el("label", { class: "sayit-toggle", for: "sayit-meanings" }, toggle, "Show English meanings (beginner mode)"));
  const list = el("ol", { class: "sayit-options", "aria-label": "Possible lines" });
  for (const opt of optionsFor(p)) {
    const en = el("span", { class: "en", text: opt.meaning }); en.hidden = !showMeanings;
    const btn = el("button", { class: "sayit-option", type: "button" },
      el("span", { class: "zh", lang: "zh-CN", text: opt.zh }), el("span", { class: "py", text: opt.pinyin }), en);
    btn.dataset.id = opt.id;
    btn.addEventListener("click", () => answer(opt, p, list, token));
    list.append(el("li", {}, btn));
  }
  view.append(list);
}

function answer(choice, p, list, token) {
  if (phase !== "scene" || token !== generation) return;
  phase = "verdict";
  const right = choice.id === p.id;
  list.querySelectorAll(".sayit-option").forEach((b) => {
    b.disabled = true;
    if (b.dataset.id === p.id) b.classList.add("is-right");
    else if (b.dataset.id === choice.id) b.classList.add("is-wrong");
    b.querySelector(".en").hidden = false;
  });
  const isNew = right && !collected.has(p.id);
  if (right) { score++; earned.push(p); collected.add(p.id); saveSet(STORE_KEY, collected); }
  track("say_it_answer", { deck: deckId, phraseId: p.id, correct: right });
  const title = right
    ? (isNew ? "Deng approves. New card for your deck." : "Deng approves. (You already had this one.)")
    : "Deng sighs. Here's the line they'd say.";
  const verdict = el("div", { class: "sayit-verdict" },
    img(right ? "deng-hearts" : "deng-villain", right ? "Deng the lantern, pleased" : "Deng the lantern, unimpressed"),
    el("div", {}, el("h3", { tabindex: "-1", text: title }), phraseCard(p)));
  view.append(verdict);
  verdict.querySelector("h3").focus();
  const last = index === round.length - 1;
  controls.append(el("button", { class: "button", type: "button", text: last ? "See how you did" : "Next scene", onclick: () => {
    if (phase !== "verdict" || token !== generation) return;
    if (last) { renderResult(); } else { index++; phase = "scene"; renderScene(); }
  } }));
}

function resultLine() {
  if (score === round.length) return "A perfect round. Deng nodded. Once. That's the highest honor he gives.";
  if (score >= 3) return "Solid. You could survive a palace banquet, probably.";
  if (score >= 1) return "A start. Cha Cha is proud of you anyway, loudly.";
  return "Zero, but every card Deng explained still counts as learning. Try the same deck again.";
}

function renderResult() {
  phase = "result"; clear();
  track("say_it_complete", { deck: deckId, score });
  progress.textContent = `Round complete · Your deck: ${collected.size} of ${PHRASES.length}`;
  heading("Round over.");
  view.append(el("div", { class: "sayit-score", text: `${score} / ${round.length}` }), el("p", { text: resultLine() }));
  if (earned.length) {
    view.append(el("p", { class: "sayit-deckhead", text: "Cards you got right" }));
    const grid = el("div", { class: "sayit-grid" });
    earned.forEach((p) => grid.append(mini(p)));
    view.append(grid);
  }
  view.append(shopBlock());
  controls.append(
    el("button", { class: "button", type: "button", text: "Play this deck again", onclick: () => start(deckId) }),
    el("button", { class: "button button--secondary", type: "button", text: "Pick another deck", onclick: renderPick }),
    el("button", { class: "button button--secondary", type: "button", text: "See your deck", onclick: renderDeck }),
  );
}

function mini(p) {
  return el("div", { class: "sayit-mini" },
    el("div", { class: "zh", lang: "zh-CN", text: p.zh }), el("div", { class: "py", text: p.pinyin }), el("div", { class: "en", text: p.meaning }));
}

function shopBlock() {
  return el("aside", { class: "sayit-shop", "aria-label": "Phrase Journal" }, img("deng-happy", ""),
    el("div", {},
      el("p", { text: "Keep your phrases on paper: the Say It Like a Drama Phrase Journal has every card in this game, plus pages to log the lines you hear while you watch." }),
      el("a", { class: "button button--secondary", href: SHOP_URL, onclick: () => track("say_it_shop_click", { deck: deckId }), text: "See the Phrase Journal" })));
}

function renderDeck() {
  phase = "deck"; clear();
  progress.textContent = `Your deck: ${collected.size} of ${PHRASES.length} cards`;
  heading("Your phrase deck.");
  view.append(el("p", { text: "Get a line right in any round to add its card. Locked cards show which deck they're hiding in." }));
  for (const d of DECKS) {
    view.append(el("p", { class: "sayit-deckhead", text: `${d.zh} · ${d.name} · ${countIn(d.id)} of 9` }));
    const grid = el("div", { class: "sayit-grid" });
    PHRASES.filter((p) => p.deck === d.id).forEach((p) => {
      grid.append(collected.has(p.id) ? mini(p) : el("div", { class: "sayit-mini is-locked", "aria-label": `Locked ${d.name} card` }, el("span", { text: "?" })));
    });
    view.append(grid);
  }
  view.append(shopBlock());
  controls.append(el("button", { class: "button", type: "button", text: "Play a round", onclick: renderPick }));
}

renderPick();
