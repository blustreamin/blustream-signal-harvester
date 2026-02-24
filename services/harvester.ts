
import { Signal, HarvestOptions, ProviderType, WriteMode, RunCheckpoint, ALL_CATEGORIES } from '../types';
import { resolveProviders, resolveWriteMode } from './runConfiguration';
import { logger } from './logger';
import { getDataForSeoCreds, getGeminiApiKey } from './credentials';
import { CATEGORY_ID_SET, CORE_CATEGORIES } from '../config/mensCareCategories';
import { GoogleSerpProvider } from './providers/googleSerp';
import { RedditSerpProvider } from './providers/redditSerp';
import { QuoraSerpProvider } from './providers/quoraSerp';
import { InstagramSerpProvider } from './providers/instagramSerp';
import { AmazonInSerpProvider } from './providers/amazonInSerp';
import { FlipkartSerpProvider } from './providers/flipkartSerp';
import { TwitterSerpProvider } from './providers/twitterSerp';
import { YoutubeSerpProvider } from './providers/youtubeSerp';
import { batchEnrichSignals, BatchEnrichmentResult } from './geminiService';
import { batchCalibrateTrust, calculateTrustScore } from './trustScorer';
import { testFirestoreConnection } from './firebase';
import { persistSignals, saveRunCheckpoint, getActiveRun } from './persistence';
import { TEST_CASES } from '../config/testCases';

export async function executeHarvest(options: HarvestOptions & { runId?: string }): Promise<Signal[]> {
  logger.clear();
  logger.log('PLANNER', `Starting Harvest Run`, options);

  // Category Validation
  const isValidCategory = CATEGORY_ID_SET.has(options.category);
  if (!isValidCategory) {
    logger.log('WARN', `Category ID "${options.category}" is not in the baseline Mens Care Intel list.`);
  }

  const writeMode = resolveWriteMode(options.testCase);
  const providerTypes = resolveProviders(options.testCase);
  
  if (providerTypes.length === 0) {
    logger.log('WARN', `No providers resolved for test case: ${options.testCase}`);
    return [];
  }

  // --- PERSISTENCE CONNECTION CHECK ---
  if (writeMode !== WriteMode.LOCAL_ONLY) {
    const probe = await testFirestoreConnection();
    if (probe.ok) {
      logger.log('PLANNER', 'FIRESTORE_CONNECTED');
    } else {
      logger.log('PLANNER', `FIRESTORE_CONNECTION_FAILED msg=${probe.message}`);
    }
  }
  // ------------------------------------

  const creds = getDataForSeoCreds(options);
  const geminiApiKey = getGeminiApiKey(options);
  const hasDfseoCreds = !!creds;

  logger.log('PLANNER', `Resolved WriteMode: ${writeMode}`);
  logger.log('PLANNER', `Resolved Providers: ${providerTypes.join(', ')}`);

  let allSignals: Signal[] = [];

  for (const type of providerTypes) {
    try {
      if (!hasDfseoCreds) {
        logger.log('PROVIDER', `SKIPPED [${type}] reason="Missing DataForSEO credentials"`);
        continue;
      }

      let provider;
      switch (type) {
        case ProviderType.GOOGLE_SERP: provider = new GoogleSerpProvider(); break;
        case ProviderType.REDDIT: provider = new RedditSerpProvider(); break;
        case ProviderType.QUORA: provider = new QuoraSerpProvider(); break;
        case ProviderType.INSTAGRAM: provider = new InstagramSerpProvider(); break;
        case ProviderType.AMAZON: provider = new AmazonInSerpProvider(); break;
        case ProviderType.FLIPKART: provider = new FlipkartSerpProvider(); break;
        case ProviderType.TWITTER: provider = new TwitterSerpProvider(); break;
        case ProviderType.YOUTUBE: provider = new YoutubeSerpProvider(); break;
        default: continue;
      }

      if (provider) {
        logger.log('PROVIDER', `STARTED [${type}]`);
        const signals = await provider.harvest(options);
        if (signals.length > 0) {
          allSignals = [...allSignals, ...signals];
        }
      }
    } catch (err: any) {
      logger.log('ERROR', `COMPLETED_ERROR [${type}] msg="${err.message || 'Unknown error'}"`);
    }
  }

  // --- ENRICHMENT & TRUST SCORING ---
  if (allSignals.length > 0) {
    if (geminiApiKey) {
      logger.log('INFO', `Enriching ${allSignals.length} signals via Gemini (Batch Mode)...`);
      
      let enrichmentResults = new Map<string, BatchEnrichmentResult>();
      
      try {
        enrichmentResults = await batchEnrichSignals(allSignals, options.category, geminiApiKey);
      } catch (err: any) {
        logger.log('ERROR', `GEMINI_ENRICH_FATAL msg=${err.message} - continuing without enrichment`);
        // We continue with empty map, so all signals become FAILED/SKIPPED safely
      }
      
      let enrichedCount = 0;
      let failedCount = 0;
      let abortedCount = 0;

      // 1. Attach Enrichment Data (Raw)
      allSignals = allSignals.map(signal => {
        const result = enrichmentResults.get(signal.id);
        const enrichmentStatus = result?.status || 'FAILED';
        const enrichmentData = result?.data;
        const enrichedAt = new Date().toISOString();

        if (enrichmentStatus === 'OK' && enrichmentData) {
          enrichedCount++;
          return {
            ...signal,
            enrichment: enrichmentData,
            confidence: enrichmentData.confidence,
            provenance: enrichmentData.provenance,
            enrichmentStatus: 'OK',
            enrichedAt,
            trustScore: 0,
            trusted: false,
            trustReasons: []
          };
        } else if (enrichmentStatus === 'SKIPPED') {
           return { ...signal, enrichmentStatus: 'SKIPPED', enrichedAt, trustScore: 0, trusted: false, trustReasons: ['Low Signal Score'] };
        } else if (enrichmentStatus === 'ABORTED_QUOTA') {
          abortedCount++;
          return { ...signal, enrichmentStatus: 'ABORTED_QUOTA', enrichedAt, trustScore: 0, trusted: false, trustReasons: ['Enrichment Aborted'] };
        } else {
          failedCount++;
          return { ...signal, enrichmentStatus: 'FAILED', enrichedAt, trustScore: 0, trusted: false, trustReasons: ['Enrichment Failed'] };
        }
      });

      // 2. Batch Calibrate Trust Scores
      logger.log('INFO', `Calibrating Trust Scores for ${allSignals.length} signals...`);
      allSignals = batchCalibrateTrust(allSignals);
      
      const trustedCount = allSignals.filter(s => s.trusted).length;
      logger.log('INFO', `Enrichment Summary: OK=${enrichedCount} FAILED=${failedCount} ABORTED=${abortedCount} TRUSTED=${trustedCount}`);

    } else {
       logger.log('WARN', `Skipping Enrichment (No API Key).`);
       // Fallback for no-key scenario (raw calculation only)
       allSignals = allSignals.map(signal => {
         const trust = calculateTrustScore(signal, undefined);
         return { ...signal, trustScore: trust.score, trusted: false, trustReasons: [...trust.reasons, 'No Gemini API Key'], enrichmentStatus: 'SKIPPED' };
       });
    }
  }

  // --- PERSISTENCE WRITE ---
  const persistenceResult = await persistSignals(allSignals, writeMode, {
    testCase: options.testCase,
    category: options.category,
    runId: options.runId
  });
  
  logger.setRunResult(persistenceResult);
  logger.log('PLANNER', `PERSISTENCE_RESULT ok=${persistenceResult.ok} collection=${persistenceResult.collection} attempted=${persistenceResult.attempted} succeeded=${persistenceResult.succeeded} failed=${persistenceResult.failed} persistedAt=${persistenceResult.persistedAt} error=${persistenceResult.error || 'none'}`);

  logger.log('PLANNER', `Harvest Run Complete. Total Signals: ${allSignals.length}`);
  return allSignals;
}

// --- CONSOLIDATED RUN ORCHESTRATOR ---

export async function executeHarvestConsolidated(
  options: HarvestOptions & { mode: 'STAGING' | 'PROD' }
): Promise<void> {
  const runId = `run_${options.mode}_${Date.now()}`;
  const totalCategories = CORE_CATEGORIES.length;
  const categories = CORE_CATEGORIES.map(c => c.id);
  
  // Check for existing run to resume
  const existingRun = await getActiveRun(options.mode);
  let doneCategories = new Set<string>();
  let currentRunId = runId;

  if (existingRun) {
    logger.log('INFO', `RESUMING run ${existingRun.id}. Done: ${existingRun.progress.doneCategories.length}/${totalCategories}`);
    currentRunId = existingRun.id;
    doneCategories = new Set(existingRun.progress.doneCategories);
  } else {
    // Start new run
    await saveRunCheckpoint({
      id: runId,
      mode: options.mode,
      status: 'RUNNING',
      testCase: options.testCase,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      progress: { totalCategories, doneCategories: [] },
      counts: { attempted: 0, persisted: 0, enrichedOk: 0, trusted: 0 }
    });
  }

  let totalSignals = 0;
  let totalTrusted = 0;
  
  for (let i = 0; i < categories.length; i++) {
    const catId = categories[i];
    if (doneCategories.has(catId)) {
      logger.log('INFO', `Skipping category ${catId} (Already Done)`);
      continue;
    }

    logger.log('INFO', `STARTING CATEGORY ${i + 1}/${totalCategories}: ${catId}`);
    
    // Update checkpoint: running category
    await saveRunCheckpoint({
      id: currentRunId,
      mode: options.mode,
      status: 'RUNNING',
      testCase: options.testCase,
      startedAt: existingRun?.startedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      progress: { 
        totalCategories, 
        doneCategories: Array.from(doneCategories),
        currentCategory: catId 
      },
      counts: { attempted: totalSignals, persisted: 0, enrichedOk: 0, trusted: totalTrusted } // Approximate, ideally read from DB
    });

    try {
      // Execute Single Category
      // Note: We use the consolidated options but overwrite category
      const signals = await executeHarvest({
        ...options,
        category: catId,
        runId: currentRunId
      });

      totalSignals += signals.length;
      totalTrusted += signals.filter(s => s.trusted).length;
      
      doneCategories.add(catId);
      logger.log('INFO', `CATEGORY_DONE id=${catId} signals=${signals.length}`);

    } catch (e: any) {
       logger.log('ERROR', `CATEGORY_FAILED id=${catId} msg=${e.message}`);
       // We continue to next category? "One category failing MUST NOT stop others"
       // But we don't mark it done.
    }
  }

  // Finalize
  await saveRunCheckpoint({
    id: currentRunId,
    mode: options.mode,
    status: 'COMPLETED',
    testCase: options.testCase,
    startedAt: existingRun?.startedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    progress: { 
      totalCategories, 
      doneCategories: Array.from(doneCategories) 
    },
    counts: { attempted: totalSignals, persisted: totalSignals, enrichedOk: 0, trusted: totalTrusted }
  });

  logger.log('INFO', `CONSOLIDATED_DONE categories=${doneCategories.size}/${totalCategories} totalSignals=${totalSignals}`);
}
