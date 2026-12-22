// Version numbers (X.Y.Z), compared. Used while STET is starting (patch.js), so nothing else is in here.

export function parseVersion(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v || '').trim());
  return m ? m.slice(1).map(Number) : null;
}

/** -1, 0 or 1 as version a is older than, the same as, or newer than b. */
export function compareVersions(a, b) {
  const x = parseVersion(a) || [0, 0, 0], y = parseVersion(b) || [0, 0, 0];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}

/** Whether a is newer than b, both being versions (nothing is newer than, or newer for, what isn't one). */
export const newer = (a, b) => !!parseVersion(a) && !!parseVersion(b) && compareVersions(a, b) > 0;
