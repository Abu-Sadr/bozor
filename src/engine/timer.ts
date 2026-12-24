export function isRoundTimerExpired(deadlineMs: number | null, nowMs = Date.now()): boolean {
  return deadlineMs !== null && nowMs >= deadlineMs;
}
