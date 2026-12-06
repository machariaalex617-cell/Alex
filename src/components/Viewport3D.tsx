import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  buildRiggedCharacter,
  extractSculptDeltas,
  prepareSculptableMeshes,
  resetSculptedMeshes,
  type BuiltRigCharacter,
  type CustomClothRuntimeAssets,
} from '../engine/characterBuilder';
import { buildStageBuilding, buildStageMediaProp } from '../engine/buildingBuilder';
import { buildStageShape, type BuiltStageShape } from '../engine/shapeBuilder';
import { studioAudioEngine } from '../engine/audioEngine';
import {
  evaluateCameraAtFrame,
  evaluateKeyframesAtFrame,
  evaluateObjectTransformsAtFrame,
  exportSceneToGLB,
} from '../engine/interpolation';
import {
  updateOrthographicFrustum,
  type CameraProjectionMode,
} from '../camera/cameraUtils';
import { disposeObject3D } from '../core/studioUtils';
import type {
  AspectRatioPreset,
  BoneRotationEuler,
  CameraKeyframeEntry,
  CharacterBlueprint,
  KeyframeEntry,
  MoveAreaMode,
  SculptToolState,
  StageBackdropConfig,
  StageBuildingInstance,
  StageLightingConfig,
  StageMediaProp,
  StageShapeObject,
  TransformGizmoMode,
  ViewportComment,
  ViewportShadingMode,
} from '../types/studio';

export type CameraPreset = 'hero' | 'front' | 'side' | 'top';
export type LightingPreset = 'studio' | 'sunset' | 'cyber';

export interface CompanionRenderEntry {
  id: string;
  character: CharacterBlueprint;
  keyframes: KeyframeEntry[];
  stagePosition: [number, number, number];
  stageRotationY: number;
  visible: boolean;
  sculptDeltas?: Record<string, number[]>;
  uploadedRig?: BuiltRigCharacter | null;
}

export interface Viewport3DHandle {
  captureFrameDataUrl: (mimeType?: 'image/jpeg' | 'image/png') => string;
  startVideoRecording: () => { stop: () => Promise<Blob> } | null;
  exportGLB: (
    clipName: string,
    keyframes: KeyframeEntry[],
    fps: number,
    scaleMultiplier?: number
  ) => Promise<Blob>;
  setCameraPreset: (preset: CameraPreset) => void;
  focusSelected: () => void;
  getCameraState: () => {
    position: [number, number, number];
    target: [number, number, number];
    fov: number;
  } | null;
  resetSculpt: () => void;
}

interface Viewport3DProps {
  character: CharacterBlueprint;
  activeStageTransform?: {
    position: [number, number, number];
    rotationY: number;
    visible: boolean;
  };
  companionCharacters?: CompanionRenderEntry[];
  customClothAssets: CustomClothRuntimeAssets;
  uploadedRig: BuiltRigCharacter | null;
  stageBuildings: StageBuildingInstance[];
  stageProps?: StageMediaProp[];
  stageShapes?: StageShapeObject[];
  stageBackdrop?: StageBackdropConfig;
  keyframes: KeyframeEntry[];
  stageKeyframes?: KeyframeEntry[];
  cameraKeyframes?: CameraKeyframeEntry[];
  animateCamera?: boolean;
  currentFrame: number;
  isPlaying: boolean;
  manualPoseOverride: {
    rootOffset: [number, number, number];
    boneRotations: Record<string, BoneRotationEuler>;
  } | null;
  selectedBoneId: string;
  selectedPartId?: string | null;
  selectedObjectId?: string | null;
  moveArea?: MoveAreaMode;
  gizmoMode: TransformGizmoMode;
  transformSpace?: 'local' | 'world';
  snapToGrid?: boolean;
  viewportShading?: ViewportShadingMode;
  showRigXray: boolean;
  showOnionSkin: boolean;
  cameraProjection?: CameraProjectionMode;
  lightingPreset: LightingPreset;
  lightingConfig?: StageLightingConfig;
  aspectRatio?: AspectRatioPreset;
  sculptTool: SculptToolState;
  sculptDeltas?: Record<string, number[]>;
  pinCommentMode: boolean;
  comments: ViewportComment[];
  onSelectBone: (boneId: string) => void;
  onSelectPart?: (partId: string | null) => void;
  onSelectObject?: (objectId: string | null) => void;
  onBonePoseEdit: (boneId: string, rotation: BoneRotationEuler, rootOffset?: [number, number, number]) => void;
  onMultiBonePoseEdit?: (rotationsPatch: Record<string, BoneRotationEuler>, rootOffset?: [number, number, number]) => void;
  onUpdateObjectTransform?: (
    objectId: string,
    position: [number, number, number],
    rotationY: number,
    rotationEuler?: [number, number, number],
    scale?: [number, number, number]
  ) => void;
  onSculptCommit: (deltas: Record<string, number[]>) => void;
  onViewportPinClick: (anchor3D: { x: number; y: number; z: number }) => void;
  onSelectComment: (comment: ViewportComment) => void;
}

const _projVec = new THREE.Vector3();

function isTargetInArea(id: string, area: MoveAreaMode): boolean {
  if (area === 'all') return true;
  if (area === 'head') return id === 'head' || id === 'neck';
  if (area === 'upperBody') return id === 'chest' || id === 'spine';
  if (area === 'hands') {
    return (
      id.includes('upperArm') ||
      id.includes('forearm') ||
      id.includes('hand')
    );
  }
  if (area === 'lowerBody') {
    return (
      id === 'hips' ||
      id.includes('thigh') ||
      id.includes('shin') ||
      id.includes('foot')
    );
  }
  return false;
}

function solveLimbWholePartIK(
  rig: BuiltRigCharacter,
  partId: string,
  targetWorld: THREE.Vector3
): Record<string, BoneRotationEuler> | null {
  const handle = rig.partHandles.find((h) => h.userData.partHandleId === partId);
  let rootId = handle?.userData.chainRootId as string | undefined;
  let midId = (handle?.userData.chainMidId as string | null | undefined) ?? null;
  let endOffsetY = typeof handle?.userData.endLocalOffsetY === 'number' ? handle.userData.endLocalOffsetY : -0.12;
  let isArm = Boolean(handle?.userData.isArm);

  // Also support end-effector IK (hands / feet) when selected as ik_handL/R or ik_footL/R
  if (!handle) {
    if (partId === 'ik_handL' || partId === 'ik_handR') {
      const s = partId.endsWith('L') ? 'L' : 'R';
      rootId = `upperArm${s}`;
      midId = `forearm${s}`;
      const handNode = rig.bonesMap.get(`hand${s}`);
      endOffsetY = handNode ? handNode.position.y : -0.24;
      isArm = true;
    } else if (partId === 'ik_footL' || partId === 'ik_footR') {
      const s = partId.endsWith('L') ? 'L' : 'R';
      rootId = `thigh${s}`;
      midId = `shin${s}`;
      const footNode = rig.bonesMap.get(`foot${s}`);
      endOffsetY = footNode ? footNode.position.y : -0.39;
      isArm = false;
    }
  }

  if (!rootId) return null;
  const rootBone = rig.bonesMap.get(rootId);
  if (!rootBone || !rootBone.parent) return null;

  rootBone.parent.updateWorldMatrix(true, false);
  const targetInParent = rootBone.parent.worldToLocal(targetWorld.clone());
  const vec = targetInParent.sub(rootBone.position);
  if (vec.lengthSq() < 1e-6) return null;
  const targetDir = vec.clone().normalize();
  const downAxis = new THREE.Vector3(0, -1, 0);

  // 1-bone segment aim (upperArm or thigh midpoint)
  if (!midId) {
    const q = new THREE.Quaternion().setFromUnitVectors(downAxis, targetDir);
    rootBone.quaternion.copy(q);
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
    return {
      [rootId]: [e.x, e.y, e.z],
    };
  }

  // 2-bone analytical IK (moves elbow+wrist or knee+ankle together as one whole chain!)
  const midBone = rig.bonesMap.get(midId);
  if (!midBone) return null;

  const l1 = Math.max(0.05, midBone.position.length());
  const l2 = Math.max(0.04, Math.abs(endOffsetY));
  const minDist = Math.abs(l1 - l2) + 0.015;
  const maxDist = l1 + l2 - 0.005;
  const dist = THREE.MathUtils.clamp(vec.length(), minDist, maxDist);

  const cosAlpha = THREE.MathUtils.clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const cosBeta = THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - dist * dist) / (2 * l1 * l2), -1, 1);

  const alpha = Math.acos(cosAlpha);
  const interiorBeta = Math.acos(cosBeta);
  const bendAngle = Math.PI - interiorBeta;

  // Arms bend forward (+Z => negative X rotation on forearm, positive alpha offset on upperArm)
  // Legs bend backward (-Z => positive X rotation on shin, negative alpha offset on thigh)
  const midRx = isArm ? -bendAngle : bendAngle;
  const rootOffsetRx = isArm ? alpha : -alpha;

  const qAim = new THREE.Quaternion().setFromUnitVectors(downAxis, targetDir);
  const qBend = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rootOffsetRx);
  const qRoot = qAim.multiply(qBend);

  rootBone.quaternion.copy(qRoot);
  midBone.rotation.set(midRx, 0, 0, 'XYZ');

  const eRoot = new THREE.Euler().setFromQuaternion(qRoot, 'XYZ');
  return {
    [rootId]: [eRoot.x, eRoot.y, eRoot.z],
    [midId]: [midRx, 0, 0],
  };
}

function applyBrushToMesh(
  mesh: THREE.Mesh,
  worldPoint: THREE.Vector3,
  worldDragDelta: THREE.Vector3,
  brush: SculptToolState['brush'],
  radius: number,
  strength: number
): boolean {
  const posAttr = mesh.geometry?.attributes?.position;
  const normAttr = mesh.geometry?.attributes?.normal;
  if (!posAttr) return false;

  mesh.updateWorldMatrix(true, false);
  const invMat = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  const localCenter = worldPoint.clone().applyMatrix4(invMat);

  // Estimate scale factor from matrixWorld so radius stays consistent in world meters
  const worldScale = new THREE.Vector3();
  mesh.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), worldScale);
  const avgScale = Math.max(0.2, (worldScale.x + worldScale.y + worldScale.z) / 3);
  const localRadius = radius / avgScale;
  const r2 = localRadius * localRadius;

  const localDrag = worldDragDelta.clone().transformDirection(invMat).multiplyScalar(worldDragDelta.length() / avgScale);

  const count = posAttr.count;
  let modified = false;

  // For smooth brush, first gather vertices inside radius
  const affectedIndices: number[] = [];
  const vxArr = posAttr.array as Float32Array;
  const nArr = normAttr ? (normAttr.array as Float32Array) : null;

  for (let i = 0; i < count; i++) {
    const b = i * 3;
    const dx = vxArr[b] - localCenter.x;
    const dy = vxArr[b + 1] - localCenter.y;
    const dz = vxArr[b + 2] - localCenter.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 <= r2) {
      affectedIndices.push(i);
    }
  }

  if (affectedIndices.length === 0) return false;

  if (brush === 'smooth') {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const i of affectedIndices) {
      const b = i * 3;
      cx += vxArr[b];
      cy += vxArr[b + 1];
      cz += vxArr[b + 2];
    }
    cx /= affectedIndices.length;
    cy /= affectedIndices.length;
    cz /= affectedIndices.length;

    for (const i of affectedIndices) {
      const b = i * 3;
      const dist = Math.hypot(vxArr[b] - localCenter.x, vxArr[b + 1] - localCenter.y, vxArr[b + 2] - localCenter.z);
      const w = 0.5 * (1 + Math.cos((Math.PI * dist) / localRadius));
      const factor = Math.min(0.45, 0.25 * strength * w);
      vxArr[b] += (cx - vxArr[b]) * factor;
      vxArr[b + 1] += (cy - vxArr[b + 1]) * factor;
      vxArr[b + 2] += (cz - vxArr[b + 2]) * factor;
      modified = true;
    }
  } else {
    const pushAmt = (0.015 * strength) / avgScale;
    for (const i of affectedIndices) {
      const b = i * 3;
      const dist = Math.hypot(vxArr[b] - localCenter.x, vxArr[b + 1] - localCenter.y, vxArr[b + 2] - localCenter.z);
      const w = 0.5 * (1 + Math.cos((Math.PI * dist) / localRadius));

      if (brush === 'grab') {
        vxArr[b] += localDrag.x * w * strength;
        vxArr[b + 1] += localDrag.y * w * strength;
        vxArr[b + 2] += localDrag.z * w * strength;
        modified = true;
      } else if (nArr) {
        const sign = brush === 'carve' ? -1 : 1;
        vxArr[b] += nArr[b] * sign * pushAmt * w;
        vxArr[b + 1] += nArr[b + 1] * sign * pushAmt * w;
        vxArr[b + 2] += nArr[b + 2] * sign * pushAmt * w;
        modified = true;
      }
    }
  }

  if (modified) {
    posAttr.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingSphere();
  }
  return modified;
}

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(function Viewport3D(
  {
    character,
    activeStageTransform,
    companionCharacters = [],
    customClothAssets,
    uploadedRig,
    stageBuildings,
    stageProps = [],
    stageShapes = [],
    stageBackdrop,
    keyframes,
    stageKeyframes,
    cameraKeyframes = [],
    animateCamera = true,
    currentFrame,
    isPlaying,
    manualPoseOverride,
    selectedBoneId,
    selectedPartId = null,
    selectedObjectId = null,
    moveArea = 'all',
    gizmoMode,
    transformSpace = 'local',
    snapToGrid = false,
    viewportShading = 'rendered',
    showRigXray,
    showOnionSkin,
    cameraProjection = 'perspective',
    lightingPreset,
    lightingConfig,
    aspectRatio = 'free',
    sculptTool,
    sculptDeltas,
    pinCommentMode,
    comments,
    onSelectBone,
    onSelectPart,
    onSelectObject,
    onBonePoseEdit,
    onMultiBonePoseEdit,
    onUpdateObjectTransform,
    onSculptCommit,
    onViewportPinClick,
    onSelectComment,
  },
  ref
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [commentPins, setCommentPins] = useState<Array<{ id: string; x: number; y: number; visible: boolean; comment: ViewportComment }>>([]);

  // Mutable refs so the WebGL loop never restarts on UI state changes
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoCameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const activeCameraRef = useRef<THREE.PerspectiveCamera | THREE.OrthographicCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const transformRef = useRef<TransformControls | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const cameraProjectionRef = useRef<CameraProjectionMode>('perspective');
  const ikTargetRef = useRef<THREE.Group | null>(null);
  const brushRingRef = useRef<THREE.Mesh | null>(null);
  const activeRigRef = useRef<BuiltRigCharacter | null>(null);
  const onionRigRef = useRef<BuiltRigCharacter | null>(null);
  const lastCommittedSculptRef = useRef<Record<string, number[]> | undefined>(undefined);
  const companionsGroupRef = useRef<THREE.Group | null>(null);
  const companionBuiltRef = useRef<Array<{ entry: CompanionRenderEntry; rig: BuiltRigCharacter; ownsDispose: boolean }>>([]);
  const buildingsGroupRef = useRef<THREE.Group | null>(null);
  const buildingGroupsMapRef = useRef<Map<string, THREE.Group>>(new Map());
  const buildingDisposablesRef = useRef<Array<() => void>>([]);
  const shapeBuiltMapRef = useRef<Map<string, { shape: StageShapeObject; built: BuiltStageShape }>>(new Map());
  const shadingMaterialsRef = useRef<{
    solid: THREE.MeshLambertMaterial;
    clay: THREE.MeshStandardMaterial;
    wireframe: THREE.MeshBasicMaterial;
  } | null>(null);
  const pendingObjectTransformRef = useRef<{
    id: string;
    position: [number, number, number];
    rotationY: number;
    rotationEuler: [number, number, number];
    scale: [number, number, number];
  } | null>(null);
  const lightsRef = useRef<{
    key: THREE.DirectionalLight;
    fill: THREE.HemisphereLight;
    rim: THREE.DirectionalLight;
  } | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const groundRef = useRef<THREE.Mesh | null>(null);
  const backdropVideoRef = useRef<HTMLVideoElement | null>(null);
  const backdropTextureRef = useRef<THREE.Texture | null>(null);
  const cameraTargetRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const smoothedMouthRef = useRef(0);
  const isSoftwareGlRef = useRef(false);
  const gizmoWasDraggingRef = useRef(false);

  const propsRef = useRef({
    character,
    selectedBoneId,
    selectedPartId,
    selectedObjectId,
    moveArea,
    stageShapes,
    onSelectBone,
    onSelectPart,
    onSelectObject,
    onBonePoseEdit,
    onMultiBonePoseEdit,
    onUpdateObjectTransform,
    onSculptCommit,
    onViewportPinClick,
    pinCommentMode,
    sculptTool,
    comments,
    isPlaying,
  });
  propsRef.current = {
    character,
    selectedBoneId,
    selectedPartId,
    selectedObjectId,
    moveArea,
    stageShapes,
    onSelectBone,
    onSelectPart,
    onSelectObject,
    onBonePoseEdit,
    onMultiBonePoseEdit,
    onUpdateObjectTransform,
    onSculptCommit,
    onViewportPinClick,
    pinCommentMode,
    sculptTool,
    comments,
    isPlaying,
  };

  useImperativeHandle(ref, () => ({
    captureFrameDataUrl: (mimeType: 'image/jpeg' | 'image/png' = 'image/jpeg') => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = activeCameraRef.current || cameraRef.current;
      if (!renderer || !scene || !camera) return '';
      if (brushRingRef.current) brushRingRef.current.visible = false;
      renderer.render(scene, camera);

      const srcCanvas = renderer.domElement;
      const ratioMap: Record<AspectRatioPreset, number | null> = {
        free: null,
        '16:9': 16 / 9,
        '9:16': 9 / 16,
        '1:1': 1,
        '4:5': 4 / 5,
        '21:9': 21 / 9,
      };
      const targetRatio = ratioMap[aspectRatio];
      const quality = mimeType === 'image/jpeg' ? 0.92 : undefined;
      if (!targetRatio) {
        return srcCanvas.toDataURL(mimeType, quality);
      }

      const sw = srcCanvas.width;
      const sh = srcCanvas.height;
      const currentRatio = sw / Math.max(1, sh);
      let cropW = sw;
      let cropH = sh;
      if (currentRatio > targetRatio) {
        cropW = Math.round(sh * targetRatio);
      } else {
        cropH = Math.round(sw / targetRatio);
      }
      const sx = Math.round((sw - cropW) / 2);
      const sy = Math.round((sh - cropH) / 2);
      const outCanvas = document.createElement('canvas');
      outCanvas.width = Math.max(1, cropW);
      outCanvas.height = Math.max(1, cropH);
      const ctx = outCanvas.getContext('2d');
      if (!ctx) return srcCanvas.toDataURL(mimeType, quality);
      ctx.drawImage(srcCanvas, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
      return outCanvas.toDataURL(mimeType, quality);
    },
    startVideoRecording: () => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = activeCameraRef.current || cameraRef.current;
      if (!renderer || !scene || !camera || typeof MediaRecorder === 'undefined') return null;

      const srcCanvas = renderer.domElement;
      const ratioMap: Record<AspectRatioPreset, number | null> = {
        free: null,
        '16:9': 16 / 9,
        '9:16': 9 / 16,
        '1:1': 1,
        '4:5': 4 / 5,
        '21:9': 21 / 9,
      };
      const targetRatio = ratioMap[aspectRatio];
      const sw = srcCanvas.width;
      const sh = srcCanvas.height;
      const currentRatio = sw / Math.max(1, sh);
      let cropW = sw;
      let cropH = sh;
      if (targetRatio) {
        if (currentRatio > targetRatio) {
          cropW = Math.round(sh * targetRatio);
        } else {
          cropH = Math.round(sw / targetRatio);
        }
      }
      // Ensure even dimensions for WebM/VP8/VP9 encoders
      cropW = Math.max(2, cropW - (cropW % 2));
      cropH = Math.max(2, cropH - (cropH % 2));
      const sx = Math.round((sw - cropW) / 2);
      const sy = Math.round((sh - cropH) / 2);

      const recCanvas = document.createElement('canvas');
      recCanvas.width = cropW;
      recCanvas.height = cropH;
      const ctx = recCanvas.getContext('2d');
      if (!ctx) return null;

      const stream = recCanvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
          ? 'video/webm;codecs=vp8'
          : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_500_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      let active = true;
      let raf = 0;
      const pump = () => {
        if (!active) return;
        const liveCam = activeCameraRef.current || cameraRef.current || camera;
        renderer.render(scene, liveCam);
        ctx.drawImage(srcCanvas, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
        raf = requestAnimationFrame(pump);
      };
      recorder.start(100);
      raf = requestAnimationFrame(pump);

      return {
        stop: () =>
          new Promise<Blob>((resolve) => {
            active = false;
            cancelAnimationFrame(raf);
            recorder.onstop = () => {
              stream.getTracks().forEach((t) => t.stop());
              resolve(new Blob(chunks, { type: mimeType }));
            };
            if (recorder.state !== 'inactive') {
              recorder.stop();
            } else {
              resolve(new Blob(chunks, { type: mimeType }));
            }
          }),
      };
    },
    exportGLB: async (
      clipName: string,
      kfs: KeyframeEntry[],
      fps: number,
      scaleMultiplier = 1
    ) => {
      const rig = activeRigRef.current;
      if (!rig) throw new Error('No 3D character loaded to export.');
      const prevScale = rig.rootGroup.scale.clone();
      const hiddenHelpers = [...rig.jointHelpers, ...rig.partHandles, ...rig.boneHelpers].map((h) => ({
        h,
        vis: h.visible,
      }));
      hiddenHelpers.forEach(({ h }) => {
        h.visible = false;
      });
      if (scaleMultiplier !== 1) {
        rig.rootGroup.scale.multiplyScalar(scaleMultiplier);
      }
      try {
        return await exportSceneToGLB(rig.rootGroup, rig.bonesMap, kfs, fps, clipName);
      } finally {
        rig.rootGroup.scale.copy(prevScale);
        hiddenHelpers.forEach(({ h, vis }) => {
          h.visible = vis;
        });
      }
    },
    setCameraPreset: (preset: CameraPreset) => {
      const target = new THREE.Vector3(0, 1.0, 0);
      const pos = new THREE.Vector3(2.4, 1.85, 3.2);
      if (preset === 'front') pos.set(0, 1.35, 3.6);
      else if (preset === 'side') pos.set(3.6, 1.35, 0);
      else if (preset === 'top') {
        pos.set(0, 5.2, 0.25);
        target.set(0, 0.6, 0);
      }
      cameraTargetRef.current = { pos, target };
      requestRenderRef.current();
    },
    focusSelected: () => {
      const worldCenter = new THREE.Vector3(0, 1.0, 0);
      let found = false;
      if (propsRef.current.selectedObjectId) {
        const obj = buildingGroupsMapRef.current.get(propsRef.current.selectedObjectId);
        if (obj) {
          obj.getWorldPosition(worldCenter);
          found = true;
        }
      } else if (activeRigRef.current) {
        const b = activeRigRef.current.bonesMap.get(propsRef.current.selectedBoneId);
        if (b) {
          b.getWorldPosition(worldCenter);
          found = true;
        }
      }
      if (!found && activeRigRef.current) {
        activeRigRef.current.rootGroup.getWorldPosition(worldCenter);
        worldCenter.y += 1.0;
      }
      const cam = cameraRef.current;
      const offset = cam
        ? cam.position.clone().sub(controlsRef.current?.target ?? worldCenter).normalize().multiplyScalar(2.6)
        : new THREE.Vector3(1.8, 1.1, 2.0);
      if (offset.lengthSq() < 0.2) offset.set(1.8, 1.1, 2.0);
      cameraTargetRef.current = {
        pos: worldCenter.clone().add(offset),
        target: worldCenter,
      };
      requestRenderRef.current();
    },
    getCameraState: () => {
      const cam = activeCameraRef.current || cameraRef.current;
      const persp = cameraRef.current;
      const ctrl = controlsRef.current;
      if (!cam || !ctrl) return null;
      return {
        position: [
          Number(cam.position.x.toFixed(3)),
          Number(cam.position.y.toFixed(3)),
          Number(cam.position.z.toFixed(3)),
        ],
        target: [
          Number(ctrl.target.x.toFixed(3)),
          Number(ctrl.target.y.toFixed(3)),
          Number(ctrl.target.z.toFixed(3)),
        ],
        fov: Math.round(persp ? persp.fov : 42),
      };
    },
    resetSculpt: () => {
      const rig = activeRigRef.current;
      if (!rig) return;
      resetSculptedMeshes(rig.sculptMeshes);
      const empty = {};
      lastCommittedSculptRef.current = empty;
      propsRef.current.onSculptCommit(empty);
      requestRenderRef.current();
    },
  }));

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();
    isSoftwareGlRef.current = isSoftwareGl;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL unavailable.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context paused by browser.');
    };
    const onContextRestored = () => setWebglError(null);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x131417);
    scene.fog = new THREE.FogExp2(0x131417, 0.032);
    sceneRef.current = scene;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const initialAspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, initialAspect, 0.1, 120);
    camera.position.set(2.4, 1.85, 3.2);
    cameraRef.current = camera;

    const orthoCam = new THREE.OrthographicCamera(-2 * initialAspect, 2 * initialAspect, 2, -2, -30, 120);
    orthoCam.position.copy(camera.position);
    orthoCameraRef.current = orthoCam;
    activeCameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 1.0, 0);
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 1.1;
    controls.maxDistance = 24;
    controls.addEventListener('start', () => {
      cameraTargetRef.current = null;
    });
    controlsRef.current = controls;

    // 3-Point Studio Lighting
    const fillLight = new THREE.HemisphereLight(0xcbd5e1, 0x1e293b, 0.72);
    scene.add(fillLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.7);
    keyLight.position.set(4.5, 7, 5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 6;
    keyLight.shadow.camera.bottom = -6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.85);
    rimLight.position.set(-4, 4, -5);
    scene.add(rimLight);

    lightsRef.current = { key: keyLight, fill: fillLight, rim: rimLight };

    // Axumi-style studio grid & contact floor
    const grid = new THREE.GridHelper(24, 24, 0x334155, 0x1e222a);
    grid.position.y = 0.004;
    scene.add(grid);
    gridRef.current = grid;

    const groundGeo = new THREE.CircleGeometry(14, 48);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x17191e,
      roughness: 0.9,
      metalness: 0.05,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    groundRef.current = ground;

    const buildingsGroup = new THREE.Group();
    buildingsGroup.name = 'stage_buildings';
    scene.add(buildingsGroup);
    buildingsGroupRef.current = buildingsGroup;

    const companionsGroup = new THREE.Group();
    companionsGroup.name = 'stage_companions';
    scene.add(companionsGroup);
    companionsGroupRef.current = companionsGroup;

    // Invisible IK Target Pivot for moving mid-limb whole parts & hand/foot chains
    const ikTarget = new THREE.Group();
    ikTarget.name = 'ik_part_target';
    scene.add(ikTarget);
    ikTargetRef.current = ikTarget;

    // TransformControls Gizmo for bone posing, whole-part IK, and stage objects
    const tControls = new TransformControls(camera, renderer.domElement);
    tControls.setSize(0.75);
    tControls.setSpace('local');
    tControls.setMode('rotate');
    const gizmoHelper = tControls.getHelper();
    scene.add(gizmoHelper);
    transformRef.current = tControls;

    tControls.addEventListener('dragging-changed', (event) => {
      controls.enabled = !event.value;
      if (event.value) {
        gizmoWasDraggingRef.current = true;
      } else {
        window.setTimeout(() => {
          gizmoWasDraggingRef.current = false;
        }, 0);
      }
      if (!event.value && pendingObjectTransformRef.current) {
        const pending = pendingObjectTransformRef.current;
        pendingObjectTransformRef.current = null;
        propsRef.current.onUpdateObjectTransform?.(
          pending.id,
          pending.position,
          pending.rotationY,
          pending.rotationEuler,
          pending.scale
        );
      }
    });

    tControls.addEventListener('objectChange', () => {
      const obj = tControls.object;
      if (!obj) return;

      // Case 1: Stage Building / Object / Axumi Shape Move, Rotate, or Scale
      const buildingId = (obj.userData.stageShapeId || obj.userData.stageBuildingId) as string | undefined;
      if (buildingId) {
        pendingObjectTransformRef.current = {
          id: buildingId,
          position: [
            Number(obj.position.x.toFixed(3)),
            Number(obj.position.y.toFixed(3)),
            Number(obj.position.z.toFixed(3)),
          ],
          rotationY: Number(obj.rotation.y.toFixed(3)),
          rotationEuler: [
            Number(obj.rotation.x.toFixed(3)),
            Number(obj.rotation.y.toFixed(3)),
            Number(obj.rotation.z.toFixed(3)),
          ],
          scale: [
            Number(obj.scale.x.toFixed(3)),
            Number(obj.scale.y.toFixed(3)),
            Number(obj.scale.z.toFixed(3)),
          ],
        };
        return;
      }

      // Case 2: Whole-Part / Mid-Limb IK Handle (e.g. between elbow and wrist)
      if (obj === ikTarget) {
        const partId = ikTarget.userData.activePartId as string | undefined;
        const rig = activeRigRef.current;
        if (partId && rig) {
          const patch = solveLimbWholePartIK(rig, partId, ikTarget.position);
          if (patch) {
            propsRef.current.onMultiBonePoseEdit?.(patch);
          }
        }
        return;
      }

      // Case 3: Single Joint Rotation / Hips Root Translate
      const bId = obj.userData.boneId as string | undefined;
      if (!bId) return;
      const rot: BoneRotationEuler = [obj.rotation.x, obj.rotation.y, obj.rotation.z];
      let rootOffset: [number, number, number] | undefined;
      if (bId === 'hips' && obj.userData.basePosition instanceof THREE.Vector3) {
        const bp = obj.userData.basePosition;
        rootOffset = [obj.position.x - bp.x, obj.position.y - bp.y, obj.position.z - bp.z];
      }
      propsRef.current.onBonePoseEdit(bId, rot, rootOffset);
    });

    // Sculpting Brush Ring Cursor
    const brushRingGeo = new THREE.RingGeometry(0.85, 1.0, 32);
    const brushRingMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    });
    const brushRing = new THREE.Mesh(brushRingGeo, brushRingMat);
    brushRing.visible = false;
    brushRing.renderOrder = 998;
    scene.add(brushRing);
    brushRingRef.current = brushRing;

    // Raycaster for bone selection, 3D comment pinning, and vertex sculpting
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let isSculpting = false;
    let sculptStrokeModified = false;
    let lastSculptWorldPoint = new THREE.Vector3();
    let sculptDragPlane = new THREE.Plane();

    const applyStrokeAtPoint = (worldPt: THREE.Vector3, worldDelta: THREE.Vector3) => {
      const rig = activeRigRef.current;
      if (!rig) return;
      const st = propsRef.current.sculptTool;
      for (const m of rig.sculptMeshes) {
        if (applyBrushToMesh(m, worldPt, worldDelta, st.brush, st.radius, st.strength)) {
          sculptStrokeModified = true;
        }
      }
      if (st.mirrorX) {
        const mirroredPt = new THREE.Vector3(-worldPt.x, worldPt.y, worldPt.z);
        const mirroredDelta = new THREE.Vector3(-worldDelta.x, worldDelta.y, worldDelta.z);
        if (mirroredPt.distanceTo(worldPt) > 0.015) {
          for (const m of rig.sculptMeshes) {
            if (applyBrushToMesh(m, mirroredPt, mirroredDelta, st.brush, st.radius, st.strength)) {
              sculptStrokeModified = true;
            }
          }
        }
      }
    };

    const updatePointerFromEvent = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      updatePointerFromEvent(e);

      if (propsRef.current.sculptTool.enabled && e.button === 0) {
        const meshes = activeRigRef.current?.sculptMeshes || [];
        if (meshes.length > 0) {
          const camNow = activeCameraRef.current || camera;
          raycaster.layers.set(0);
          raycaster.setFromCamera(pointer, camNow);
          const hits = raycaster.intersectObjects(meshes, false);
          if (hits.length > 0) {
            isSculpting = true;
            sculptStrokeModified = false;
            controls.enabled = false;
            lastSculptWorldPoint.copy(hits[0].point);
            const camDir = new THREE.Vector3();
            camNow.getWorldDirection(camDir);
            sculptDragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hits[0].point);
            if (propsRef.current.sculptTool.brush !== 'grab') {
              applyStrokeAtPoint(hits[0].point, new THREE.Vector3());
              requestRenderRef.current();
            }
          }
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const st = propsRef.current.sculptTool;
      if (!st.enabled) {
        if (brushRing.visible) {
          brushRing.visible = false;
          requestRenderRef.current();
        }
        return;
      }
      updatePointerFromEvent(e);
      const camNow = activeCameraRef.current || camera;
      raycaster.layers.set(0);
      raycaster.setFromCamera(pointer, camNow);

      const meshes = activeRigRef.current?.sculptMeshes || [];
      const hits = meshes.length > 0 ? raycaster.intersectObjects(meshes, false) : [];
      if (hits.length > 0) {
        const hit = hits[0];
        brushRing.visible = true;
        brushRing.position.copy(hit.point);
        brushRing.scale.setScalar(st.radius);
        if (hit.face) {
          const worldNorm = hit.face.normal
            .clone()
            .transformDirection(hit.object.matrixWorld)
            .normalize();
          brushRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), worldNorm);
          brushRing.position.addScaledVector(worldNorm, 0.005);
        }
        requestRenderRef.current();
      } else if (brushRing.visible) {
        brushRing.visible = false;
        requestRenderRef.current();
      }

      if (isSculpting) {
        if (st.brush === 'grab') {
          const nextPt = new THREE.Vector3();
          if (raycaster.ray.intersectPlane(sculptDragPlane, nextPt)) {
            const delta = nextPt.clone().sub(lastSculptWorldPoint);
            applyStrokeAtPoint(lastSculptWorldPoint, delta);
            lastSculptWorldPoint.copy(nextPt);
            requestRenderRef.current();
          }
        } else if (hits.length > 0) {
          applyStrokeAtPoint(hits[0].point, new THREE.Vector3());
          requestRenderRef.current();
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (isSculpting) {
        isSculpting = false;
        controls.enabled = true;
        if (sculptStrokeModified && activeRigRef.current) {
          const deltas = extractSculptDeltas(activeRigRef.current.sculptMeshes);
          lastCommittedSculptRef.current = deltas;
          propsRef.current.onSculptCommit(deltas);
        }
        requestRenderRef.current();
        return;
      }

      if (propsRef.current.sculptTool.enabled) return;
      if (gizmoWasDraggingRef.current || tControls.dragging || tControls.axis !== null) {
        gizmoWasDraggingRef.current = false;
        return;
      }
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      updatePointerFromEvent(e);
      const camNow = activeCameraRef.current || camera;

      if (propsRef.current.pinCommentMode) {
        raycaster.layers.set(0);
        raycaster.setFromCamera(pointer, camNow);
        const rigRoot = activeRigRef.current?.rootGroup;
        const targets = rigRoot ? [rigRoot, ground] : [ground];
        const hits = raycaster.intersectObjects(targets, true);
        if (hits.length > 0) {
          const pt = hits[0].point;
          propsRef.current.onViewportPinClick({
            x: Number(pt.x.toFixed(2)),
            y: Number(pt.y.toFixed(2)),
            z: Number(pt.z.toFixed(2)),
          });
        }
        return;
      }

      const area = propsRef.current.moveArea;

      // Objects Mode: clicking selects a stage building, prop, or Axumi shape directly
      if (area === 'objects') {
        raycaster.layers.set(0);
        raycaster.setFromCamera(pointer, camNow);
        const searchRoots: THREE.Object3D[] = [buildingsGroup];
        for (const entry of shapeBuiltMapRef.current.values()) {
          if (entry.built.group.parent && entry.built.group.parent !== buildingsGroup) {
            searchRoots.push(entry.built.group);
          }
        }
        const objHits = raycaster.intersectObjects(searchRoots, true);
        if (objHits.length > 0) {
          let cur: THREE.Object3D | null = objHits[0].object;
          while (cur && !cur.userData.stageBuildingId && !cur.userData.stageShapeId) cur = cur.parent;
          const hitId = (cur?.userData.stageShapeId || cur?.userData.stageBuildingId) as string | undefined;
          if (hitId) {
            propsRef.current.onSelectObject?.(hitId);
          }
        }
        return;
      }

      // Priority 1: Check mid-limb whole-part diamonds, joint spheres & skeleton bone links (Layer 1)
      const rigVisible = activeRigRef.current?.rootGroup.visible !== false;
      const partHandles = rigVisible ? activeRigRef.current?.partHandles || [] : [];
      const jointHelpers = rigVisible ? activeRigRef.current?.jointHelpers || [] : [];
      const boneHelpers = rigVisible ? activeRigRef.current?.boneHelpers || [] : [];
      const allHandles = [...partHandles, ...jointHelpers, ...boneHelpers];
      if (allHandles.length > 0) {
        raycaster.layers.set(1);
        raycaster.setFromCamera(pointer, camNow);
        const hits = raycaster.intersectObjects(allHandles, false);
        if (hits.length > 0) {
          // Prefer a handle inside the chosen area filter if active
          const picked =
            hits.find((h) => {
              const id = (h.object.userData.partHandleId || h.object.userData.boneId) as string;
              return id && isTargetInArea(id, area);
            }) || hits[0];

          const partHandleId = picked.object.userData.partHandleId as string | undefined;
          if (partHandleId) {
            propsRef.current.onSelectObject?.(null);
            propsRef.current.onSelectPart?.(partHandleId);
            return;
          }
          const hitBoneId = picked.object.userData.boneId as string | undefined;
          if (hitBoneId) {
            propsRef.current.onSelectObject?.(null);
            propsRef.current.onSelectPart?.(null);
            propsRef.current.onSelectBone(hitBoneId);
            return;
          }
        }
      }

      // Priority 2: Click directly on character body meshes (head, hands, lower body, etc.) or stage objects
      raycaster.layers.set(0);
      raycaster.setFromCamera(pointer, camNow);
      const rigRoot = rigVisible ? activeRigRef.current?.rootGroup : undefined;
      const meshTargets: THREE.Object3D[] = [];
      if (rigRoot) meshTargets.push(rigRoot);
      if (area === 'all') {
        meshTargets.push(buildingsGroup);
        for (const entry of shapeBuiltMapRef.current.values()) {
          if (entry.built.group.parent && entry.built.group.parent !== buildingsGroup) {
            meshTargets.push(entry.built.group);
          }
        }
      }
      const meshHits = raycaster.intersectObjects(meshTargets, true);
      if (meshHits.length > 0) {
        let cur: THREE.Object3D | null = meshHits[0].object;
        while (cur) {
          const hitObjId = (cur.userData.stageShapeId || cur.userData.stageBuildingId) as string | undefined;
          if (hitObjId && area === 'all') {
            propsRef.current.onSelectObject?.(hitObjId);
            return;
          }
          const bt = cur.userData.boneTarget as string | undefined;
          if (bt) {
            propsRef.current.onSelectObject?.(null);
            if (bt.startsWith('mid_')) {
              propsRef.current.onSelectPart?.(bt);
            } else {
              propsRef.current.onSelectPart?.(null);
              propsRef.current.onSelectBone(bt);
            }
            return;
          }
          cur = cur.parent;
        }

        // Nearest-bone fallback for uploaded SkinnedMesh / 3D models clicked directly
        const hitObj = meshHits[0].object;
        if (rigRoot && activeRigRef.current && (hitObj === rigRoot || rigRoot.getObjectById(hitObj.id))) {
          const hitPt = meshHits[0].point;
          const bPos = new THREE.Vector3();
          let bestBoneId: string | null = null;
          let bestDistSq = Infinity;
          for (const [bId, bNode] of activeRigRef.current.bonesMap.entries()) {
            if (!isTargetInArea(bId, area)) continue;
            bNode.getWorldPosition(bPos);
            const dSq = hitPt.distanceToSquared(bPos);
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestBoneId = bId;
            }
          }
          if (bestBoneId) {
            propsRef.current.onSelectObject?.(null);
            propsRef.current.onSelectPart?.(null);
            propsRef.current.onSelectBone(bestBoneId);
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const aspect = w / h;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      updateOrthographicFrustum(orthoCam, aspect, orthoCam.position.distanceTo(controls.target));
      renderer.setSize(w, h);
      requestRenderRef.current();
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let lastPinSync = 0;
    let hadPins = false;
    let loopActive = false;
    let needsRender = true;

    const scheduleFrame = () => {
      if (disposed || loopActive) return;
      loopActive = true;
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    const requestRender = () => {
      needsRender = true;
      scheduleFrame();
    };
    requestRenderRef.current = requestRender;

    controls.addEventListener('change', requestRender);
    tControls.addEventListener('objectChange', requestRender);
    tControls.addEventListener('change', requestRender);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      loopActive = false;
      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      const renderCam = activeCameraRef.current || camera;
      let keepAlive = false;

      if (cameraTargetRef.current) {
        renderCam.position.x = THREE.MathUtils.damp(renderCam.position.x, cameraTargetRef.current.pos.x, 7, dt);
        renderCam.position.y = THREE.MathUtils.damp(renderCam.position.y, cameraTargetRef.current.pos.y, 7, dt);
        renderCam.position.z = THREE.MathUtils.damp(renderCam.position.z, cameraTargetRef.current.pos.z, 7, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, cameraTargetRef.current.target.x, 7, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, cameraTargetRef.current.target.y, 7, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, cameraTargetRef.current.target.z, 7, dt);
        if (renderCam.position.distanceTo(cameraTargetRef.current.pos) < 0.02) {
          cameraTargetRef.current = null;
        } else {
          keepAlive = true;
        }
        needsRender = true;
      }

      // Secondary spring motion on hair/cape/halo/foliage
      if (activeRigRef.current) {
        if (propsRef.current.isPlaying) {
          for (const springPart of activeRigRef.current.secondarySprings) {
            springPart.rotation.x = 0.16 + Math.sin(elapsed * 5.2) * 0.09;
          }
          keepAlive = true;
        } else if (propsRef.current.character.rigProfile === 'living-tree' && activeRigRef.current.secondarySprings.length > 0) {
          for (const springPart of activeRigRef.current.secondarySprings) {
            springPart.rotation.z = Math.sin(elapsed * 1.8) * 0.045;
          }
          keepAlive = true;
        }

        // Real-time audio lip-sync & eyebrow lift
        if (activeRigRef.current.updateFaceExpression) {
          const facial = propsRef.current.character.facial;
          const speechAmp =
            facial?.lipSyncEnabled !== false ? studioAudioEngine.getSpeechAmplitude() : 0;
          const manualOpen = facial?.mouthOpen ?? 0;
          const targetMouth = Math.min(1, Math.max(manualOpen, speechAmp * 1.45));
          const mouthDelta = Math.abs(targetMouth - smoothedMouthRef.current);
          if (speechAmp > 0.01 || mouthDelta > 0.005) {
            smoothedMouthRef.current = THREE.MathUtils.damp(
              smoothedMouthRef.current,
              targetMouth,
              18,
              dt
            );
            activeRigRef.current.updateFaceExpression(smoothedMouthRef.current, speechAmp * 0.45);
            needsRender = true;
            if (speechAmp > 0.01 || mouthDelta > 0.01) keepAlive = true;
          }
        }
      }

      // Passive Axumi shape spin/float modifiers when enabled
      for (const entry of shapeBuiltMapRef.current.values()) {
        if (!entry.shape.visible) continue;
        const { autoSpinY, autoFloat } = entry.shape.modifiers;
        if (autoSpinY) {
          entry.built.group.rotation.y += autoSpinY * dt;
          needsRender = true;
          keepAlive = true;
        }
        if (autoFloat > 0.001) {
          entry.built.group.position.y += Math.sin(elapsed * 2.4) * autoFloat * dt * 2.2;
          needsRender = true;
          keepAlive = true;
        }
      }

      if (backdropVideoRef.current && !backdropVideoRef.current.paused) {
        needsRender = true;
        keepAlive = true;
      }

      const controlsDamped = controls.update();
      if (controlsDamped) {
        needsRender = true;
        keepAlive = true;
      }

      if (needsRender) {
        needsRender = false;
        renderer.render(scene, renderCam);

        // Update projected 3D comment pins cleanly (~12fps)
        if (elapsed - lastPinSync > 0.08 && propsRef.current.comments.length > 0) {
          lastPinSync = elapsed;
          hadPins = true;
          const w = container?.clientWidth || 1;
          const h = container?.clientHeight || 1;
          const nextPins = propsRef.current.comments.slice(0, 12).map((c) => {
            _projVec.set(c.anchor3D.x, c.anchor3D.y, c.anchor3D.z).project(renderCam);
            const visible = _projVec.z < 1 && _projVec.z > -1;
            return {
              id: c.id,
              x: ((_projVec.x + 1) / 2) * w,
              y: ((-_projVec.y + 1) / 2) * h,
              visible,
              comment: c,
            };
          });
          setCommentPins(nextPins);
        } else if (propsRef.current.comments.length === 0 && hadPins) {
          hadPins = false;
          setCommentPins([]);
        }
      }

      if (keepAlive || propsRef.current.isPlaying) {
        scheduleFrame();
      }
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      tControls.removeEventListener('objectChange', requestRender);
      tControls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      if (backdropVideoRef.current) {
        backdropVideoRef.current.pause();
        backdropVideoRef.current.src = '';
        backdropVideoRef.current = null;
      }
      if (backdropTextureRef.current) {
        backdropTextureRef.current.dispose();
        backdropTextureRef.current = null;
      }
      gridRef.current = null;
      groundRef.current = null;
      for (const entry of shapeBuiltMapRef.current.values()) {
        entry.built.dispose();
      }
      shapeBuiltMapRef.current.clear();
      if (onionRigRef.current) {
        disposeObject3D(onionRigRef.current.rootGroup);
        onionRigRef.current.dispose();
        onionRigRef.current = null;
      }
      if (shadingMaterialsRef.current) {
        shadingMaterialsRef.current.solid.dispose();
        shadingMaterialsRef.current.clay.dispose();
        shadingMaterialsRef.current.wireframe.dispose();
        shadingMaterialsRef.current = null;
      }
      brushRingGeo.dispose();
      brushRingMat.dispose();
      tControls.dispose();
      controls.dispose();
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
      groundGeo.dispose();
      groundMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Switch seamlessly between Perspective and Orthographic cameras
  useEffect(() => {
    const persp = cameraRef.current;
    const ortho = orthoCameraRef.current;
    const controls = controlsRef.current;
    const tControls = transformRef.current;
    const container = mountRef.current;
    if (!persp || !ortho || !controls || !tControls || !container) return;

    const prevMode = cameraProjectionRef.current;
    if (prevMode === cameraProjection && activeCameraRef.current) {
      return;
    }
    cameraProjectionRef.current = cameraProjection;

    const aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
    if (cameraProjection === 'orthographic') {
      ortho.position.copy(persp.position);
      ortho.quaternion.copy(persp.quaternion);
      ortho.zoom = 1;
      updateOrthographicFrustum(ortho, aspect, ortho.position.distanceTo(controls.target));
      activeCameraRef.current = ortho;
      controls.object = ortho;
      tControls.camera = ortho;
    } else {
      persp.position.copy(ortho.position);
      persp.quaternion.copy(ortho.quaternion);
      persp.aspect = aspect;
      persp.updateProjectionMatrix();
      activeCameraRef.current = persp;
      controls.object = persp;
      tControls.camera = persp;
    }
    controls.update();
    requestRenderRef.current();
  }, [cameraProjection]);

  // Rebuild character when blueprint, cloth assets, uploaded model, or external sculpt deltas change
  useEffect(() => {
    const scene = sceneRef.current;
    const tControls = transformRef.current;
    if (!scene || !tControls) return;

    if (
      activeRigRef.current &&
      sculptDeltas &&
      sculptDeltas === lastCommittedSculptRef.current
    ) {
      return;
    }

    tControls.detach();

    if (activeRigRef.current) {
      scene.remove(activeRigRef.current.rootGroup);
      if (activeRigRef.current !== uploadedRig) {
        activeRigRef.current.dispose();
      }
      activeRigRef.current = null;
    }

    if (onionRigRef.current) {
      scene.remove(onionRigRef.current.rootGroup);
      disposeObject3D(onionRigRef.current.rootGroup);
      onionRigRef.current.dispose();
      onionRigRef.current = null;
    }

    let built: BuiltRigCharacter;
    if (uploadedRig) {
      prepareSculptableMeshes(uploadedRig.rootGroup, sculptDeltas);
      built = uploadedRig;
    } else {
      built = buildRiggedCharacter(character, customClothAssets, sculptDeltas);
    }
    scene.add(built.rootGroup);
    activeRigRef.current = built;

    // Build onion-skin ghost silhouette if procedural character
    if (!uploadedRig) {
      const ghost = buildRiggedCharacter(character);
      ghost.rootGroup.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = false;
          child.receiveShadow = false;
          child.material = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.16,
            depthWrite: false,
            wireframe: true,
          });
        }
      });
      ghost.jointHelpers.forEach((h) => (h.visible = false));
      ghost.boneHelpers.forEach((h) => (h.visible = false));
      ghost.partHandles.forEach((h) => (h.visible = false));
      ghost.rootGroup.visible = false;
      scene.add(ghost.rootGroup);
      onionRigRef.current = ghost;
    }

    const boneObj = built.bonesMap.get(selectedBoneId) || built.bonesMap.get('hips');
    const isCharacterVisible = activeStageTransform?.visible !== false;
    if (isCharacterVisible && boneObj && showRigXray && !sculptTool.enabled && !selectedPartId && !selectedObjectId && moveArea !== 'objects') {
      tControls.attach(boneObj);
    }
    requestRenderRef.current();
  }, [character, customClothAssets, uploadedRig, sculptDeltas]);

  // Update stage buildings, 3D image/video props, and Axumi 3D shapes
  useEffect(() => {
    const group = buildingsGroupRef.current;
    const tControls = transformRef.current;
    if (!group) return;

    const wasAttachedObjId = (tControls?.object?.userData?.stageShapeId ||
      tControls?.object?.userData?.stageBuildingId) as string | undefined;
    if (wasAttachedObjId && tControls) {
      tControls.detach();
    }

    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    buildingGroupsMapRef.current.clear();
    for (const d of buildingDisposablesRef.current) d();
    buildingDisposablesRef.current = [];
    for (const prevShape of shapeBuiltMapRef.current.values()) {
      prevShape.built.group.removeFromParent();
      prevShape.built.dispose();
    }
    shapeBuiltMapRef.current.clear();

    for (const b of stageBuildings) {
      const built = buildStageBuilding(b);
      built.group.userData.stageBuildingId = b.id;
      group.add(built.group);
      buildingGroupsMapRef.current.set(b.id, built.group);
      buildingDisposablesRef.current.push(built.dispose);
    }

    for (const p of stageProps) {
      const built = buildStageMediaProp(p);
      built.group.userData.stageBuildingId = p.id;
      built.group.userData.stagePropId = p.id;
      group.add(built.group);
      buildingGroupsMapRef.current.set(p.id, built.group);
      buildingDisposablesRef.current.push(built.dispose);
    }

    for (const s of stageShapes) {
      const built = buildStageShape(s);
      const boneParent =
        s.parentBoneId && activeRigRef.current
          ? activeRigRef.current.bonesMap.get(s.parentBoneId)
          : undefined;
      if (boneParent) {
        boneParent.add(built.group);
      } else {
        group.add(built.group);
      }
      buildingGroupsMapRef.current.set(s.id, built.group);
      shapeBuiltMapRef.current.set(s.id, { shape: s, built });
    }

    const restoreId = propsRef.current.selectedObjectId || wasAttachedObjId;
    if (restoreId && tControls && !propsRef.current.sculptTool.enabled) {
      const nextGroup = buildingGroupsMapRef.current.get(restoreId);
      if (nextGroup) {
        tControls.attach(nextGroup);
      }
    }
    requestRenderRef.current();
  }, [stageBuildings, stageProps, stageShapes, character, uploadedRig]);

  // Apply Axumi Viewport Shading Mode (Rendered / Solid / Clay / Wireframe)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (!shadingMaterialsRef.current) {
      shadingMaterialsRef.current = {
        solid: new THREE.MeshLambertMaterial({ color: 0x9ca3af }),
        clay: new THREE.MeshStandardMaterial({ color: 0xc87d65, roughness: 0.42, metalness: 0.08 }),
        wireframe: new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true }),
      };
    }

    const applyToContainer = (root: THREE.Object3D | null | undefined) => {
      if (!root) return;
      root.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        if (child.userData.boneId || child.userData.partHandleId || child.userData.isBoneLink) return;
        if (!child.userData.__origMaterial) {
          child.userData.__origMaterial = child.material;
        }
        if (viewportShading === 'rendered') {
          child.material = child.userData.__origMaterial as THREE.Material | THREE.Material[];
        } else if (viewportShading === 'solid') {
          child.material = shadingMaterialsRef.current!.solid;
        } else if (viewportShading === 'clay') {
          child.material = shadingMaterialsRef.current!.clay;
        } else {
          child.material = shadingMaterialsRef.current!.wireframe;
        }
      });
    };

    applyToContainer(activeRigRef.current?.rootGroup);
    applyToContainer(companionsGroupRef.current);
    applyToContainer(buildingsGroupRef.current);
    for (const entry of shapeBuiltMapRef.current.values()) {
      applyToContainer(entry.built.group);
    }
    requestRenderRef.current();
  }, [viewportShading, character, uploadedRig, stageBuildings, stageProps, stageShapes, companionCharacters]);

  // Sync active character stage transform (position, rotationY, visibility)
  useEffect(() => {
    const rig = activeRigRef.current;
    const t = activeStageTransform ?? { position: [0, 0, 0], rotationY: 0, visible: true };
    if (rig) {
      rig.rootGroup.position.set(t.position[0], t.position[1], t.position[2]);
      rig.rootGroup.rotation.y = t.rotationY;
      rig.rootGroup.visible = t.visible;
    }
    if (onionRigRef.current) {
      onionRigRef.current.rootGroup.position.set(t.position[0], t.position[1], t.position[2]);
      onionRigRef.current.rootGroup.rotation.y = t.rotationY;
    }
    requestRenderRef.current();
  }, [activeStageTransform, character, uploadedRig]);

  // Rebuild companion characters on stage whenever cast list changes
  useEffect(() => {
    const group = companionsGroupRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    for (const item of companionBuiltRef.current) {
      if (item.ownsDispose) item.rig.dispose();
    }
    companionBuiltRef.current = [];

    for (const entry of companionCharacters) {
      if (!entry.visible) continue;
      let rig: BuiltRigCharacter;
      let ownsDispose = true;
      if (entry.uploadedRig) {
        prepareSculptableMeshes(entry.uploadedRig.rootGroup, entry.sculptDeltas);
        rig = entry.uploadedRig;
        ownsDispose = false;
      } else {
        rig = buildRiggedCharacter(entry.character, undefined, entry.sculptDeltas);
      }
      rig.jointHelpers.forEach((h) => {
        h.visible = false;
      });
      rig.boneHelpers.forEach((h) => {
        h.visible = false;
      });
      rig.partHandles.forEach((h) => {
        h.visible = false;
      });
      rig.rootGroup.position.set(
        entry.stagePosition[0],
        entry.stagePosition[1],
        entry.stagePosition[2]
      );
      rig.rootGroup.rotation.y = entry.stageRotationY;
      group.add(rig.rootGroup);
      companionBuiltRef.current.push({ entry, rig, ownsDispose });
    }
    requestRenderRef.current();

    return () => {
      for (const item of companionBuiltRef.current) {
        if (item.ownsDispose) item.rig.dispose();
      }
      companionBuiltRef.current = [];
    };
  }, [companionCharacters]);

  // Apply evaluated keyframe pose or manual pose override (and animate companion cast)
  useEffect(() => {
    const rig = activeRigRef.current;
    if (rig) {
      const boneIds = Array.from(rig.bonesMap.keys());
      const evaluated = manualPoseOverride ?? evaluateKeyframesAtFrame(keyframes, currentFrame, boneIds);
      const tControls = transformRef.current;
      const draggingObj = tControls?.dragging ? tControls.object : null;

      const hipsNode = rig.bonesMap.get('hips');
      if (hipsNode && hipsNode.userData.basePosition instanceof THREE.Vector3 && draggingObj !== hipsNode) {
        const bp = hipsNode.userData.basePosition;
        hipsNode.position.set(
          bp.x + evaluated.rootOffset[0],
          bp.y + evaluated.rootOffset[1],
          bp.z + evaluated.rootOffset[2]
        );
      }

      for (const [id, node] of rig.bonesMap.entries()) {
        if (draggingObj === node) continue;
        const r = evaluated.boneRotations[id] ?? [0, 0, 0];
        node.rotation.set(r[0], r[1], r[2], 'XYZ');
      }

      // Update Onion-Skin Ghost Pose to previous keyframe
      const ghost = onionRigRef.current;
      if (ghost) {
        const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
        const prevKf = [...sorted].reverse().find((k) => k.frame < currentFrame);
        if (showOnionSkin && prevKf && activeStageTransform?.visible !== false) {
          ghost.rootGroup.visible = true;
          const gHips = ghost.bonesMap.get('hips');
          if (gHips && gHips.userData.basePosition instanceof THREE.Vector3) {
            const bp = gHips.userData.basePosition;
            gHips.position.set(
              bp.x + prevKf.rootOffset[0],
              bp.y + prevKf.rootOffset[1],
              bp.z + prevKf.rootOffset[2]
            );
          }
          for (const [id, node] of ghost.bonesMap.entries()) {
            const r = prevKf.boneRotations[id] ?? [0, 0, 0];
            node.rotation.set(r[0], r[1], r[2], 'XYZ');
          }
        } else {
          ghost.rootGroup.visible = false;
        }
      }
    }

    // Animate all companion cast characters in sync
    for (const item of companionBuiltRef.current) {
      const compBoneIds = Array.from(item.rig.bonesMap.keys());
      const compEval = evaluateKeyframesAtFrame(item.entry.keyframes, currentFrame, compBoneIds);
      const cHips = item.rig.bonesMap.get('hips');
      if (cHips && cHips.userData.basePosition instanceof THREE.Vector3) {
        const bp = cHips.userData.basePosition;
        cHips.position.set(
          bp.x + compEval.rootOffset[0],
          bp.y + compEval.rootOffset[1],
          bp.z + compEval.rootOffset[2]
        );
      }
      for (const [id, node] of item.rig.bonesMap.entries()) {
        const r = compEval.boneRotations[id] ?? [0, 0, 0];
        node.rotation.set(r[0], r[1], r[2], 'XYZ');
      }
    }

    // Evaluate Axumi Stage Shape Keyframe Transforms, Shape Keys (morphFactor) & Glow
    if (stageShapes.length > 0) {
      const evalMap = evaluateObjectTransformsAtFrame(stageKeyframes ?? keyframes, currentFrame, stageShapes);
      const tControls = transformRef.current;
      for (const s of stageShapes) {
        const entry = shapeBuiltMapRef.current.get(s.id);
        if (!entry) continue;
        const evalT = evalMap[s.id];
        if (!evalT) continue;
        const isBeingDragged = Boolean(tControls?.dragging && tControls.object === entry.built.group);
        if (!isBeingDragged) {
          entry.built.group.position.set(evalT.position[0], evalT.position[1], evalT.position[2]);
          entry.built.group.rotation.set(evalT.rotation[0], evalT.rotation[1], evalT.rotation[2], 'XYZ');
          entry.built.group.scale.set(evalT.scale[0], evalT.scale[1], evalT.scale[2]);
        }
        entry.built.applyDeformers(s.modifiers, evalT.morphFactor);
        entry.built.updateAppearance(s, evalT.glowIntensity);
      }
    }

    // Evaluate Animated Axumi Camera Track when active
    if (animateCamera && cameraKeyframes.length > 0 && cameraRef.current && controlsRef.current) {
      const camEval = evaluateCameraAtFrame(cameraKeyframes, currentFrame);
      if (camEval) {
        cameraTargetRef.current = null;
        cameraRef.current.position.set(camEval.position[0], camEval.position[1], camEval.position[2]);
        controlsRef.current.target.set(camEval.target[0], camEval.target[1], camEval.target[2]);
        if (Math.abs(cameraRef.current.fov - camEval.fov) > 0.25) {
          cameraRef.current.fov = camEval.fov;
          cameraRef.current.updateProjectionMatrix();
        }
        controlsRef.current.update();
      }
    }
    requestRenderRef.current();
  }, [
    keyframes,
    stageKeyframes,
    currentFrame,
    manualPoseOverride,
    showOnionSkin,
    character,
    uploadedRig,
    companionCharacters,
    stageShapes,
    cameraKeyframes,
    animateCamera,
    isPlaying,
  ]);

  // Update selected bone / whole-part IK / stage object, gizmo mode, sculpt overlay, and X-Ray rig helper visibility
  useEffect(() => {
    const rig = activeRigRef.current;
    const tControls = transformRef.current;
    const ikTarget = ikTargetRef.current;
    if (!rig || !tControls) return;

    const isCharVisible = activeStageTransform?.visible !== false;
    const showRig = isCharVisible && showRigXray && !sculptTool.enabled && moveArea !== 'objects';
    for (const helper of rig.jointHelpers) {
      const bId = String(helper.userData.boneId || '');
      const inArea = isTargetInArea(bId, moveArea);
      helper.visible = showRig;
      const isSelected = !selectedPartId && !selectedObjectId && bId === selectedBoneId;
      const mat = helper.material as THREE.MeshBasicMaterial;
      mat.color.setHex(isSelected ? 0xf59e0b : 0x38bdf8);
      mat.opacity = inArea ? 0.9 : 0.25;
      helper.scale.setScalar(isSelected ? 1.4 : inArea ? 1.0 : 0.7);
    }

    for (const boneLink of rig.boneHelpers) {
      const bId = String(boneLink.userData.boneId || '');
      const childId = String(boneLink.userData.targetChildBoneId || '');
      const inArea = isTargetInArea(bId, moveArea) || isTargetInArea(childId, moveArea);
      boneLink.visible = showRig;
      const isSelected = !selectedPartId && !selectedObjectId && bId === selectedBoneId;
      const mat = boneLink.material as THREE.MeshBasicMaterial;
      mat.color.setHex(isSelected ? 0xf59e0b : 0x7dd3fc);
      mat.opacity = isSelected ? 0.92 : inArea ? 0.72 : 0.2;
    }

    for (const pHandle of rig.partHandles) {
      const pId = String(pHandle.userData.partHandleId || '');
      const inArea = isTargetInArea(pId, moveArea);
      pHandle.visible = showRig;
      const isSelected = !selectedObjectId && pId === selectedPartId;
      const mat = pHandle.material as THREE.MeshBasicMaterial;
      mat.color.setHex(isSelected ? 0xf59e0b : 0x10b981);
      mat.opacity = inArea ? 0.95 : 0.25;
      pHandle.scale.setScalar(isSelected ? 1.45 : inArea ? 1.05 : 0.72);
    }

    if ((!sculptTool.enabled || !isCharVisible) && brushRingRef.current) {
      brushRingRef.current.visible = false;
    }

    if (sculptTool.enabled) {
      tControls.detach();
      return;
    }

    // Apply TransformControls snap & space
    tControls.setTranslationSnap(snapToGrid ? 0.25 : null);
    tControls.setRotationSnap(snapToGrid ? THREE.MathUtils.degToRad(15) : null);
    tControls.setScaleSnap(snapToGrid ? 0.1 : null);

    // Attach to Stage Building / Object / 3D Media Prop / Axumi Shape if selected or Objects area active
    const firstVisibleObj =
      stageShapes.find((s) => s.visible) ??
      stageBuildings.find((b) => b.visible) ??
      stageProps.find((p) => p.visible);
    const targetObjId =
      selectedObjectId ||
      (moveArea === 'objects' ? firstVisibleObj?.id ?? null : null);
    if ((moveArea === 'objects' || selectedObjectId) && targetObjId) {
      const objGroup = buildingGroupsMapRef.current.get(targetObjId);
      if (objGroup) {
        if (tControls.object !== objGroup && !tControls.dragging) {
          tControls.attach(objGroup);
        }
        tControls.setSpace(transformSpace);
        tControls.setMode(gizmoMode);
        return;
      }
    }

    if (!showRig) {
      if (!tControls.dragging) tControls.detach();
      return;
    }

    // Attach Translate Gizmo to Whole-Part / Mid-Limb IK Handle
    if (selectedPartId && ikTarget) {
      let anchorObj: THREE.Object3D | undefined = rig.partHandles.find(
        (h) => h.userData.partHandleId === selectedPartId
      );
      if (!anchorObj && selectedPartId.startsWith('ik_')) {
        anchorObj = rig.bonesMap.get(selectedPartId.slice(3));
      }
      if (anchorObj) {
        if (!tControls.dragging) {
          anchorObj.updateWorldMatrix(true, false);
          anchorObj.getWorldPosition(ikTarget.position);
          if (tControls.object !== ikTarget) {
            tControls.attach(ikTarget);
          }
        }
        ikTarget.userData.activePartId = selectedPartId;
        tControls.setSpace('world');
        tControls.setMode('translate');
        return;
      }
    }

    // Standard single bone rotation / root hips movement
    const boneObj = rig.bonesMap.get(selectedBoneId);
    if (boneObj) {
      if (tControls.object !== boneObj && !tControls.dragging) {
        tControls.attach(boneObj);
      }
      tControls.setSpace(transformSpace);
      tControls.setMode(
        gizmoMode === 'scale'
          ? 'scale'
          : selectedBoneId === 'hips'
            ? gizmoMode
            : 'rotate'
      );
    } else if (!tControls.dragging) {
      tControls.detach();
    }
    requestRenderRef.current();
  }, [
    activeStageTransform?.visible,
    character,
    uploadedRig,
    selectedBoneId,
    selectedPartId,
    selectedObjectId,
    moveArea,
    gizmoMode,
    transformSpace,
    snapToGrid,
    showRigXray,
    sculptTool.enabled,
  ]);

  // Update Lighting Presets & Lumen Stage Shadows + Stage Backdrop / Green Screen
  useEffect(() => {
    const scene = sceneRef.current;
    const lights = lightsRef.current;
    if (!scene || !lights) return;

    const effectivePreset = lightingConfig?.preset ?? lightingPreset;
    const bgType = stageBackdrop?.type ?? 'studio';
    const isCustomStageBg = bgType !== 'studio';

    if (effectivePreset === 'sunset') {
      if (!isCustomStageBg) {
        scene.background = new THREE.Color(0x1f161b);
        scene.fog = new THREE.FogExp2(0x1f161b, 0.032);
      }
      lights.key.color.setHex(0xffb478);
      lights.key.intensity = 2.0;
      lights.rim.color.setHex(0xf472b6);
      lights.rim.intensity = 1.1;
      lights.fill.color.setHex(0xfdba74);
    } else if (effectivePreset === 'cyber') {
      if (!isCustomStageBg) {
        scene.background = new THREE.Color(0x0d111a);
        scene.fog = new THREE.FogExp2(0x0d111a, 0.032);
      }
      lights.key.color.setHex(0x67e8f9);
      lights.key.intensity = 1.65;
      lights.rim.color.setHex(0xf59e0b);
      lights.rim.intensity = 1.35;
      lights.fill.color.setHex(0x818cf8);
    } else {
      if (!isCustomStageBg) {
        scene.background = new THREE.Color(0x131417);
        scene.fog = new THREE.FogExp2(0x131417, 0.032);
      }
      lights.key.color.setHex(0xfff1dc);
      lights.key.intensity = 1.7;
      lights.rim.color.setHex(0x7dd3fc);
      lights.rim.intensity = 0.85;
      lights.fill.color.setHex(0xcbd5e1);
    }

    if (lightingConfig) {
      const el = THREE.MathUtils.degToRad(
        THREE.MathUtils.clamp(lightingConfig.sunElevationDeg, 10, 85)
      );
      const az = THREE.MathUtils.degToRad(lightingConfig.sunAzimuthDeg);
      const R = 8.5;
      lights.key.position.set(
        R * Math.cos(el) * Math.sin(az),
        R * Math.sin(el),
        R * Math.cos(el) * Math.cos(az)
      );
      lights.rim.position.set(-lights.key.position.x * 0.75, 3.8, -lights.key.position.z * 0.75);

      const shadowsWanted = lightingConfig.shadowMode !== 'off' && !isSoftwareGlRef.current;
      if (rendererRef.current) {
        rendererRef.current.shadowMap.enabled = shadowsWanted;
      }
      lights.key.castShadow = shadowsWanted;
      lights.key.shadow.radius =
        lightingConfig.shadowMode === 'crisp-anime'
          ? 1
          : lightingConfig.shadowMode === 'dramatic-noir'
          ? 2.2
          : 3.8;

      const noirBoost = lightingConfig.shadowMode === 'dramatic-noir' ? 1.28 : 1.0;
      lights.key.intensity = lightingConfig.keyIntensity * noirBoost;
      lights.rim.intensity = lightingConfig.rimIntensity;
      const noirFillFactor = lightingConfig.shadowMode === 'dramatic-noir' ? 0.55 : 1.0;
      lights.fill.intensity = Math.max(
        0.1,
        (1.08 - lightingConfig.shadowDarkness * 0.92) * noirFillFactor
      );
    }
    requestRenderRef.current();
  }, [lightingPreset, lightingConfig, stageBackdrop?.type]);

  // Apply Green Screen / Blue Screen / Custom Image / Animated Video Stage Backdrop
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    // Clean up any previous backdrop media
    if (backdropVideoRef.current) {
      backdropVideoRef.current.pause();
      backdropVideoRef.current.src = '';
      backdropVideoRef.current = null;
    }
    if (backdropTextureRef.current) {
      backdropTextureRef.current.dispose();
      backdropTextureRef.current = null;
    }

    const bgType = stageBackdrop?.type ?? 'studio';
    const showFloorAndGrid = bgType === 'studio';
    if (gridRef.current) gridRef.current.visible = showFloorAndGrid;
    if (groundRef.current) groundRef.current.visible = showFloorAndGrid;

    if (bgType === 'studio') {
      const effectivePreset = lightingConfig?.preset ?? lightingPreset;
      const color =
        effectivePreset === 'sunset'
          ? 0x1f161b
          : effectivePreset === 'cyber'
            ? 0x0d111a
            : 0x131417;
      scene.background = new THREE.Color(color);
      scene.fog = new THREE.FogExp2(color, 0.032);
      return;
    }

    scene.fog = null;
    if (bgType === 'green') {
      scene.background = new THREE.Color(0x00b140);
      requestRenderRef.current();
      return;
    }
    if (bgType === 'blue') {
      scene.background = new THREE.Color(0x0047ab);
      requestRenderRef.current();
      return;
    }
    if (bgType === 'white') {
      scene.background = new THREE.Color(0xffffff);
      requestRenderRef.current();
      return;
    }
    if (bgType === 'black') {
      scene.background = new THREE.Color(0x050505);
      requestRenderRef.current();
      return;
    }

    if (bgType === 'custom-image' && stageBackdrop?.customUrl) {
      const loader = new THREE.TextureLoader();
      let active = true;
      loader.load(stageBackdrop.customUrl, (tex) => {
        if (!active) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        backdropTextureRef.current = tex;
        scene.background = tex;
        requestRenderRef.current();
      });
      return () => {
        active = false;
      };
    }

    if (bgType === 'custom-video' && stageBackdrop?.customUrl) {
      const video = document.createElement('video');
      video.src = stageBackdrop.customUrl;
      video.crossOrigin = 'anonymous';
      video.loop = stageBackdrop.loop !== false;
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      backdropVideoRef.current = video;

      const vTex = new THREE.VideoTexture(video);
      vTex.colorSpace = THREE.SRGBColorSpace;
      vTex.minFilter = THREE.LinearFilter;
      vTex.magFilter = THREE.LinearFilter;
      backdropTextureRef.current = vTex;
      scene.background = vTex;
      void video.play().catch(() => {});
      requestRenderRef.current();

      return () => {
        video.pause();
        video.src = '';
        vTex.dispose();
      };
    }
    requestRenderRef.current();
  }, [stageBackdrop, lightingPreset, lightingConfig?.preset]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#131417]">
      <div
        ref={mountRef}
        className={`w-full h-full ${
          sculptTool.enabled || pinCommentMode
            ? 'cursor-crosshair'
            : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {sculptTool.enabled && (
        <div className="absolute bottom-3 right-3 z-10 px-3 py-1.5 rounded-lg bg-[#1b1d22] border border-amber-400/50 text-[11px] font-medium text-amber-200 pointer-events-none whitespace-nowrap">
          Sculpt: <span className="capitalize">{sculptTool.brush}</span> · Drag mesh to sculpt, drag background to orbit
        </div>
      )}

      {/* Camera Safe-Frame Aspect Ratio Passepartout */}
      {aspectRatio !== 'free' && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-4 sm:p-8 overflow-hidden z-[5]">
          <div
            className="relative max-w-full max-h-full border border-amber-400/70 shadow-[0_0_0_9999px_rgba(10,11,14,0.58)]"
            style={{
              aspectRatio: aspectRatio.replace(':', ' / '),
              width: aspectRatio === '9:16' || aspectRatio === '4:5' ? 'auto' : '100%',
              height: aspectRatio === '9:16' || aspectRatio === '4:5' ? '100%' : 'auto',
            }}
          >
            <span className="absolute top-1.5 left-2 px-1.5 py-0.5 rounded bg-[#131417]/85 text-[10px] font-mono text-amber-300 border border-amber-400/30">
              {aspectRatio}
            </span>
          </div>
        </div>
      )}

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#131417] p-6">
          <div className="max-w-sm bg-[#1b1d22] border border-white/10 rounded-xl p-5 text-center space-y-2">
            <p className="text-sm font-semibold text-amber-400">3D Viewport Paused</p>
            <p className="text-xs text-slate-300">{webglError}</p>
          </div>
        </div>
      )}

      {/* Projected 3D Team Review Pins */}
      {commentPins.map(
        (pin) =>
          pin.visible && (
            <button
              key={pin.id}
              type="button"
              onClick={() => onSelectComment(pin.comment)}
              style={{
                transform: `translate3d(${pin.x}px, ${pin.y}px, 0) translate(-50%, -100%)`,
              }}
              className={`absolute top-0 left-0 z-10 px-2.5 py-1 rounded-lg text-xs font-medium border shadow-md transition-opacity whitespace-nowrap ${
                pin.comment.resolved
                  ? 'bg-[#1b1d22] border-emerald-500/40 text-emerald-300 opacity-70'
                  : 'bg-[#1b1d22] border-amber-400/60 text-amber-200'
              }`}
              title={`${pin.comment.authorName} @ f${pin.comment.frame}: ${pin.comment.body}`}
            >
              <span>f{pin.comment.frame}</span>
              <span className="mx-1 text-slate-500">·</span>
              <span className="max-w-[120px] truncate inline-block align-bottom">
                {pin.comment.body}
              </span>
            </button>
          )
      )}

      {pinCommentMode && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-lg bg-[#1b1d22] border border-amber-400/50 text-xs font-medium text-amber-200 pointer-events-none whitespace-nowrap">
          Tap anywhere on character or stage to drop a 3D review note
        </div>
      )}
    </div>
  );
});
