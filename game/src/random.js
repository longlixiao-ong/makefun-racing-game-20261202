// A tiny seeded random generator (mulberry32). Every cosmetic scatter in the
// game — grass patches, trees, crowd dots — comes from one seed, so the same
// seed always paints the same circuit, and screenshots are reproducible.

/** Make a generator that returns a float in [0, 1) from the given seed. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick an integer in [min, max] from a generator. */
export function randomInt(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** Pick a float in [min, max) from a generator. */
export function randomRange(random, min, max) {
  return min + random() * (max - min);
}
