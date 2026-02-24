
import { getCategoryBaseline, COMMON_ANCHORS } from '../config/mensCareCategories';

export function resolveCategoryContext(categoryId: string) {
  const baseline = getCategoryBaseline(categoryId);

  if (!baseline) {
    return {
      categoryId: 'unknown',
      categoryLabel: 'Unknown Category',
      defaultKeywords: [],
      anchors: COMMON_ANCHORS,
      subCategories: [] as string[]
    };
  }

  return {
    categoryId: baseline.id,
    categoryLabel: baseline.category,
    defaultKeywords: baseline.defaultKeywords || [],
    anchors: baseline.anchors,
    subCategories: baseline.subCategories || []
  };
}

/**
 * Normalizes anchor strings into search-safe terms.
 * Rules:
 * - Split on / & ( ) ,
 * - Trim whitespace
 * - Drop terms < 3 chars
 * - Deduplicate
 * - Max 4 terms (default)
 * - Safety truncate to 2 if total length excessive (only for default limit)
 */
export function normalizeAnchorTerms(rawAnchors: string[], limit = 4): string[] {
  const terms = new Set<string>();
  
  for (const raw of rawAnchors) {
    const parts = raw.split(/[\/&(),]+/);
    for (const part of parts) {
      const clean = part.trim().toLowerCase();
      if (clean.length >= 3) {
        terms.add(clean);
      }
    }
  }

  const result = Array.from(terms);
  
  // Rule: Max N terms
  let limited = result.slice(0, limit);

  // Rule: Truncate to 2 if length excessive (heuristic: > 80 chars joined)
  // Only apply this safety brake for the default "single query" case
  if (limit <= 4 && limited.join(' OR ').length > 80) {
    limited = limited.slice(0, 2);
  }

  return limited;
}
