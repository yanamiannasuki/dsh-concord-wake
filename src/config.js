/**
 * Static plugin configuration: defaults and validation.
 * Kept free of Cordis/schemastery imports so it can be unit-tested with plain Node.
 */
export const DEFAULT_CONFIG = Object.freeze({
  pollIntervalSeconds: 15,
  maxWakeTurns: 20,
  maxMessagesPerWake: 20,
  maxPayloadBytes: 262144,
  maxMessageBytes: 32768,
  concordCommand: '',
  stateDir: '',
});

function integerInRange(value, fallback, min, max) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  const i = Math.trunc(n);
  if (i < min) return min;
  if (i > max) return max;
  return i;
}

export function normalizeConfig(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const maxPayloadBytes = integerInRange(
    input.maxPayloadBytes, DEFAULT_CONFIG.maxPayloadBytes, 1024, 10 * 1024 * 1024);
  let maxMessageBytes = integerInRange(
    input.maxMessageBytes, DEFAULT_CONFIG.maxMessageBytes, 256, 1024 * 1024);
  // Keep a message (even after JSON escaping) safely inside the payload budget.
  maxMessageBytes = Math.min(maxMessageBytes, Math.max(256, Math.floor(maxPayloadBytes / 2)));
  return {
    pollIntervalSeconds: integerInRange(
      input.pollIntervalSeconds, DEFAULT_CONFIG.pollIntervalSeconds, 5, 300),
    maxWakeTurns: integerInRange(input.maxWakeTurns, DEFAULT_CONFIG.maxWakeTurns, 0, 100000),
    maxMessagesPerWake: integerInRange(
      input.maxMessagesPerWake, DEFAULT_CONFIG.maxMessagesPerWake, 1, 200),
    maxPayloadBytes,
    maxMessageBytes,
    concordCommand: typeof input.concordCommand === 'string' ? input.concordCommand.trim() : '',
    stateDir: typeof input.stateDir === 'string' ? input.stateDir.trim() : '',
  };
}

/**
 * Effective wake limit for one subscription.
 * A subscription may override the configured default with its own non-negative
 * integer. `0` means unlimited at either level.
 */
export function effectiveCap(subscription, config) {
  const own = subscription && subscription.maxWakeTurns;
  if (typeof own === 'number' && Number.isInteger(own) && own >= 0) return own;
  return config.maxWakeTurns;
}
