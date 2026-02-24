
import { computeTrustScore } from '../services/trustScorer';
import { Signal, ProviderType } from '../types';

export function runTrustTests() {
  console.log('--- Running Trust Scorer Tests (Recalibrated) ---');
  let passed = 0;
  let failed = 0;

  const assert = (condition: boolean, msg: string) => {
    if (condition) {
      console.log(`✅ PASS: ${msg}`);
      passed++;
    } else {
      console.error(`❌ FAIL: ${msg}`);
      failed++;
    }
  };

  const mockSig = (p: ProviderType, url: string = 'http://example.com') => ({
    id: 'test',
    platform: p,
    title: 'Valid Title Here',
    snippet: 'This is a long enough snippet to get the structure bonus points.',
    url
  } as Signal);

  // 1. Reddit Mid-Confidence (Should pass >= 70)
  // Base(62) + ConfBoost(60->16) + Struct(Title+3, Snip+3, Canon+6) = ~90
  const res1 = computeTrustScore(
    mockSig(ProviderType.REDDIT, 'https://reddit.com/r/shaving/comments/123/review'),
    { confidence: 60, signalStrength: 50, provenance: 'Forum' }
  );
  assert(res1.score >= 70, `Reddit w/ Conf 60 should be Trusted (got ${res1.score})`);

  // 2. Twitter Canonical vs Junk
  // Base(52) + ConfBoost(65->20) + Struct(Title+3, Snip+3) = 78.
  // Canonical (+6) vs Tracking (-8).
  const res2 = computeTrustScore(
    mockSig(ProviderType.TWITTER, 'https://x.com/user/status/123456'),
    { confidence: 65, provenance: 'Review' }
  );
  assert(res2.score >= 70, `Twitter Canonical w/ Conf 65 should be Trusted (got ${res2.score})`);

  const res3 = computeTrustScore(
    mockSig(ProviderType.TWITTER, 'https://x.com/user/status/123?utm_source=spam'),
    { confidence: 65, provenance: 'Review' }
  );
  // Expect slightly lower due to penalty, but might still pass if confidence is high enough.
  // Base(52) + Conf(20) + Prov(8) + Struct(6) + Canon(6) - Track(8) = 84.
  // Let's test a lower confidence case to see penalty impact.
  const res3Low = computeTrustScore(
    mockSig(ProviderType.TWITTER, 'https://x.com/user?utm_source=spam'),
    { confidence: 40, provenance: 'Unknown' } // ConfBoost 0
  );
  // Base(52) + Prov(0) + Struct(6) + Canon(0) - Track(8) = 50.
  assert(res3Low.score < 60, `Twitter Junk w/ Low Conf should be Low (got ${res3Low.score})`);

  // 3. Spam Provenance (Should fail)
  const res4 = computeTrustScore(
    mockSig(ProviderType.GOOGLE_SERP),
    { confidence: 80, provenance: 'Spam' }
  );
  // Base(55) + Conf(32) - Prov(25) + Struct(6) = 68.
  assert(res4.score < 70, `High Conf but SPAM provenance should drop below 70 (got ${res4.score})`);

  // 4. No Enrichment (Fallback)
  // Base(62 Reddit) + Struct(6) + Canon(6) = 74.
  const res5 = computeTrustScore(
    mockSig(ProviderType.REDDIT, 'https://reddit.com/r/sub/comments/123')
  );
  assert(res5.score >= 70, `Reddit high-quality URL without enrichment should passed (got ${res5.score})`);

  console.log(`\nTrust Tests Completed. Passed: ${passed}, Failed: ${failed}`);
}
