/**
 * Deterministic Mulberry32 PRNG. Same seed always produces same sequence.
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deriveSeed(baseSeed: number, ...salts: number[]): number {
  let hash = baseSeed >>> 0;
  for (const salt of salts) {
    hash ^= Math.imul(salt | 0, 0x9e3779b1);
    hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  }
  return hash >>> 0;
}