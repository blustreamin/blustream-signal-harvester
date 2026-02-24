
import { Signal, ProviderType } from '../types';
import { logger } from './logger';

export interface TrustScoreResult {
  score: number;
  trusted: boolean;
  reasons: string[];
}

// --- Configuration ---

// Base trust level per provider (Starting point before metrics)
const PROVIDER_BASELINES: Record<string, number> = {
  [ProviderType.REDDIT]:      62, // Gold standard for intel
  [ProviderType.QUORA]:       60,
  [ProviderType.YOUTUBE]:     58,
  [ProviderType.AMAZON]:      57,
  [ProviderType.FLIPKART]:    57,
  [ProviderType.GOOGLE_SERP]: 55,
  [ProviderType.TWITTER]:     52, // Noisier
  [ProviderType.INSTAGRAM]:   50, // Noisier
  'DEFAULT':                  50
};

// Provenance Adjustments
const PROVENANCE_ADJUSTMENTS: Record<string, number> = {
  'Review': 8,
  'Forum': 8,
  'Guide': 8,
  'News': 4,
  'Spam': -25,
  'Unknown': 0
};

/**
 * Checks if a URL looks like a "canonical" or "clean" resource for its platform.
 */
function getCanonicalBonus(platform: ProviderType, url: string): number {
  const u = url.toLowerCase();
  switch (platform) {
    case ProviderType.TWITTER:
      return u.includes('/status/') ? 6 : 0;
    case ProviderType.YOUTUBE:
      return (u.includes('watch?v=') || u.includes('youtu.be')) ? 6 : 0;
    case ProviderType.AMAZON:
      return (u.includes('/dp/') || u.includes('/gp/product/')) ? 6 : 0;
    case ProviderType.FLIPKART:
      return (u.includes('/p/') || u.includes('/itm')) ? 6 : 0;
    case ProviderType.REDDIT:
      return u.includes('/comments/') ? 6 : 0;
    case ProviderType.INSTAGRAM:
      return (u.includes('/p/') || u.includes('/reel/')) ? 6 : 0;
    default:
      return 0;
  }
}

function getTrackingPenalty(url: string): number {
  const u = url.toLowerCase();
  if (u.includes('utm_') || u.includes('click') || u.includes('redirect') || u.includes('affiliate') || u.includes('tag=')) {
    return -8;
  }
  return 0;
}

/**
 * Computes a calibrated Trust Score based on:
 * 1. Provider Baseline (Leniency)
 * 2. Softened Confidence/Strength Curves
 * 3. Provenance & Structural Heuristics
 */
export function computeTrustScore(signal: Signal, enrichmentData?: any): { score: number, reasons: string[] } {
  const reasons: string[] = [];
  const platform = signal.platform;

  // 1. Provider Baseline
  let score = PROVIDER_BASELINES[platform] || PROVIDER_BASELINES['DEFAULT'];
  reasons.push(`Base(${platform || 'DEFAULT'}): ${score}`);

  // 2. Metrics (Handle missing enrichment gracefully)
  const confidence = Math.max(0, Math.min(100, enrichmentData?.confidence || 0));
  const strength = Math.max(0, Math.min(100, enrichmentData?.signalStrength || 0));

  // Softened Curve: clamp((confidence - 40) * 0.8, 0, 40)
  // Conf 40 -> 0 boost
  // Conf 65 -> 20 boost
  // Conf 90 -> 40 boost (max)
  const confBoost = Math.max(0, Math.min(40, (confidence - 40) * 0.8));
  if (confBoost > 0) {
    score += confBoost;
    reasons.push(`ConfBoost(${confidence}): +${confBoost.toFixed(1)}`);
  }

  // Strength Boost: clamp((strength - 40) * 0.5, 0, 20)
  const strengthBoost = Math.max(0, Math.min(20, (strength - 40) * 0.5));
  if (strengthBoost > 0) {
    score += strengthBoost;
    reasons.push(`StrBoost(${strength}): +${strengthBoost.toFixed(1)}`);
  }

  // 3. Provenance Adjustment
  const provRaw = (enrichmentData?.provenance || 'Unknown');
  // Simple partial match for keys
  let provAdj = 0;
  for (const key of Object.keys(PROVENANCE_ADJUSTMENTS)) {
    if (provRaw.includes(key)) {
      provAdj = PROVENANCE_ADJUSTMENTS[key];
      break;
    }
  }
  if (provAdj !== 0) {
    score += provAdj;
    reasons.push(`Prov(${provRaw}): ${provAdj > 0 ? '+' : ''}${provAdj}`);
  }

  // 4. Structural Heuristics
  // Title Bonus
  if (signal.title && signal.title.length > 5 && signal.title !== 'Untitled') {
    score += 3;
    reasons.push('Title: +3');
  }

  // Snippet Bonus
  if (signal.snippet && signal.snippet.length >= 40) {
    score += 3;
    reasons.push('Snippet: +3');
  }

  // Canonical URL Bonus
  const canonBonus = getCanonicalBonus(platform, signal.url);
  if (canonBonus > 0) {
    score += canonBonus;
    reasons.push('CanonicalURL: +6');
  }

  // Tracking Penalty
  const trackPen = getTrackingPenalty(signal.url);
  if (trackPen < 0) {
    score += trackPen;
    reasons.push('Tracking: -8');
  }

  // Final Clamp
  score = Math.max(0, Math.min(100, Math.round(score)));

  return { score, reasons };
}

/**
 * Batch processor effectively runs computeTrustScore on all signals.
 * Logs summary distribution.
 */
export function batchCalibrateTrust(signals: Signal[]): Signal[] {
  const stats = {
    total: signals.length,
    above70: 0,
    below70: 0
  };

  const processed = signals.map(s => {
    const { score, reasons } = computeTrustScore(s, s.enrichment);
    
    if (score >= 70) stats.above70++;
    else stats.below70++;

    return {
      ...s,
      trustScore: score,
      trusted: score >= 70,
      trustReasons: reasons
    };
  });

  logger.log('INFO', `TRUST_CALIBRATION_SUMMARY total=${stats.total} >=70:${stats.above70} <70:${stats.below70}`);

  return processed;
}

// Legacy wrapper
export function calculateTrustScore(signal: Signal, enrichmentData?: any): TrustScoreResult {
  const res = computeTrustScore(signal, enrichmentData);
  return {
    score: res.score,
    trusted: res.score >= 70,
    reasons: res.reasons
  };
}

// Export calculateRawTrust as alias for compat if needed, or remove if unused. 
// Keeping it to satisfy existing imports but pointing to new logic.
export const calculateRawTrust = computeTrustScore;
