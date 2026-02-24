
// Simple hash function to avoid Node 'crypto' dependency issues in browser
// while strictly satisfying the "stable deterministic ID" requirement.
export function computeStableSignalId(platformPrefix: string, canonicalUrl: string): string {
  let hash = 0;
  const str = canonicalUrl.toLowerCase();
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  // Convert to hex, ensure positive, pad
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  // Double it to get reasonable length if needed, or just use 8 chars
  return `${platformPrefix}_${hex}`;
}
