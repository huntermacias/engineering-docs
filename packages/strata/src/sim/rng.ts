/**
 * Deterministic pseudo-random numbers. xoshiro128** seeded through splitmix32.
 * Not cryptographically secure; chosen for speed, quality and reproducibility
 * across JavaScript engines (only 32-bit integer arithmetic is used).
 */
export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Independent generator derived from this seed and a stream name. */
  fork(stream: string): Rng;
  readonly seed: number;
}

function splitmix32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t = t ^ (t >>> 15);
    t = Math.imul(t, 0x735a2d97);
    return (t ^ (t >>> 15)) >>> 0;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function createRng(seed: number | string): Rng {
  const numeric = typeof seed === "string" ? hashString(seed) : seed >>> 0;
  const sm = splitmix32(numeric);
  let a = sm(), b = sm(), c = sm(), d = sm();
  if ((a | b | c | d) === 0) a = 1;
  const next = () => {
    const result = Math.imul(rotl(Math.imul(b, 5), 7), 9) >>> 0;
    const t = b << 9;
    c ^= a;
    d ^= b;
    b ^= c;
    a ^= d;
    c ^= t;
    d = rotl(d, 11);
    return result / 4294967296;
  };
  return {
    seed: numeric,
    next,
    fork: (stream) => createRng((numeric ^ hashString(stream)) >>> 0),
  };
}

function rotl(x: number, k: number) {
  return (x << k) | (x >>> (32 - k));
}
