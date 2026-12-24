export interface AttemptLimits {
  /** Time allowed for the whole chain. Must end before the route's maxDuration, or the refund never runs. */
  totalMs: number;
  /** Time allowed for a single attempt. */
  perAttemptMs: number;
  /** An attempt with less time than this left is not worth starting. */
  minAttemptMs: number;
}

/**
 * Tries each candidate in order and returns the first result, never running past `totalMs`.
 * `run` gets the milliseconds it may use; it must stop by then.
 */
export async function runAttempts<Candidate, Result>(
  candidates: Candidate[],
  run: (candidate: Candidate, timeoutMs: number) => Promise<Result>,
  limits: AttemptLimits,
  onFailure: (candidate: Candidate, error: unknown, elapsedMs: number) => void = () => {},
  now: () => number = Date.now
): Promise<Result> {
  const deadline = now() + limits.totalMs;
  let lastError: unknown = new Error("No AI provider is configured.");

  for (const candidate of candidates) {
    const startedAt = now();
    const remaining = deadline - startedAt;
    if (remaining < limits.minAttemptMs) break;
    try {
      return await run(candidate, Math.min(limits.perAttemptMs, remaining));
    } catch (error) {
      lastError = error;
      onFailure(candidate, error, now() - startedAt);
    }
  }
  throw lastError;
}
