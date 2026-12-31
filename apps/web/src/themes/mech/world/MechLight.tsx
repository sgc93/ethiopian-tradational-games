import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { BLUEPRINT } from '../../../scene/board/blueprint';
import { GROUND_Y } from '../../../scene/layout';
import { shadowRadius } from '../../../scene/postPlan';
import { useScene } from '../../../scene/sceneStore';
import { TIERS } from '../../../scene/tiers';
import { Motes } from '../../../scene/world/Motes';
import { SUN_POSITION } from '../../../scene/world/sun';
import { FAR_SUN, NEAR_SUN, SKY, skyFragmentShader, skyVertexShader } from './sky';

const SKY_RADIUS = 1900;
// Three lights, each with its own work: the near sun is the warm key that gives things their shape
// and their shadows; the sky is a cool fill, so what is in shade turns toward teal and not toward
// mud; the far sun is a low red rim from behind that lifts edges off the ground.
const SUN_INTENSITY = 3.1;
const FAR_SUN_INTENSITY = 1.1;
const SKY_INTENSITY = 0.78;
const ENVIRONMENT_INTENSITY = 0.85;
/** The air is dustier than the highland yard's: half of everything is haze by about 700 units out. */
const HAZE_DENSITY = 0.0012;

/** What the alloy and the crystals reflect: the sky's own colours and both suns, built once from a few coloured shapes. */
function Reflection() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const world = new THREE.Scene();
    const dome = new THREE.SphereGeometry(50, 32, 16);
    const y = dome.getAttribute('position');
    const colours = new Float32Array(y.count * 3);
    const earth = new THREE.Color(0.5, 0.27, 0.15);
    const c = new THREE.Color();
    for (let i = 0; i < y.count; i++) {
      const up = y.getY(i) / 50;
      if (up >= 0) c.copy(SKY.dust).lerp(SKY.zenith, Math.pow(up, 0.6));
      else c.copy(SKY.haze).lerp(earth, Math.min(1, -up * 5));
      colours.set([c.r, c.g, c.b], i * 3);
    }
    dome.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    world.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const sun = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 12), new THREE.MeshBasicMaterial({ color: SKY.sun.clone().multiplyScalar(9) }));
    sun.position.copy(NEAR_SUN).multiplyScalar(40);
    world.add(sun);
    const far = new THREE.Mesh(new THREE.SphereGeometry(3.5, 16, 12), new THREE.MeshBasicMaterial({ color: SKY.farSun.clone().multiplyScalar(5) }));
    far.position.copy(FAR_SUN).multiplyScalar(40);
    world.add(far);
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(world, 0.03).texture;
    pmrem.dispose();
    dome.dispose();
    scene.environment = env;
    scene.environmentIntensity = ENVIRONMENT_INTENSITY;
    return () => {
      scene.environment = null;
      env.dispose();
    };
  }, [gl, scene]);
  return null;
}

function Sky() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertexShader,
        fragmentShader: skyFragmentShader,
        uniforms: {
          uHaze: { value: SKY.haze },
          uDust: { value: SKY.dust },
          uZenith: { value: SKY.zenith },
          uSun: { value: SKY.sun },
          uFarSun: { value: SKY.farSun },
          uSunDir: { value: NEAR_SUN.clone() },
          uFarSunDir: { value: FAR_SUN.clone() },
        },
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  return (
    <mesh material={material} frustumCulled={false} renderOrder={-2}>
      <sphereGeometry args={[SKY_RADIUS, 48, 24]} />
    </mesh>
  );
}

/** A soft pool of shade under the board, drawn once: what the feet and the body keep off the pad. */
function makeContactShade(): THREE.CanvasTexture {
  const w = 512;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.filter = 'blur(14px)';
  ctx.fillStyle = 'rgba(38, 20, 14, 0.9)';
  const bw = w * 0.74;
  const bh = h * 0.42;
  ctx.beginPath();
  ctx.roundRect((w - bw) / 2, (h - bh) / 2, bw, bh, bh / 2);
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

/**
 * The light of the desert world: the near sun as the one hard light, with the board's shadow; the
 * far sun as a low red light from behind; the dusty sky as the fill and as what the metal
 * reflects; haze that swallows the distance. It loads nothing, so it never suspends.
 */
export function MechLight() {
  const tier = useScene((s) => s.tier);
  const shadowMap = TIERS[tier].shadowMap;
  const shade = useMemo(makeContactShade, []);
  const length = BLUEPRINT.body.halfLength * 2;
  const width = BLUEPRINT.body.halfWidth * 2;
  return (
    <>
      <color attach="background" args={[SKY.haze]} />
      <fogExp2 attach="fog" args={[SKY.haze, HAZE_DENSITY]} />
      <Reflection />
      <hemisphereLight args={['#b4dcd8', '#a8643e', SKY_INTENSITY]} />
      <directionalLight
        position={SUN_POSITION}
        color="#ffe9c4"
        intensity={SUN_INTENSITY}
        castShadow={shadowMap > 0}
        shadow-mapSize={[shadowMap || 512, shadowMap || 512]}
        shadow-radius={shadowRadius(shadowMap || 512) * 1.2}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-13}
        shadow-camera-right={13}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-camera-near={1}
        shadow-camera-far={45}
      />
      <directionalLight position={[FAR_SUN.x * 20, FAR_SUN.y * 20, FAR_SUN.z * 20]} color="#ff8a5c" intensity={FAR_SUN_INTENSITY} />
      <Sky />
      <mesh rotation-x={-Math.PI / 2} position={[0, GROUND_Y + 0.07, 0]} renderOrder={1}>
        <planeGeometry args={[length * 1.35, width * 2.4]} />
        <meshBasicMaterial map={shade} transparent opacity={shadowMap > 0 ? 0.4 : 0.62} depthWrite={false} toneMapped={false} />
      </mesh>
      {tier !== 'minimal' && <Motes count={tier === 'low' ? 30 : 60} />}
    </>
  );
}
