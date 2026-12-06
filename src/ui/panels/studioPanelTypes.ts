import type { User } from 'firebase/auth';
import type { CustomClothRuntimeAssets } from '../../engine/characterBuilder';
import type { ShapeAnimationPresetKey } from '../../engine/interpolation';
import type { LightingPreset } from '../../components/Viewport3D';
import type {
  AnimationProject,
  AnimationTransferOptions,
  AspectRatioPreset,
  AudioClipEntry,
  AxumiShapeKind,
  BoneRotationEuler,
  BuildingBlueprint,
  CameraKeyframeEntry,
  CharacterBlueprint,
  CloudRenderReport,
  CollaboratorPresence,
  ProjectVersion,
  RigProfile,
  SceneCharacterEntry,
  SculptToolState,
  StageBackdropConfig,
  StageBuildingInstance,
  StageLightingConfig,
  StageMediaProp,
  StageShapeObject,
  TransformGizmoMode,
  UserProjectSummary,
  ViewportComment,
  ViewportShadingMode,
} from '../../types/studio';

export type StudioTab = 'character' | 'rig' | 'buildings' | 'render' | 'team' | 'history';

export interface CastMemberSummary {
  id: string;
  isPrimary: boolean;
  character: CharacterBlueprint;
  stagePosition: [number, number, number];
  stageRotationY: number;
  visible: boolean;
  keyframeCount: number;
}

export interface StudioPanelsProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  onCloseMobileDrawer?: () => void;
  onHideInspector?: () => void;
  project: AnimationProject;
  user: User | null;
  isOnline: boolean;
  castList: CastMemberSummary[];
  activeCastId: string;
  activeCharacter: CharacterBlueprint;
  sculptTool: SculptToolState;
  hasSculptDeltas: boolean;
  selectedBoneId: string;
  selectedPartId?: string | null;
  selectedObjectId?: string | null;
  currentPoseRotations: Record<string, BoneRotationEuler>;
  lightingPreset: LightingPreset;
  lightingConfig: StageLightingConfig;
  aspectRatio: AspectRatioPreset;
  stageProps: StageMediaProp[];
  stageShapes?: StageShapeObject[];
  gizmoMode?: TransformGizmoMode;
  transformSpace?: 'local' | 'world';
  snapToGrid?: boolean;
  viewportShading?: ViewportShadingMode;
  cameraKeyframes?: CameraKeyframeEntry[];
  animateCamera?: boolean;
  collabMembers: CollaboratorPresence[];
  collabConnected: boolean;
  followPresenter: boolean;
  pinCommentMode: boolean;
  comments: ViewportComment[];
  versions: ProjectVersion[];
  previewingVersionId: string | null;
  renderReports: CloudRenderReport[];
  cloudProjects: UserProjectSummary[];
  offlineProjects: AnimationProject[];
  onSignIn: () => void;
  onSignOut: () => void;
  onSelectCastMember: (castId: string) => void;
  onAddCharacterToScene: (bp: CharacterBlueprint) => void;
  onOpenAddCharacterModal?: () => void;
  onOpenMonetizationModal?: () => void;
  onRemoveCharacterFromScene: (castId: string) => void;
  onUpdateCastTransform: (
    castId: string,
    patch: Partial<Pick<SceneCharacterEntry, 'stagePosition' | 'stageRotationY' | 'visible'>>
  ) => void;
  onUpdateCharacter: (next: CharacterBlueprint) => void;
  onUpdateCustomClothAssets: (next: CustomClothRuntimeAssets) => void;
  onUpload3DModel: (file: File, addAsNew?: boolean) => Promise<void>;
  onUpload3DCharacterFiles?: (files: File[], splitMulti: boolean, addAsNew: boolean) => Promise<void>;
  onMediaTo3D: (file: File, mode: 'character' | 'prop' | 'motion', note: string) => Promise<void>;
  onUpdateSculptTool: (next: SculptToolState) => void;
  onResetSculpt: () => void;
  onTransferAnimation: (
    sourceKind: { type: 'preset'; key: string } | { type: 'cast'; castId: string } | { type: 'project'; projectId: string },
    options: AnimationTransferOptions,
    resizeActiveCharacterToTarget: boolean
  ) => Promise<void>;
  onExportScaledGLB: (scaleMultiplier: number, label: string) => Promise<void>;
  onRunAutoRig: () => Promise<void>;
  showRigXray: boolean;
  onToggleRigXray: () => void;
  onBuildSkeletonFor3D: (profile: RigProfile) => void;
  onSelectBone: (boneId: string) => void;
  onSelectPart?: (partId: string | null) => void;
  onSelectObject?: (objectId: string | null) => void;
  onSetBoneEuler: (boneId: string, rot: BoneRotationEuler) => void;
  onMirrorPose: () => void;
  onResetPose: () => void;
  onAddBuilding: (bp: BuildingBlueprint) => void;
  onUpdateBuildings: (list: StageBuildingInstance[]) => void;
  onUpdateStageProps: (list: StageMediaProp[]) => void;
  onAddShape?: (kind: AxumiShapeKind, parentBoneId?: string | null) => void;
  onUpdateShapes?: (list: StageShapeObject[]) => void;
  onDuplicateShape?: (id: string) => void;
  onDeleteShape?: (id: string) => void;
  onRecordShapeKeyframe?: (shapeId?: string) => void;
  onApplyShapeMotionPreset?: (preset: ShapeAnimationPresetKey, shapeId?: string) => void;
  onChangeGizmoMode?: (mode: TransformGizmoMode) => void;
  onToggleTransformSpace?: () => void;
  onToggleSnapToGrid?: () => void;
  onChangeViewportShading?: (mode: ViewportShadingMode) => void;
  onRecordCameraKeyframe?: () => void;
  onToggleAnimateCamera?: () => void;
  onDeleteCameraKeyframe?: (id: string) => void;
  onChangeLighting: (preset: LightingPreset) => void;
  onUpdateLightingConfig: (next: StageLightingConfig) => void;
  onUpdateStageBackdrop: (next: StageBackdropConfig) => void;
  onRemoveMockCharacter: () => void;
  onAddAudioClip: (clip: AudioClipEntry) => void;
  onChangeAspectRatio: (ratio: AspectRatioPreset) => void;
  onRunCloudRender: () => Promise<void>;
  isRenderingCloud: boolean;
  onExportFramePng: () => void;
  onToggleVideoExport: () => void;
  isRecordingVideo: boolean;
  onCreateCheckpoint: (message: string) => Promise<void>;
  onPreviewVersion: (version: ProjectVersion | null) => void;
  onRevertVersion: (version: ProjectVersion) => Promise<void>;
  onToggleSharing: (isShared: boolean, role: 'viewer' | 'editor') => Promise<void>;
  onToggleFollowPresenter: () => void;
  onTogglePinCommentMode: () => void;
  onJumpToFrame: (frame: number) => void;
  onToggleCommentResolved: (id: string, resolved: boolean) => void;
  onSwitchProject: (projectId: string) => Promise<void>;
  onCreateNewProject: () => void;
  onNotify: (msg: string) => void;
}

export const RIG_PROFILE_OPTIONS: Array<{ id: RigProfile; label: string }> = [
  { id: 'biped-hero', label: 'Hero Biped' },
  { id: 'chibi-stylized', label: 'Chibi' },
  { id: 'agile-acrobat', label: 'Acrobat' },
  { id: 'mecha-heavy', label: 'Mecha' },
  { id: 'quadruped-beast', label: 'Animal / Beast' },
  { id: 'winged-creature', label: 'Winged / Bird' },
  { id: 'living-tree', label: 'Tree / Plant' },
  { id: 'fantasy-entity', label: 'Fantasy Entity' },
];

export const QUICK_CAST_PRESETS: Array<{ label: string; bp: CharacterBlueprint }> = [
  {
    label: 'Chibi Mage (0.72x)',
    bp: {
      name: 'Lumi Spark',
      archetype: 'Arcane Mage',
      style: 'Chibi Vinyl',
      sourceType: 'preset',
      materialFinish: 'cel-shaded',
      palette: {
        primary: '#312E81',
        secondary: '#7C3AED',
        accent: '#FBBF24',
        skin: '#FDE2C8',
        hair: '#F472B6',
        emissive: '#38BDF8',
      },
      proportions: {
        heightScale: 0.72,
        headScale: 1.28,
        torsoWidth: 0.92,
        shoulderWidth: 0.88,
        limbLength: 0.78,
      },
      headgear: 'wizard-hat',
      backAccessory: 'floating-ring',
      weapon: 'staff',
      hairStyle: 'twin-tails',
      rigProfile: 'chibi-stylized',
      cloth: { preset: 'silk-satin', tiling: 2, sheen: 0.8 },
    },
  },
  {
    label: 'Cyber Ninja (0.95x)',
    bp: {
      name: 'Kuro Viper',
      archetype: 'Cyber Acrobat',
      style: 'Niji Anime',
      sourceType: 'preset',
      materialFinish: 'arcane-glow',
      palette: {
        primary: '#0F172A',
        secondary: '#1E293B',
        accent: '#22D3EE',
        skin: '#F6D5BA',
        hair: '#38BDF8',
        emissive: '#22D3EE',
      },
      proportions: {
        heightScale: 0.95,
        headScale: 1.0,
        torsoWidth: 0.86,
        shoulderWidth: 0.92,
        limbLength: 1.05,
      },
      headgear: 'visor-helm',
      backAccessory: 'scarf',
      weapon: 'energy-blade',
      hairStyle: 'ponytail',
      rigProfile: 'agile-acrobat',
      cloth: { preset: 'cyber-hex', tiling: 3, sheen: 0.55 },
    },
  },
  {
    label: 'Mecha Titan (1.38x)',
    bp: {
      name: 'Aegis MK-IV',
      archetype: 'Heavy Vanguard',
      style: 'Cel-Shaded Mecha',
      sourceType: 'preset',
      materialFinish: 'pbr-metallic',
      palette: {
        primary: '#334155',
        secondary: '#B91C1C',
        accent: '#F59E0B',
        skin: '#94A3B8',
        hair: '#CBD5E1',
        emissive: '#F59E0B',
      },
      proportions: {
        heightScale: 1.38,
        headScale: 0.92,
        torsoWidth: 1.3,
        shoulderWidth: 1.36,
        limbLength: 1.22,
      },
      headgear: 'mecha-crest',
      backAccessory: 'jetpack',
      weapon: 'shield',
      hairStyle: 'slicked',
      rigProfile: 'mecha-heavy',
      cloth: { preset: 'woven-matte', tiling: 2, sheen: 0.25 },
      armor: { preset: 'mecha-panel', metalness: 0.9, roughness: 0.22, tiling: 3, armorPlatedTorso: true },
    },
  },
  {
    label: 'Timber Wolf',
    bp: {
      name: 'Frost Fang Wolf',
      archetype: 'Wild Quadruped',
      style: 'Niji Anime',
      sourceType: 'preset',
      materialFinish: 'cel-shaded',
      palette: {
        primary: '#475569',
        secondary: '#CBD5E1',
        accent: '#38BDF8',
        skin: '#94A3B8',
        hair: '#E2E8F0',
        emissive: '#38BDF8',
      },
      proportions: {
        heightScale: 0.95,
        headScale: 1.0,
        torsoWidth: 1.0,
        shoulderWidth: 1.0,
        limbLength: 1.0,
      },
      headgear: 'fox-ears',
      backAccessory: 'none',
      weapon: 'none',
      hairStyle: 'spiky',
      rigProfile: 'quadruped-beast',
      cloth: { preset: 'knit-wool', tiling: 3, sheen: 0.2 },
    },
  },
  {
    label: 'Sakura Tree',
    bp: {
      name: 'Ancient Sakura',
      archetype: 'Living Nature Tree',
      style: 'Arcane Fantasy',
      sourceType: 'preset',
      materialFinish: 'cel-shaded',
      palette: {
        primary: '#5C3A21',
        secondary: '#EC4899',
        accent: '#F9A8D4',
        skin: '#78350F',
        hair: '#F472B6',
        emissive: '#FBBF24',
      },
      proportions: {
        heightScale: 1.15,
        headScale: 1.1,
        torsoWidth: 1.1,
        shoulderWidth: 1.15,
        limbLength: 1.0,
      },
      headgear: 'none',
      backAccessory: 'none',
      weapon: 'none',
      hairStyle: 'bob',
      rigProfile: 'living-tree',
      cloth: { preset: 'woven-matte', tiling: 2, sheen: 0.15 },
    },
  },
  {
    label: 'Ember Phoenix',
    bp: {
      name: 'Solar Phoenix',
      archetype: 'Winged Sky Beast',
      style: 'Arcane Fantasy',
      sourceType: 'preset',
      materialFinish: 'arcane-glow',
      palette: {
        primary: '#DC2626',
        secondary: '#F59E0B',
        accent: '#FEF08A',
        skin: '#EA580C',
        hair: '#FBBF24',
        emissive: '#F97316',
      },
      proportions: {
        heightScale: 1.0,
        headScale: 1.0,
        torsoWidth: 0.95,
        shoulderWidth: 1.1,
        limbLength: 1.05,
      },
      headgear: 'mecha-crest',
      backAccessory: 'wings',
      weapon: 'none',
      hairStyle: 'spiky',
      rigProfile: 'winged-creature',
      cloth: { preset: 'silk-satin', tiling: 2, sheen: 0.7 },
    },
  },
  {
    label: 'Arcane Golem',
    bp: {
      name: 'Astral Golem',
      archetype: 'Fantasy Construct',
      style: 'Arcane Fantasy',
      sourceType: 'preset',
      materialFinish: 'pbr-metallic',
      palette: {
        primary: '#1E1B4B',
        secondary: '#6D28D9',
        accent: '#34D399',
        skin: '#312E81',
        hair: '#A78BFA',
        emissive: '#34D399',
      },
      proportions: {
        heightScale: 1.25,
        headScale: 1.0,
        torsoWidth: 1.2,
        shoulderWidth: 1.25,
        limbLength: 1.1,
      },
      headgear: 'horns',
      backAccessory: 'floating-ring',
      weapon: 'staff',
      hairStyle: 'slicked',
      rigProfile: 'fantasy-entity',
      cloth: { preset: 'cyber-hex', tiling: 2, sheen: 0.5 },
      armor: { preset: 'obsidian-plate', metalness: 0.88, roughness: 0.25, tiling: 3, armorPlatedTorso: true },
    },
  },
];
