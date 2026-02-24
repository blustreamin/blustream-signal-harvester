
import { Signal, WriteMode, RunCheckpoint } from '../types';
import { logger, PersistenceResult } from './logger';
import { firestore, isFirebaseReady } from './firebase';
import { doc, setDoc, getDoc, collection, query, where, getDocs, limit, orderBy } from 'firebase/firestore';
import { TEST_CASES } from '../config/testCases';

const RUNS_COLLECTION = '_runs';

/**
 * Recursively removes undefined values from an object to ensure Firestore compatibility.
 */
export function stripUndefinedDeep(obj: any): any {
  if (obj === undefined) return undefined;
  if (obj === null || typeof obj !== 'object') return obj;

  if (Array.isArray(obj)) {
    return obj.map(stripUndefinedDeep).filter(v => v !== undefined);
  }

  const result: any = {};
  for (const key of Object.keys(obj)) {
    const val = stripUndefinedDeep(obj[key]);
    if (val !== undefined) {
      result[key] = val;
    }
  }
  return result;
}

export async function persistSignals(
  signals: Signal[],
  writeMode: WriteMode,
  context: { testCase: string; category: string; runId?: string }
): Promise<PersistenceResult> {
  const persistedAt = new Date().toISOString();
  
  const baseResult: PersistenceResult = {
    ok: false,
    collection: '',
    attempted: signals.length,
    succeeded: 0,
    failed: 0,
    persistedAt,
    testCase: context.testCase,
    category: context.category
  };

  // 1. Local Mode Check
  if (writeMode === WriteMode.LOCAL_ONLY) {
    logger.log('PLANNER', 'PERSISTENCE_SKIPPED_LOCAL_ONLY');
    return { ...baseResult, collection: 'LOCAL_MEMORY', ok: true };
  }

  // 2. Initialization Check
  if (!isFirebaseReady) {
    logger.log('ERROR', 'Persistence skipped: Firebase not initialized');
    return { ...baseResult, error: 'Firebase not initialized', failed: signals.length };
  }

  // 3. Collection Resolution
  let collectionName = '';
  if (writeMode === WriteMode.FIRESTORE_STAGING) {
    if (context.testCase === TEST_CASES.CONSOLIDATED_RUN_STAGING_V2) {
      collectionName = 'signal_harvester_v2_staging';
    } else {
      collectionName = 'signal_harvester_staging'; 
    }
  } else if (writeMode === WriteMode.FIRESTORE) {
    collectionName = 'signal_harvester_v2';
  } else {
    logger.log('PLANNER', `PERSISTENCE_SKIPPED (Unknown WriteMode: ${writeMode})`);
    return { ...baseResult, error: `Unknown WriteMode: ${writeMode}` };
  }

  baseResult.collection = collectionName;
  logger.log('PLANNER', `PERSISTENCE_STARTED collection=${collectionName} count=${signals.length} dedupe=ENABLED`);

  try {
    // 4. Batch Read for Deduplication
    // NOTE: This assumes signals length is manageable (e.g. 30).
    const existingDocsMap = new Map<string, any>();
    
    // Parallel reads
    const readPromises = signals.map(s => getDoc(doc(firestore, collectionName, s.id)));
    const snapshots = await Promise.all(readPromises);
    
    snapshots.forEach(snap => {
      if (snap.exists()) {
        existingDocsMap.set(snap.id, snap.data());
      }
    });

    // 5. Prepare Writes
    const writePromises = signals.map(signal => {
      const docRef = doc(firestore, collectionName, signal.id);
      const existing = existingDocsMap.get(signal.id);

      const { enrichmentStatus, enrichedAt, ...restSignal } = signal;

      // History fields
      const firstSeenAt = existing?.firstSeenAt || persistedAt;
      const seenCount = (existing?.seenCount || 0) + 1;

      const payload = {
        ...restSignal,
        firstSeenAt,
        lastSeenAt: persistedAt,
        seenCount,
        lastRunId: context.runId, // Track latest run
        _meta: {
          persistedAt,
          testCase: context.testCase,
          writeMode: writeMode,
          enrichmentStatus: enrichmentStatus || 'SKIPPED',
          enrichedAt: enrichedAt,
          runId: context.runId
        }
      };
      
      const cleanPayload = stripUndefinedDeep(payload);
      return setDoc(docRef, cleanPayload);
    });

    const results = await Promise.allSettled(writePromises);
    
    let succeeded = 0;
    let failed = 0;

    results.forEach(res => {
      if (res.status === 'fulfilled') succeeded++;
      else failed++;
    });

    const ok = failed === 0;

    logger.log('PLANNER', `PERSISTENCE_RESULT ok=${ok} collection=${collectionName} attempted=${signals.length} succeeded=${succeeded} failed=${failed} persistedAt=${persistedAt} error=${failed > 0 ? 'Partial failure' : undefined}`);
    
    return {
      ...baseResult,
      succeeded,
      failed,
      ok
    };

  } catch (e: any) {
    const msg = e.message || String(e);
    logger.log('PLANNER', `PERSISTENCE_ERROR msg=${msg}`);
    return {
      ...baseResult,
      failed: signals.length,
      error: msg
    };
  }
}

// --- Checkpoint Utils ---

export async function saveRunCheckpoint(checkpoint: RunCheckpoint): Promise<void> {
  if (!isFirebaseReady) return;
  try {
    const docRef = doc(firestore, RUNS_COLLECTION, checkpoint.id);
    await setDoc(docRef, stripUndefinedDeep(checkpoint));
  } catch (e: any) {
    logger.log('ERROR', `Failed to save run checkpoint: ${e.message}`);
  }
}

export async function getActiveRun(mode: 'STAGING' | 'PROD'): Promise<RunCheckpoint | null> {
  if (!isFirebaseReady) return null;
  try {
    const q = query(
      collection(firestore, RUNS_COLLECTION),
      where('mode', '==', mode),
      where('status', '==', 'RUNNING'),
      orderBy('startedAt', 'desc'),
      limit(1)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs[0].data() as RunCheckpoint;
    }
    return null;
  } catch (e) {
    console.warn("Failed to get active run", e);
    return null;
  }
}
