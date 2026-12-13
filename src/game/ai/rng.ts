export interface Rng {
  next(): number;
  int(min: number, maxExclusive: number): number;
  pick<T>(items: readonly T[]): T | undefined;
  chance(p: number): boolean;
}

/**
 * Mulberry32 deterministic PRNG for reproducible AI simulations and unit tests.
 */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    int(min: number, maxExclusive: number): number {
      if (maxExclusive <= min) return min;
      return min + Math.floor(next() * (maxExclusive - min));
    },
    pick<T>(items: readonly T[]): T | undefined {
      if (items.length === 0) return undefined;
      return items[Math.floor(next() * items.length)];
    },
    chance(p: number): boolean {
      if (p <= 0) return false;
      if (p >= 1) return true;
      return next() < p;
    },
  };
}

export function createDefaultRng(): Rng {
  const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  return createSeededRng(seed);
}
