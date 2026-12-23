// Where the window was left, checked against the screens there are now.

/** Whether a window at `b` can be reached: enough of its top bar is on one of the screens (`areas`: their work areas). */
export function inReach(b, areas) {
  if (![b.x, b.y, b.width].every(Number.isFinite)) return false;
  return areas.some((a) => Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x) >= 100 && b.y >= a.y - 12 && b.y <= a.y + a.height - 30);
}
