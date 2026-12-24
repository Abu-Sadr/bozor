import { describe, expect, it } from 'vitest';
import { ROUND_DURATION_MS, ROUND_DURATION_SECONDS } from '../constants';
import { isRoundTimerExpired } from '../timer';

describe('round timer', () => {
  it('uses a five-minute round duration', () => {
    expect(ROUND_DURATION_SECONDS).toBe(300);
    expect(ROUND_DURATION_MS).toBe(300_000);
  });

  it('does not allow round resolution before the deadline', () => {
    expect(isRoundTimerExpired(10_000, 9_999)).toBe(false);
    expect(isRoundTimerExpired(10_000, 10_000)).toBe(true);
    expect(isRoundTimerExpired(null, 10_000)).toBe(false);
  });
});
