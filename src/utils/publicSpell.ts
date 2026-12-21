/**
 * The "spell" is the real search a vibe was translated into (e.g.
 * "宋威龙 随拍 温柔"). Some records carry internal markers in that slot instead:
 * publication manifests, batch UUIDs, or Grid Builder lens names. Those are
 * operator bookkeeping, not spells, and never shown to fans.
 */
const INTERNAL_SPELL_MARKERS = new Set([
  'verified-publication-manifest',
  'whole saved collection',
  'legendary misprints',
  'daily-grid',
]);

const UUID_PREFIX = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;

export function isInternalSpellMarker(value: string | null | undefined): boolean {
  const spell = (value || '').trim();
  if (!spell) return true;
  if (INTERNAL_SPELL_MARKERS.has(spell.toLowerCase())) return true;
  return UUID_PREFIX.test(spell);
}

/** The spell a fan may see, or null when the stored value is only a marker. */
export function publicSearchSpell(value: string | null | undefined): string | null {
  return isInternalSpellMarker(value) ? null : (value || '').trim();
}

/**
 * The spell that actually summoned a board: the most frequent per-result
 * batch key, falling back to the batch query when that is a real spell.
 */
export function spellFromResults(
  results: ReadonlyArray<{ batchKey?: string | null }>,
  fallbackQuery?: string | null,
): string {
  const counts = new Map<string, number>();
  for (const result of results) {
    const key = publicSearchSpell(result.batchKey);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  let best = '';
  let bestCount = 0;
  for (const [key, count] of counts) {
    if (count > bestCount) { best = key; bestCount = count; }
  }
  return best || publicSearchSpell(fallbackQuery) || '';
}
