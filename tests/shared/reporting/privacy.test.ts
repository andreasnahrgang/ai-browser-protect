import {
  clampUnit,
  composeEpsilon,
  laplaceSample,
  roundToBucket,
  suppressBelowThreshold,
} from '../../../src/shared/reporting/privacy';

const fixed = (value: number) => () => value;

describe('reporting privacy primitives', () => {
  test('clamps uniform samples into the open unit interval', () => {
    expect(clampUnit(-1)).toBeGreaterThan(0);
    expect(clampUnit(2)).toBeLessThan(1);
    expect(clampUnit(Number.NaN)).toBe(0.5);
  });

  test('draws no Laplace noise at zero scale or at the neutral sample', () => {
    expect(laplaceSample(0, fixed(0.9))).toBe(0);
    expect(laplaceSample(2, fixed(0.5))).toBe(0);
  });

  test('draws deterministic Laplace noise from one uniform sample', () => {
    expect(laplaceSample(1, fixed(0.75))).toBeCloseTo(Math.LN2, 10);
    expect(laplaceSample(1, fixed(0.25))).toBeCloseTo(-Math.LN2, 10);
  });

  test('rounds to the nearest bucket and rejects invalid sizes', () => {
    expect(roundToBucket(13, 5)).toBe(15);
    expect(roundToBucket(12, 5)).toBe(10);
    expect(roundToBucket(0.42, 0.05)).toBeCloseTo(0.4);
    expect(() => roundToBucket(1, 0)).toThrow('bucketSize must be positive.');
  });

  test('suppresses cells below the threshold', () => {
    expect(suppressBelowThreshold(19, 20)).toBeNull();
    expect(suppressBelowThreshold(20, 20)).toBe(20);
  });

  test('composes the privacy budget by summation', () => {
    expect(composeEpsilon([0.1, 0.2, 0.3])).toBeCloseTo(0.6);
    expect(composeEpsilon([])).toBe(0);
  });
});
