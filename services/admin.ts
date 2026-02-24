
import { collection, getDocs, writeBatch, doc, getDoc } from 'firebase/firestore';
import { firestore } from './firebase';
import { logger } from './logger';
import { WriteMode } from '../types';

const PROD_V2_COLLECTION = 'signal_harvester_v2';
const STAGING_V2_COLLECTION = 'signal_harvester_v2_staging';

export interface ProdFlushState {
  used: boolean;
  status: 'READY' | 'RUNNING' | 'DONE' | 'FAILED';
  deleted: number;
}

export async function flushStagingV2Collection() {
  const collectionName = STAGING_V2_COLLECTION;
  logger.log('WARN', `FLUSH_STAGING_START target=${collectionName}`);
  
  try {
    const q = collection(firestore, collectionName);
    const snapshot = await getDocs(q);
    
    if (snapshot.empty) {
        logger.log('INFO', 'FLUSH_STAGING_SKIPPED empty');
        return;
    }

    const chunks = [];
    let currentBatch = writeBatch(firestore);
    let count = 0;
    let batchCount = 0;

    for (const d of snapshot.docs) {
      currentBatch.delete(d.ref);
      count++;
      batchCount++;
      if (batchCount >= 490) { 
        chunks.push(currentBatch.commit());
        currentBatch = writeBatch(firestore);
        batchCount = 0;
      }
    }
    
    if (batchCount > 0) {
      chunks.push(currentBatch.commit());
    }

    await Promise.all(chunks);
    logger.log('INFO', `FLUSH_STAGING_COMPLETE deleted=${count}`);
  } catch (e: any) {
    logger.log('ERROR', `FLUSH_STAGING_ERROR msg=${e.message}`);
  }
}

export async function getProdFlushState(): Promise<ProdFlushState> {
  // Logic disabled - simplified UI does not use status
  return { used: false, status: 'READY', deleted: 0 };
}

export async function flushProdV2Once(): Promise<{ ok: boolean; status: string; message?: string }> {
  logger.log('WARN', `FORCE_DELETE_INITIATED target=${PROD_V2_COLLECTION}`);
  
  try {
    const q = collection(firestore, PROD_V2_COLLECTION);
    const snapshot = await getDocs(q);
    
    if (snapshot.empty) {
        logger.log('WARN', 'FORCE_DELETE_EMPTY');
        return { ok: true, status: 'DONE', message: 'Collection empty' };
    }

    const batch = writeBatch(firestore);
    snapshot.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
      
    logger.log('WARN', `FORCE_DELETE_COMPLETE count=${snapshot.size}`);
    return { ok: true, status: 'DONE' };

  } catch (e: any) {
      logger.log('ERROR', `FORCE_DELETE_ERROR msg=${e.message}`);
      return { ok: false, status: 'FAILED', message: e.message };
  }
}
