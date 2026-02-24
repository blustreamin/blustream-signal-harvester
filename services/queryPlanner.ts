
import { HarvestOptions, Signal, ProviderType } from '../types';
import { resolveCategoryContext, normalizeAnchorTerms } from './categoryContext';
import { postGoogleOrganicLiveAdvanced } from './providers/dataforseoClient';
import { logger } from './logger';

interface QueryPlanStep {
  query: string;
  depth: number;
  type: 'CORE' | 'CLUSTER' | 'FALLBACK';
}

const TARGET_SIGNALS = 30;
const MAX_QUERIES = 4;
const DEFAULT_DEPTH = 20;
const FALLBACK_DEPTH = 30;
const FALLBACK_THRESHOLD = 15;

export function buildQueryPlan(categoryId: string, provider: ProviderType): QueryPlanStep[] {
  const ctx = resolveCategoryContext(categoryId);
  // Fetch enough terms for ~3 clusters of 4
  const allTerms = normalizeAnchorTerms(ctx.anchors, 15);
  const label = ctx.categoryLabel;
  const steps: QueryPlanStep[] = [];

  // 1. Core Query
  steps.push({
    query: buildProviderQuery(provider, label),
    depth: DEFAULT_DEPTH,
    type: 'CORE'
  });

  // 2. Cluster Queries
  const chunkSize = 4;
  for (let i = 0; i < allTerms.length; i += chunkSize) {
    if (steps.length >= MAX_QUERIES) break;
    const chunk = allTerms.slice(i, i + chunkSize);
    if (chunk.length === 0) continue;

    steps.push({
      query: buildProviderQuery(provider, label, chunk),
      depth: DEFAULT_DEPTH,
      type: 'CLUSTER'
    });
  }

  return steps;
}

function buildProviderQuery(provider: ProviderType, label: string, anchors?: string[]): string {
  const anchorPart = anchors && anchors.length > 0 ? ` (${anchors.join(' OR ')})` : '';
  
  switch (provider) {
    case ProviderType.GOOGLE_SERP:
      return `${label} reviews${anchorPart}`;
    case ProviderType.REDDIT:
      return `site:reddit.com "${label}" review${anchorPart}`;
    case ProviderType.QUORA:
      return `site:quora.com "${label}"${anchorPart}`;
    case ProviderType.INSTAGRAM:
      return `site:instagram.com "${label}"${anchorPart}`;
    case ProviderType.AMAZON:
      return `site:amazon.in "${label}"${anchorPart}`;
    case ProviderType.FLIPKART:
      return `site:flipkart.com "${label}"${anchorPart}`;
    case ProviderType.TWITTER:
       return `site:twitter.com inurl:/status/ ("${label}") (review OR "worth it" OR "works" OR "recommend")${anchorPart} -inurl:/i/ -inurl:/intent/ -inurl:/hashtag/`;
    case ProviderType.YOUTUBE:
       return `site:youtube.com (inurl:watch OR youtu.be) ("${label}") (review OR "worth it" OR recommend OR "not working" OR "doesn't" OR "works")${anchorPart}`;
    default:
      return `${label} ${anchorPart}`;
  }
}

/**
 * Shared execution loop for all SERP-based providers.
 * Handles: Loop, Dedupe, Target Cap, Logging, DataForSEO Calls.
 */
export async function executeSerpHarvest(
  options: HarvestOptions,
  provider: ProviderType,
  itemToSignal: (item: any, query: string) => Signal | null
): Promise<Signal[]> {
  const plan = buildQueryPlan(options.category, provider);
  const uniqueSignals = new Map<string, Signal>(); // Keyed by URL for strict dedupe
  const seenIds = new Set<string>(); // Keep track of IDs separately if needed
  
  // Track yield per step to identify best performer for potential fallback
  const stepYields: { index: number; query: string; yield: number; originalDepth: number }[] = [];

  logger.log('PROVIDER', `QUERY_PLAN provider=${provider} queries=${plan.length} target=${TARGET_SIGNALS}`);

  // 1. EXECUTE MAIN PLAN
  for (let i = 0; i < plan.length; i++) {
    if (uniqueSignals.size >= TARGET_SIGNALS) break;

    const step = plan[i];
    const initialCount = uniqueSignals.size;

    logger.log('PROVIDER', `DATAFORSEO_PLAN queryIndex=${i + 1}/${plan.length} depth=${step.depth} collected=${uniqueSignals.size} uniqueSoFar=${uniqueSignals.size}`);

    try {
      // DataForSEO Call
      const data = await postGoogleOrganicLiveAdvanced(options, step.query, 2356, 'en', step.depth);
      const items = data.tasks?.[0]?.result?.[0]?.items || [];

      for (const item of items) {
        if (uniqueSignals.size >= TARGET_SIGNALS) break;

        const signal = itemToSignal(item, step.query);
        if (signal && signal.url) {
          // Canonical Dedupe
          if (!uniqueSignals.has(signal.url)) {
            uniqueSignals.set(signal.url, signal);
            seenIds.add(signal.id);
          }
        }
      }
    } catch (e: any) {
      logger.log('WARN', `Plan step failed: ${e.message}`);
    }

    // Record yield
    stepYields.push({
      index: i,
      query: step.query,
      yield: uniqueSignals.size - initialCount,
      originalDepth: step.depth
    });
  }

  // 2. FALLBACK LOGIC
  // If yield is low (< 15) and we haven't hit target (30), re-run best query deeper
  const needsFallback = uniqueSignals.size < FALLBACK_THRESHOLD && uniqueSignals.size < TARGET_SIGNALS && stepYields.length > 0;
  
  logger.log('PROVIDER', `FALLBACK_CHECK unique=${uniqueSignals.size} threshold=${FALLBACK_THRESHOLD} willRun=${needsFallback}`);

  if (needsFallback) {
    // Find best performing step
    // Tie-breaker logic: (current.yield > prev.yield) ? current : prev
    // This ensures we keep the EARLIEST index if yields are equal.
    const bestStep = stepYields.reduce((prev, current) => (current.yield > prev.yield) ? current : prev);
    
    logger.log('PROVIDER', `FALLBACK_RUN queryIndex=${bestStep.index} depth=${FALLBACK_DEPTH} baseDepth=${bestStep.originalDepth} reason="low_yield"`);

    try {
      const initialFallbackCount = uniqueSignals.size;
      const data = await postGoogleOrganicLiveAdvanced(options, bestStep.query, 2356, 'en', FALLBACK_DEPTH);
      const items = data.tasks?.[0]?.result?.[0]?.items || [];

      for (const item of items) {
        if (uniqueSignals.size >= TARGET_SIGNALS) break;

        const signal = itemToSignal(item, bestStep.query);
        if (signal && signal.url) {
          if (!uniqueSignals.has(signal.url)) {
            uniqueSignals.set(signal.url, signal);
            seenIds.add(signal.id);
          }
        }
      }
      
      const added = uniqueSignals.size - initialFallbackCount;
      logger.log('PROVIDER', `FALLBACK_DONE added=${added} uniqueNow=${uniqueSignals.size}`);
    } catch (e: any) {
      logger.log('WARN', `Fallback step failed: ${e.message}`);
    }
  }

  const finalSignals = Array.from(uniqueSignals.values());
  logger.log('PROVIDER', `COMPLETED_SUCCESS [${provider}] count=${finalSignals.length}`);
  return finalSignals;
}
