import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type {
  BoneRotationEuler,
  CameraKeyframeEntry,
  InterpolationMode,
  KeyframeEntry,
  ObjectKeyframeTransform,
  StageShapeObject,
} from '../types/studio';

export interface EvaluatedPose {
  rootOffset: [number, number, number];
  boneRotations: Record<string, BoneRotationEuler>;
}

export interface EvaluatedCameraState {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _qOut = new THREE.Quaternion();
const _eA = new THREE.Euler(0, 0, 0, 'XYZ');
const _eB = new THREE.Euler(0, 0, 0, 'XYZ');
const _eOut = new THREE.Euler(0, 0, 0, 'XYZ');

function applyCurve(t: number, mode: InterpolationMode): number {
  const clamped = Math.max(0, Math.min(1, t));
  switch (mode) {
    case 'step':
      return clamped < 1 ? 0 : 1;
    case 'linear':
      return clamped;
    case 'easeInOut':
      return clamped < 0.5
        ? 4 * clamped * clamped * clamped
        : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
    case 'overshoot': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
    }
    case 'cubic':
    default:
      // Smooth Hermite S-curve for fluid mobile motion
      return clamped * clamped * (3 - 2 * clamped);
  }
}

function catmullRomScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function evaluateKeyframesAtFrame(
  keyframes: KeyframeEntry[],
  frame: number,
  boneIds: string[]
): EvaluatedPose {
  const emptyRotations: Record<string, BoneRotationEuler> = {};
  for (const id of boneIds) {
    emptyRotations[id] = [0, 0, 0];
  }

  if (keyframes.length === 0) {
    return { rootOffset: [0, 0, 0], boneRotations: emptyRotations };
  }

  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);

  if (frame <= sorted[0].frame) {
    return {
      rootOffset: [...sorted[0].rootOffset],
      boneRotations: { ...emptyRotations, ...sorted[0].boneRotations },
    };
  }

  const last = sorted[sorted.length - 1];
  if (frame >= last.frame) {
    return {
      rootOffset: [...last.rootOffset],
      boneRotations: { ...emptyRotations, ...last.boneRotations },
    };
  }

  let idx = 0;
  for (let i = 0; i < sorted.length - 1; i++) {
    if (frame >= sorted[i].frame && frame <= sorted[i + 1].frame) {
      idx = i;
      break;
    }
  }

  const k0 = sorted[Math.max(0, idx - 1)];
  const k1 = sorted[idx];
  const k2 = sorted[idx + 1];
  const k3 = sorted[Math.min(sorted.length - 1, idx + 2)];

  const span = Math.max(0.0001, k2.frame - k1.frame);
  const rawT = (frame - k1.frame) / span;
  const alpha = applyCurve(rawT, k1.interpolation);

  const rootOffset: [number, number, number] =
    k1.interpolation === 'cubic' && sorted.length >= 3
      ? [
          catmullRomScalar(k0.rootOffset[0], k1.rootOffset[0], k2.rootOffset[0], k3.rootOffset[0], rawT),
          catmullRomScalar(k0.rootOffset[1], k1.rootOffset[1], k2.rootOffset[1], k3.rootOffset[1], rawT),
          catmullRomScalar(k0.rootOffset[2], k1.rootOffset[2], k2.rootOffset[2], k3.rootOffset[2], rawT),
        ]
      : [
          THREE.MathUtils.lerp(k1.rootOffset[0], k2.rootOffset[0], alpha),
          THREE.MathUtils.lerp(k1.rootOffset[1], k2.rootOffset[1], alpha),
          THREE.MathUtils.lerp(k1.rootOffset[2], k2.rootOffset[2], alpha),
        ];

  const boneRotations: Record<string, BoneRotationEuler> = {};
  for (const id of boneIds) {
    const r1 = k1.boneRotations[id] ?? [0, 0, 0];
    const r2 = k2.boneRotations[id] ?? [0, 0, 0];

    _eA.set(r1[0], r1[1], r1[2], 'XYZ');
    _eB.set(r2[0], r2[1], r2[2], 'XYZ');
    _qA.setFromEuler(_eA);
    _qB.setFromEuler(_eB);
    _qOut.slerpQuaternions(_qA, _qB, alpha);
    _eOut.setFromQuaternion(_qOut, 'XYZ');

    boneRotations[id] = [_eOut.x, _eOut.y, _eOut.z];
  }

  return { rootOffset, boneRotations };
}

export function evaluateObjectTransformsAtFrame(
  keyframes: KeyframeEntry[],
  frame: number,
  shapes: StageShapeObject[]
): Record<string, ObjectKeyframeTransform> {
  const result: Record<string, ObjectKeyframeTransform> = {};
  if (shapes.length === 0) return result;

  for (const shape of shapes) {
    const fallback: ObjectKeyframeTransform = {
      position: [...shape.position],
      rotation: [...shape.rotation],
      scale: [...shape.scale],
      morphFactor: shape.modifiers.morphToSphere,
      glowIntensity: shape.emissiveIntensity,
    };

    const withObj = keyframes
      .filter((k) => k.objectTransforms && k.objectTransforms[shape.id])
      .sort((a, b) => a.frame - b.frame);

    if (withObj.length === 0) {
      result[shape.id] = fallback;
      continue;
    }

    if (frame <= withObj[0].frame) {
      const t = withObj[0].objectTransforms![shape.id];
      result[shape.id] = {
        position: [...t.position],
        rotation: [...t.rotation],
        scale: [...t.scale],
        morphFactor: t.morphFactor ?? fallback.morphFactor,
        glowIntensity: t.glowIntensity ?? fallback.glowIntensity,
      };
      continue;
    }

    const last = withObj[withObj.length - 1];
    if (frame >= last.frame) {
      const t = last.objectTransforms![shape.id];
      result[shape.id] = {
        position: [...t.position],
        rotation: [...t.rotation],
        scale: [...t.scale],
        morphFactor: t.morphFactor ?? fallback.morphFactor,
        glowIntensity: t.glowIntensity ?? fallback.glowIntensity,
      };
      continue;
    }

    let idx = 0;
    for (let i = 0; i < withObj.length - 1; i++) {
      if (frame >= withObj[i].frame && frame <= withObj[i + 1].frame) {
        idx = i;
        break;
      }
    }

    const k0 = withObj[Math.max(0, idx - 1)];
    const k1 = withObj[idx];
    const k2 = withObj[idx + 1];
    const k3 = withObj[Math.min(withObj.length - 1, idx + 2)];
    const t0 = k0.objectTransforms![shape.id];
    const t1 = k1.objectTransforms![shape.id];
    const t2 = k2.objectTransforms![shape.id];
    const t3 = k3.objectTransforms![shape.id];

    const span = Math.max(0.0001, k2.frame - k1.frame);
    const rawT = (frame - k1.frame) / span;
    const alpha = applyCurve(rawT, k1.interpolation);
    const useCatmull = k1.interpolation === 'cubic' && withObj.length >= 3;

    const position: [number, number, number] = useCatmull
      ? [
          catmullRomScalar(t0.position[0], t1.position[0], t2.position[0], t3.position[0], rawT),
          catmullRomScalar(t0.position[1], t1.position[1], t2.position[1], t3.position[1], rawT),
          catmullRomScalar(t0.position[2], t1.position[2], t2.position[2], t3.position[2], rawT),
        ]
      : [
          THREE.MathUtils.lerp(t1.position[0], t2.position[0], alpha),
          THREE.MathUtils.lerp(t1.position[1], t2.position[1], alpha),
          THREE.MathUtils.lerp(t1.position[2], t2.position[2], alpha),
        ];

    _eA.set(t1.rotation[0], t1.rotation[1], t1.rotation[2], 'XYZ');
    _eB.set(t2.rotation[0], t2.rotation[1], t2.rotation[2], 'XYZ');
    _qA.setFromEuler(_eA);
    _qB.setFromEuler(_eB);
    _qOut.slerpQuaternions(_qA, _qB, alpha);
    _eOut.setFromQuaternion(_qOut, 'XYZ');

    const scale: [number, number, number] = [
      THREE.MathUtils.lerp(t1.scale[0], t2.scale[0], alpha),
      THREE.MathUtils.lerp(t1.scale[1], t2.scale[1], alpha),
      THREE.MathUtils.lerp(t1.scale[2], t2.scale[2], alpha),
    ];

    const m1 = t1.morphFactor ?? fallback.morphFactor ?? 0;
    const m2 = t2.morphFactor ?? fallback.morphFactor ?? 0;
    const g1 = t1.glowIntensity ?? fallback.glowIntensity ?? 0;
    const g2 = t2.glowIntensity ?? fallback.glowIntensity ?? 0;

    result[shape.id] = {
      position,
      rotation: [_eOut.x, _eOut.y, _eOut.z],
      scale,
      morphFactor: THREE.MathUtils.lerp(m1, m2, alpha),
      glowIntensity: THREE.MathUtils.lerp(g1, g2, alpha),
    };
  }

  return result;
}

export function evaluateCameraAtFrame(
  cameraKeyframes: CameraKeyframeEntry[],
  frame: number
): EvaluatedCameraState | null {
  if (!cameraKeyframes || cameraKeyframes.length === 0) return null;
  const sorted = [...cameraKeyframes].sort((a, b) => a.frame - b.frame);

  if (frame <= sorted[0].frame) {
    return {
      position: [...sorted[0].position],
      target: [...sorted[0].target],
      fov: sorted[0].fov ?? 42,
    };
  }
  const last = sorted[sorted.length - 1];
  if (frame >= last.frame) {
    return {
      position: [...last.position],
      target: [...last.target],
      fov: last.fov ?? 42,
    };
  }

  let idx = 0;
  for (let i = 0; i < sorted.length - 1; i++) {
    if (frame >= sorted[i].frame && frame <= sorted[i + 1].frame) {
      idx = i;
      break;
    }
  }

  const k0 = sorted[Math.max(0, idx - 1)];
  const k1 = sorted[idx];
  const k2 = sorted[idx + 1];
  const k3 = sorted[Math.min(sorted.length - 1, idx + 2)];
  const span = Math.max(0.0001, k2.frame - k1.frame);
  const rawT = (frame - k1.frame) / span;
  const alpha = applyCurve(rawT, k1.interpolation);
  const useCatmull = k1.interpolation === 'cubic' && sorted.length >= 3;

  const position: [number, number, number] = useCatmull
    ? [
        catmullRomScalar(k0.position[0], k1.position[0], k2.position[0], k3.position[0], rawT),
        catmullRomScalar(k0.position[1], k1.position[1], k2.position[1], k3.position[1], rawT),
        catmullRomScalar(k0.position[2], k1.position[2], k2.position[2], k3.position[2], rawT),
      ]
    : [
        THREE.MathUtils.lerp(k1.position[0], k2.position[0], alpha),
        THREE.MathUtils.lerp(k1.position[1], k2.position[1], alpha),
        THREE.MathUtils.lerp(k1.position[2], k2.position[2], alpha),
      ];

  const target: [number, number, number] = useCatmull
    ? [
        catmullRomScalar(k0.target[0], k1.target[0], k2.target[0], k3.target[0], rawT),
        catmullRomScalar(k0.target[1], k1.target[1], k2.target[1], k3.target[1], rawT),
        catmullRomScalar(k0.target[2], k1.target[2], k2.target[2], k3.target[2], rawT),
      ]
    : [
        THREE.MathUtils.lerp(k1.target[0], k2.target[0], alpha),
        THREE.MathUtils.lerp(k1.target[1], k2.target[1], alpha),
        THREE.MathUtils.lerp(k1.target[2], k2.target[2], alpha),
      ];

  return {
    position,
    target,
    fov: THREE.MathUtils.lerp(k1.fov ?? 42, k2.fov ?? 42, alpha),
  };
}

export type ShapeAnimationPresetKey = 'levitate' | 'squash-bounce' | 'orbit' | 'pulse-morph' | 'pendulum';

export function buildShapeMotionKeyframes(
  shape: StageShapeObject,
  preset: ShapeAnimationPresetKey,
  durationFrames: number
): Array<{ frame: number; interpolation: InterpolationMode; transform: ObjectKeyframeTransform }> {
  const dur = Math.max(24, durationFrames);
  const [bx, by, bz] = shape.position;
  const [rx, ry, rz] = shape.rotation;
  const [sx, sy, sz] = shape.scale;
  const baseMorph = shape.modifiers.morphToSphere;
  const baseGlow = shape.emissiveIntensity;

  if (preset === 'squash-bounce') {
    const f1 = Math.round(dur * 0.16);
    const f2 = Math.round(dur * 0.5);
    const f3 = Math.round(dur * 0.84);
    return [
      {
        frame: 0,
        interpolation: 'easeInOut',
        transform: { position: [bx, Math.max(0.25, by), bz], rotation: [rx, ry, rz], scale: [sx, sy, sz], morphFactor: baseMorph, glowIntensity: baseGlow },
      },
      {
        frame: f1,
        interpolation: 'overshoot',
        transform: { position: [bx, Math.max(0.22, by - 0.15), bz], rotation: [rx, ry + 0.35, rz], scale: [sx * 1.28, sy * 0.68, sz * 1.28], morphFactor: Math.min(1, baseMorph + 0.25), glowIntensity: baseGlow + 0.3 },
      },
      {
        frame: f2,
        interpolation: 'cubic',
        transform: { position: [bx, by + 1.05, bz], rotation: [rx + 0.3, ry + Math.PI, rz], scale: [sx * 0.84, sy * 1.24, sz * 0.84], morphFactor: baseMorph, glowIntensity: baseGlow + 0.8 },
      },
      {
        frame: f3,
        interpolation: 'overshoot',
        transform: { position: [bx, Math.max(0.22, by - 0.12), bz], rotation: [rx, ry + Math.PI * 1.85, rz], scale: [sx * 1.22, sy * 0.74, sz * 1.22], morphFactor: Math.min(1, baseMorph + 0.2), glowIntensity: baseGlow + 0.2 },
      },
      {
        frame: dur,
        interpolation: 'cubic',
        transform: { position: [bx, Math.max(0.25, by), bz], rotation: [rx, ry + Math.PI * 2, rz], scale: [sx, sy, sz], morphFactor: baseMorph, glowIntensity: baseGlow },
      },
    ];
  }

  if (preset === 'orbit') {
    const r = Math.max(1.2, Math.hypot(bx, bz));
    return [0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
      const ang = frac * Math.PI * 2;
      return {
        frame: Math.round(dur * frac),
        interpolation: 'cubic' as InterpolationMode,
        transform: {
          position: [Number((Math.cos(ang) * r).toFixed(2)), by + Math.sin(ang * 2) * 0.25, Number((Math.sin(ang) * r).toFixed(2))],
          rotation: [rx, ry - ang, rz],
          scale: [sx, sy, sz],
          morphFactor: baseMorph,
          glowIntensity: baseGlow + (idx % 2 === 1 ? 0.5 : 0),
        },
      };
    });
  }

  if (preset === 'pulse-morph') {
    const fMid = Math.round(dur * 0.5);
    return [
      {
        frame: 0,
        interpolation: 'cubic',
        transform: { position: [bx, by, bz], rotation: [rx, ry, rz], scale: [sx, sy, sz], morphFactor: 0, glowIntensity: Math.max(0.1, baseGlow) },
      },
      {
        frame: fMid,
        interpolation: 'overshoot',
        transform: { position: [bx, by + 0.28, bz], rotation: [rx + 0.5, ry + Math.PI, rz + 0.3], scale: [sx * 1.25, sy * 1.25, sz * 1.25], morphFactor: 1, glowIntensity: Math.min(3, baseGlow + 1.4) },
      },
      {
        frame: dur,
        interpolation: 'cubic',
        transform: { position: [bx, by, bz], rotation: [rx, ry + Math.PI * 2, rz], scale: [sx, sy, sz], morphFactor: 0, glowIntensity: Math.max(0.1, baseGlow) },
      },
    ];
  }

  if (preset === 'pendulum') {
    const q = Math.round(dur * 0.25);
    const h = Math.round(dur * 0.5);
    const tq = Math.round(dur * 0.75);
    return [
      { frame: 0, interpolation: 'easeInOut', transform: { position: [bx - 0.85, by + 0.22, bz], rotation: [rx, ry, rz + 0.55], scale: [sx, sy, sz], morphFactor: baseMorph, glowIntensity: baseGlow } },
      { frame: q, interpolation: 'easeInOut', transform: { position: [bx, by, bz], rotation: [rx, ry, rz], scale: [sx * 1.06, sy * 0.94, sz * 1.06], morphFactor: baseMorph, glowIntensity: baseGlow + 0.35 } },
      { frame: h, interpolation: 'easeInOut', transform: { position: [bx + 0.85, by + 0.22, bz], rotation: [rx, ry, rz - 0.55], scale: [sx, sy, sz], morphFactor: baseMorph, glowIntensity: baseGlow } },
      { frame: tq, interpolation: 'easeInOut', transform: { position: [bx, by, bz], rotation: [rx, ry, rz], scale: [sx * 1.06, sy * 0.94, sz * 1.06], morphFactor: baseMorph, glowIntensity: baseGlow + 0.35 } },
      { frame: dur, interpolation: 'easeInOut', transform: { position: [bx - 0.85, by + 0.22, bz], rotation: [rx, ry, rz + 0.55], scale: [sx, sy, sz], morphFactor: baseMorph, glowIntensity: baseGlow } },
    ];
  }

  // Default: 'levitate'
  const half = Math.round(dur * 0.5);
  return [
    {
      frame: 0,
      interpolation: 'cubic',
      transform: { position: [bx, by, bz], rotation: [rx, ry, rz], scale: [sx, sy, sz], morphFactor: baseMorph, glowIntensity: baseGlow },
    },
    {
      frame: half,
      interpolation: 'cubic',
      transform: { position: [bx, by + 0.45, bz], rotation: [rx + 0.18, ry + Math.PI, rz - 0.12], scale: [sx * 1.08, sy * 1.08, sz * 1.08], morphFactor: Math.min(1, baseMorph + 0.2), glowIntensity: baseGlow + 0.45 },
    },
    {
      frame: dur,
      interpolation: 'cubic',
      transform: { position: [bx, by, bz], rotation: [rx, ry + Math.PI * 2, rz], scale: [sx, sy, sz], morphFactor: baseMorph, glowIntensity: baseGlow },
    },
  ];
}

export const MOTION_PRESETS: Record<
  string,
  { label: string; durationFrames: number; keyframes: Omit<KeyframeEntry, 'id'>[] }
> = {
  idle: {
    label: 'Idle Breathe',
    durationFrames: 60,
    keyframes: [
      {
        frame: 0,
        interpolation: 'cubic',
        rootOffset: [0, 0, 0],
        boneRotations: {
          spine: [0.03, 0, 0],
          chest: [0.02, 0, 0],
          head: [-0.02, 0.04, 0],
          upperArmL: [0.05, 0, 0.14],
          forearmL: [-0.25, 0, 0],
          upperArmR: [0.05, 0, -0.14],
          forearmR: [-0.25, 0, 0],
        },
      },
      {
        frame: 30,
        interpolation: 'cubic',
        rootOffset: [0, 0.025, 0],
        boneRotations: {
          spine: [-0.03, 0, 0],
          chest: [-0.04, 0, 0],
          head: [0.03, -0.05, 0],
          upperArmL: [-0.04, 0, 0.19],
          forearmL: [-0.32, 0, 0],
          upperArmR: [-0.04, 0, -0.19],
          forearmR: [-0.32, 0, 0],
        },
      },
      {
        frame: 60,
        interpolation: 'cubic',
        rootOffset: [0, 0, 0],
        boneRotations: {
          spine: [0.03, 0, 0],
          chest: [0.02, 0, 0],
          head: [-0.02, 0.04, 0],
          upperArmL: [0.05, 0, 0.14],
          forearmL: [-0.25, 0, 0],
          upperArmR: [0.05, 0, -0.14],
          forearmR: [-0.25, 0, 0],
        },
      },
    ],
  },
  walk: {
    label: 'Walk Cycle',
    durationFrames: 48,
    keyframes: [
      {
        frame: 0,
        interpolation: 'cubic',
        rootOffset: [0, 0, 0],
        boneRotations: {
          hips: [0, 0.1, 0],
          chest: [0.05, -0.12, 0],
          thighL: [-0.5, 0, 0],
          shinL: [0.2, 0, 0],
          thighR: [0.45, 0, 0],
          shinR: [0.35, 0, 0],
          upperArmL: [0.4, 0, 0.12],
          forearmL: [-0.35, 0, 0],
          upperArmR: [-0.45, 0, -0.12],
          forearmR: [-0.45, 0, 0],
        },
      },
      {
        frame: 12,
        interpolation: 'cubic',
        rootOffset: [0, 0.05, 0],
        boneRotations: {
          hips: [0, 0, 0.04],
          chest: [0.03, 0, -0.04],
          thighL: [-0.05, 0, 0],
          shinL: [0.05, 0, 0],
          thighR: [-0.15, 0, 0],
          shinR: [0.85, 0, 0],
          upperArmL: [0, 0, 0.12],
          forearmL: [-0.25, 0, 0],
          upperArmR: [0, 0, -0.12],
          forearmR: [-0.25, 0, 0],
        },
      },
      {
        frame: 24,
        interpolation: 'cubic',
        rootOffset: [0, 0, 0],
        boneRotations: {
          hips: [0, -0.1, 0],
          chest: [0.05, 0.12, 0],
          thighL: [0.45, 0, 0],
          shinL: [0.35, 0, 0],
          thighR: [-0.5, 0, 0],
          shinR: [0.2, 0, 0],
          upperArmL: [-0.45, 0, 0.12],
          forearmL: [-0.45, 0, 0],
          upperArmR: [0.4, 0, -0.12],
          forearmR: [-0.35, 0, 0],
        },
      },
      {
        frame: 36,
        interpolation: 'cubic',
        rootOffset: [0, 0.05, 0],
        boneRotations: {
          hips: [0, 0, -0.04],
          chest: [0.03, 0, 0.04],
          thighL: [-0.15, 0, 0],
          shinL: [0.85, 0, 0],
          thighR: [-0.05, 0, 0],
          shinR: [0.05, 0, 0],
          upperArmL: [0, 0, 0.12],
          forearmL: [-0.25, 0, 0],
          upperArmR: [0, 0, -0.12],
          forearmR: [-0.25, 0, 0],
        },
      },
      {
        frame: 48,
        interpolation: 'cubic',
        rootOffset: [0, 0, 0],
        boneRotations: {
          hips: [0, 0.1, 0],
          chest: [0.05, -0.12, 0],
          thighL: [-0.5, 0, 0],
          shinL: [0.2, 0, 0],
          thighR: [0.45, 0, 0],
          shinR: [0.35, 0, 0],
          upperArmL: [0.4, 0, 0.12],
          forearmL: [-0.35, 0, 0],
          upperArmR: [-0.45, 0, -0.12],
          forearmR: [-0.45, 0, 0],
        },
      },
    ],
  },
  jump: {
    label: 'Heroic Jump',
    durationFrames: 60,
    keyframes: [
      {
        frame: 0,
        interpolation: 'easeInOut',
        rootOffset: [0, 0, 0],
        boneRotations: { spine: [0.05, 0, 0], upperArmL: [0.1, 0, 0.15], upperArmR: [0.1, 0, -0.15] },
      },
      {
        frame: 12,
        interpolation: 'easeInOut',
        rootOffset: [0, -0.22, 0],
        boneRotations: {
          spine: [0.35, 0, 0],
          thighL: [-0.85, 0, 0],
          shinL: [1.35, 0, 0],
          thighR: [-0.85, 0, 0],
          shinR: [1.35, 0, 0],
          upperArmL: [0.75, 0, 0.3],
          upperArmR: [0.75, 0, -0.3],
        },
      },
      {
        frame: 30,
        interpolation: 'cubic',
        rootOffset: [0, 0.72, 0],
        boneRotations: {
          spine: [-0.18, 0, 0],
          chest: [-0.15, 0, 0],
          head: [-0.15, 0, 0],
          thighL: [-0.55, 0, 0],
          shinL: [0.95, 0, 0],
          thighR: [0.25, 0, 0],
          shinR: [0.35, 0, 0],
          upperArmL: [-2.2, 0, 0.35],
          forearmL: [-0.3, 0, 0],
          upperArmR: [-2.2, 0, -0.35],
          forearmR: [-0.3, 0, 0],
        },
      },
      {
        frame: 48,
        interpolation: 'overshoot',
        rootOffset: [0, -0.16, 0],
        boneRotations: {
          spine: [0.28, 0, 0],
          thighL: [-0.7, 0, 0],
          shinL: [1.1, 0, 0],
          thighR: [-0.7, 0, 0],
          shinR: [1.1, 0, 0],
          upperArmL: [0.35, 0, 0.45],
          upperArmR: [0.35, 0, -0.45],
        },
      },
      {
        frame: 60,
        interpolation: 'cubic',
        rootOffset: [0, 0, 0],
        boneRotations: { spine: [0.05, 0, 0], upperArmL: [0.1, 0, 0.15], upperArmR: [0.1, 0, -0.15] },
      },
    ],
  },
  slash: {
    label: 'Action Slash',
    durationFrames: 60,
    keyframes: [
      {
        frame: 0,
        interpolation: 'easeInOut',
        rootOffset: [0, 0, 0],
        boneRotations: {
          hips: [0, -0.35, 0],
          chest: [0.1, -0.4, 0],
          upperArmR: [-0.6, 0.3, -0.9],
          forearmR: [-1.1, 0, 0],
          upperArmL: [0.3, 0, 0.5],
          thighL: [-0.3, 0, 0],
          thighR: [0.35, 0, 0],
        },
      },
      {
        frame: 18,
        interpolation: 'overshoot',
        rootOffset: [0, -0.1, 0.12],
        boneRotations: {
          hips: [0.1, 0.65, 0],
          chest: [0.25, 0.75, 0],
          head: [0, -0.3, 0],
          upperArmR: [-1.4, -0.9, -0.3],
          forearmR: [-0.25, 0, 0],
          upperArmL: [0.6, 0, 0.7],
          thighL: [-0.55, 0, 0],
          shinL: [0.6, 0, 0],
          thighR: [0.55, 0, 0],
          shinR: [0.3, 0, 0],
        },
      },
      {
        frame: 42,
        interpolation: 'cubic',
        rootOffset: [0, -0.05, 0.08],
        boneRotations: {
          hips: [0.05, 0.45, 0],
          chest: [0.15, 0.45, 0],
          upperArmR: [-0.8, -0.6, -0.2],
          forearmR: [-0.5, 0, 0],
          thighL: [-0.4, 0, 0],
          thighR: [0.4, 0, 0],
        },
      },
      {
        frame: 60,
        interpolation: 'cubic',
        rootOffset: [0, 0, 0],
        boneRotations: {
          hips: [0, -0.35, 0],
          chest: [0.1, -0.4, 0],
          upperArmR: [-0.6, 0.3, -0.9],
          forearmR: [-1.1, 0, 0],
        },
      },
    ],
  },
  breeze: {
    label: 'Tree & Wind Sway',
    durationFrames: 72,
    keyframes: [
      {
        frame: 0,
        interpolation: 'cubic',
        rootOffset: [0, 0, 0],
        boneRotations: {
          spine: [0.02, 0, -0.05],
          chest: [0.04, 0.03, -0.08],
          head: [0.03, 0, -0.06],
          upperArmL: [0.04, 0, -0.07],
          forearmL: [0.06, 0, -0.1],
          upperArmR: [-0.03, 0, -0.08],
          forearmR: [-0.05, 0, -0.09],
        },
      },
      {
        frame: 24,
        interpolation: 'cubic',
        rootOffset: [0, 0, 0],
        boneRotations: {
          spine: [-0.03, 0.04, 0.07],
          chest: [-0.05, 0.06, 0.12],
          head: [-0.04, 0.05, 0.1],
          upperArmL: [-0.06, 0.05, 0.11],
          forearmL: [-0.08, 0, 0.14],
          upperArmR: [0.04, 0.04, 0.1],
          forearmR: [0.06, 0, 0.12],
        },
      },
      {
        frame: 48,
        interpolation: 'cubic',
        rootOffset: [0, 0, 0],
        boneRotations: {
          spine: [0.04, -0.03, -0.03],
          chest: [0.06, -0.05, -0.05],
          head: [0.04, -0.04, -0.04],
          upperArmL: [0.05, -0.04, -0.05],
          forearmL: [0.07, 0, -0.08],
          upperArmR: [-0.05, -0.03, -0.06],
          forearmR: [-0.06, 0, -0.07],
        },
      },
      {
        frame: 72,
        interpolation: 'cubic',
        rootOffset: [0, 0, 0],
        boneRotations: {
          spine: [0.02, 0, -0.05],
          chest: [0.04, 0.03, -0.08],
          head: [0.03, 0, -0.06],
          upperArmL: [0.04, 0, -0.07],
          forearmL: [0.06, 0, -0.1],
          upperArmR: [-0.03, 0, -0.08],
          forearmR: [-0.05, 0, -0.09],
        },
      },
    ],
  },
  gallop: {
    label: 'Beast Gallop',
    durationFrames: 40,
    keyframes: [
      {
        frame: 0,
        interpolation: 'cubic',
        rootOffset: [0, 0.04, 0],
        boneRotations: {
          hips: [0.18, 0, 0],
          spine: [-0.15, 0, 0],
          chest: [-0.12, 0, 0],
          head: [0.12, 0, 0],
          upperArmL: [-0.65, 0, 0],
          forearmL: [0.35, 0, 0],
          upperArmR: [-0.5, 0, 0],
          forearmR: [0.45, 0, 0],
          thighL: [0.55, 0, 0],
          shinL: [-0.4, 0, 0],
          thighR: [0.4, 0, 0],
          shinR: [-0.3, 0, 0],
        },
      },
      {
        frame: 20,
        interpolation: 'cubic',
        rootOffset: [0, -0.04, 0],
        boneRotations: {
          hips: [-0.18, 0, 0],
          spine: [0.2, 0, 0],
          chest: [0.16, 0, 0],
          head: [-0.1, 0, 0],
          upperArmL: [0.5, 0, 0],
          forearmL: [0.65, 0, 0],
          upperArmR: [0.6, 0, 0],
          forearmR: [0.55, 0, 0],
          thighL: [-0.6, 0, 0],
          shinL: [0.55, 0, 0],
          thighR: [-0.5, 0, 0],
          shinR: [0.6, 0, 0],
        },
      },
      {
        frame: 40,
        interpolation: 'cubic',
        rootOffset: [0, 0.04, 0],
        boneRotations: {
          hips: [0.18, 0, 0],
          spine: [-0.15, 0, 0],
          chest: [-0.12, 0, 0],
          head: [0.12, 0, 0],
          upperArmL: [-0.65, 0, 0],
          forearmL: [0.35, 0, 0],
          upperArmR: [-0.5, 0, 0],
          forearmR: [0.45, 0, 0],
          thighL: [0.55, 0, 0],
          shinL: [-0.4, 0, 0],
          thighR: [0.4, 0, 0],
          shinR: [-0.3, 0, 0],
        },
      },
    ],
  },
  flight: {
    label: 'Wing Flap / Hover',
    durationFrames: 48,
    keyframes: [
      {
        frame: 0,
        interpolation: 'easeInOut',
        rootOffset: [0, 0.28, 0],
        boneRotations: {
          hips: [0.12, 0, 0],
          chest: [0.08, 0, 0],
          head: [-0.1, 0, 0],
          upperArmL: [0, 0, -0.72],
          forearmL: [0, 0, -0.35],
          upperArmR: [0, 0, 0.72],
          forearmR: [0, 0, 0.35],
          thighL: [0.35, 0, 0],
          thighR: [0.35, 0, 0],
        },
      },
      {
        frame: 24,
        interpolation: 'easeInOut',
        rootOffset: [0, 0.56, 0],
        boneRotations: {
          hips: [0.05, 0, 0],
          chest: [-0.06, 0, 0],
          head: [0.04, 0, 0],
          upperArmL: [0, 0, 0.65],
          forearmL: [0, 0, 0.38],
          upperArmR: [0, 0, -0.65],
          forearmR: [0, 0, -0.38],
          thighL: [0.55, 0, 0],
          thighR: [0.55, 0, 0],
        },
      },
      {
        frame: 48,
        interpolation: 'easeInOut',
        rootOffset: [0, 0.28, 0],
        boneRotations: {
          hips: [0.12, 0, 0],
          chest: [0.08, 0, 0],
          head: [-0.1, 0, 0],
          upperArmL: [0, 0, -0.72],
          forearmL: [0, 0, -0.35],
          upperArmR: [0, 0, 0.72],
          forearmR: [0, 0, 0.35],
          thighL: [0.35, 0, 0],
          thighR: [0.35, 0, 0],
        },
      },
    ],
  },
};

export async function exportSceneToGLB(
  rootGroup: THREE.Object3D,
  bonesMap: Map<string, THREE.Object3D>,
  keyframes: KeyframeEntry[],
  fps: number,
  clipName: string
): Promise<Blob> {
  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
  const tracks: THREE.KeyframeTrack[] = [];

  if (sorted.length > 0) {
    const times = sorted.map((k) => k.frame / Math.max(1, fps));

    const hipsNode = bonesMap.get('hips');
    if (hipsNode) {
      const basePos = hipsNode.userData.basePosition as THREE.Vector3 | undefined;
      const bx = basePos?.x ?? 0;
      const by = basePos?.y ?? 0.92;
      const bz = basePos?.z ?? 0;
      const posValues: number[] = [];
      for (const k of sorted) {
        posValues.push(bx + k.rootOffset[0], by + k.rootOffset[1], bz + k.rootOffset[2]);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${hipsNode.name}.position`, times, posValues));
    }

    for (const [boneId, boneNode] of bonesMap.entries()) {
      const quatValues: number[] = [];
      const q = new THREE.Quaternion();
      const e = new THREE.Euler(0, 0, 0, 'XYZ');
      for (const k of sorted) {
        const rot = k.boneRotations[boneId] ?? [0, 0, 0];
        e.set(rot[0], rot[1], rot[2], 'XYZ');
        q.setFromEuler(e);
        quatValues.push(q.x, q.y, q.z, q.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${boneNode.name}.quaternion`, times, quatValues));
    }
  }

  const duration = sorted.length > 0 ? sorted[sorted.length - 1].frame / Math.max(1, fps) : 1;
  const clip = new THREE.AnimationClip(clipName || 'Axumi_Take', duration, tracks);

  const exporter = new GLTFExporter();
  return new Promise((resolve, reject) => {
    exporter.parse(
      rootGroup,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(new Blob([result], { type: 'model/gltf-binary' }));
        } else {
          const json = JSON.stringify(result);
          resolve(new Blob([json], { type: 'model/gltf+json' }));
        }
      },
      (error) => reject(error),
      { binary: true, animations: tracks.length > 0 ? [clip] : [] }
    );
  });
}
