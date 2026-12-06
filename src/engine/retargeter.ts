import * as THREE from 'three';
import type {
  AnimationTransferOptions,
  BoneRotationEuler,
  CharacterBlueprint,
  CharacterSizeProfile,
  KeyframeEntry,
} from '../types/studio';

export const CHARACTER_SIZE_PRESETS: CharacterSizeProfile[] = [
  {
    id: 'chibi',
    label: 'Chibi / Mini (0.72x)',
    heightScale: 0.72,
    limbLength: 0.78,
    torsoWidth: 0.95,
    shoulderWidth: 0.9,
  },
  {
    id: 'agile',
    label: 'Agile / Slender (0.94x)',
    heightScale: 0.94,
    limbLength: 1.04,
    torsoWidth: 0.85,
    shoulderWidth: 0.9,
  },
  {
    id: 'standard',
    label: 'Standard Hero (1.0x)',
    heightScale: 1.0,
    limbLength: 1.0,
    torsoWidth: 1.0,
    shoulderWidth: 1.0,
  },
  {
    id: 'tall',
    label: 'Tall Heroic (1.22x)',
    heightScale: 1.22,
    limbLength: 1.18,
    torsoWidth: 1.05,
    shoulderWidth: 1.12,
  },
  {
    id: 'titan',
    label: 'Heavy Titan / Mecha (1.42x)',
    heightScale: 1.42,
    limbLength: 1.25,
    torsoWidth: 1.32,
    shoulderWidth: 1.38,
  },
];

export function profileFromCharacter(bp: CharacterBlueprint, label?: string): CharacterSizeProfile {
  return {
    id: 'current',
    label: label || `${bp.name} (${(bp.proportions.heightScale || 1).toFixed(2)}x)`,
    heightScale: bp.proportions.heightScale || 1,
    limbLength: bp.proportions.limbLength || 1,
    torsoWidth: bp.proportions.torsoWidth || 1,
    shoulderWidth: bp.proportions.shoulderWidth || 1,
  };
}

/**
 * Retargets keyframe animation across characters of different heights, limb lengths,
 * torso widths, and shoulder proportions without limb-clipping or foot sliding.
 */
export function retargetKeyframesBetweenSizes(
  sourceKeyframes: KeyframeEntry[],
  options: AnimationTransferOptions,
  targetDurationFrames?: number
): KeyframeEntry[] {
  const { sourceProfile, targetProfile, matchStride, armClearance, massInertia } = options;

  const srcHeight = Math.max(0.4, sourceProfile.heightScale);
  const tgtHeight = Math.max(0.4, targetProfile.heightScale);
  const srcLimb = Math.max(0.4, sourceProfile.limbLength);
  const tgtLimb = Math.max(0.4, targetProfile.limbLength);

  // Leg reach multiplier scales root Y/Z/X translations so jumps and crouches fit target height
  const heightRatio = tgtHeight / srcHeight;
  const legReachRatio = (tgtHeight * tgtLimb) / (srcHeight * srcLimb);

  // Stride angle adjustment: shorter legs take slightly wider swing angles to cover ground; taller legs take slightly calmer swing
  const strideAngleFactor = matchStride
    ? THREE.MathUtils.clamp(Math.pow(1 / Math.max(0.5, legReachRatio), 0.25), 0.76, 1.32)
    : 1.0;

  // Shoulder/torso clearance delta prevents arms from clipping into wider mecha/titan chests
  const widthDelta =
    (targetProfile.torsoWidth / Math.max(0.5, sourceProfile.torsoWidth) - 1) * 0.24 +
    (targetProfile.shoulderWidth / Math.max(0.5, sourceProfile.shoulderWidth) - 1) * 0.14;
  const armOutwardOffset = armClearance ? THREE.MathUtils.clamp(widthDelta, -0.18, 0.36) : 0;

  // Mass inertia slightly exaggerates or calms torso lean & follow-through
  const inertiaScale = THREE.MathUtils.clamp(massInertia || 1, 0.65, 1.45);

  const sorted = [...sourceKeyframes].sort((a, b) => a.frame - b.frame);
  const srcMaxFrame = sorted.length > 0 ? Math.max(1, sorted[sorted.length - 1].frame) : 60;
  const frameStretch =
    targetDurationFrames && targetDurationFrames > 0 ? targetDurationFrames / srcMaxFrame : 1;

  return sorted.map((kf, idx) => {
    const nextRotations: Record<string, BoneRotationEuler> = {};

    for (const [boneId, euler] of Object.entries(kf.boneRotations)) {
      let [rx, ry, rz] = euler;

      if (boneId === 'thighL' || boneId === 'thighR' || boneId === 'shinL' || boneId === 'shinR') {
        rx *= strideAngleFactor;
      }

      if (boneId === 'spine' || boneId === 'chest' || boneId === 'neck') {
        rx *= inertiaScale;
        ry *= inertiaScale;
      }

      if (boneId === 'upperArmL') {
        // Positive Z rotates left arm outward away from torso
        rz = THREE.MathUtils.clamp(rz + armOutwardOffset, -2.5, 2.5);
      } else if (boneId === 'upperArmR') {
        // Negative Z rotates right arm outward away from torso
        rz = THREE.MathUtils.clamp(rz - armOutwardOffset, -2.5, 2.5);
      }

      nextRotations[boneId] = [
        Number(rx.toFixed(4)),
        Number(ry.toFixed(4)),
        Number(rz.toFixed(4)),
      ];
    }

    const scaledOffset: [number, number, number] = [
      Number((kf.rootOffset[0] * heightRatio).toFixed(4)),
      Number((kf.rootOffset[1] * legReachRatio).toFixed(4)),
      Number((kf.rootOffset[2] * legReachRatio).toFixed(4)),
    ];

    return {
      id: `kf_xfer_${Date.now()}_${idx}`,
      frame: Math.round(kf.frame * frameStretch),
      interpolation: kf.interpolation,
      rootOffset: scaledOffset,
      boneRotations: nextRotations,
    };
  });
}
