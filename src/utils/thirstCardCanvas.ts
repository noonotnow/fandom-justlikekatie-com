/**
 * Thirst Trap Trading Card export (1080×1620, a 2:3 card that is native to
 * Pinterest and fits Instagram stories). One hero photo from the board, the
 * vibe's authored stats and moves (src/data/thirstCards.ts), the spell that
 * summoned it, and a rarity treatment:
 *   standard  → pearl-and-gold holo frame
 *   misprint  → a stamp from the misprint stamp family (one per report reason)
 *   legendary → rainbow foil and a "so wrong it's right" ribbon
 * Everything renders in the visitor's language; the spell stays as cast.
 */
import type { StarOfDayData } from '../hooks/useStarOfDay';
import { getLocale, translate } from '../i18n/locale';
import {
  buildExportPayload,
  classifyEditionTier,
  downloadExportArtifact,
  drawCoverImageRounded,
  editionCodeTagText,
  foilGradient,
  loadCuteExportFonts,
  loadExportCardFonts,
  loadLocalImage,
  loadProxiedImage,
  localizedCaption,
  paintCutePaper,
  readExportCardColors,
  roundedRectPath,
  truncateCanvasText,
  wrapCanvasText,
  type ExportArtifact,
} from './exportCanvas';
import { spellFromResults } from './publicSpell';
import { thirstCardFor, type Bilingual } from '../data/thirstCards';
import type { MisprintReason } from './collectionDB';

export const THIRST_CARD_W = 1080;
export const THIRST_CARD_H = 1620;

const INK = '#3b2f3a';
const PINK = '#e0789a';
const PINK_DEEP = '#d9577f';
const MUTED = '#7d6a77';
const CARD_WHITE = '#fffdf9';
const CUTE = `"VA Fredoka", "Inter", "Noto Sans SC", sans-serif`;
const HAND = `"VA Caveat", "Inter", "Noto Sans SC", sans-serif`;
const MASCOTS = {
  standard: '/assets/c-drama-fandom/say-it/deng-hearts.svg',
  misprint: '/assets/c-drama-fandom/say-it/chacha-twist.svg',
  legendary: '/assets/c-drama-fandom/say-it/deng-villain.svg',
} as const;

export type ThirstRarity = 'standard' | 'misprint' | 'legendary';

export function thirstRarity(tier: string): ThirstRarity {
  if (tier === 'legendary' || tier === 'legendary-misprint') return 'legendary';
  if (tier === 'misprint') return 'misprint';
  return 'standard';
}

/** The misprint stamp family: one stamp per misprint report reason. */
export const MISPRINT_STAMPS: Record<MisprintReason, {
  color: string;
  shape: 'circle' | 'rect' | 'ticket';
  icon: string;
  en: [string, string];
  zh: string;
}> = {
  wrong_actor: { color: '#9b6bd6', shape: 'circle', icon: '?', en: ['Some Other Man™', 'who dis?'], zh: '演员认错了' },
  wrong_vibe: { color: '#e2475f', shape: 'rect', icon: '✗', en: ['Technically Him,', 'Spiritually Incorrect'], zh: '演员没错，氛围不对' },
  query_mismatch: { color: '#2e9c94', shape: 'ticket', icon: '⌕', en: ['The Search', 'Has Wandered'], zh: '搜索跑偏了' },
  misleading_metadata: { color: '#3d5a99', shape: 'rect', icon: '§', en: ['Metadata Committed', 'Perjury'], zh: '元数据说了谎' },
  composite_or_collage: { color: '#a0703e', shape: 'circle', icon: '9', en: ['Nine Men in a', 'Trench Coat'], zh: '九人风衣' },
  bad_asset: { color: '#7b4fa8', shape: 'ticket', icon: '☾', en: ['Cursed', 'Asset'], zh: '图片损坏' },
  duplicate: { color: '#3f9a6b', shape: 'rect', icon: '⧉', en: ['Same Man,', 'Same Photo'], zh: '同一张照片' },
  ranking_bug: { color: '#e0812e', shape: 'circle', icon: '↻', en: ['The Machine Has', 'Become Confused'], zh: '系统迷糊了' },
  other: { color: '#8a7f88', shape: 'ticket', icon: '✦', en: ['Other', 'Misprint'], zh: '其他错版' },
};

export interface ThirstCardOptions {
  /** Which of the board's images becomes the hero photo (default 0). */
  heroIndex?: number;
  /** Misprint report reason, when known, to pick the stamp. */
  misprintReason?: MisprintReason;
}

const say = (copy: Bilingual) => (getLocale() === 'zh-CN' ? copy.zh : copy.en);

function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, min: number, maxWidth: number, family = CUTE): void {
  let current = size;
  ctx.font = `${weight} ${current}px ${family}`;
  while (current > min && ctx.measureText(text).width > maxWidth) {
    current -= 2;
    ctx.font = `${weight} ${current}px ${family}`;
  }
}

function drawHearts(ctx: CanvasRenderingContext2D, filled: number, x: number, y: number, size: number): void {
  ctx.font = `600 ${size}px ${CUTE}`;
  ctx.textAlign = 'left';
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i < filled ? '#f0668f' : '#eedde3';
    ctx.fillText('♥', x + i * (size * 0.95), y);
  }
}

function drawCost(ctx: CanvasRenderingContext2D, cost: number, x: number, centerY: number): void {
  for (let i = 0; i < cost; i++) {
    const cx = x + 14 + i * 32;
    ctx.beginPath();
    ctx.arc(cx, centerY, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe3ec';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f8b7cb';
    ctx.stroke();
    ctx.fillStyle = '#f0668f';
    ctx.font = `600 14px ${CUTE}`;
    ctx.textAlign = 'center';
    ctx.fillText('♥', cx, centerY + 5);
  }
}

function drawMisprintStamp(ctx: CanvasRenderingContext2D, reason: MisprintReason | undefined, x: number, y: number): void {
  const stamp = MISPRINT_STAMPS[reason || 'wrong_vibe'];
  const zh = getLocale() === 'zh-CN';
  const w = stamp.shape === 'circle' ? 230 : 270;
  const h = stamp.shape === 'circle' ? 230 : 190;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((10 * Math.PI) / 180);
  ctx.globalAlpha = 0.94;
  ctx.fillStyle = 'rgba(255,253,249,0.82)';
  ctx.strokeStyle = stamp.color;
  ctx.lineWidth = 6;
  if (stamp.shape === 'circle') {
    ctx.beginPath();
    ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
  } else {
    roundedRectPath(ctx, -w / 2, -h / 2, w, h, stamp.shape === 'ticket' ? 30 : 16);
  }
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([7, 6]);
  ctx.lineWidth = 2;
  if (stamp.shape === 'circle') {
    ctx.beginPath();
    ctx.arc(0, 0, w / 2 - 14, 0, Math.PI * 2);
  } else {
    roundedRectPath(ctx, -w / 2 + 12, -h / 2 + 12, w - 24, h - 24, 10);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = stamp.color;
  ctx.textAlign = 'center';
  ctx.font = `700 34px ${CUTE}`;
  ctx.fillText(stamp.icon, 0, -40);
  if (zh) {
    ctx.font = `700 28px ${CUTE}`;
    ctx.fillText(truncateCanvasText(ctx, stamp.zh, w - 50), 0, 4);
  } else {
    ctx.font = `700 21px ${CUTE}`;
    ctx.fillText(truncateCanvasText(ctx, stamp.en[0], w - 46), 0, -2);
    ctx.fillText(truncateCanvasText(ctx, stamp.en[1], w - 46), 0, 24);
  }
  ctx.font = `700 13px ${CUTE}`;
  ctx.fillText(translate('M I S P R I N T', '错 版'), 0, 52);
  ctx.restore();
}

function drawLegendaryRibbon(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  ctx.save();
  ctx.translate(x + w / 2, y);
  ctx.rotate((-6 * Math.PI) / 180);
  const ribbon = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  ['#ff9ec7', '#ffe27a', '#9df0c8', '#8fd3ff', '#c6a4ff', '#ff9ec7'].forEach((color, i, all) => ribbon.addColorStop(i / (all.length - 1), color));
  ctx.shadowColor = 'rgba(0,0,0,0.15)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = ribbon;
  ctx.fillRect(-w / 2 - 30, -46, w + 60, 92);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#4a2a3d';
  ctx.textAlign = 'center';
  ctx.font = `700 34px ${CUTE}`;
  ctx.fillText(translate('✦ LEGENDARY MISPRINT ✦', '✦ 传说级错版 ✦'), 0, -4);
  ctx.font = `600 30px ${HAND}`;
  ctx.fillText(translate("so wrong it's right", '错得刚刚好'), 0, 30);
  ctx.restore();
}

function rainbowFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): CanvasGradient {
  const gradient = ctx.createLinearGradient(x, y, x + w, y + h);
  ['#ff9ec7', '#ffe27a', '#9df0c8', '#8fd3ff', '#c6a4ff', '#ff9ec7', '#ffe27a'].forEach((color, i, all) => gradient.addColorStop(i / (all.length - 1), color));
  return gradient;
}

export async function renderThirstCardCanvas(
  data: StarOfDayData,
  options: ThirstCardOptions = {},
): Promise<HTMLCanvasElement> {
  const payload = buildExportPayload(data);
  const results = payload.chosen?.results ?? [];
  const heroIndex = Math.min(Math.max(0, options.heroIndex ?? 0), Math.max(0, results.length - 1));
  const hero = results[heroIndex];
  if (!hero?.thumbnail) {
    throw new Error(translate('Pick a photo for the card first.', '请先为卡片选择一张图片。'));
  }
  const zh = getLocale() === 'zh-CN';
  const tier = classifyEditionTier(payload.chosen);
  const rarity = thirstRarity(tier);
  const copy = thirstCardFor(data.actorId, data.vibeLabelEn, data.vibeLabel);
  const accent = readExportCardColors(payload.accentColor).accent;
  const vibeLabel = localizedCaption(payload.vibeLabelEn, payload.vibeLabel);
  const actorLabel = zh ? payload.actorName : payload.actorNameEn || payload.actorName;

  await Promise.all([loadExportCardFonts(), loadCuteExportFonts()]);
  const [heroImage, mascot] = await Promise.all([
    loadProxiedImage(hero.thumbnail),
    loadLocalImage(MASCOTS[rarity]),
  ]);
  if (!heroImage) {
    throw new Error(translate('The card photo could not be loaded. Nothing was exported.', '卡片图片无法加载，没有导出文件。'));
  }

  const canvas = document.createElement('canvas');
  canvas.width = THIRST_CARD_W;
  canvas.height = THIRST_CARD_H;
  const ctx = canvas.getContext('2d')!;
  paintCutePaper(ctx, THIRST_CARD_W, THIRST_CARD_H, accent);
  const cx = THIRST_CARD_W / 2;

  // Header
  ctx.textAlign = 'center';
  ctx.font = `600 22px ${CUTE}`;
  ctx.fillStyle = PINK;
  ctx.fillText(translate('♡ THIRST TRAP TRADING CARDS ♡', '♡ 心动集换卡 ♡'), cx, 62);
  ctx.font = `600 52px ${CUTE}`;
  ctx.fillStyle = INK;
  ctx.fillText(
    rarity === 'legendary' ? translate('LEGENDARY pull:', '传说卡：')
      : rarity === 'misprint' ? translate('Rare pull:', '稀有卡：')
        : translate('You pulled', '你抽到了'),
    cx, 128,
  );
  fitFont(ctx, vibeLabel, 600, 54, 34, THIRST_CARD_W - 140);
  ctx.fillStyle = PINK_DEEP;
  ctx.fillText(vibeLabel, cx, 190);

  // Card body
  const cardX = 100;
  const cardY = 238;
  const cardW = 880;
  const cardH = 1240;
  const border = 16;
  ctx.save();
  ctx.translate(cx, cardY + cardH / 2);
  ctx.rotate((-1.4 * Math.PI) / 180);
  ctx.translate(-cx, -(cardY + cardH / 2));
  ctx.shadowColor = 'rgba(201,123,150,0.4)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 18;
  roundedRectPath(ctx, cardX, cardY, cardW, cardH, 44);
  ctx.fillStyle = rarity === 'legendary' ? rainbowFrame(ctx, cardX, cardY, cardW, cardH) : foilGradient(ctx, cardX, cardY, cardW, cardH, accent);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  const ix = cardX + border;
  const iy = cardY + border;
  const iw = cardW - border * 2;
  const ih = cardH - border * 2;
  roundedRectPath(ctx, ix, iy, iw, ih, 30);
  ctx.fillStyle = CARD_WHITE;
  ctx.fill();
  ctx.save();
  roundedRectPath(ctx, ix, iy, iw, ih, 30);
  ctx.clip();

  const left = ix + 30;
  const right = ix + iw - 30;
  const innerW = right - left;
  let y = iy + 44;

  // Stage line: actor pill + evolves from
  ctx.textAlign = 'left';
  ctx.font = `700 15px ${CUTE}`;
  const pill = zh ? actorLabel : actorLabel.toUpperCase();
  const pillW = ctx.measureText(pill).width + 26;
  roundedRectPath(ctx, left, y - 20, pillW, 28, 14);
  ctx.fillStyle = rarity === 'legendary' ? rainbowFrame(ctx, left, y - 20, pillW, 28) : foilGradient(ctx, left, y - 20, pillW, 28, accent);
  ctx.fill();
  ctx.fillStyle = '#5b3a4c';
  ctx.fillText(pill, left + 13, y);
  ctx.font = `600 17px ${CUTE}`;
  ctx.fillStyle = '#b08a9c';
  ctx.fillText(truncateCanvasText(ctx, `${translate('evolves from:', '进化自：')} ${say(copy.evolves)}`, innerW - pillW - 20), left + pillW + 14, y);

  // Name + thirst
  y += 56;
  const thirstLabel = translate('thirst', '心动值');
  ctx.font = `700 50px ${CUTE}`;
  const thirstW = ctx.measureText(String(copy.thirst)).width;
  ctx.font = `600 22px ${CUTE}`;
  const thirstLabelW = ctx.measureText(thirstLabel).width;
  const thirstBlockW = thirstLabelW + thirstW + 50;
  fitFont(ctx, vibeLabel, 600, 42, 26, innerW - thirstBlockW - 16);
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.fillText(truncateCanvasText(ctx, vibeLabel, innerW - thirstBlockW - 16), left, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = PINK_DEEP;
  ctx.font = `700 34px ${CUTE}`;
  ctx.fillText('♥', right, y);
  ctx.font = `700 50px ${CUTE}`;
  ctx.fillText(String(copy.thirst), right - 40, y);
  ctx.font = `600 22px ${CUTE}`;
  ctx.fillText(thirstLabel, right - 46 - thirstW, y);

  // Art window
  y += 26;
  const artX = left;
  const artY = y;
  const artW = innerW;
  const artH = 560;
  roundedRectPath(ctx, artX, artY, artW, artH, 22);
  ctx.fillStyle = rarity === 'legendary' ? rainbowFrame(ctx, artX, artY, artW, artH) : foilGradient(ctx, artX, artY, artW, artH, accent);
  ctx.fill();
  drawCoverImageRounded(ctx, heroImage, artX + 8, artY + 8, artW - 16, artH - 16, 15);
  if (rarity === 'misprint') {
    // Offset-print ghost: a second, colour-shifted pass slightly off-register.
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.globalCompositeOperation = 'screen';
    ctx.filter = 'hue-rotate(160deg) saturate(2)';
    drawCoverImageRounded(ctx, heroImage, artX + 22, artY - 2, artW - 16, artH - 16, 15);
    ctx.restore();
    drawMisprintStamp(ctx, options.misprintReason, artX + artW - 150, artY + 130);
  }
  if (rarity === 'legendary') drawLegendaryRibbon(ctx, artX, artY + artH - 70, artW);
  y = artY + artH;

  // Dex line
  y += 34;
  ctx.textAlign = 'center';
  ctx.font = `500 17px ${CUTE}`;
  const dex = `${payload.actorName} · ${payload.vibeLabel} · ${say(copy.dex)}`;
  const dexText = truncateCanvasText(ctx, dex, innerW - 60);
  const dexW = ctx.measureText(dexText).width + 34;
  roundedRectPath(ctx, cx - dexW / 2, y - 22, dexW, 32, 16);
  ctx.fillStyle = '#fff0f4';
  ctx.fill();
  ctx.fillStyle = '#9a8592';
  ctx.fillText(dexText, cx, y);

  // Moves
  y += 20;
  for (const move of copy.moves) {
    const rowTop = y;
    const rowH = 82;
    drawCost(ctx, move.cost, left, rowTop + rowH / 2);
    const textLeft = left + 108;
    const damageW = 120;
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    fitFont(ctx, say(move.name), 600, 27, 20, innerW - 108 - damageW);
    ctx.fillText(truncateCanvasText(ctx, say(move.name), innerW - 108 - damageW), textLeft, rowTop + 36);
    ctx.font = `400 18px ${CUTE}`;
    ctx.fillStyle = MUTED;
    const textLines = wrapCanvasText(ctx, say(move.text), innerW - 108 - damageW).slice(0, 2);
    textLines.forEach((line, i) => ctx.fillText(line, textLeft, rowTop + 62 + i * 20));
    ctx.textAlign = 'right';
    ctx.font = `700 44px ${CUTE}`;
    ctx.fillStyle = PINK_DEEP;
    ctx.fillText(move.damage, right, rowTop + 54);
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#f2d3dd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, rowTop + rowH + 6);
    ctx.lineTo(right, rowTop + rowH + 6);
    ctx.stroke();
    ctx.restore();
    y += rowH + 8;
  }

  // Thirst stats
  y += 30;
  ctx.textAlign = 'left';
  ctx.font = `600 15px ${CUTE}`;
  ctx.fillStyle = PINK;
  ctx.fillText(translate('THIRST STATS', '心动数值'), left, y);
  const colW = (innerW - 30) / 2;
  copy.stats.forEach((statRow, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const sx = left + col * (colW + 30);
    const sy = y + 34 + row * 34;
    ctx.textAlign = 'left';
    ctx.font = `500 20px ${CUTE}`;
    ctx.fillStyle = INK;
    ctx.fillText(truncateCanvasText(ctx, say(statRow.label), colW - 120), sx, sy);
    drawHearts(ctx, statRow.hearts, sx + colW - 108, sy, 20);
  });
  y += 34 + 34 + 26;

  // Weakness / resistance / retreat
  roundedRectPath(ctx, left, y, innerW, 40, 14);
  ctx.fillStyle = '#fff5f8';
  ctx.fill();
  const third = innerW / 3;
  const wrr: Array<[string, string]> = [
    [translate('WEAKNESS', '弱点'), say(copy.weakness)],
    [translate('RESISTANCE', '抗性'), say(copy.resistance)],
    [translate('RETREAT', '撤退'), '♥'.repeat(copy.retreat)],
  ];
  wrr.forEach(([label, value], index) => {
    const wx = left + 16 + index * third;
    ctx.textAlign = 'left';
    ctx.font = `600 12px ${CUTE}`;
    ctx.fillStyle = PINK;
    ctx.fillText(label, wx, y + 25);
    const labelW = ctx.measureText(label).width + 8;
    ctx.font = `400 15px ${CUTE}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(truncateCanvasText(ctx, value, third - labelW - 22), wx + labelW, y + 25);
  });
  y += 40;

  // Flavor text and spell
  const flavor = localizedCaption(payload.vibeSubtitleEn, payload.vibeSubtitle);
  ctx.textAlign = 'center';
  if (flavor) {
    ctx.font = zh ? `400 24px ${CUTE}` : `500 30px ${HAND}`;
    ctx.fillStyle = '#6e5a68';
    ctx.fillText(truncateCanvasText(ctx, `“${flavor}”`, innerW - 20), cx, y + 44);
  }
  const spell = spellFromResults((results as ReadonlyArray<{ batchKey?: string | null }>), payload.chosen?.query);
  if (spell) {
    ctx.font = `500 15px ${CUTE}`;
    ctx.fillStyle = '#b08a9c';
    ctx.fillText(truncateCanvasText(ctx, `✦ ${translate('summoned with', '召唤咒语')}: ${spell.split(/\s+/u).join(' · ')}`, innerW - 20), cx, y + 74);
  }

  // Footer row
  const footY = iy + ih - 22;
  ctx.font = `500 14px ${CUTE}`;
  ctx.fillStyle = '#a8949f';
  ctx.textAlign = 'left';
  ctx.fillText(
    rarity === 'legendary' ? translate('✦✦ legendary misprint', '✦✦ 传说级错版')
      : rarity === 'misprint' ? translate('✦ misprint', '✦ 错版')
        : translate('★ rare holo', '★ 稀有闪卡'),
    left, footY,
  );
  ctx.textAlign = 'center';
  ctx.fillText(`${translate('vibe atlas', '氛围图鉴')} · ${payload.date}`, cx, footY);
  ctx.textAlign = 'right';
  ctx.fillText(`${translate('no.', '编号')} ${editionCodeTagText(payload.date, (payload.rankIndex ?? 0) + 1, 'standard').replace(/^#/u, '')}`, right, footY);
  ctx.restore(); // clip
  ctx.restore(); // rotation

  // Mascot sticker
  if (mascot) {
    const size = 170;
    ctx.save();
    ctx.translate(108, cardY + cardH - 90);
    ctx.rotate((-8 * Math.PI) / 180);
    ctx.shadowColor = 'rgba(0,0,0,0.12)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 6;
    const ratio = mascot.naturalHeight && mascot.naturalWidth ? mascot.naturalHeight / mascot.naturalWidth : 1;
    ctx.drawImage(mascot, -size / 2, -(size * ratio) / 2, size, size * ratio);
    ctx.restore();
  }

  // Call to action
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = `600 32px ${CUTE}`;
  ctx.fillText(translate('collect the whole set, free ♡', '免费收集全套 ♡'), cx, THIRST_CARD_H - 62);
  ctx.font = `500 20px ${CUTE}`;
  ctx.fillStyle = PINK;
  ctx.fillText('FANDOM.JUSTLIKEKATIE.COM/VIBE-ATLAS', cx, THIRST_CARD_H - 30);
  return canvas;
}

function thirstCardFileName(data: StarOfDayData): string {
  const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '');
  return `thirst-card_${data.date}_${slug(data.actorShortNameEn || data.actorId)}_${slug(data.vibeLabelEn || 'vibe')}.png`;
}

export async function createThirstCardArtifact(
  data: StarOfDayData,
  options: ThirstCardOptions = {},
): Promise<ExportArtifact> {
  const canvas = await renderThirstCardCanvas(data, options);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error(translate('Card generation failed. Please try again.', '卡片生成失败，请重试。'));
  const fileName = thirstCardFileName(data);
  return { blob, file: new File([blob], fileName, { type: 'image/png' }), fileName };
}

/** Share through the system sheet when files can be shared, otherwise download. */
export async function shareOrDownloadThirstCard(
  data: StarOfDayData,
  options: ThirstCardOptions,
  action: 'share' | 'download',
): Promise<'shared' | 'downloaded'> {
  const artifact = await createThirstCardArtifact(data, options);
  const canShare = action === 'share'
    && typeof navigator !== 'undefined'
    && typeof navigator.share === 'function'
    && typeof navigator.canShare === 'function'
    && navigator.canShare({ files: [artifact.file] });
  if (!canShare) {
    downloadExportArtifact(artifact);
    return 'downloaded';
  }
  try {
    await navigator.share({
      files: [artifact.file],
      title: translate('Thirst Trap Trading Card', '心动集换卡'),
      text: translate('I pulled a card on Vibe Atlas ♡', '我在氛围图鉴抽到了一张卡 ♡'),
    });
    return 'shared';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error(translate('Share cancelled; nothing was downloaded.', '分享已取消，没有下载文件。'));
    }
    throw error;
  }
}
