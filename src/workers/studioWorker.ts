import type { AnimationTransferOptions, BoneRotationEuler, KeyframeEntry } from '../types/studio';

type WorkerRequest =
  | {
      id: number;
      type: 'retarget-keyframes';
      payload: {
        sourceKeyframes: KeyframeEntry[];
        options: AnimationTransferOptions;
        targetDurationFrames?: number;
      };
    }
  | {
      id: number;
      type: 'serialize-project';
      payload: unknown;
    };

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function retargetInWorker(
  sourceKeyframes: KeyframeEntry[],
  options: AnimationTransferOptions,
  targetDurationFrames?: number
): KeyframeEntry[] {
  const { sourceProfile, targetProfile, matchStride, armClearance, massInertia } = options;
  const srcHeight = Math.max(0.4, sourceProfile.heightScale);
  const tgtHeight = Math.max(0.4, targetProfile.heightScale);
  const srcLimb = Math.max(0.4, sourceProfile.limbLength);
  const tgtLimb = Math.max(0.4, targetProfile.limbLength);

  const heightRatio = tgtHeight / srcHeight;
  const legReachRatio = (tgtHeight * tgtLimb) / (srcHeight * srcLimb);
  const strideAngleFactor = matchStride
    ? clamp(Math.pow(1 / Math.max(0.5, legReachRatio), 0.25), 0.76, 1.32)
    : 1.0;

  const widthDelta =
    (targetProfile.torsoWidth / Math.max(0.5, sourceProfile.torsoWidth) - 1) * 0.24 +
    (targetProfile.shoulderWidth / Math.max(0.5, sourceProfile.shoulderWidth) - 1) * 0.14;
  const armOutwardOffset = armClearance ? clamp(widthDelta, -0.18, 0.36) : 0;
  const inertiaScale = clamp(massInertia || 1, 0.65, 1.45);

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
        rz = clamp(rz + armOutwardOffset, -2.5, 2.5);
      } else if (boneId === 'upperArmR') {
        rz = clamp(rz - armOutwardOffset, -2.5, 2.5);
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

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'retarget-keyframes') {
      const result = retargetInWorker(
        msg.payload.sourceKeyframes,
        msg.payload.options,
        msg.payload.targetDurationFrames
      );
      self.postMessage({ id: msg.id, ok: true, result });
    } else if (msg.type === 'serialize-project') {
      const result = JSON.stringify(msg.payload, null, 2);
      self.postMessage({ id: msg.id, ok: true, result });
    }
  } catch (err) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Worker processing failed',
    });
  }
};
