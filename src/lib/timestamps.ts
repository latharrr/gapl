/** Firestore hands dates back as Timestamps, older documents hold ISO strings. Both end up here. */

function hasToDate(value: unknown): value is { toDate: () => Date } {
  return typeof value === "object" && value !== null && typeof (value as { toDate?: unknown }).toDate === "function";
}

export function toDate(value: unknown): Date | null {
  if (hasToDate(value)) return value.toDate();
  if (!(value instanceof Date) && typeof value !== "string" && typeof value !== "number") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toIso(value: unknown): string | null {
  return toDate(value)?.toISOString() ?? null;
}

/**
 * Copies a document with every Timestamp turned into an ISO string. NextResponse.json
 * would otherwise send `{_seconds, _nanoseconds}`, which the browser shows as "Invalid Date".
 */
export function serializeTimestamps<T>(value: T): T {
  if (hasToDate(value) || value instanceof Date) return toIso(value) as T;
  if (Array.isArray(value)) return value.map(serializeTimestamps) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serializeTimestamps(item)])) as T;
  }
  return value;
}
