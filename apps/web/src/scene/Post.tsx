import { Bloom, DepthOfField, EffectComposer, Noise, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import type { ReactElement } from 'react';
import { useTheme } from '../theme/useTheme';
import { BOARD_FOCUS, FOCUS_RANGE, POST_LOOK, postEffects, type PostEffect } from './postPlan';
import { useScene } from './sceneStore';
import { TIERS } from './tiers';

/**
 * Post-processing by tier, in the order `postEffects` gives: a little bloom for the highlights,
 * Neutral tone mapping (the composer turns the renderer's own off), a trace of film grain and a
 * light vignette; depth of field focused on the board and SMAA on the high tier, and four-sample
 * multisampling in its place on the tiers below it, so no tier shows stair-stepped edges;
 * half-resolution bloom on the low tier; and nothing at all on the minimal tier, where the
 * renderer's tone mapping stands. How strong the bloom and the vignette are is the theme's
 * (`POST_LOOK`): quiet for the carved board, so the wood shows its own colour, and fuller for
 * the machine, whose lights are its own.
 */
export function Post() {
  const level = useScene((s) => TIERS[s.tier].post);
  const look = POST_LOOK[useTheme()];
  if (level === 'none') return null;
  const effect: Record<PostEffect, () => ReactElement> = {
    smaa: () => <SMAA key="smaa" />,
    bloom: () => <Bloom key="bloom" luminanceThreshold={look.bloom.threshold} luminanceSmoothing={look.bloom.smoothing} intensity={look.bloom.intensity} mipmapBlur resolutionScale={level === 'light' ? 0.5 : 1} />,
    'depth-of-field': () => <DepthOfField key="dof" target={BOARD_FOCUS} focusRange={FOCUS_RANGE} bokehScale={2} />,
    'tone-mapping': () => <ToneMapping key="tone" mode={ToneMappingMode.NEUTRAL} />,
    grain: () => <Noise key="grain" opacity={0.025} />,
    vignette: () => <Vignette key="vignette" offset={look.vignette.offset} darkness={look.vignette.darkness} />,
  };
  return (
    <EffectComposer multisampling={level === 'full' ? 0 : 4} enableNormalPass={false}>
      {postEffects(level).map((name) => effect[name]())}
    </EffectComposer>
  );
}
