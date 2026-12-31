import { newMatch } from '@etg/gebeta-rules';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { Sfx } from '../audio/sfx';
import type { Session } from '../game/session';
import type { HandCue } from './handCue';
import { usePlayback } from './usePlayback';

afterEach(cleanup);

const session = (patch: Partial<Session> = {}): Session => ({
  id: 7,
  mode: { kind: 'computer', level: 'easy' },
  match: newMatch('quick', 0),
  humanSeat: 0,
  phase: 'awaiting-move',
  turnEvents: [],
  turnId: 0,
  paused: false,
  ...patch,
});

function fakeSfx(): Sfx & { ducks: boolean[] } {
  const ducks: boolean[] = [];
  return {
    ducks,
    drop() {},
    pickup() {},
    capture() {},
    sting() {},
    coinWhoosh() {},
    coinRing() {},
    tick() {},
    ambience() {},
    duck: (on) => void ducks.push(on),
    setEnabled() {},
    unlock() {},
  };
}

test('the ambience ducks while a move plays and comes back when the timeline is killed by a resync', () => {
  const sfx = fakeSfx();
  const positions = { current: [] };
  const base = { speed: 'normal' as const, sfx, positions, onDone() {}, onCounts() {}, onOwners() {} };
  const { rerender } = renderHook<void, Session | null>((s) => usePlayback({ ...base, session: s }), { initialProps: session() });
  // The very next turn of the same session, animating: a timeline starts and the ambience ducks.
  rerender(
    session({
      turnId: 1,
      phase: 'animating',
      turnEvents: [
        { type: 'turn-start', player: 0, hole: 0 },
        { type: 'pickup', hole: 0, count: 4, relay: false },
        { type: 'drop', hole: 1, countAfter: 5 },
      ],
    }),
  );
  expect(sfx.ducks.at(-1)).toBe(true);
  // Quit to home: the session is gone, the timeline is killed, and the ambience must come back.
  rerender(null);
  expect(sfx.ducks.at(-1)).toBe(false);
});

test('unmounting mid-move also lets the ambience back up', () => {
  const sfx = fakeSfx();
  const positions = { current: [] };
  const base = { speed: 'normal' as const, sfx, positions, onDone() {}, onCounts() {}, onOwners() {} };
  const { rerender, unmount } = renderHook<void, Session | null>((s) => usePlayback({ ...base, session: s }), { initialProps: session() });
  rerender(
    session({
      turnId: 1,
      phase: 'animating',
      turnEvents: [
        { type: 'turn-start', player: 0, hole: 0 },
        { type: 'pickup', hole: 0, count: 4, relay: false },
        { type: 'drop', hole: 1, countAfter: 5 },
      ],
    }),
  );
  expect(sfx.ducks.at(-1)).toBe(true);
  unmount();
  expect(sfx.ducks.at(-1)).toBe(false);
  vi.restoreAllMocks();
});

test('with a hand to show, the move tells it where to reach, what it holds stone by stone, and lets it rest at the end', async () => {
  const { default: gsap } = await import('gsap');
  const { IDLE_HAND } = await import('./handCue');
  const { handSlot, holeCenter } = await import('./layout');
  const seen: HandCue[] = [];
  let cue: HandCue = IDLE_HAND;
  const hand = {
    get current() {
      return cue;
    },
    set current(next: HandCue) {
      cue = next;
      seen.push(next);
    },
  };
  const positions = { current: [] };
  const base = { speed: 'normal' as const, sfx: fakeSfx(), positions, hand, onDone() {}, onCounts() {}, onOwners() {} };
  const { rerender, unmount } = renderHook<void, Session | null>((s) => usePlayback({ ...base, session: s }), { initialProps: session() });
  rerender(
    session({
      turnId: 1,
      phase: 'animating',
      turnEvents: [
        { type: 'turn-start', player: 0, hole: 0 },
        { type: 'pickup', hole: 0, count: 4, relay: false },
        { type: 'drop', hole: 1, countAfter: 5 },
        { type: 'drop', hole: 2, countAfter: 5 },
        { type: 'drop', hole: 3, countAfter: 5 },
        { type: 'drop', hole: 4, countAfter: 5 },
      ],
    }),
  );
  // Run the move to its end.
  for (const timeline of gsap.globalTimeline.getChildren(false, false, true)) timeline.progress(1);

  const moves = seen.slice(seen.findIndex((c) => c.reach !== null || c.held.length > 0));
  // First it reaches for the cup it will empty, holding nothing.
  expect(moves[0]!.held).toEqual([]);
  expect(moves[0]!.reach!.slice(0, 1)).toEqual(holeCenter(0).slice(0, 1));
  expect(moves[0]!.reach![2]).toBe(holeCenter(0)[2]);
  // Then it holds the four stones, and one fewer after each drop.
  expect(moves.map((c) => c.held.length).filter((n, i, all) => i === 0 || n !== all[i - 1])).toEqual([0, 4, 3, 2, 1, 0]);
  // Empty-handed after the last drop, it is still over the cup it sowed into.
  const last = moves.findLast((c) => c.reach !== null)!;
  expect(last.held).toEqual([]);
  expect(last.reach).toEqual(handSlot(4, 0));
  // And when the move is over it may rest.
  expect(cue).toEqual(IDLE_HAND);
  unmount();
});

test('without a hand the move starts at once; with one it waits for the hand to reach the cup', async () => {
  const { default: gsap } = await import('gsap');
  const { HAND_LEAD_MS, HAND_LINGER_MS, IDLE_HAND } = await import('./handCue');
  const turn = session({
    turnId: 1,
    phase: 'animating',
    turnEvents: [
      { type: 'turn-start', player: 0, hole: 0 },
      { type: 'pickup', hole: 0, count: 4, relay: false },
      { type: 'drop', hole: 1, countAfter: 5 },
    ],
  });
  const length = (hand?: { current: HandCue }) => {
    const positions = { current: [] };
    const base = { speed: 'normal' as const, sfx: fakeSfx(), positions, hand, onDone() {}, onCounts() {}, onOwners() {} };
    const { rerender, unmount } = renderHook<void, Session | null>((s) => usePlayback({ ...base, session: s }), { initialProps: session() });
    rerender(turn);
    const seconds = Math.max(...gsap.globalTimeline.getChildren(false, false, true).map((t) => t.duration()));
    unmount();
    return seconds;
  };
  const plain = length();
  const shown = length({ current: IDLE_HAND });
  expect(shown - plain).toBeCloseTo((HAND_LEAD_MS.normal + HAND_LINGER_MS.normal) / 1000, 2);
});
