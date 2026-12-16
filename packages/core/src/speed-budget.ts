/**
 * Test helper (not exported from the package). Speed checks guard against real regressions — an
 * order of magnitude slower — not against a busy laptop: every budget gets this headroom, so a test
 * written for "< 1 s" fails only beyond 2 s on any machine.
 */
export const SPEED_HEADROOM = 2;

/** The time a speed check allows (ms) for work that should take about `ms`. */
export const speedBudget = (ms: number): number => ms * SPEED_HEADROOM;
