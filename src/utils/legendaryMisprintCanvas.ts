/**
 * Legendary Misprint holo card (1080×1620, 2:3 for Pinterest). The vintage
 * holo-rare look: a gold border, a type-coloured body, and a holofoil art box
 * (cosmos sparkle, starburst and a rainbow sheen) around the misprint's own
 * 3×3 grid, plus a Misprint Seal. Copy lives in src/data/legendaryMisprints.ts
 * and renders in the visitor's language.
 */
import { getLocale, translate } from '../i18n/locale';
import { loadCuteExportFonts, loadLocalImage, roundedRectPath, wrapCanvasText } from './exportCanvas';
import { LEGENDARY_MISPRINTS, type LegendaryEnergy, type LegendaryMisprint } from '../data/legendaryMisprints';
import type { Bilingual } from '../data/thirstCards';
import { MISPRINT_STAMPS } from './thirstCardCanvas';

export const LEGENDARY_CARD_W = 1080;
export const LEGENDARY_CARD_H = 1620;

const CUTE = `"VA Fredoka", "Inter", "Noto Sans SC", sans-serif`;
const HAND = `"VA Caveat", "Inter", "Noto Sans SC", sans-serif`;
const INK = '#2b2230';

const ENERGY: Record<LegendaryEnergy, { body: [string, string, string]; orb: string; orbRing: string; glyph: string }> = {
  grass: { body: ['#e9f7d6', '#b9e39a', '#7cc472'], orb: '#5fb158', orbRing: '#e7ffd9', glyph: '❦' },
  psychic: { body: ['#f1e6ff', '#d3b8f5', '#a989e0'], orb: '#8a5cc9', orbRing: '#f3e8ff', glyph: '◉' },
  water: { body: ['#e3f3ff', '#b5dcf7', '#7ab8e8'], orb: '#3f8fd1', orbRing: '#e4f4ff', glyph: '❄' },
};

const say = (copy: Bilingual) => (getLocale() === 'zh-CN' ? copy.zh : copy.en);

/** Small deterministic PRNG so a card's sparkles are the same every render. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashId(id: string): number {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, min: number, maxWidth: number, family = CUTE): void {
  let current = size;
  ctx.font = `${weight} ${current}px ${family}`;
  while (current > min && ctx.measureText(text).width > maxWidth) {
    current -= 2;
    ctx.font = `${weight} ${current}px ${family}`;
  }
}

function goldGradient(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): CanvasGradient {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#f6c93c');
  g.addColorStop(0.18, '#fff1a6');
  g.addColorStop(0.36, '#e9b52c');
  g.addColorStop(0.55, '#fff6c4');
  g.addColorStop(0.72, '#d9a21f');
  g.addColorStop(0.88, '#ffe27a');
  g.addColorStop(1, '#e8b02a');
  return g;
}

function rainbow(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, alpha = 1): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  const colors = ['255,120,180', '255,226,110', '140,240,190', '120,200,255', '190,150,255', '255,120,180', '255,226,110'];
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), `rgba(${c},${alpha})`));
  return g;
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

/** The holofoil: cosmos sparkles, a starburst, and diagonal rainbow bands. */
function paintHoloFoil(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number, strength = 1): void {
  const rand = seeded(seed);
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, 10);
  ctx.clip();
  // Starburst rays from the upper third.
  const cx = x + w * 0.62;
  const cy = y + h * 0.28;
  ctx.globalCompositeOperation = 'soft-light';
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * w * 1.5, cy + Math.sin(a) * w * 1.5);
    ctx.lineTo(cx + Math.cos(a + 0.05) * w * 1.5, cy + Math.sin(a + 0.05) * w * 1.5);
    ctx.closePath();
    ctx.fillStyle = `rgba(255,255,255,${0.55 * strength})`;
    ctx.fill();
  }
  // Rainbow sheen bands.
  ctx.globalCompositeOperation = 'overlay';
  for (let band = 0; band < 3; band++) {
    const off = band * w * 0.55 - w * 0.3;
    ctx.fillStyle = rainbow(ctx, x + off, y, x + off + w * 0.6, y + h, 0.55 * strength);
    ctx.fillRect(x, y, w, h);
  }
  // Cosmos glitter.
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 160 * strength; i++) {
    const px = x + rand() * w;
    const py = y + rand() * h;
    const r = 1 + rand() * 3.2;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.75)' : `hsla(${Math.floor(rand() * 360)},100%,80%,0.7)`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 18 * strength; i++) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    sparkle(ctx, x + rand() * w, y + rand() * h, 6 + rand() * 12);
  }
  ctx.restore();
}

function drawEnergyOrb(ctx: CanvasRenderingContext2D, energy: LegendaryEnergy, cx: number, cy: number, r: number): void {
  const e = ENERGY[energy];
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = e.orbRing;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(cx - r / 3, cy - r / 3, 1, cx, cy, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, e.orb);
  g.addColorStop(1, e.orb);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(r * 1.1)}px ${CUTE}`;
  ctx.fillText(e.glyph, cx, cy + 1);
  ctx.restore();
}

function drawHearts(ctx: CanvasRenderingContext2D, filled: number, x: number, y: number, size: number): void {
  ctx.font = `600 ${size}px ${CUTE}`;
  ctx.textAlign = 'left';
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i < filled ? '#e8487a' : 'rgba(255,255,255,0.75)';
    ctx.fillText('♥', x + i * (size * 0.95), y);
  }
}

/** For the misprint with no saved specimen: an illustrated casting call. */
function drawAuditionLineup(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, seed: number): void {
  const rand = seeded(seed);
  const cell = size / 3;
  const gap = 8;
  const skins = ['#f3d2b6', '#eec5a4', '#f6dac4', '#e9bf9c'];
  for (let i = 0; i < 9; i++) {
    const cx0 = x + (i % 3) * cell + gap / 2;
    const cy0 = y + Math.floor(i / 3) * cell + gap / 2;
    const s = cell - gap;
    const real = i === 4;
    ctx.save();
    roundedRectPath(ctx, cx0, cy0, s, s, 12);
    ctx.clip();
    const bg = ctx.createLinearGradient(cx0, cy0, cx0, cy0 + s);
    bg.addColorStop(0, real ? '#cfe8ff' : ['#dfe7f2', '#e6e0f0', '#e0ece6'][i % 3]);
    bg.addColorStop(1, real ? '#9fcdf2' : '#c9d2df');
    ctx.fillStyle = bg;
    ctx.fillRect(cx0, cy0, s, s);
    const mid = cx0 + s / 2;
    // Long hair falls behind the shoulders.
    ctx.fillStyle = '#2a2430';
    roundedRectPath(ctx, mid - s * 0.13, cy0 + s * 0.26, s * 0.26, s * 0.4, s * 0.08);
    ctx.fill();
    // Robe.
    ctx.fillStyle = '#fbfcff';
    ctx.strokeStyle = '#b8c4d4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(mid - s * 0.15, cy0 + s * 0.5);
    ctx.lineTo(mid + s * 0.15, cy0 + s * 0.5);
    ctx.lineTo(mid + s * 0.36, cy0 + s * 1.02);
    ctx.lineTo(mid - s * 0.36, cy0 + s * 1.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mid, cy0 + s * 0.52);
    ctx.lineTo(mid - s * 0.07, cy0 + s * 0.78);
    ctx.moveTo(mid, cy0 + s * 0.52);
    ctx.lineTo(mid + s * 0.07, cy0 + s * 0.78);
    ctx.stroke();
    // Head, then the hair cap and topknot on top of it.
    ctx.fillStyle = skins[Math.floor(rand() * skins.length)];
    ctx.beginPath();
    ctx.ellipse(mid, cy0 + s * 0.37, s * 0.095, s * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a2430';
    ctx.beginPath();
    ctx.ellipse(mid, cy0 + s * 0.3, s * 0.1, s * 0.065, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mid, cy0 + s * 0.215, s * 0.042, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d9b44a';
    ctx.fillRect(mid - s * 0.05, cy0 + s * 0.235, s * 0.1, s * 0.014);
    // Face: the real one is serene, the rest are very confident.
    ctx.strokeStyle = '#3b2f3a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (real) {
      ctx.moveTo(mid - s * 0.05, cy0 + s * 0.35);
      ctx.lineTo(mid - s * 0.02, cy0 + s * 0.35);
      ctx.moveTo(mid + s * 0.02, cy0 + s * 0.35);
      ctx.lineTo(mid + s * 0.05, cy0 + s * 0.35);
      ctx.moveTo(mid - s * 0.02, cy0 + s * 0.42);
      ctx.lineTo(mid + s * 0.02, cy0 + s * 0.42);
    } else {
      ctx.arc(mid - s * 0.035, cy0 + s * 0.35, s * 0.012, 0, Math.PI * 2);
      ctx.moveTo(mid + s * 0.047, cy0 + s * 0.35);
      ctx.arc(mid + s * 0.035, cy0 + s * 0.35, s * 0.012, 0, Math.PI * 2);
      ctx.moveTo(mid - s * 0.04, cy0 + s * 0.41);
      ctx.quadraticCurveTo(mid, cy0 + s * 0.45, mid + s * 0.04, cy0 + s * 0.41);
    }
    ctx.stroke();
    // Casting slate.
    ctx.fillStyle = '#2b2230';
    roundedRectPath(ctx, cx0 + 8, cy0 + 8, s * 0.3, s * 0.15, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(s * 0.09)}px ${CUTE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`#${i + 1}`, cx0 + 8 + s * 0.15, cy0 + 8 + s * 0.075);
    if (real) {
      ctx.fillStyle = '#e8487a';
      ctx.font = `700 ${Math.round(s * 0.13)}px ${HAND}`;
      ctx.fillText(translate('the real one?', '真的那个？'), mid, cy0 + s * 0.9);
    } else if (rand() > 0.45) {
      ctx.fillStyle = '#3b2f3a';
      ctx.font = `700 ${Math.round(s * 0.12)}px ${HAND}`;
      ctx.fillText(translate('it me', '是我'), cx0 + s * 0.78, cy0 + s * 0.2);
    }
    ctx.restore();
  }
}

function drawSeal(ctx: CanvasRenderingContext2D, misprint: LegendaryMisprint, cx: number, cy: number): void {
  const stamp = MISPRINT_STAMPS[misprint.seal];
  const zh = getLocale() === 'zh-CN';
  const r = 92;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-12 * Math.PI) / 180);
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rr = i % 2 ? r : r + 10;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = goldGradient(ctx, -r, -r, r * 2, r * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.beginPath();
  ctx.arc(0, 0, r - 12, 0, Math.PI * 2);
  ctx.fillStyle = '#fffaf0';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = stamp.color;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, r - 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = stamp.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 15px ${CUTE}`;
  ctx.fillText(translate('MISPRINT SEAL', '错版印章'), 0, -38);
  if (zh) {
    fitFont(ctx, stamp.zh, 700, 24, 14, r * 1.4);
    ctx.fillText(stamp.zh, 0, 6);
  } else {
    fitFont(ctx, stamp.en[0], 700, 18, 11, r * 1.4);
    ctx.fillText(stamp.en[0], 0, -6);
    fitFont(ctx, stamp.en[1], 700, 18, 11, r * 1.4);
    ctx.fillText(stamp.en[1], 0, 16);
  }
  ctx.font = `700 16px ${CUTE}`;
  ctx.fillText(`№ ${misprint.code}`, 0, 44);
  ctx.restore();
}

export async function renderLegendaryMisprintCanvas(misprint: LegendaryMisprint): Promise<HTMLCanvasElement> {
  await loadCuteExportFonts();
  const W = LEGENDARY_CARD_W;
  const H = LEGENDARY_CARD_H;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const seed = hashId(misprint.id);
  const energy = ENERGY[misprint.energy];
  const specimen = misprint.specimen ? await loadLocalImage(misprint.specimen.src) : null;

  // ── Page: deep night sky with a holo glow, so the foil pops on a feed.
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1d1530');
  sky.addColorStop(0.5, '#2a1d45');
  sky.addColorStop(1, '#170f26');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const halo = ctx.createRadialGradient(W / 2, H * 0.5, 50, W / 2, H * 0.5, W * 0.75);
  halo.addColorStop(0, 'rgba(255,200,240,0.35)');
  halo.addColorStop(1, 'rgba(255,200,240,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);
  const rand = seeded(seed ^ 0x9e37);
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.6})`;
    if (rand() > 0.85) sparkle(ctx, rand() * W, rand() * H, 5 + rand() * 9);
    else {
      ctx.beginPath();
      ctx.arc(rand() * W, rand() * H, 0.8 + rand() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Header.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = rainbow(ctx, 260, 0, 820, 0);
  ctx.font = `700 30px ${CUTE}`;
  ctx.fillText(translate('✦ OOPS HALL OF FAME ✦', '✦ 翻车名人堂 ✦'), W / 2, 58);
  ctx.fillStyle = '#fff6fb';
  fitFont(ctx, translate('You pulled a Legendary Misprint', '你抽到了传说级错版'), 700, 52, 34, W - 140);
  ctx.fillText(translate('You pulled a Legendary Misprint', '你抽到了传说级错版'), W / 2, 116);
  // The setup line is what a stranger reads first in the feed, so it is big.
  ctx.fillStyle = '#ffe3f1';
  ctx.font = `600 37px ${CUTE}`;
  const originLines = wrapCanvasText(ctx, say(misprint.origin), W - 140).slice(0, 2);
  originLines.forEach((line, i) => ctx.fillText(line, W / 2, 172 + i * 44));

  // ── The card.
  const cardW = 900;
  const cardH = 1256;
  const cardX = (W - cardW) / 2;
  const cardY = 244;
  ctx.save();
  ctx.shadowColor = 'rgba(255,190,240,0.55)';
  ctx.shadowBlur = 60;
  roundedRectPath(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = goldGradient(ctx, cardX, cardY, cardW, cardH);
  ctx.fill();
  ctx.restore();
  // A thin rainbow edge on the gold, like a holo rare catching the light.
  ctx.save();
  roundedRectPath(ctx, cardX + 4, cardY + 4, cardW - 8, cardH - 8, 33);
  ctx.lineWidth = 4;
  ctx.strokeStyle = rainbow(ctx, cardX, cardY, cardX + cardW, cardY + cardH, 0.75);
  ctx.stroke();
  ctx.restore();

  const bx = cardX + 28;
  const by = cardY + 28;
  const bw = cardW - 56;
  const bh = cardH - 56;
  ctx.save();
  roundedRectPath(ctx, bx, by, bw, bh, 18);
  const body = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
  body.addColorStop(0, energy.body[0]);
  body.addColorStop(0.5, energy.body[1]);
  body.addColorStop(1, energy.body[2]);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.clip();
  // Faint texture lines on the body.
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  for (let i = -bh; i < bw; i += 26) {
    ctx.beginPath();
    ctx.moveTo(bx + i, by);
    ctx.lineTo(bx + i + bh, by + bh);
    ctx.stroke();
  }
  ctx.restore();

  const pad = 30;
  const left = bx + pad;
  const right = bx + bw - pad;
  let y = by + 30;

  // Stage line.
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `700 17px ${CUTE}`;
  const stage = translate('LEGENDARY MISPRINT', '传说级错版');
  const stageW = ctx.measureText(stage).width + 28;
  roundedRectPath(ctx, left, y - 4, stageW, 30, 15);
  ctx.fillStyle = rainbow(ctx, left, y, left + stageW, y + 30);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.fillText(stage, left + 14, y + 17);
  ctx.font = `500 17px ${CUTE}`;
  ctx.fillStyle = 'rgba(43,34,48,0.75)';
  const evolve = `${translate('evolves from', '进化自')}: ${say(misprint.evolvesFrom)}`;
  ctx.fillText(evolve, left + stageW + 14, y + 17);

  // Name and oops number.
  y += 72;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#c8264f';
  ctx.font = `700 50px ${CUTE}`;
  const oopsW = ctx.measureText(misprint.oops).width;
  ctx.fillText(misprint.oops, right - 56, y);
  ctx.font = `700 20px ${CUTE}`;
  ctx.fillText(translate('OOPS', '翻车'), right - 62 - oopsW, y);
  drawEnergyOrb(ctx, misprint.energy, right - 22, y - 16, 22);
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  fitFont(ctx, say(misprint.name), 700, 46, 28, bw - 300);
  ctx.fillText(say(misprint.name), left, y);

  // ── Holo art box.
  y += 22;
  const artX = left - 6;
  const artW = right - left + 12;
  const artH = 520;
  const artY = y;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 12;
  roundedRectPath(ctx, artX - 10, artY - 10, artW + 20, artH + 20, 14);
  ctx.fillStyle = goldGradient(ctx, artX, artY, artW, artH);
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundedRectPath(ctx, artX, artY, artW, artH, 10);
  ctx.clip();
  const foilBase = ctx.createLinearGradient(artX, artY, artX + artW, artY + artH);
  foilBase.addColorStop(0, '#2c2250');
  foilBase.addColorStop(0.5, '#4b3780');
  foilBase.addColorStop(1, '#1f2a55');
  ctx.fillStyle = foilBase;
  ctx.fillRect(artX, artY, artW, artH);
  paintHoloFoil(ctx, artX, artY, artW, artH, seed, 1.2);
  const gridSize = artH - 40;
  const gx = artX + (artW - gridSize) / 2;
  const gy = artY + 20;
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#16111f';
  roundedRectPath(ctx, gx - 6, gy - 6, gridSize + 12, gridSize + 12, 12);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  if (specimen && misprint.specimen) {
    const [sx, sy, sw, sh] = misprint.specimen.crop;
    ctx.save();
    roundedRectPath(ctx, gx, gy, gridSize, gridSize, 8);
    ctx.clip();
    ctx.drawImage(specimen, sx, sy, sw, sh, gx, gy, gridSize, gridSize);
    ctx.restore();
  } else {
    drawAuditionLineup(ctx, gx, gy, gridSize, seed);
  }
  // A lighter foil pass over the art itself, so the photos shimmer too.
  ctx.globalAlpha = 0.5;
  paintHoloFoil(ctx, gx, gy, gridSize, gridSize, seed + 7, 0.45);
  ctx.globalAlpha = 1;
  ctx.restore();
  drawSeal(ctx, misprint, artX + artW - 70, artY + artH - 56);

  // Dex strip.
  y = artY + artH + 16;
  roundedRectPath(ctx, left + 40, y, right - left - 80, 34, 17);
  ctx.fillStyle = goldGradient(ctx, left, y, right - left, 34);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  fitFont(ctx, say(misprint.dex), 600, 17, 12, right - left - 110);
  ctx.fillText(say(misprint.dex), (left + right) / 2, y + 23);
  ctx.font = `500 16px ${CUTE}`;
  ctx.fillStyle = 'rgba(43,34,48,0.7)';
  ctx.fillText(`${translate('starring', '主演')}: ${say(misprint.starring)}`, (left + right) / 2, y + 56);

  // Moves.
  y += 76;
  for (const move of misprint.moves) {
    for (let i = 0; i < move.cost; i++) drawEnergyOrb(ctx, misprint.energy, left + 18 + i * 40, y + 26, 17);
    const textX = left + 150;
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    fitFont(ctx, say(move.name), 700, 32, 20, right - textX - 110);
    ctx.fillText(say(move.name), textX, y + 28);
    ctx.font = `500 19px ${CUTE}`;
    ctx.fillStyle = 'rgba(43,34,48,0.82)';
    const lines = wrapCanvasText(ctx, say(move.text), right - textX - 110).slice(0, 2);
    lines.forEach((line, i) => ctx.fillText(line, textX, y + 58 + i * 23));
    ctx.textAlign = 'right';
    ctx.fillStyle = INK;
    ctx.font = `700 40px ${CUTE}`;
    ctx.fillText(move.damage, right, y + 42);
    y += 96;
    ctx.strokeStyle = 'rgba(43,34,48,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, y - 10);
    ctx.lineTo(right, y - 10);
    ctx.stroke();
  }

  // Thirst stats, 2×2.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#b4234b';
  ctx.font = `700 15px ${CUTE}`;
  ctx.fillText(translate('THIRST STATS', '心动数值'), left, y + 8);
  const colW = (right - left) / 2;
  misprint.stats.forEach((stat, i) => {
    const sx = left + (i % 2) * colW;
    const sy = y + 38 + Math.floor(i / 2) * 32;
    ctx.fillStyle = INK;
    fitFont(ctx, say(stat.label), 600, 20, 14, colW - 150);
    ctx.textAlign = 'left';
    ctx.fillText(say(stat.label), sx, sy);
    drawHearts(ctx, stat.hearts, sx + colW - 140, sy, 22);
  });
  y += 112;

  // Weakness / resistance / retreat.
  roundedRectPath(ctx, left, y, right - left, 40, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();
  const third = (right - left) / 3;
  const cells: [string, string][] = [
    [translate('weakness', '弱点'), say(misprint.weakness)],
    [translate('resistance', '抗性'), say(misprint.resistance)],
    [translate('retreat', '撤退'), misprint.retreat ? '♥'.repeat(misprint.retreat) : translate('he shall not', '不撤')],
  ];
  cells.forEach(([label, value], i) => {
    const cx = left + 16 + i * third;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(43,34,48,0.6)';
    ctx.font = `700 13px ${CUTE}`;
    ctx.fillText(label.toUpperCase(), cx, y + 26);
    const lw = ctx.measureText(label.toUpperCase()).width + 10;
    ctx.fillStyle = value.startsWith('♥') ? '#e8487a' : INK;
    fitFont(ctx, value, 600, 18, 12, third - lw - 26);
    ctx.fillText(value, cx + lw, y + 26);
  });
  y += 58;

  // Flavor text.
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = `600 30px ${HAND}`;
  const flavorLines = wrapCanvasText(ctx, getLocale() === 'zh-CN' ? `「${say(misprint.flavor)}」` : `“${say(misprint.flavor)}”`, right - left - 40).slice(0, 2);
  flavorLines.forEach((line, i) => ctx.fillText(line, (left + right) / 2, y + 26 + i * 32));

  // Card footer: illustrator, rarity, set number.
  const fy = by + bh - 18;
  ctx.font = `600 15px ${CUTE}`;
  ctx.fillStyle = 'rgba(43,34,48,0.7)';
  ctx.textAlign = 'left';
  ctx.fillText(translate('Illus. The Algorithm', '绘制：算法本人'), left, fy);
  ctx.textAlign = 'right';
  ctx.fillText(`vibe atlas · ${misprint.date} · ${misprint.code}`, right, fy);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#b4234b';
  ctx.font = `700 16px ${CUTE}`;
  ctx.fillText(translate("★ so wrong it's right ★", '★ 错得刚刚好 ★'), (left + right) / 2, fy);

  // Whole-card holo sheen.
  ctx.save();
  roundedRectPath(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.clip();
  ctx.globalCompositeOperation = 'overlay';
  const sheen = ctx.createLinearGradient(cardX, cardY + cardH * 0.1, cardX + cardW, cardY + cardH * 0.55);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(cardX, cardY, cardW, cardH);
  ctx.restore();

  // Page footer.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff6fb';
  ctx.font = `700 30px ${CUTE}`;
  ctx.fillText(translate('the algorithm got it so wrong it’s right ♡', '算法错得刚刚好 ♡'), W / 2, H - 70);
  ctx.fillStyle = rainbow(ctx, 300, 0, 780, 0);
  ctx.font = `700 22px ${CUTE}`;
  ctx.fillText('FANDOM.JUSTLIKEKATIE.COM/VIBE-ATLAS', W / 2, H - 32);
  return canvas;
}

export function legendaryMisprintById(id: string): LegendaryMisprint | undefined {
  return LEGENDARY_MISPRINTS.find(m => m.id === id);
}
