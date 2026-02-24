
import { Signal, ProviderType } from '../types';
import { computeStableSignalId } from './signalId';

interface NormalizationDefaults {
  categoryId: string;
  categoryName: string;
  queryUsed: string;
  keywordsUsed?: string[];
  source?: string;
  platform?: ProviderType;
}

export function determineSignalType(platform: ProviderType): 'Content' | 'Conversation' | 'Transaction' {
  switch (platform) {
    case ProviderType.GOOGLE_SERP:
    case ProviderType.INSTAGRAM:
    case ProviderType.YOUTUBE:
    case ProviderType.UNKNOWN:
      return 'Content';
    case ProviderType.REDDIT:
    case ProviderType.QUORA:
    case ProviderType.TWITTER:
      return 'Conversation';
    case ProviderType.AMAZON:
    case ProviderType.FLIPKART:
      return 'Transaction';
    default:
      return 'Content';
  }
}

/**
 * Ensures a Signal is always fully populated with valid metadata.
 * Uses deterministic ID generation.
 */
export function normalizeSignal(input: Partial<Signal>, defaults: NormalizationDefaults): Signal {
  const now = new Date().toISOString();
  
  // 5. Ensure Source and Platform (needed for ID)
  const source = input.source || defaults.source || 'UNKNOWN_SOURCE';
  const platform = input.platform || defaults.platform || ProviderType.UNKNOWN;
  
  // 2. Ensure URL exists (critical)
  const url = input.url || '';

  // 1. Ensure ID exists (Deterministic)
  let id = input.id;
  if (!id || id.trim() === '') {
    // If URL is present, hash it. If not, hash metadata.
    const key = url ? url : `${defaults.categoryName}_${input.title}`;
    const prefix = platform === ProviderType.UNKNOWN ? 'sig' : platform.toLowerCase().split('_')[0];
    id = computeStableSignalId(prefix, key);
  }

  // 3. Ensure Title is never blank
  let title = input.title;
  if (!title || title.trim() === '') {
    try {
      if (url) {
        const urlObj = new URL(url);
        title = urlObj.pathname.split('/').filter(p => p).pop() || urlObj.hostname;
      } else {
        title = 'Untitled Signal';
      }
    } catch (e) {
      title = 'Untitled Signal';
    }
  }

  // 4. Ensure Snippet exists
  const snippet = input.snippet || '';

  // 6. Ensure Timestamps and Metadata
  const collectedAt = input.collectedAt || now;
  const queryUsed = input.queryUsed || defaults.queryUsed;
  const keywordsUsed = input.keywordsUsed || defaults.keywordsUsed || [];
  
  const categoryId = input.categoryId || defaults.categoryId;
  const categoryName = input.categoryName || defaults.categoryName;
  const category = categoryName;

  const signalType = determineSignalType(platform);

  return {
    id,
    url,
    title: title || 'Untitled',
    snippet,
    source,
    platform,
    collectedAt,
    queryUsed,
    keywordsUsed,
    category,
    categoryId,
    categoryName,
    provenance: input.provenance,
    confidence: input.confidence,
    group: input.group,
    signalType,
  };
}
