// Which film frames to fetch, decode and draw. Kept free of the DOM so it can be tested.

/** Coarse to fine: every 8th frame first, then the gaps, so a fast scroll always has a frame close by. */
export function loadOrder(count: number, finestStep = 1): number[] {
  const order: number[] = [];
  const seen = new Set<number>();
  for (let step = 8; step >= finestStep; step /= 2) {
    for (let i = 0; i < count; i += step) {
      if (seen.has(i)) continue;
      seen.add(i);
      order.push(i);
    }
  }
  return order;
}

/** The available frame closest to `target`, or -1 when there is none. */
export function nearestFrame(target: number, count: number, has: (i: number) => boolean): number {
  for (let d = 0; d < count; d++) {
    if (target - d >= 0 && has(target - d)) return target - d;
    if (target + d < count && has(target + d)) return target + d;
  }
  return -1;
}

/** Frames to keep decoded: more in the direction of travel. Nearest to the playhead first. */
export function decodeWindow(center: number, direction: 1 | -1, count: number, ahead: number, behind: number): number[] {
  const frames: number[] = [];
  for (let d = 0; d <= Math.max(ahead, behind); d++) {
    if (d <= ahead) frames.push(center + d * direction);
    if (d > 0 && d <= behind) frames.push(center - d * direction);
  }
  return frames.filter((i) => i >= 0 && i < count);
}
