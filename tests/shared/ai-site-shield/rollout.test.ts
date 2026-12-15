import {
  DEFAULT_ROLLBACK_THRESHOLD,
  installBucket,
  rolloutStage,
  shouldRollback,
} from '../../../src/shared/ai-site-shield/rollout';

describe('ai site rollout', () => {
  test('buckets installs deterministically within 0-99', () => {
    expect(installBucket('install-a')).toBe(installBucket('install-a'));
    for (const id of ['a', 'install-b', 'x'.repeat(64), '']) {
      const bucket = installBucket(id);
      expect(bucket).toBeGreaterThanOrEqual(0);
      expect(bucket).toBeLessThan(100);
    }
  });

  test('maps buckets to stages', () => {
    expect(rolloutStage(0)).toBe('canary');
    expect(rolloutStage(1)).toBe('partial');
    expect(rolloutStage(9)).toBe('partial');
    expect(rolloutStage(10)).toBe('full');
    expect(rolloutStage(99)).toBe('full');
  });

  test('rolls back only above the threshold', () => {
    expect(shouldRollback({ failures: 0, total: 0 })).toBe(false);
    expect(shouldRollback({ failures: 1, total: 100 })).toBe(false);
    expect(shouldRollback({ failures: 2, total: 100 })).toBe(false);
    expect(shouldRollback({ failures: 3, total: 100 })).toBe(true);
    expect(shouldRollback({ failures: 1, total: 10 }, 0.05)).toBe(true);
    expect(DEFAULT_ROLLBACK_THRESHOLD).toBe(0.02);
  });
});
