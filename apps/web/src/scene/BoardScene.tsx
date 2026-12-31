import { initialOwners, type HoleIndex, type Player } from '@etg/gebeta-rules';
import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import type { Sfx } from '../audio/sfx';
import type { Session } from '../game/session';
import { playableHoles } from '../game/view';
import type { Speed } from '../state/settings';
import { useTheme } from '../theme/useTheme';
import { Board } from './board/Board';
import { useBoardView } from './boardView';
import { CameraRig } from './CameraRig';
import { Coin } from './Coin';
import { DiscAnchors } from './DiscAnchors';
import { Feedback } from './feedback/Feedback';
import { LandingMark } from './feedback/LandingMark';
import { IDLE_HAND, type HandCue } from './handCue';
import { HoleHitAreas } from './HoleHitAreas';
import type { Vec3 } from './layout';
import { useScene } from './sceneStore';
import { Stones } from './Stones';
import { TIERS } from './tiers';
import { usePlayback } from './usePlayback';

/** The machine theme's board, stones, shutters and arm, fetched only when that theme is worn. */
const MechBoardSet = lazy(() => import('../themes/mech').then((m) => ({ default: m.MechBoardSet })));

interface Props {
  session: Session | null;
  speed: Speed;
  sfx: Sfx | null;
  /** A hole to draw extra attention to (the guided game's suggestion). */
  suggested?: HoleIndex | null;
  onHoleTap(hole: HoleIndex): void;
  onAnimationDone(turnId: number): void;
}

const setCounts = (counts: number[]) => useBoardView.setState({ counts });
const silent: Sfx = { pickup() {}, drop() {}, capture() {}, sting() {}, coinWhoosh() {}, coinRing() {}, tick() {}, ambience() {}, duck() {}, setEnabled() {}, unlock() {} };

/** The board in its theme's make, its stones and the camera. Without a session it shows a fresh board at rest. */
export function BoardScene({ session, speed, sfx, suggested = null, onHoleTap, onAnimationDone }: Props) {
  const positions = useRef<Vec3[]>([]);
  const spins = useRef<number[]>([]);
  const hand = useRef<HandCue>(IDLE_HAND);
  const [owners, setOwners] = useState<readonly Player[]>(initialOwners);
  const theme = useTheme();
  // Only the machine theme shows the hand that sows, so only it has the playback wait for one.
  usePlayback({ session, speed, sfx: sfx ?? silent, positions, spins, hand: theme === 'mech' ? hand : undefined, onDone: onAnimationDone, onCounts: setCounts, onOwners: setOwners });
  const playable = useMemo(() => playableHoles(session), [session]);
  const detail = useScene((s) => TIERS[s.tier].detail);

  return (
    <>
      {theme === 'mech' ? (
        <Suspense fallback={null}>
          <MechBoardSet detail={detail} positions={positions} spins={spins} hand={hand} owners={owners} playable={playable} suggested={suggested} mover={session ? session.match.round.toMove : null} />
        </Suspense>
      ) : (
        <>
          <Board detail={detail} />
          <Stones positions={positions} spins={spins} />
          <Feedback owners={owners} playable={playable} suggested={suggested} />
        </>
      )}
      <LandingMark round={session?.match.round ?? null} playable={playable} />
      <HoleHitAreas playable={playable} onTap={onHoleTap} />
      <DiscAnchors />
      <Coin />
      <CameraRig />
    </>
  );
}
