export const ROUND_DURATION_SECONDS = 300 as const;
export const ROUND_DURATION_MS = ROUND_DURATION_SECONDS * 1000;

export const ROUND_DURATION_OPTIONS = [60, 300, 600, 900, 1200, 1500] as const;
export const TOTAL_ROUNDS_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export function normalizeRoomTiming(settings: { timerSeconds?: unknown; totalRounds?: unknown }) {
  const timerSeconds = ROUND_DURATION_OPTIONS.find((value) => value === settings.timerSeconds) ?? ROUND_DURATION_SECONDS;
  const totalRounds = TOTAL_ROUNDS_OPTIONS.find((value) => value === settings.totalRounds) ?? 5;
  return { timerSeconds, totalRounds };
}

export function roundDurationMs(timerSeconds: unknown): number {
  return normalizeRoomTiming({ timerSeconds }).timerSeconds * 1000;
}
