// The dice. A small seeded generator whose whole state is one 32-bit number,
// so that it can live in GameState.rng: a loaded game goes on rolling the
// same sequence it would have rolled, and a test can replay a game exactly.
//
// Nothing here keeps anything between calls. Every function takes the state
// and hands back the next one.

/** Turns any seed into a generator state. The same seed always gives the same state. */
export function seedRng(seed: number): number {
  // Seeds are usually small neighbouring numbers (1, 2, 3...). One round of
  // mixing keeps neighbouring seeds from starting near each other.
  let h = (Number.isFinite(seed) ? Math.floor(seed) : 0) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** One step of mulberry32: the next state and a number from 0 up to, but not including, 1. */
export function nextRandom(state: number): { state: number; value: number } {
  const next = ((state >>> 0) + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { state: next, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

/** One die, 1 to 6. */
export function rollDie(state: number): { state: number; die: number } {
  const r = nextRandom(state);
  return { state: r.state, die: 1 + Math.floor(r.value * 6) };
}

/** A whole number from 0 up to, but not including, n. */
export function pickIndex(state: number, n: number): { state: number; index: number } {
  const r = nextRandom(state);
  return { state: r.state, index: Math.min(Math.max(n, 1) - 1, Math.floor(r.value * n)) };
}
