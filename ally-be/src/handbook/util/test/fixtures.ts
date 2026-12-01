import { normalise } from '../vector.util';

/**
 * Synthetic, deterministic embeddings for tests: `topics` well-separated directions, each note a
 * small deterministic wobble around its topic. No real text anywhere.
 */
export function syntheticVectors(
  n: number,
  topics: number,
  dim = 64,
): Float32Array[] {
  let seed = 12345;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648 - 0.5;
  };
  const centres = Array.from({ length: topics }, () => {
    const v = new Float32Array(dim);
    for (let i = 0; i < dim; i++) v[i] = rand();
    return normalise(v);
  });
  return Array.from({ length: n }, (_, i) => {
    const c = centres[i % topics];
    const v = new Float32Array(dim);
    for (let k = 0; k < dim; k++) v[k] = c[k] + rand() * 0.3;
    return normalise(v);
  });
}
