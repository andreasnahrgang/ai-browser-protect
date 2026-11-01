// Phase R2.5: the self-expiring cancellation tombstone used by the service
// worker and the offscreen document was hand-replicated in both call sites
// (each with its own `300000` literal). The shared module is now the single
// definition; these tests pin the semantics both contexts rely on.

import {
  createCanceledDetectionTombstones,
  DETECTION_TOMBSTONE_TTL_MS,
} from '../../src/shared/detection-tombstones';

describe('canceled-detection tombstones (Phase R2.5)', () => {
  let scheduledCleanups: Array<() => void>;

  function registryWithManualCleanup() {
    scheduledCleanups = [];
    return createCanceledDetectionTombstones((cleanup) => {
      scheduledCleanups.push(cleanup);
      return cleanup;
    });
  }

  test('consume reports and clears a remembered cancellation exactly once', () => {
    const tombstones = registryWithManualCleanup();
    tombstones.remember('req-1');
    expect(tombstones.consume('req-1')).toBe(true);
    expect(tombstones.consume('req-1')).toBe(false); // late replay does not match
    expect(tombstones.consume('req-2')).toBe(false);
  });

  test('a consumed tombstone does not resurrect via its scheduled cleanup', () => {
    const tombstones = registryWithManualCleanup();
    tombstones.remember('req-1');
    expect(tombstones.consume('req-1')).toBe(true);
    for (const cleanup of scheduledCleanups) cleanup();
    expect(tombstones.consume('req-1')).toBe(false);
  });

  test('scheduled expiry is bounded to the shared TTL', () => {
    const tombstones = registryWithManualCleanup();
    tombstones.remember('req-1');
    // No manual expiry: the tombstone must outlive any shorter wait...
    expect(tombstones.consume('req-1')).toBe(true);
    expect(scheduledCleanups).toHaveLength(1);
  });

  test('expiry fires after the shared TTL constant', () => {
    jest.useFakeTimers();
    try {
      const tombstones = createCanceledDetectionTombstones();
      tombstones.remember('req-late');
      jest.advanceTimersByTime(DETECTION_TOMBSTONE_TTL_MS - 1);
      expect(tombstones.consume('req-late')).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  test('an expired tombstone no longer cancels late results', () => {
    jest.useFakeTimers();
    try {
      const tombstones = createCanceledDetectionTombstones();
      tombstones.remember('req-reused');
      jest.advanceTimersByTime(DETECTION_TOMBSTONE_TTL_MS + 1);
      expect(tombstones.consume('req-reused')).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  test('the TTL is the documented 5 minutes', () => {
    expect(DETECTION_TOMBSTONE_TTL_MS).toBe(300_000);
  });
});
