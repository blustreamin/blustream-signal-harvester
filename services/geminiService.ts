
import { GoogleGenAI } from "@google/genai";
import { Signal, EnrichmentStatus, ProviderType } from "../types";
import { logger } from "./logger";

// --- CONFIGURATION ---
const MODEL_NAME = 'gemini-3-flash-preview';

// Env Controls (Safe Defaults)
const TARGET_RPM = Number(process.env.GEMINI_TARGET_RPM) || 30;
const CONCURRENCY_LIMIT = Number(process.env.GEMINI_CONCURRENCY) || 2;
const BATCH_SIZE = Math.max(5, Math.min(20, Number(process.env.GEMINI_BATCH_SIZE) || 10));
const MAX_PER_PROVIDER = Number(process.env.GEMINI_MAX_PER_PROVIDER) || 30;
const MAX_TOTAL_ENRICH = Number(process.env.GEMINI_MAX_TOTAL) || 250;
const BREAKER_THRESHOLD = Number(process.env.GEMINI_BREAKER_THRESHOLD) || 20;

const MIN_INTERVAL_MS = Math.ceil(60000 / TARGET_RPM);

// --- TYPES ---
interface BatchState {
  nextAllowedAt: number;
  consecutive429s: number;
  currentRpm: number;
  consecutiveSuccess: number;
}

export interface GeminiEnrichmentResult {
  confidence: number;
  provenance: string;
  signalStrength: number;
}

export interface BatchEnrichmentResult {
  data?: GeminiEnrichmentResult;
  status: EnrichmentStatus;
}

// --- HELPER: Truncation ---
function truncate(str: string, max: number): string {
  if (!str) return '';
  // Normalize whitespace: replace newlines/tabs with space, collapse multiple spaces
  const clean = str.replace(/[\r\n\t]+/g, ' ').replace(/\s\s+/g, ' ').trim();
  return clean.length > max ? clean.substring(0, max) + '...' : clean;
}

// --- HELPER: Pre-scoring ---
function calculatePreScore(s: Signal): number {
  let score = 0;
  
  // 1. Source Weights
  switch (s.platform) {
    case ProviderType.AMAZON:
    case ProviderType.FLIPKART:
      score += 25; break;
    case ProviderType.REDDIT:
    case ProviderType.QUORA:
      score += 18; break;
    case ProviderType.GOOGLE_SERP:
      score += 12; break;
    case ProviderType.YOUTUBE:
      score += 10; break;
    case ProviderType.TWITTER:
    case ProviderType.INSTAGRAM:
      score += 6; break;
    default:
      score += 5;
  }

  const text = (s.title + ' ' + s.snippet).toLowerCase();
  const url = s.url.toLowerCase();

  // 2. Intent Bonus
  const highIntent = ['review', 'best', 'vs', 'comparison', 'worth it', 'rating', 'problem', 'fix', 'how to', 'routine'];
  if (highIntent.some(w => text.includes(w))) score += 15;
  
  const medIntent = ['recommend', 'works', 'doesn\'t', 'not working', 'guide', 'tips'];
  if (medIntent.some(w => text.includes(w))) score += 8;

  // 3. URL Bonus
  const urlBonus = ['/review', '/reviews', '/forum', '/thread', '/p/', '/dp/', 'watch?v=', '/status/'];
  if (urlBonus.some(u => url.includes(u))) score += 12;

  // 4. Penalties
  const urlBad = ['/tag/', '/hashtag/', '/intent/', '/i/', 'utm_'];
  if (urlBad.some(u => url.includes(u))) score -= 10;

  if (s.title === 'Untitled' && !s.snippet && url.split('/').length < 4) {
    score -= 15; // Generic home page
  }

  return score;
}

// --- HELPER: Pre-filtering ---
export function selectSignalsForEnrichment(signals: Signal[]): Set<string> {
  // Group by provider
  const byProvider = new Map<string, { sig: Signal, score: number }[]>();
  
  for (const s of signals) {
    const p = s.platform || 'UNKNOWN';
    if (!byProvider.has(p)) byProvider.set(p, []);
    byProvider.get(p)!.push({ sig: s, score: calculatePreScore(s) });
  }

  let candidates: { sig: Signal, score: number }[] = [];

  // Per-provider Cap
  for (const [_, list] of byProvider) {
    list.sort((a, b) => b.score - a.score);
    candidates.push(...list.slice(0, MAX_PER_PROVIDER));
  }

  // Global Cap
  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length > MAX_TOTAL_ENRICH) {
    candidates = candidates.slice(0, MAX_TOTAL_ENRICH);
  }

  return new Set(candidates.map(c => c.sig.id));
}

// --- PARSING ---
export function safeJsonArrayParse(text: string): any[] {
  // 1. Strip fences
  let clean = text.replace(/```json/g, '').replace(/```/g, '').trim();
  
  // 2. Extract Array [ ... ]
  const start = clean.indexOf('[');
  const end = clean.lastIndexOf(']');
  
  if (start !== -1 && end !== -1 && end > start) {
    clean = clean.substring(start, end + 1);
    try {
      const parsed = JSON.parse(clean);
      if (Array.isArray(parsed)) return parsed;
    } catch (e) { /* fallthrough */ }
  }

  // 3. Fallback: Extract Object { ... } and wrap? (Rare for batch)
  // Usually batch prompt failure results in malformed text, return empty to trigger retry or partial fail.
  throw new Error('JSON_ARRAY_PARSE_FAILED');
}

// --- THROTTLING ---
async function waitForToken(state: BatchState) {
  const now = Date.now();
  // Calculate interval based on currentRpm
  const intervalMs = Math.ceil(60000 / Math.max(1, state.currentRpm));
  const waitTime = Math.max(0, state.nextAllowedAt - now);
  
  state.nextAllowedAt = Math.max(now, state.nextAllowedAt) + intervalMs;
  
  if (waitTime > 0) {
    await new Promise(resolve => setTimeout(resolve, waitTime));
  }
}

// --- BATCH WORKER ---
async function enrichBatchWithRetry(
  ai: GoogleGenAI,
  chunk: Signal[],
  category: string,
  state: BatchState
): Promise<Map<string, BatchEnrichmentResult>> {
  const chunkResults = new Map<string, BatchEnrichmentResult>();
  let attempt = 0;
  const MAX_RETRIES = Number(process.env.GEMINI_MAX_RETRIES) || 3;

  while (attempt <= MAX_RETRIES) {
    await waitForToken(state);

    if (state.consecutive429s >= BREAKER_THRESHOLD) {
      chunk.forEach(s => chunkResults.set(s.id, { status: 'ABORTED_QUOTA' }));
      return chunkResults;
    }

    try {
      // Tiny Prompt Construction
      const lines = chunk.map((s, i) => 
        `${i+1}. id=${s.id} | src=${s.source} | title=${truncate(s.title, 140)} | snip=${truncate(s.snippet, 240)} | url=${truncate(s.url, 300)}`
      ).join('\n');

      const prompt = `You are scoring signals for relevance.
Category: "${category}"
Return JSON array ONLY. Each item must include: id, confidence (0-100), provenance (Review|Forum|Guide|News|Spam|Unknown), signalStrength (0-100).
Signals:
${lines}`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });

      if (response.text) {
        try {
          const items = safeJsonArrayParse(response.text);
          
          // Map back to results
          items.forEach((item: any) => {
             if (item && item.id) {
               chunkResults.set(item.id, {
                 status: 'OK',
                 data: {
                   confidence: Number(item.confidence) || 0,
                   provenance: String(item.provenance || 'Unknown'),
                   signalStrength: Number(item.signalStrength) || 0
                 }
               });
             }
          });

          // Handle missing items
          chunk.forEach(s => {
            if (!chunkResults.has(s.id)) {
               chunkResults.set(s.id, { status: 'FAILED' }); // Partial failure or hallucinated ID
            }
          });

          // Success: Adaptive Speedup
          state.consecutive429s = 0;
          state.consecutiveSuccess++;
          if (state.consecutiveSuccess >= 5) {
            state.currentRpm = Math.min(TARGET_RPM, state.currentRpm * 1.1);
            state.consecutiveSuccess = 0;
          }

          logger.log('INFO', `GEMINI_BATCH_PARTIAL returned=${items.length} expected=${chunk.length}`);
          return chunkResults;

        } catch (parseErr: any) {
          logger.log('WARN', `GEMINI_PARSE_FAIL chunkSize=${chunk.length} attempt=${attempt} len=${response.text.length} msg="${parseErr.message}"`);
          if (attempt === MAX_RETRIES) throw parseErr;
        }
      } else {
        throw new Error('EMPTY_RESPONSE');
      }

    } catch (e: any) {
      attempt++;
      const is429 = e.status === 429 || (e.message && e.message.includes('429'));

      if (is429) {
        state.consecutive429s++;
        state.consecutiveSuccess = 0;
        // Slow down: reduce by 25%, floor at 5 RPM
        state.currentRpm = Math.max(5, state.currentRpm * 0.75);
        state.nextAllowedAt = Date.now() + 2000; // Hard wait

        logger.log('WARN', `GEMINI_RATE_LIMIT rpm=${state.currentRpm.toFixed(1)}`);
      } else {
        logger.log('WARN', `GEMINI_ERROR chunkSize=${chunk.length} attempt=${attempt} status=${e.status} msg="${e.message}"`);
      }

      if (attempt > MAX_RETRIES) {
        chunk.forEach(s => chunkResults.set(s.id, { status: is429 ? 'ABORTED_QUOTA' : 'FAILED' }));
        return chunkResults;
      }
    }
  }
  return chunkResults;
}

// --- ORCHESTRATOR ---
export async function batchEnrichSignals(
  signals: Signal[], 
  category: string,
  apiKey: string
): Promise<Map<string, BatchEnrichmentResult>> {
  const results = new Map<string, BatchEnrichmentResult>();
  
  if (!apiKey) {
    logger.log('WARN', 'GEMINI_SKIPPED no_api_key');
    // Mark all as skipped
    signals.forEach(s => results.set(s.id, { status: 'SKIPPED' }));
    return results;
  }

  const ai = new GoogleGenAI({ apiKey });
  
  // 1. Pre-filter
  const selectedIds = selectSignalsForEnrichment(signals);
  const toEnrich: Signal[] = [];
  
  signals.forEach(s => {
    if (selectedIds.has(s.id)) {
      toEnrich.push(s);
    } else {
      results.set(s.id, { status: 'SKIPPED' });
    }
  });

  logger.log('INFO', `GEMINI_ENRICH_START total=${signals.length} selected=${toEnrich.length} batchSize=${BATCH_SIZE} targetRpm=${TARGET_RPM}`);

  // 2. Batching State
  const state: BatchState = {
    nextAllowedAt: Date.now(),
    consecutive429s: 0,
    currentRpm: TARGET_RPM,
    consecutiveSuccess: 0
  };

  // 3. Process Chunks
  let finishedChunks = 0;
  const chunks: Signal[][] = [];
  for (let i = 0; i < toEnrich.length; i += BATCH_SIZE) {
    chunks.push(toEnrich.slice(i, i + BATCH_SIZE));
  }

  // Worker for concurrency
  const processChunk = async (chunk: Signal[]) => {
    if (state.consecutive429s >= BREAKER_THRESHOLD) {
      chunk.forEach(s => results.set(s.id, { status: 'ABORTED_QUOTA' }));
      return;
    }
    const chunkRes = await enrichBatchWithRetry(ai, chunk, category, state);
    chunkRes.forEach((v, k) => results.set(k, v));
    finishedChunks++;
  };

  // Simple concurrency queue
  const queue = [...chunks];
  const workers = Array(CONCURRENCY_LIMIT).fill(null).map(async () => {
    while(queue.length) {
      const chunk = queue.shift();
      if(chunk) await processChunk(chunk);
    }
  });

  await Promise.all(workers);

  // 4. Summary
  let ok = 0, failed = 0, aborted = 0, skipped = signals.length - toEnrich.length;
  results.forEach(r => {
    if (r.status === 'OK') ok++;
    else if (r.status === 'FAILED') failed++;
    else if (r.status === 'ABORTED_QUOTA') aborted++;
  });

  logger.log('INFO', `GEMINI_ENRICH_DONE ok=${ok} failed=${failed} aborted=${aborted} skipped=${skipped}`);
  
  return results;
}

// Export safeJsonParse for compat if needed, but we use array version mostly now
export function safeJsonParse(text: string): any {
  try { return JSON.parse(text); } catch(e) { return {}; }
}
