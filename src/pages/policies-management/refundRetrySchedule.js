const GROWTH = 4;

/** Same plan as the server (services/payments/refundRetryService.js schedule()). */
export function refundRetrySchedule({ maxTries, firstWaitMinutes, maxWaitMinutes }) {
  const tries = Math.min(20, Math.max(1, Math.round(Number(maxTries)) || 1));
  const first = Math.min(1440, Math.max(1, Math.round(Number(firstWaitMinutes)) || 1));
  const longest = Math.max(first, Math.min(2880, Math.max(1, Math.round(Number(maxWaitMinutes)) || 1)));
  return Array.from({ length: tries }, (_, i) => Math.min(longest, first * GROWTH ** i));
}

export function formatWait(minutes) {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}
