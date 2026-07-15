const CAP_MS = 1_800_000;

export function nextDelayMs(consecutiveFailures: number, baseMs: number, retryAfterMs?: number): number {
  const exponential = baseMs * 2 ** (consecutiveFailures - 1);
  const delay = Math.max(retryAfterMs ?? 0, exponential);
  return Math.min(delay, CAP_MS);
}
