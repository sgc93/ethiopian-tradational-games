import * as THREE from 'three';
import { SUN_DIRECTION } from '../../../scene/world/sun';

/**
 * The desert world's sky, in linear light. Two suns: the near one, pale gold, stands where the
 * carved board's sun does (so the board is lit from the same side in both themes); the far one,
 * small and red, hangs low over the horizon behind the far player.
 */
export const SKY = {
  /** The colour of the air at the horizon; the fog is the same, so the ground runs into it. */
  haze: new THREE.Color('#e3b78c'),
  /** Straight up: a dusty teal, the colour copper goes. */
  zenith: new THREE.Color('#5f9fa4'),
  /** A band of warmer dust low in the sky. */
  dust: new THREE.Color('#f0c79a'),
  sun: new THREE.Color(1.0, 0.9, 0.7),
  farSun: new THREE.Color(1.0, 0.46, 0.26),
} as const;

export const NEAR_SUN = SUN_DIRECTION;
/** Low over the horizon behind the far player, a little to the right: in sight from the home screen. */
export const FAR_SUN = new THREE.Vector3(0.05, 0.082, -1).normalize();

export const skyVertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const skyFragmentShader = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uHaze;
  uniform vec3 uDust;
  uniform vec3 uZenith;
  uniform vec3 uSun;
  uniform vec3 uFarSun;
  uniform vec3 uSunDir;
  uniform vec3 uFarSunDir;

  void main() {
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0);
    // Dust low down, clearing to teal overhead.
    vec3 sky = mix(uDust, uZenith, smoothstep(0.03, 0.75, pow(up, 0.62)));
    sky = mix(uHaze, sky, smoothstep(0.0, 0.12, up));

    // The near sun: a hard disc in a wide glare.
    float a = max(0.0, dot(d, uSunDir));
    sky += uSun * (smoothstep(0.99955, 0.9997, a) * 7.0 + pow(a, 220.0) * 1.1 + pow(a, 9.0) * 0.2);
    // The far sun: smaller, redder, with a tight halo that reddens the dust round it.
    float b = max(0.0, dot(d, uFarSunDir));
    sky += uFarSun * (smoothstep(0.99982, 0.9999, b) * 6.0 + pow(b, 500.0) * 0.9 + pow(b, 24.0) * 0.22);

    // Below the horizon the ground's own haze takes over.
    sky = mix(sky, uHaze, 1.0 - smoothstep(-0.02, 0.0, d.y));
    gl_FragColor = vec4(sky, 1.0);
  }
`;
