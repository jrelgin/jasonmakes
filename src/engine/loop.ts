/**
 * Helpers for the optional "loop mode": when a scene has `loopDuration` set,
 * every time-driven motion is nudged so it repeats exactly every N seconds.
 * With `loop` undefined these are all identity functions, so the live site
 * free-runs exactly as before.
 */

/** Wrap time into [0, loop). */
export function loopTime(time: number, loop: number | undefined): number {
  if (!loop) return time;
  return ((time % loop) + loop) % loop;
}

/** Snap an angular frequency (rad/s) to the nearest one that completes a whole
 *  number of cycles (at least one) per loop. */
export function loopAngularFrequency(
  omega: number,
  loop: number | undefined,
): number {
  if (!loop) return omega;
  const cycles = Math.max(1, Math.round((omega * loop) / (Math.PI * 2)));
  return (cycles * Math.PI * 2) / loop;
}

/** Distance travelled by something moving at `speed` px/s through a pattern
 *  that repeats every `period` px, snapped so it covers a whole number of
 *  periods (at least one) per loop. */
export function loopDistance(
  time: number,
  speed: number,
  period: number,
  loop: number | undefined,
): number {
  if (!loop) return time * speed;
  const periods = Math.max(1, Math.round((speed * loop) / period));
  return (loopTime(time, loop) / loop) * periods * period;
}
