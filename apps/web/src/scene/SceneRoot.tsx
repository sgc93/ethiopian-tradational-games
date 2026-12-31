import { PerformanceMonitor, Stats } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { lazy, Suspense, useState } from 'react';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { useTheme } from '../theme/useTheme';
import { useBoardGeometry } from './board/useBoardGeometry';
import { BoardScene } from './BoardScene';
import { Post } from './Post';
import { useScene } from './sceneStore';
import { TIERS } from './tiers';
import { useTier } from './useTier';
import { WorldReady } from './WorldReady';
import { Daylight } from './world/Daylight';
import { Yard } from './world/Yard';

/** The machine theme's world, fetched only when that theme is worn. */
const MechWorld = lazy(() => import('../themes/mech').then((m) => ({ default: m.MechWorld })));

const showFps = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fps');

/** Measures the frame rate on the home screen and sets the tier; must live inside the canvas. */
function TierProbe() {
  useTier();
  return null;
}

/** The carved board's readiness: its body built and its heads fetched. */
function YardReady() {
  const detail = useScene((s) => TIERS[s.tier].detail);
  const geometry = useBoardGeometry(detail);
  return <WorldReady built={geometry !== null} />;
}

/**
 * The one canvas behind every screen: the board, the world its theme sets it in (the mat in the
 * yard in daylight, or the pad on the desert world) and the camera.
 */
export function SceneRoot() {
  const [declined, setDeclined] = useState(false);
  const theme = useTheme();
  // A shallow pick, so per-frame writes to the store do not re-render the canvas.
  const { session, speed, sfx, suggested, onHoleTap, onAnimationDone, tier, fade, frameloop } = useScene(
    useShallow((s) => ({
      session: s.session,
      speed: s.speed,
      sfx: s.sfx,
      suggested: s.suggested,
      onHoleTap: s.onHoleTap,
      onAnimationDone: s.onAnimationDone,
      tier: s.tier,
      fade: s.fade,
      frameloop: s.frameloop,
    })),
  );
  const dpr = declined ? Math.min(1, TIERS[tier].dpr) : TIERS[tier].dpr;

  return (
    <div className="scene-root" aria-hidden="true">
      <Canvas
        // Percentage-closer shadows: in three r186 these are the soft ones, their softness set by
        // each light's shadow radius. Asking for "soft" names a type three has removed.
        shadows="percentage"
        dpr={dpr}
        frameloop={frameloop}
        camera={{ fov: 30, near: 0.1, far: 2000, position: [0, 12, 11] }}
        // The renderer's tone mapping only reaches the screen on the minimal tier; with a composer
        // mounted, `Post` maps tones with the same Neutral curve (see `postPlan.ts` for why not AgX).
        gl={{ toneMapping: THREE.NeutralToneMapping, outputColorSpace: THREE.SRGBColorSpace }}
      >
        <PerformanceMonitor onDecline={() => setDeclined(true)} />
        <TierProbe />
        {theme === 'mech' ? (
          <Suspense fallback={null}>
            <MechWorld />
          </Suspense>
        ) : (
          <>
            <Daylight />
            <Suspense fallback={null}>
              <Yard />
              <YardReady />
            </Suspense>
          </>
        )}
        <BoardScene
          session={session}
          speed={speed}
          sfx={sfx}
          suggested={suggested}
          onHoleTap={onHoleTap}
          onAnimationDone={onAnimationDone}
        />
        <Post />
        {showFps && <Stats />}
      </Canvas>
      <div className="scene-fade" style={{ opacity: fade }} />
    </div>
  );
}
