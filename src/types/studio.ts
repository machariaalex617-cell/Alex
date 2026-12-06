export type DeviceType = 'desktop' | 'mobile';

export type InterpolationMode = 'cubic' | 'easeInOut' | 'overshoot' | 'linear' | 'step';

export type MaterialFinish = 'cel-shaded' | 'pbr-metallic' | 'matte-vinyl' | 'arcane-glow';

export type HeadgearType =
  | 'none'
  | 'fox-ears'
  | 'horns'
  | 'wizard-hat'
  | 'mecha-crest'
  | 'halo'
  | 'visor-helm'
  | 'cat-ears';

export type BackAccessoryType =
  | 'none'
  | 'cape'
  | 'scarf'
  | 'jetpack'
  | 'wings'
  | 'katana-sheath'
  | 'floating-ring';

export type WeaponType = 'none' | 'katana' | 'staff' | 'shield' | 'energy-blade';

export type HairStyleType = 'spiky' | 'bob' | 'twin-tails' | 'ponytail' | 'slicked' | 'hooded';

export type RigProfile =
  | 'biped-hero'
  | 'chibi-stylized'
  | 'mecha-heavy'
  | 'agile-acrobat'
  | 'quadruped-beast'
  | 'winged-creature'
  | 'living-tree'
  | 'fantasy-entity';

export type EyebrowStyle = 'arched' | 'sharp' | 'thick' | 'soft';
export type LipStyle = 'natural' | 'bold' | 'anime-line' | 'smile';

export interface FacialDetailsConfig {
  eyebrowStyle: EyebrowStyle;
  eyebrowColor: string;
  eyebrowTilt: number; // -1 (angry) to +1 (worried/gentle)
  lipStyle: LipStyle;
  lipColor: string;
  lipSyncEnabled: boolean;
  mouthOpen: number; // 0..1 manual override or base aperture
}

export type ArmorTexturePreset =
  | 'brushed-steel'
  | 'carbon-kevlar'
  | 'gold-filigree'
  | 'obsidian-plate'
  | 'titanium-hex'
  | 'mecha-panel';

export interface ArmorConfig {
  preset: ArmorTexturePreset;
  metalness: number; // 0..1
  roughness: number; // 0.08..0.85
  tiling: number; // 1..6
  armorPlatedTorso: boolean;
}

export type ClothTexturePreset =
  | 'woven-matte'
  | 'denim-twill'
  | 'silk-satin'
  | 'knit-wool'
  | 'cyber-hex'
  | 'plaid-tartan'
  | 'sakura-kimono';

export interface ClothConfig {
  preset: ClothTexturePreset;
  tiling: number;
  sheen: number;
  customPatternId?: string;
  customPatternName?: string;
  customGarmentId?: string;
  customGarmentName?: string;
}

export type HeadPartVariant = 'default' | 'hero-sculpt' | 'mecha-helm' | 'beast-muzzle';
export type TorsoPartVariant = 'default' | 'athletic-v' | 'power-armor' | 'cyber-rig';
export type ArmPartVariant = 'default' | 'power-gauntlet' | 'bionic-frame' | 'clawed-beast';
export type LegPartVariant = 'default' | 'heavy-greaves' | 'sprinter-blades' | 'digitigrade';

export interface MuscleTransformConfig {
  overallBulk: number; // 0.6..1.8
  chestPecs: number; // 0.6..1.8
  shouldersDelts: number; // 0.6..1.8
  bicepsForearms: number; // 0.6..1.8
  absCore: number; // 0.6..1.8
  quadsCalves: number; // 0.6..1.8
  muscleDefinition: number; // 0..1 sculpted relief & striation
}

export interface BodyPartStyleConfig {
  headVariant: HeadPartVariant;
  torsoVariant: TorsoPartVariant;
  armVariant: ArmPartVariant;
  legVariant: LegPartVariant;
}

export interface CharacterBlueprint {
  name: string;
  archetype: string;
  style: string;
  sourceType: 'niji-prompt' | 'uploaded-model' | 'preset';
  prompt?: string;
  materialFinish: MaterialFinish;
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    skin: string;
    hair: string;
    emissive: string;
  };
  proportions: {
    heightScale: number;
    headScale: number;
    torsoWidth: number;
    shoulderWidth: number;
    limbLength: number;
  };
  headgear: HeadgearType;
  backAccessory: BackAccessoryType;
  weapon: WeaponType;
  hairStyle: HairStyleType;
  rigProfile: RigProfile;
  cloth?: ClothConfig;
  facial?: FacialDetailsConfig;
  armor?: ArmorConfig;
  muscles?: MuscleTransformConfig;
  bodyParts?: BodyPartStyleConfig;
}

export interface BoneConstraint {
  boneId: string;
  maxAngleDeg: number;
  damping: number;
  symmetryPair: string;
}

export interface IkChainConfig {
  name: string;
  targetBone: string;
  chainBones: string[];
}

export type BuildingModuleKind =
  | 'main-volume'
  | 'wing'
  | 'tower'
  | 'awning'
  | 'balcony'
  | 'window-grid'
  | 'doorway'
  | 'rooftop-unit'
  | 'neon-sign'
  | 'pillar-row';

export type BuildingRoofType =
  | 'flat-parapet'
  | 'gabled'
  | 'pagoda-tiered'
  | 'dome'
  | 'sawtooth-industrial';

export interface BuildingModule {
  kind: BuildingModuleKind;
  position: [number, number, number];
  size: [number, number, number];
  rotationY: number;
  materialRole: 'wallPrimary' | 'wallSecondary' | 'roof' | 'trim' | 'glass' | 'emissiveSign';
}

export interface BuildingBlueprint {
  name: string;
  architecturalStyle: string;
  floors: number;
  footprint: {
    width: number;
    depth: number;
    floorHeight: number;
  };
  roofType: BuildingRoofType;
  palette: {
    wallPrimary: string;
    wallSecondary: string;
    roof: string;
    trim: string;
    glass: string;
    emissiveSign: string;
  };
  modules: BuildingModule[];
}

export interface StageBuildingInstance {
  id: string;
  blueprint: BuildingBlueprint;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  visible: boolean;
}

export type AudioTrackLane = 'voice' | 'sfx';

export type BuiltinSfxId =
  | 'slash'
  | 'whoosh'
  | 'impact'
  | 'powerup'
  | 'footstep'
  | 'jump'
  | 'sparkle';

export interface AudioClipEntry {
  id: string;
  lane: AudioTrackLane;
  label: string;
  startFrame: number;
  durationFrames: number;
  volume: number;
  muted: boolean;
  sourceKind: 'builtin-sfx' | 'ai-tts' | 'mic-recording' | 'uploaded-audio';
  builtinSfxId?: BuiltinSfxId;
  assetId?: string;
  voiceName?: string;
  transcript?: string;
}

export type SculptBrushMode = 'inflate' | 'carve' | 'grab' | 'smooth';

export interface SculptToolState {
  enabled: boolean;
  brush: SculptBrushMode;
  radius: number;
  strength: number;
  mirrorX: boolean;
}

export interface CharacterSizeProfile {
  id: string;
  label: string;
  heightScale: number;
  limbLength: number;
  torsoWidth: number;
  shoulderWidth: number;
}

export interface AnimationTransferOptions {
  sourceProfile: CharacterSizeProfile;
  targetProfile: CharacterSizeProfile;
  matchStride: boolean;
  armClearance: boolean;
  massInertia: number; // 0.7 (snappy small) to 1.3 (heavy titan)
}

export interface SceneCharacterEntry {
  id: string;
  character: CharacterBlueprint;
  stagePosition: [number, number, number];
  stageRotationY: number;
  visible: boolean;
  keyframes: KeyframeEntry[];
  sculptDeltas?: Record<string, number[]>;
  uploadedModelName?: string;
}

export type AspectRatioPreset = 'free' | '16:9' | '9:16' | '1:1' | '4:5' | '21:9';

export type MoveAreaMode = 'all' | 'head' | 'upperBody' | 'hands' | 'lowerBody' | 'objects';

export type TransformGizmoMode = 'translate' | 'rotate' | 'scale';

export type ViewportShadingMode = 'rendered' | 'solid' | 'clay' | 'wireframe';

export type AxumiShapeKind =
  | 'cube'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'icosahedron'
  | 'pyramid'
  | 'capsule'
  | 'torus-knot'
  | 'plane'
  | 'gear'
  | 'orb-light'
  | 'part-head'
  | 'part-torso'
  | 'part-arm'
  | 'part-hand'
  | 'part-leg'
  | 'part-wing';

export interface AxumiModifierConfig {
  twist: number; // -3.14..3.14 rad across height
  taper: number; // -0.75..0.75 top pinch/flare
  bend: number; // -1.5..1.5 curve bend
  morphToSphere: number; // 0..1 Axumi Shape Key / spherify blend
  bevelSegments: number; // 1..4 detail / subdivision feel
  flatShading: boolean;
  wireframe: boolean;
  autoSpinY: number; // rad/s passive turntable / prop spin
  autoFloat: number; // 0..0.5m passive hover amplitude
}

export interface StageShapeObject {
  id: string;
  name: string;
  kind: AxumiShapeKind;
  color: string;
  emissiveColor: string;
  emissiveIntensity: number; // 0..3
  roughness: number; // 0..1
  metalness: number; // 0..1
  opacity: number; // 0.1..1
  position: [number, number, number];
  rotation: [number, number, number]; // Euler XYZ radians
  scale: [number, number, number];
  visible: boolean;
  parentBoneId?: string | null; // null = world stage, or 'handR', 'head', 'hips', etc.
  modifiers: AxumiModifierConfig;
}

export interface ObjectKeyframeTransform {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  morphFactor?: number;
  glowIntensity?: number;
}

export interface CameraKeyframeEntry {
  id: string;
  frame: number;
  interpolation: InterpolationMode;
  position: [number, number, number];
  target: [number, number, number];
  fov?: number;
}

export type ShadowStyleMode = 'off' | 'soft-cinematic' | 'crisp-anime' | 'dramatic-noir';

export interface StageLightingConfig {
  preset: 'studio' | 'sunset' | 'cyber';
  shadowMode: ShadowStyleMode;
  sunAzimuthDeg: number; // -180..180
  sunElevationDeg: number; // 10..85
  keyIntensity: number; // 0.4..3.2
  rimIntensity: number; // 0..2.5
  shadowDarkness: number; // 0.1..0.95 (controls fill contrast)
}

export interface StageMediaProp {
  id: string;
  name: string;
  imageDataUrl: string;
  shapeMode: 'sculpted-relief' | 'holo-standee' | 'extruded-crate';
  width: number;
  height: number;
  depth: number;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  visible: boolean;
}

export type StageBackdropType =
  | 'studio'
  | 'green'
  | 'blue'
  | 'white'
  | 'black'
  | 'custom-image'
  | 'custom-video';

export interface StageBackdropConfig {
  type: StageBackdropType;
  customUrl?: string;
  customName?: string;
  customAssetId?: string;
  loop?: boolean;
}

export interface RigData {
  rigProfile: RigProfile;
  riggingNotes: string;
  boneIds: string[];
  ikChains: IkChainConfig[];
  boneConstraints: BoneConstraint[];
  uploadedModelName?: string;
  primaryRemoved?: boolean;
  primaryVisible?: boolean;
  stageBuildings: StageBuildingInstance[];
  stageProps?: StageMediaProp[];
  stageShapes?: StageShapeObject[];
  cameraKeyframes?: CameraKeyframeEntry[];
  stageBackdrop?: StageBackdropConfig;
  audioClips?: AudioClipEntry[];
  /** Compact sparse vertex deltas keyed by mesh name: flat [vertexIndex, dx, dy, dz, ...] */
  sculptDeltas?: Record<string, number[]>;
  primaryStagePosition?: [number, number, number];
  primaryStageRotationY?: number;
  extraCharacters?: SceneCharacterEntry[];
  aspectRatio?: AspectRatioPreset;
  lighting?: StageLightingConfig;
}

export type BoneRotationEuler = [number, number, number];

export interface KeyframeEntry {
  id: string;
  frame: number;
  interpolation: InterpolationMode;
  rootOffset: [number, number, number];
  boneRotations: Record<string, BoneRotationEuler>;
  objectTransforms?: Record<string, ObjectKeyframeTransform>;
}

export interface AnimationProject {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  fps: number;
  durationFrames: number;
  character: CharacterBlueprint;
  rigData: RigData;
  keyframes: KeyframeEntry[];
  isShared: boolean;
  shareRole: 'viewer' | 'editor';
  currentVersion: number;
  lastEditedBy: string;
  lastDevice: DeviceType;
  createdAtMs: number;
  updatedAtMs: number;
  syncStatus?: 'synced' | 'pending' | 'local-only';
}

export interface ProjectVersion {
  id: string;
  versionNumber: number;
  projectId: string;
  authorId: string;
  authorName: string;
  message: string;
  deviceType: DeviceType;
  triggerType: 'manual' | 'autosave' | 'revert' | 'ai-rig' | 'niji-gen';
  snapshot: {
    title: string;
    description: string;
    fps: number;
    durationFrames: number;
    character: CharacterBlueprint;
    rigData: RigData;
    keyframes: KeyframeEntry[];
  };
  stats: {
    keyframeCount: number;
    boneCount: number;
    buildingCount: number;
  };
  createdAtMs: number;
}

export interface ViewportComment {
  id: string;
  projectId: string;
  authorId: string;
  authorName: string;
  frame: number;
  anchor3D: { x: number; y: number; z: number };
  body: string;
  resolved: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CloudRenderReport {
  id: string;
  projectId: string;
  authorId: string;
  frame: number;
  preset: string;
  critiqueSummary: string;
  scores: {
    silhouette: number;
    lighting: number;
    balance: number;
    appeal: number;
  };
  suggestions: string[];
  previewDataUrl?: string;
  createdAtMs: number;
}

export interface CollaboratorPresence {
  clientId: string;
  uid: string;
  displayName: string;
  device: DeviceType;
  color: string;
  frame: number;
}

export interface UserProjectSummary {
  projectId: string;
  ownerId: string;
  title: string;
  role: 'owner' | 'editor' | 'viewer';
  updatedAtMs: number;
}
