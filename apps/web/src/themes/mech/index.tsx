import type { HoleIndex, Player } from '@etg/gebeta-rules';
import { Component, Suspense, type MutableRefObject, type ReactNode } from 'react';
import type { Detail } from '../../scene/board/bodyGeometry';
import { Celebration } from '../../scene/feedback/Celebration';
import { CupRings } from '../../scene/feedback/CupRings';
import { useFeedback, now } from '../../scene/feedback/feedbackStore';
import { Flash } from '../../scene/feedback/Flash';
import { Inlays } from '../../scene/feedback/Inlays';
import { Sparks } from '../../scene/feedback/Sparks';
import { StoreGlow } from '../../scene/feedback/StoreGlow';
import type { HandCue } from '../../scene/handCue';
import type { Vec3 } from '../../scene/layout';
import { useScene } from '../../scene/sceneStore';
import { TIERS } from '../../scene/tiers';
import { WorldReady } from '../../scene/WorldReady';
import { useFrame } from '@react-three/fiber';
import { Arm } from './Arm';
import { useMechGeometry, useMechTextures } from './assets';
import { MechBoard } from './MechBoard';
import { MechStones } from './MechStones';
import { Shutters } from './Shutters';
import { MechLight } from './world/MechLight';
import { Terrain } from './world/Terrain';

/** Shows the fallback when something beneath it cannot load its pictures, so a missing file costs a detail and not the game. */
class Boundary extends Component<{ fallback?: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}

function Ready() {
  const detail = useScene((s) => TIERS[s.tier].detail);
  const geometry = useMechGeometry(detail);
  return <WorldReady built={geometry !== null} />;
}

/**
 * The machine theme's world, in place of the yard and its daylight: the two suns and the dusty
 * sky, then (once their pictures are in) the desert floor, the pad, the mesas and the ring.
 */
export function MechWorld() {
  return (
    <>
      <MechLight />
      <Boundary fallback={<Ready />}>
        <Suspense fallback={null}>
          <Terrain />
          <Ready />
        </Suspense>
      </Boundary>
    </>
  );
}

function SowingArm({ hand, positions }: { hand: MutableRefObject<HandCue>; positions: MutableRefObject<Vec3[]> }) {
  const tex = useMechTextures();
  return <Arm tex={tex} hand={hand} positions={positions} />;
}

/** Forgets feedback events once every effect has had its three seconds with them. */
function Pruner() {
  useFrame(() => useFeedback.getState().prune(now()));
  return null;
}

interface SetProps {
  detail: Detail;
  positions: MutableRefObject<Vec3[]>;
  spins: MutableRefObject<number[]>;
  hand: MutableRefObject<HandCue>;
  owners: readonly Player[];
  playable: ReadonlySet<HoleIndex>;
  suggested: HoleIndex | null;
  /** Whose move it is, or null between games. */
  mover: Player | null;
}

/**
 * The machine theme's board set, in place of the carved board, its pebbles and their feedback:
 * the armoured board, the crystal stones, the iris shutters over the stores and the arm that
 * sows. What the world does in answer to the game is the carved board's where it suits a machine
 * (the rings on playable cups, who owns which cup, the sparks and the flash of a capture), and
 * the deck's own lights do the rest.
 */
export function MechBoardSet({ detail, positions, spins, hand, owners, playable, suggested, mover }: SetProps) {
  return (
    <>
      <MechBoard detail={detail} playable={playable} suggested={suggested} positions={positions} hand={hand} mover={mover} />
      <MechStones positions={positions} spins={spins} />
      <Shutters positions={positions} />
      <Boundary>
        <Suspense fallback={null}>
          <SowingArm hand={hand} positions={positions} />
        </Suspense>
      </Boundary>
      <Inlays owners={owners} />
      <CupRings playable={playable} suggested={suggested} />
      <Sparks />
      <StoreGlow />
      <Flash />
      <Celebration />
      <Pruner />
    </>
  );
}
