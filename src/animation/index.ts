export {
  evaluateKeyframesAtFrame,
  evaluateObjectTransformsAtFrame,
  evaluateCameraAtFrame,
  buildShapeMotionKeyframes,
  MOTION_PRESETS,
  type EvaluatedPose,
  type EvaluatedCameraState,
  type ShapeAnimationPresetKey,
} from '../engine/interpolation';
export { studioAudioEngine, BUILTIN_SFX_CATALOG } from '../engine/audioEngine';
export { retargetKeyframesAsync } from '../workers/workerClient';
