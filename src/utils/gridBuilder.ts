/**
 * Collection Grid Builder — the "studio" verb.
 *
 * Pure proposal engine: saved collection material → lens → proposed 3×3
 * with a structured rationale. The rationale is not just explanatory UI;
 * it is the creative brief that travels with the packet to CREATE so
 * downstream copy stops sounding templated.
 */
import type { GridItemData } from '../types';
import {
  assertPublicArchiveRecord,
  type PublicArchiveRecord,
} from '../contracts/publicArchiveRecord.js';
import {
  collectionScopeForCard,
  type CardRecord,
  type GridRecord,
  type LegendaryMisprint,
} from './collectionDB';
import { detectEditorialSets } from './editorialDetection';
import type { StarOfDayData, StarOfDayResult } from '../hooks/useStarOfDay';

/** A normalized saved result in the builder pool. */
export interface BuilderCard {
  /** Stable saved-record key used for browsing and manual selection. */
  key: string;
  imageUrl: string;
  sourceUrl: string;
  title: string;
  publisher?: string;
  actor: string;
  actorEn: string;
  actorId: string;
  actorAccentColor: string;
  vibe: string;
  vibeEn: string;
  vibeEmoji: string;
  vibeSubtitle: string;
  vibeSubtitleEn: string;
  batchKey?: string;
  capturedDate: string;
  savedAt?: string;
  resultId: string;
  /** Stable content checksum when the image has been registered in MEDIA. */
  mediaChecksum?: string;
  origin: 'saved-card' | 'saved-grid' | 'daily-drop' | 'public-archive';
  sourceGridId?: string;
  /** Visual family id assigned during pool build (editorial set or batch). */
  familyId: string;
  familyLabel: string;
  familyEvidence?: 'persisted-event' | 'batch' | 'publisher' | 'fallback';
  legendaryMisprint?: LegendaryMisprint;
  archiveSource?: {
    date: string;
    publicRecord: PublicArchiveRecord;
  };
}

interface DailyDropBuilderResult {
  imageId?: string;
  title?: string;
  thumbnail: string;
  link?: string;
  source?: string;
  familyId?: string;
  familyLabel?: string;
  familyEvidence?: 'persisted-event' | 'batch' | 'publisher' | 'fallback';
  archiveSource?: {
    date: string;
    publicRecord: PublicArchiveRecord;
  };
}

interface DailyDropBuilderBatch {
  query: string;
  results: DailyDropBuilderResult[];
}

export interface DailyDropBuilderInput {
  actorId: string;
  actorName: string;
  actorShortNameEn: string;
  actorAccentColor: string;
  vibeEmoji: string;
  vibeLabel: string;
  vibeLabelEn: string;
  vibeSubtitle: string;
  vibeSubtitleEn: string;
  date: string;
  publicRecord?: {
    actorPath: string;
    editionPath: string;
  };
  rankedBatches: DailyDropBuilderBatch[];
  displayResults?: DailyDropBuilderResult[];
}

export interface CollectionLens {
  mode?: 'standard' | 'misprints';
  actor?: string;   // actor display name
  vibe?: string;    // vibe (EN preferred) label
  familyId?: string;
}

export type EditorialMode = 'event' | 'compiled';
export type CompositionSize = 9 | 12;

export interface LensOption {
  value: string;
  label: string;
  count: number;
}

export interface GridRationale {
  /** The editorial contract used for an automatic proposal. */
  editorialMode?: EditorialMode;
  /** The number of frames intentionally composed into the proposal. */
  compositionSize?: CompositionSize;
  /** Provenance basis for the primary Event family, when applicable. */
  familyEvidence?: 'persisted-event' | 'batch';
  /** One-line aesthetic read of the whole grid. */
  aestheticRead: string;
  /** Why these 9 belong together. */
  whyTogether: string;
  /** Dominant visual motifs / families present. */
  motifs: string[];
  /** Suggested posting stance for captioning downstream. */
  suggestedStance: string;
  /** Which lens shaped the selection. */
  lens: string;
  /** Per-slot reasons, index-aligned with the 9 slots. */
  slotReasons: string[];
  /** Slots the operator manually swapped in (filled by the UI). */
  manualSwaps: string[];
}

export type BuilderDisplayLocale = 'en' | 'zh-CN';
export interface GridProposal {
  slots: BuilderCard[];
  /** Ranked leftover candidates from the same lens, for slot swapping. */
  alternates: BuilderCard[];
  rationale: GridRationale;
}

// ── Pool construction ──────────────────────────────────────────────

const LEGACY_ACTOR_PACK_IDS: Record<string, string> = {
  '刘宇宁': 'liu-yuning',
  'Liu Yuning': 'liu-yuning',
  '刘学义': 'liu-xueyi',
  'Liu Xueyi': 'liu-xueyi',
  '宋威龙': 'song-weilong',
  'Song Weilong': 'song-weilong',
  '张凌赫': 'zhang-linghe',
  'Zhang Linghe': 'zhang-linghe',
  '敖瑞鹏': 'ao-ruipeng',
  'Ao Ruipeng': 'ao-ruipeng',
  '丁禹兮': 'ding-yuxi',
  'Ding Yuxi': 'ding-yuxi',
  '王鹤棣': 'dylan-wang',
  'Dylan': 'dylan-wang',
  'Dylan Wang': 'dylan-wang',
  '王以纶': 'riley-wang',
  'Riley': 'riley-wang',
  'Riley Wang': 'riley-wang',
};

function savedRecordKey(card: CardRecord, index: number): string {
  return card.localId
    || card.serverId
    || [
      card.resultId || card.imageUrl,
      card.savedAt || card.capturedDate,
      card.actor,
      card.gridContext?.position ?? 'unpositioned',
      index,
    ].join(':');
}

function fromSavedCard(card: CardRecord, index: number): BuilderCard {
  const canonicalActorId = card.actorId?.trim()
    || LEGACY_ACTOR_PACK_IDS[card.actor]
    || LEGACY_ACTOR_PACK_IDS[card.actorEn];
  return {
    key: savedRecordKey(card, index),
    imageUrl: card.media?.thumbnailUrl || card.thumbnailUrl || card.imageUrl,
    sourceUrl: card.sourceUrl || card.imageUrl,
    title: `${card.actor} · ${card.vibe}`,
    ...(card.publisher ? { publisher: card.publisher } : {}),
    actor: card.actor,
    actorEn: card.actorEn,
    actorId: canonicalActorId || `saved-${slugify(card.actorEn || card.actor)}`,
    actorAccentColor: '#c9a96e',
    vibe: card.vibe,
    vibeEn: card.vibeEn,
    vibeEmoji: card.vibeEmoji,
    vibeSubtitle: '',
    vibeSubtitleEn: '',
    ...(card.gridContext?.batchKey ? { batchKey: card.gridContext.batchKey } : {}),
    capturedDate: card.capturedDate,
    ...(card.savedAt ? { savedAt: card.savedAt } : {}),
    resultId: card.resultId || card.imageUrl,
    ...(card.media?.checksum ? { mediaChecksum: card.media.checksum } : {}),
    origin: 'saved-card',
    familyId: '',
    familyLabel: '',
    ...(card.legendaryMisprint ? { legendaryMisprint: card.legendaryMisprint } : {}),
  };
}

export function actorPackIdForLens(pool: BuilderCard[], actor: string | undefined): string {
  if (!actor) return '';
  const actorId = pool.find(card => card.actor === actor)?.actorId || '';
  return actorId.replace(/^saved-/, '');
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
}

/** Normalize the immutable active Daily Drop inventory for the shared builder UI. */
export function buildDailyDropPool(data: DailyDropBuilderInput): BuilderCard[] {
  const dailyArchiveSource = data.publicRecord
    ? (() => {
      try {
        return {
          date: data.date,
          publicRecord: assertPublicArchiveRecord(data.publicRecord, { expectedDate: data.date }),
        };
      } catch {
        return undefined;
      }
    })()
    : undefined;
  const seen = new Set<string>();
  const batches = data.displayResults?.length
    ? [{
      query: data.rankedBatches[0]?.query || 'daily-grid',
      results: data.displayResults,
    }]
    : data.rankedBatches;
  const cards: BuilderCard[] = [];

  for (const batch of batches) {
    for (const result of batch.results) {
      if (!result.thumbnail || seen.has(result.thumbnail)) continue;
      seen.add(result.thumbnail);
      const batchKey = editorialBatchKey(batch.query);
      const familyId = result.familyId
        || (batchKey ? `batch-${slugify(batchKey)}` : `vibe-${slugify(data.vibeLabelEn || data.vibeLabel)}`);
      const familyLabel = result.familyLabel || batchKey || data.vibeLabelEn || data.vibeLabel;
      const resultArchiveSource = result.archiveSource?.date === data.date
        ? (() => {
          try {
            return {
              date: data.date,
              publicRecord: assertPublicArchiveRecord(result.archiveSource!.publicRecord, {
                expectedDate: data.date,
              }),
            };
          } catch {
            return undefined;
          }
        })()
        : undefined;
      const archiveSource = resultArchiveSource || dailyArchiveSource;
      cards.push({
        key: `daily:${data.date}:${result.thumbnail}`,
        imageUrl: `/.netlify/functions/image-proxy?url=${encodeURIComponent(result.thumbnail)}`,
        sourceUrl: result.link || result.thumbnail,
        title: result.title || `${data.actorName} · ${data.vibeLabel}`,
        ...(result.source ? { publisher: result.source } : {}),
        actor: data.actorName,
        actorEn: data.actorShortNameEn,
        actorId: data.actorId,
        actorAccentColor: data.actorAccentColor,
        vibe: data.vibeLabel,
        vibeEn: data.vibeLabelEn,
        vibeEmoji: data.vibeEmoji,
        vibeSubtitle: data.vibeSubtitle,
        vibeSubtitleEn: data.vibeSubtitleEn,
        ...(batchKey ? { batchKey } : {}),
        capturedDate: data.date,
        resultId: result.imageId || result.thumbnail,
        origin: 'daily-drop',
        familyId,
        familyLabel,
        familyEvidence: result.familyEvidence || (batchKey ? 'batch' : 'fallback'),
        ...(archiveSource ? { archiveSource } : {}),
      });
    }
  }

  return cards;
}

/**
 * Build inventory cards from publicly verified Archive editions. Keys derive
 * from the immutable edition date and result identity, never attribution links.
 */
export function buildPublicArchivePool(editions: StarOfDayData[]): BuilderCard[] {
  const cards: BuilderCard[] = [];
  const seen = new Set<string>();

  for (const data of editions) {
    const archiveSource = {
      date: data.date,
      publicRecord: assertPublicArchiveRecord(data.publicRecord, { expectedDate: data.date }),
    };
    const batches = data.displayResults?.length
      ? [{
        query: data.rankedBatches[0]?.query || 'public-archive-edition',
        results: data.displayResults,
      }]
      : data.rankedBatches;

    for (const batch of batches) {
      for (const result of batch.results as StarOfDayResult[]) {
        if (!result.thumbnail) continue;
        const imageIdentity = result.imageId || result.thumbnail;
        const key = `archive:${data.date}:${imageIdentity}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const batchKey = editorialBatchKey(
          'batchKey' in result && typeof result.batchKey === 'string'
            ? result.batchKey
            : batch.query,
        );
        const familyId = result.familyId
          || (batchKey ? `batch-${slugify(batchKey)}` : `vibe-${slugify(data.vibeLabelEn || data.vibeLabel)}`);
        const familyLabel = result.familyLabel || batchKey || data.vibeLabelEn || data.vibeLabel;
        cards.push({
          key,
          imageUrl: `/.netlify/functions/image-proxy?url=${encodeURIComponent(result.thumbnail)}`,
          sourceUrl: result.link || result.thumbnail,
          title: result.title || `${data.actorName} · ${data.vibeLabel}`,
          ...(result.source ? { publisher: result.source } : {}),
          actor: data.actorName,
          actorEn: data.actorShortNameEn,
          actorId: data.actorId,
          actorAccentColor: data.actorAccentColor,
          vibe: data.vibeLabel,
          vibeEn: data.vibeLabelEn,
          vibeEmoji: data.vibeEmoji,
          vibeSubtitle: data.vibeSubtitle,
          vibeSubtitleEn: data.vibeSubtitleEn,
          ...(batchKey ? { batchKey } : {}),
          capturedDate: data.date,
          resultId: imageIdentity,
          origin: 'public-archive',
          familyId,
          familyLabel,
          familyEvidence: result.familyEvidence || (batchKey ? 'batch' : 'fallback'),
          archiveSource,
        });
      }
    }
  }
  return cards;
}

const GENERIC_BATCH_KEYS = new Set([
  'daily-grid',
  'verified-publication-manifest',
]);

function editorialBatchKey(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || GENERIC_BATCH_KEYS.has(trimmed.toLowerCase())) return undefined;
  return trimmed;
}

/**
 * Build the builder pool from saved result cards and assign a crude visual family:
 * editorialDetection sets where possible, batch/spell key otherwise.
 * Finished grids remain first-class artifacts in the Grids collection instead
 * of being unpacked back into result cards.
 */
export function buildPool(cards: CardRecord[]): BuilderCard[] {
  const pool = cards.map(fromSavedCard);

  // Editorial detection over items that carry publisher/title signal.
  const detectable: GridItemData[] = pool.map(card => ({
    id: card.key,
    title: card.title,
    thumbnail: card.imageUrl,
    ...(card.publisher ? { publisher: card.publisher } : {}),
    url: card.sourceUrl,
    ...(card.batchKey ? { batchKey: card.batchKey } : {}),
  }));
  const { items } = detectEditorialSets(detectable);
  const setById = new Map(items.map(item => [item.id, item.editorialSetId]));

  return pool.map(card => {
    if (card.familyId && card.familyLabel) return card;
    const batchKey = editorialBatchKey(card.batchKey);
    if (batchKey) {
      return {
        ...card,
        familyId: `batch-${slugify(batchKey)}`,
        familyLabel: batchKey,
        familyEvidence: 'batch',
      };
    }
    // A missing publisher must not turn unrelated saved images into one
    // synthetic "unknown" Event family.
    const editorial = card.publisher ? setById.get(card.key) : undefined;
    if (editorial) {
      return {
        ...card,
        familyId: editorial,
        familyLabel: card.publisher || editorial.replace(/^editorial-/, ''),
        familyEvidence: 'publisher',
      };
    }
    return {
      ...card,
      familyId: `vibe-${slugify(card.vibeEn || card.vibe)}`,
      familyLabel: card.vibeEn || card.vibe,
      familyEvidence: 'fallback',
    };
  });
}

export function buildVibeAtlasPool(
  cards: CardRecord[],
  mode: 'standard' | 'misprints' = 'standard',
): BuilderCard[] {
  const includeMisprints = mode === 'misprints';
  return buildPool(
    cards.filter(card =>
      collectionScopeForCard(card) === 'vibe-atlas'
      && Boolean(card.legendaryMisprint) === includeMisprints),
  );
}

// ── Lens options ───────────────────────────────────────────────────

function countBy(pool: BuilderCard[], key: (card: BuilderCard) => string | undefined, label: (card: BuilderCard) => string): LensOption[] {
  const counts = new Map<string, LensOption>();
  for (const card of pool) {
    const value = key(card);
    if (!value) continue;
    const existing = counts.get(value);
    if (existing) existing.count += 1;
    else counts.set(value, { value, label: label(card), count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count);
}

export function lensOptions(pool: BuilderCard[], locale: BuilderDisplayLocale = 'en'): {
  actors: LensOption[];
  vibes: LensOption[];
  families: LensOption[];
} {
  return {
    actors: countBy(pool, card => card.actor, card => builderActorDisplayName(card.actor, card.actorEn, locale, card.actorId)),
    vibes: countBy(pool, card => card.vibeEn || card.vibe, card => `${card.vibeEmoji} ${builderVibeDisplayName(card.vibe, card.vibeEn, locale)}`),
    families: countBy(pool, card => card.familyId, card => builderSourceLabel(card.familyLabel, locale)).filter(option => option.count >= 2),
  };
}

export function applyLens(pool: BuilderCard[], lens: CollectionLens): BuilderCard[] {
  return pool.filter(card =>
    (!lens.actor || card.actor === lens.actor)
    && (!lens.vibe || (card.vibeEn || card.vibe) === lens.vibe)
    && (!lens.familyId || card.familyId === lens.familyId));
}

// ── Proposal engine ────────────────────────────────────────────────

const MAX_PER_FAMILY = 3;
const MAX_PER_PUBLISHER = 4;
export const STANDARD_COMPOSITION_SIZE = 9;

function rankPool(pool: BuilderCard[]): BuilderCard[] {
  const familySizes = new Map<string, number>();
  for (const card of pool) {
    familySizes.set(card.familyId, (familySizes.get(card.familyId) || 0) + 1);
  }
  return [...pool].sort((a, b) => {
    // Larger cohesive families first (capped later), then recency.
    const familyDelta = (familySizes.get(b.familyId) || 0) - (familySizes.get(a.familyId) || 0);
    if (familyDelta !== 0) return familyDelta;
    const recency = (b.savedAt || b.capturedDate).localeCompare(a.savedAt || a.capturedDate);
    return recency || a.key.localeCompare(b.key);
  });
}

function proposeEventGrid(pool: BuilderCard[], lens: CollectionLens): GridProposal {
  const ranked = rankPool(applyLens(pool, lens));
  const families = new Map<string, BuilderCard[]>();
  for (const card of ranked) {
    if (card.familyEvidence !== 'batch' && card.familyEvidence !== 'persisted-event') continue;
    const family = families.get(card.familyId) || [];
    family.push(card);
    families.set(card.familyId, family);
  }
  const familyList = [...families.values()].sort((a, b) => {
    const sizeDelta = b.length - a.length;
    if (sizeDelta) return sizeDelta;
    const recency = (b[0]?.savedAt || b[0]?.capturedDate || '')
      .localeCompare(a[0]?.savedAt || a[0]?.capturedDate || '');
    return recency || (a[0]?.familyId || '').localeCompare(b[0]?.familyId || '');
  });
  const chosenFamily = familyList[0] || [];
  const compositionSize: CompositionSize = STANDARD_COMPOSITION_SIZE;
  const slots = chosenFamily.slice(0, compositionSize);
  const selected = new Set(slots.map(card => card.key));
  const alternates = chosenFamily.filter(card => !selected.has(card.key));
  return {
    slots,
    alternates,
    rationale: buildRationale(slots, lens, 'event', compositionSize),
  };
}

function proposeCompiledGrid(pool: BuilderCard[], lens: CollectionLens): GridProposal {
  const ranked = rankPool(applyLens(pool, lens));
  const slots: BuilderCard[] = [];
  const rest: BuilderCard[] = [];
  const familyCounts = new Map<string, number>();
  const publisherCounts = new Map<string, number>();

  for (const card of ranked) {
    const familyCount = familyCounts.get(card.familyId) || 0;
    const publisherKey = card.publisher || '';
    const publisherCount = publisherKey ? (publisherCounts.get(publisherKey) || 0) : 0;
    if (slots.length < 9 && familyCount < MAX_PER_FAMILY && publisherCount < MAX_PER_PUBLISHER) {
      slots.push(card);
      familyCounts.set(card.familyId, familyCount + 1);
      if (publisherKey) publisherCounts.set(publisherKey, publisherCount + 1);
    } else {
      rest.push(card);
    }
  }
  // Backfill if constraints starved the grid.
  while (slots.length < 9 && rest.length > 0) slots.push(rest.shift()!);

  return {
    slots,
    alternates: rest,
    rationale: buildRationale(slots, lens, 'compiled', STANDARD_COMPOSITION_SIZE),
  };
}

/** Propose an editorial set from the lensed pool under the selected contract. */
export function proposeGrid(
  pool: BuilderCard[],
  lens: CollectionLens,
  editorialMode: EditorialMode = 'compiled',
): GridProposal {
  return editorialMode === 'event'
    ? proposeEventGrid(pool, lens)
    : proposeCompiledGrid(pool, lens);
}

// ── Rationale ──────────────────────────────────────────────────────

const STANCES: Array<{ test: (context: { vibes: string[]; familyCount: number }) => boolean; stance: string }> = [
  { test: ({ vibes }) => /wedding|bridal|red|婚/i.test(vibes.join(' ')), stance: 'Poetic micro-essay — theme-forward, richer language' },
  { test: ({ vibes }) => /moon|night|dark|ink|月|夜/i.test(vibes.join(' ')), stance: 'Soft cinematic — dreamy, observational, image-led' },
  { test: ({ vibes }) => /smile|off.?duty|casual|street|笑/i.test(vibes.join(' ')), stance: 'Rednote casual — native-feeling, lighter, less formal' },
  { test: ({ familyCount }) => familyCount === 1, stance: 'Character study — one shoot, one emotional read of the actor' },
  { test: ({ familyCount }) => familyCount >= 4, stance: 'Aesthetic archive — a curated visual collection across shoots' },
];

/**
 * Recompute the rationale for the current slots (after a manual swap),
 * preserving the operator's manual-swap record.
 */
export function rebuildRationale(
  slots: BuilderCard[],
  lens: CollectionLens,
  manualSwaps: string[],
  editorialMode: EditorialMode = 'compiled',
  compositionSize: CompositionSize = STANDARD_COMPOSITION_SIZE,
): GridRationale {
  return { ...buildRationale(slots, lens, editorialMode, compositionSize), manualSwaps };
}

function buildRationale(
  slots: BuilderCard[],
  lens: CollectionLens,
  editorialMode: EditorialMode,
  compositionSize: CompositionSize,
): GridRationale {
  const families = new Map<string, BuilderCard[]>();
  for (const card of slots) {
    const group = families.get(card.familyId) || [];
    group.push(card);
    families.set(card.familyId, group);
  }
  const familyList = [...families.values()].sort((a, b) => b.length - a.length);
  const actors = [...new Set(slots.map(card => card.actor))];
  const vibes = [...new Set(slots.map(card => card.vibeEn || card.vibe))];
  const motifs = familyList.map(group => `${group[0].familyLabel} (${group.length})`);

  const lensParts = [
    lens.mode === 'misprints' ? 'Legendary Misprints' : '',
    lens.actor ? `star: ${lens.actor}` : '',
    lens.vibe ? `vibe: ${lens.vibe}` : '',
    lens.familyId ? `visual family: ${familyList.find(g => g[0].familyId === lens.familyId)?.[0].familyLabel || lens.familyId}` : '',
  ].filter(Boolean);
  const lensLabel = lensParts.length ? lensParts.join(' · ') : 'whole saved collection';

  const aestheticRead = `${actors.join(' / ')} across ${vibes.length === 1 ? `one vibe (${vibes[0]})` : `${vibes.length} vibes (${vibes.join(', ')})`}, drawn from ${familyList.length === 1 ? 'a single visual family' : `${familyList.length} visual families`}.`;

  const whyTogether = editorialMode === 'event'
    ? familyList.length
      ? `All ${slots.length} frames stay inside ${familyList[0][0].familyLabel}. Repeated visual language is intentional here: one bounded appearance, examined more closely.`
      : 'This collection does not yet contain a coherent visual family for an Event set.'
    : familyList.length === 1
      ? `The available material comes from one visual family (${familyList[0][0].familyLabel}); Compiled mode needs more saved range before it can make a varied nine-frame argument.`
      : `The grid balances ${familyList.length} families — anchored by ${familyList[0][0].familyLabel} (${familyList[0].length} frames) with contrast from ${familyList.slice(1).map(g => g[0].familyLabel).join(', ')} — so it reads curated, not scraped.`;

  const stance = STANCES.find(({ test }) => test({ vibes, familyCount: familyList.length }))?.stance
    ?? 'Aesthetic archive — a curated visual collection';

  const slotReasons = slots.map((card, index) => {
    const size = families.get(card.familyId)?.length || 1;
    if (editorialMode === 'event') {
      return `${card.familyLabel} · sequence ${index + 1} of ${slots.length}`;
    }
    return size > 1
      ? `${card.familyLabel} set (${size} in grid)`
      : `range beat · ${card.vibeEn || card.vibe}`;
  });

  return {
    ...(editorialMode === 'event' && slots[0]?.familyEvidence !== 'publisher' && slots[0]?.familyEvidence !== 'fallback'
      ? { familyEvidence: slots[0]?.familyEvidence }
      : {}),
    editorialMode,
    compositionSize,
    aestheticRead,
    whyTogether,
    motifs,
    suggestedStance: stance,
    lens: lensLabel,
    slotReasons,
    manualSwaps: [],
  };
}

/** Render the rationale as the creative brief text that travels to CREATE. */
export function rationaleBrief(rationale: GridRationale): string {
  return [
    rationale.editorialMode
      ? `Editorial contract: ${rationale.editorialMode === 'event' ? 'Event — No, look closer.' : 'Compiled — Look at the range.'}`
      : '',
    rationale.familyEvidence
      ? `Family evidence: ${rationale.familyEvidence === 'persisted-event' ? 'preserved approved Event family' : 'shared saved batch provenance'}`
      : '',
    rationale.compositionSize ? `Composition: ${rationale.compositionSize} frames` : '',
    `Lens: ${rationale.lens}`,
    `Aesthetic read: ${rationale.aestheticRead}`,
    `Why these belong together: ${rationale.whyTogether}`,
    `Visual motifs: ${rationale.motifs.join('; ')}`,
    rationale.manualSwaps.length
      ? `Deliberately swapped in by the operator: ${rationale.manualSwaps.join('; ')}`
      : '',
    `Suggested posting stance: ${rationale.suggestedStance}`,
  ].filter(Boolean).join('\n');
}

/**
 * Chinese, display-only version of the creative brief. The persisted
 * generationPrompt continues to use rationaleBrief() so localization never
 * rewrites a saved grid or changes its identity/provenance.
 */
export function displayRationaleBrief(rationale: GridRationale, locale: BuilderDisplayLocale): string {
  if (locale !== 'zh-CN') return rationaleBrief(rationale);
  const original = (value: string) => `英文原文：${value}`;
  return [
    rationale.editorialMode
      ? `编辑约定：${rationale.editorialMode === 'event' ? 'Event（锁定同一场造型，继续细看）' : 'Compiled（看看不同造型之间的变化）'}`
      : '',
    rationale.familyEvidence
      ? `系列依据：${rationale.familyEvidence === 'persisted-event' ? '已保存的获准 Event 系列' : '共享的已保存批次来源'}`
      : '',
    rationale.compositionSize ? `画面数量：${rationale.compositionSize} 张` : '',
    `筛选条件：${original(rationale.lens)}`,
    `视觉观察：${original(rationale.aestheticRead)}`,
    `编排理由：${original(rationale.whyTogether)}`,
    `视觉线索：${rationale.motifs.map(original).join('；')}`,
    rationale.manualSwaps.length
      ? `手动替换：${rationale.manualSwaps.map(original).join('；')}`
      : '',
    `建议发布方向：${original(rationale.suggestedStance)}`,
  ].filter(Boolean).join('\n');
}
/**
 * The public, fan-facing summary of a proposal. The full brief (editorial
 * contract, family evidence, source trail, posting stance) stays operator-only.
 */
export function fanRationaleBrief(
  rationale: GridRationale,
  creatorArranged: boolean,
  locale: BuilderDisplayLocale,
): string {
  const zh = locale === 'zh-CN';
  if (creatorArranged || rationale.manualSwaps.length > 0) {
    return zh ? '九张图片和摆放位置都由你亲自决定。' : 'You picked all nine and where each one goes. This arrangement is all yours.';
  }
  if (rationale.editorialMode === 'event') {
    return zh ? '同一场造型，九个角度。越看越有味道。' : 'One look, nine angles. The closer you look, the better it gets.';
  }
  return zh ? '不同角色、造型与氛围，九张卡看遍全部魅力。' : 'Different roles, looks and moods: nine ways to see the full range.';
}
/** Build an honest brief for a grid whose selection and order came from the creator. */
export function manualGridRationale(slots: BuilderCard[], actor: string): GridRationale {
  const motifs = [...new Set(slots.map(card => card.familyLabel).filter(Boolean))].slice(0, 4);
  const vibes = [...new Set(slots.map(card => card.vibeEn || card.vibe).filter(Boolean))];
  return {
    compositionSize: STANDARD_COMPOSITION_SIZE,
    aestheticRead: `A creator-arranged portrait of ${actor}.`,
    whyTogether: 'All nine images and their exact positions were deliberately chosen by the creator.',
    motifs: motifs.length ? motifs : ['creator-selected saved images'],
    suggestedStance: vibes.length
      ? `Lead with the creator’s arrangement and the ${vibes.join(' + ')} mood.`
      : 'Lead with the creator’s arrangement rather than an automated curation claim.',
    lens: `Build Your Own · Star: ${actor}`,
    slotReasons: slots.map((_, index) => `Creator-selected position ${index + 1}`),
    manualSwaps: ['All nine images and their positions were chosen manually'],
  };
}

// ── GridRecord assembly ────────────────────────────────────────────

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Build a GridRecord from a complete nine-frame composition. The rationale brief is stored
 * in `generationPrompt` so it survives into packets and the CREATE handoff
 * without touching the rendered card.
 */
export function gridRecordFromProposal(
  slots: BuilderCard[],
  rationale: GridRationale,
  now = new Date(),
  presentation?: GridRecord['presentation'],
  sourceProvenance?: GridRecord['sourceProvenance'],
): GridRecord {
  if (slots.length !== STANDARD_COMPOSITION_SIZE) {
    throw new Error(`A composition needs exactly 9 slots (got ${slots.length}).`);
  }
  const date = now.toISOString().slice(0, 10);
  const anchor = slots[0];
  const vibes = [...new Set(slots.map(card => card.vibe))];
  const creatorDirected = rationale.lens.startsWith('Build Your Own');
  const editorialMode = rationale.editorialMode || 'compiled';
  const compositionSize = slots.length as CompositionSize;
  const familyCounts = new Map<string, { count: number; label: string }>();
  for (const card of slots) {
    const family = familyCounts.get(card.familyId) || { count: 0, label: card.familyLabel };
    family.count += 1;
    familyCounts.set(card.familyId, family);
  }
  const primaryFamily = [...familyCounts.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))[0];
  const id = `builder-${date}-${stableHash(`${creatorDirected ? 'manual' : editorialMode}|${compositionSize}|${slots.map(card => card.key).join('|')}`)}`;
  const misprints = slots.flatMap(card => card.legendaryMisprint ? [card.legendaryMisprint] : []);
  const intentionalMisprint = misprints.length > 0;
  return {
    kind: 'grid',
    schemaVersion: 1,
    rendererVersion: 'vibe-atlas-v1',
    id,
    actorId: anchor.actorId,
    actor: anchor.actor,
    actorEn: anchor.actorEn,
    actorAccentColor: anchor.actorAccentColor,
    ...(presentation ? { presentation } : {}),
    vibe: vibes.length === 1 ? anchor.vibe : `${anchor.vibe} +`,
    vibeEn: vibes.length === 1 ? anchor.vibeEn : `${anchor.vibeEn} + ${vibes.length - 1} more`,
    vibeEmoji: anchor.vibeEmoji,
    vibeSubtitle: anchor.vibeSubtitle,
    vibeSubtitleEn: anchor.vibeSubtitleEn,
    searchSpell: rationale.lens,
    generationPrompt: rationaleBrief(rationale),
    edition: {
      provider: creatorDirected
        ? 'collection-grid-builder-manual'
        : `collection-grid-builder-${editorialMode}`,
      misprint: intentionalMisprint,
      legendary: intentionalMisprint,
    },
    ...(sourceProvenance ? { sourceProvenance } : {}),
    capturedDate: date,
    generatedAt: now.toISOString(),
    savedAt: now.toISOString(),
    sourceRoute: '/admin#grid-builder',
    intent: intentionalMisprint ? 'legendary-misprint' : 'standard',
    editorial: {
      mode: editorialMode,
      compositionSize,
      arrangement: creatorDirected || rationale.manualSwaps.length > 0 ? 'creator-arranged' : 'automatic',
      ...(primaryFamily ? {
        primaryFamilyId: primaryFamily[0],
        primaryFamilyLabel: primaryFamily[1].label,
      } : {}),
      ...(rationale.familyEvidence ? { evidenceBasis: rationale.familyEvidence } : {}),
    },
    ...(intentionalMisprint ? {
      misprintMetadata: {
        confirmedByCreator: true,
        intendedIdentities: [...new Set(misprints.map(item => item.intendedIdentity.actor))],
        unexpectedImageIdentities: [...new Set(misprints.map(item => item.unexpectedImageIdentity.label))],
        sourceResultIds: [...new Set(misprints.flatMap(item => item.provenance.resultId ? [item.provenance.resultId] : []))],
      },
    } : {}),
    images: slots.map((card, gridPosition) => ({
      resultId: card.resultId,
      imageUrl: card.imageUrl,
      sourceUrl: card.sourceUrl,
      title: card.title,
      ...(card.publisher ? { publisher: card.publisher } : {}),
      ...(card.batchKey ? { batchKey: card.batchKey } : {}),
      ...(card.familyId ? { familyId: card.familyId } : {}),
      ...(card.familyLabel ? { familyLabel: card.familyLabel } : {}),
      ...(card.familyEvidence ? { familyEvidence: card.familyEvidence } : {}),
      ...(card.archiveSource ? { archiveSource: card.archiveSource } : {}),
      ...(card.legendaryMisprint ? { legendaryMisprint: card.legendaryMisprint } : {}),
      gridPosition,
    })),
  };
}

function hasHan(value: string): boolean {
  return /\p{Script=Han}/u.test(value);
}

const ACTOR_NAME_ZH: Record<string, string> = {
  'liu-yuning': '刘宇宁',
  'liu-xueyi': '刘学义',
  'zhang-linghe': '张凌赫',
  'dylan-wang': '王鹤棣',
};

/** Display-only actor copy. The saved actor values and all lens keys stay untouched. */
export function builderActorDisplayName(
  actor: string,
  actorEn: string,
  locale: BuilderDisplayLocale,
  actorId?: string,
): string {
  if (locale !== 'zh-CN') return actorEn || actor;
  const chinese = hasHan(actor)
    ? actor
    : hasHan(actorEn)
      ? actorEn
      : actorId ? ACTOR_NAME_ZH[actorId] : undefined;
  const original = actorEn || (hasHan(actor) ? '' : actor);
  if (!chinese) return `英文原文：${original || actor || actorId || '未知演员'}`;
  return original && original !== chinese
    ? `${chinese}（英文原文：${original}）`
    : chinese;
}

/** Display-only vibe copy; English remains the stable lens value. */
export function builderVibeDisplayName(
  vibe: string,
  vibeEn: string,
  locale: BuilderDisplayLocale,
): string {
  if (locale !== 'zh-CN') return vibeEn || vibe;
  const chinese = hasHan(vibe) ? vibe : hasHan(vibeEn) ? vibeEn : '';
  const original = vibeEn || (hasHan(vibe) ? '' : vibe);
  if (!chinese) return `英文原文：${original || vibe || '未命名氛围'}`;
  return original && original !== chinese
    ? `${chinese}（英文原文：${original}）`
    : chinese;
}

/** Label source-derived editorial metadata without changing its stored value. */
export function builderSourceLabel(value: string, locale: BuilderDisplayLocale): string {
  if (locale !== 'zh-CN' || !value || hasHan(value)) return value;
  return `英文原文：${value}`;
}
