export function logError(type, err, meta = {}) {
  console.warn(`[Launchpad Error: ${type}]`, err, meta);
  // Future telemetry or error reporting hooks can go here
}
