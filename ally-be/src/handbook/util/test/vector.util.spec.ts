import { dot, fromBuffer, normalise, toBuffer } from '../vector.util';

describe('vector util', () => {
  it('normalises to unit length', () => {
    const v = normalise(Float32Array.from([3, 4]));
    expect(Math.hypot(v[0], v[1])).toBeCloseTo(1, 6);
  });

  it('leaves a zero vector alone', () => {
    expect(Array.from(normalise(new Float32Array(3)))).toEqual([0, 0, 0]);
  });

  it('round-trips through a buffer, even from an unaligned slice', () => {
    const v = normalise(Float32Array.from([0.1, -0.7, 0.3, 0.9]));
    const padded = Buffer.concat([Buffer.from([1, 2, 3]), toBuffer(v)]);
    const sliced = padded.subarray(3);
    expect(Array.from(fromBuffer(sliced))).toEqual(Array.from(v));
  });

  it('dot product of identical unit vectors is 1, of orthogonal ones 0', () => {
    const a = normalise(Float32Array.from([1, 0]));
    const b = normalise(Float32Array.from([0, 1]));
    expect(dot(a, a)).toBeCloseTo(1, 6);
    expect(dot(a, b)).toBeCloseTo(0, 6);
  });
});
