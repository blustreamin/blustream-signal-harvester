
import { WriteMode, ProviderType } from '../types';
import { TEST_CASES } from '../config/testCases';
import { FEATURE_FLAGS } from '../constants';

/**
 * Resolves the WriteMode deterministically based on the test case string.
 * RULES:
 * - if testCase is "NONE" or empty => LOCAL_ONLY
 * - if testCase endsWith "_PROOF_LIVE" => LOCAL_ONLY
 * - if testCase contains "_FIRESTORE_STAGING" or "RUN_STAGING_V2" => FIRESTORE_STAGING
 * - if testCase contains "_PERSISTENCE_" or "_FIRESTORE_PROD" or "RUN_PROD_V2" => FIRESTORE
 * - unknown => WARN (handled by caller logging) + LOCAL_ONLY
 */
export function resolveWriteMode(testCase: string): WriteMode {
  if (!testCase || testCase === 'NONE') {
    return WriteMode.LOCAL_ONLY;
  }

  if (testCase.endsWith('_PROOF_LIVE')) {
    return WriteMode.LOCAL_ONLY;
  }

  if (testCase.includes('_FIRESTORE_STAGING') || testCase === TEST_CASES.CONSOLIDATED_RUN_STAGING_V2) {
    return WriteMode.FIRESTORE_STAGING;
  }

  if (testCase.includes('_PERSISTENCE_') || testCase.includes('_FIRESTORE_PROD') || testCase === TEST_CASES.CONSOLIDATED_RUN_PROD_V2) {
    return WriteMode.FIRESTORE;
  }

  // Default fallback for unknown patterns
  return WriteMode.LOCAL_ONLY;
}

/**
 * Resolves the list of Providers to run for a given Test Case.
 * Strict lookup table.
 */
export function resolveProviders(testCase: string): ProviderType[] {
  const providers: ProviderType[] = [];

  // Helper to safely add provider if feature flag enabled
  const addIfEnabled = (flag: boolean, provider: ProviderType) => {
    if (flag) providers.push(provider);
  };

  switch (testCase) {
    // GOOGLE SERP
    case TEST_CASES.REAL_DATAFORSEO_GOOGLE_SERP_PROOF_LIVE:
    case TEST_CASES.REAL_DATAFORSEO_GOOGLE_SERP_FIRESTORE_STAGING_LIVE:
    case TEST_CASES.REAL_GOOGLE_SERP_PERSISTENCE_LIVE:
      providers.push(ProviderType.GOOGLE_SERP);
      break;

    // REDDIT
    case TEST_CASES.REAL_DATAFORSEO_REDDIT_PROOF_LIVE:
    case TEST_CASES.REAL_DATAFORSEO_REDDIT_FIRESTORE_STAGING_LIVE:
    case TEST_CASES.REAL_REDDIT_PERSISTENCE_LIVE:
      addIfEnabled(FEATURE_FLAGS.ENABLE_REDDIT_HARVEST, ProviderType.REDDIT);
      break;

    // QUORA
    case TEST_CASES.REAL_DATAFORSEO_QUORA_PROOF_LIVE:
    case TEST_CASES.REAL_DATAFORSEO_QUORA_FIRESTORE_STAGING_LIVE:
    case TEST_CASES.REAL_QUORA_PERSISTENCE_LIVE:
      addIfEnabled(FEATURE_FLAGS.ENABLE_QUORA_HARVEST, ProviderType.QUORA);
      break;

    // INSTAGRAM
    case TEST_CASES.REAL_DATAFORSEO_INSTAGRAM_SERP_PROOF_LIVE:
    case TEST_CASES.REAL_DATAFORSEO_INSTAGRAM_SERP_FIRESTORE_STAGING_LIVE:
    case TEST_CASES.REAL_INSTAGRAM_PERSISTENCE_LIVE:
      addIfEnabled(FEATURE_FLAGS.ENABLE_INSTAGRAM_HARVEST, ProviderType.INSTAGRAM);
      break;

    // AMAZON
    case TEST_CASES.REAL_DATAFORSEO_AMAZON_IN_PROOF_LIVE:
    case TEST_CASES.REAL_DATAFORSEO_AMAZON_IN_FIRESTORE_STAGING_LIVE:
    case TEST_CASES.REAL_AMAZON_PERSISTENCE_LIVE:
      addIfEnabled(FEATURE_FLAGS.ENABLE_AMAZON_HARVEST, ProviderType.AMAZON);
      break;

    // FLIPKART
    case TEST_CASES.REAL_DATAFORSEO_FLIPKART_SERP_PROOF_LIVE:
    case TEST_CASES.REAL_DATAFORSEO_FLIPKART_SERP_FIRESTORE_STAGING_LIVE:
    case TEST_CASES.REAL_FLIPKART_PERSISTENCE_LIVE:
      addIfEnabled(FEATURE_FLAGS.ENABLE_FLIPKART_HARVEST, ProviderType.FLIPKART);
      break;

    // TWITTER
    case TEST_CASES.REAL_DATAFORSEO_TWITTER_SERP_PROOF_LIVE:
    case TEST_CASES.REAL_DATAFORSEO_TWITTER_SERP_FIRESTORE_STAGING_LIVE:
    case TEST_CASES.REAL_TWITTER_PERSISTENCE_LIVE:
      addIfEnabled(FEATURE_FLAGS.ENABLE_TWITTER_HARVEST, ProviderType.TWITTER);
      break;

    // YOUTUBE
    case TEST_CASES.REAL_DATAFORSEO_YOUTUBE_SERP_PROOF_LIVE:
    case TEST_CASES.REAL_DATAFORSEO_YOUTUBE_SERP_FIRESTORE_STAGING_LIVE:
    case TEST_CASES.REAL_YOUTUBE_PERSISTENCE_LIVE:
      providers.push(ProviderType.YOUTUBE);
      break;

    // RUN ALL (Legacy)
    case TEST_CASES.REAL_DATAFORSEO_ALL_PROOF_LIVE:
    case TEST_CASES.REAL_DATAFORSEO_ALL_FIRESTORE_STAGING_LIVE:
    case TEST_CASES.REAL_DATAFORSEO_ALL_PERSISTENCE_LIVE:
      providers.push(ProviderType.GOOGLE_SERP);
      addIfEnabled(FEATURE_FLAGS.ENABLE_REDDIT_HARVEST, ProviderType.REDDIT);
      addIfEnabled(FEATURE_FLAGS.ENABLE_QUORA_HARVEST, ProviderType.QUORA);
      addIfEnabled(FEATURE_FLAGS.ENABLE_INSTAGRAM_HARVEST, ProviderType.INSTAGRAM);
      addIfEnabled(FEATURE_FLAGS.ENABLE_AMAZON_HARVEST, ProviderType.AMAZON);
      addIfEnabled(FEATURE_FLAGS.ENABLE_FLIPKART_HARVEST, ProviderType.FLIPKART);
      addIfEnabled(FEATURE_FLAGS.ENABLE_TWITTER_HARVEST, ProviderType.TWITTER);
      providers.push(ProviderType.YOUTUBE);
      break;

    // RUN ALL (Explicit Category-Wise Modes & Consolidated)
    case TEST_CASES.CATEGORY_ALL_PLATFORMS_FIRESTORE_STAGING:
    case TEST_CASES.CATEGORY_ALL_PLATFORMS_FIRESTORE_PROD:
    case TEST_CASES.CONSOLIDATED_RUN_STAGING_V2:
    case TEST_CASES.CONSOLIDATED_RUN_PROD_V2:
      providers.push(ProviderType.GOOGLE_SERP);
      providers.push(ProviderType.REDDIT);
      providers.push(ProviderType.QUORA);
      providers.push(ProviderType.INSTAGRAM);
      providers.push(ProviderType.AMAZON);
      providers.push(ProviderType.FLIPKART);
      providers.push(ProviderType.TWITTER);
      providers.push(ProviderType.YOUTUBE);
      break;

    default:
      // Unknown test case returns empty array
      break;
  }

  return providers;
}
