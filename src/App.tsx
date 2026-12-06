import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Bot,
  Box,
  Camera,
  Coins,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FolderTree,
  GitBranch,
  Maximize2,
  Move,
  Paintbrush,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  RotateCw,
  Save,
  SlidersHorizontal,
  Undo2,
  UserPlus,
  Video,
  WifiOff,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  BONE_LABELS,
  loadUploadedCharacterModel,
  loadUploadedCharactersFromFile,
  rebuildUploadedRigSkeleton,
  STANDARD_BONE_IDS,
  type BuiltRigCharacter,
  type CustomClothRuntimeAssets,
} from './engine/characterBuilder';
import {
  evaluateKeyframesAtFrame,
  evaluateObjectTransformsAtFrame,
  MOTION_PRESETS,
  type ShapeAnimationPresetKey,
} from './engine/interpolation';
import { AXUMI_SHAPE_CATALOG, createDefaultStageShape } from './engine/shapeBuilder';
import { profileFromCharacter } from './engine/retargeter';
import { retargetKeyframesAsync } from './animation';
import { studioAudioEngine } from './engine/audioEngine';
import {
  addViewportComment,
  createVersionCheckpoint,
  detectDeviceType,
  fetchProjectVersions,
  fetchUserProjects,
  flushPendingSyncQueue,
  loadProjectById,
  revertProjectToVersion,
  saveCloudRenderReport,
  saveProjectToCloudAndOffline,
  subscribeToProjectRealtime,
  syncUserProfile,
  toggleCommentResolved,
} from './services/cloudSync';
import { getOfflineAsset, putOfflineProject } from './services/offlineStore';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWA';
import { useCollabSocket } from './hooks/useCollabSocket';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  Viewport3D,
  type CameraPreset,
  type CompanionRenderEntry,
  type LightingPreset,
  type Viewport3DHandle,
} from './components/Viewport3D';
import { TimelineDock } from './components/TimelineDock';
import { StudioPanels, type CastMemberSummary, type StudioPanelsProps, type StudioTab } from './components/StudioPanels';
import { OutlinerPanel } from './editor/OutlinerPanel';
import { useProjectHistory } from './editor/useProjectHistory';
import { useStudioShortcuts } from './editor/useStudioShortcuts';
import { aiService } from './ai/aiService';
import {
  clearRecoveryDraft,
  loadRecoveryDraft,
  saveRecoveryDraft,
  type RecoveryDraftSnapshot,
} from './storage/recoveryStore';
import { AddCharacterModal } from './ui/modals/AddCharacterModal';
import { MonetizationModal } from './ui/modals/MonetizationModal';
import { IosInstallModal } from './ui/modals/IosInstallModal';
import { OwnerChatModal } from './ui/modals/OwnerChatModal';
import type { CameraProjectionMode } from './camera/cameraUtils';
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
  KeyframeEntry,
  MoveAreaMode,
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
} from './types/studio';

const OWNER_EMAIL = 'machariaalex617@gmail.com';

const PART_LABELS: Record<string, string> = {
  mid_forearmL: 'L Elbow–Wrist (Whole Part)',
  mid_forearmR: 'R Elbow–Wrist (Whole Part)',
  mid_upperArmL: 'L Whole Arm',
  mid_upperArmR: 'R Whole Arm',
  mid_thighL: 'L Whole Leg',
  mid_thighR: 'R Whole Leg',
  mid_shinL: 'L Knee–Ankle (Whole Part)',
  mid_shinR: 'R Knee–Ankle (Whole Part)',
  ik_handL: 'L Hand IK Chain',
  ik_handR: 'R Hand IK Chain',
  ik_footL: 'L Foot IK Chain',
  ik_footR: 'R Foot IK Chain',
};

function createDefaultProject(): AnimationProject {
  const id = `proj_${Date.now().toString(36)}`;
  const now = Date.now();
  const preset = MOTION_PRESETS.idle;
  return {
    id,
    ownerId: 'local_offline',
    ownerName: 'Animator',
    title: 'Kitsune Samurai Shot 01',
    description: 'Stylized 3D character animation project',
    fps: 30,
    durationFrames: 90,
    character: {
      name: 'Akira Kitsune',
      archetype: 'Cyber Samurai',
      style: 'Niji Anime',
      sourceType: 'preset',
      materialFinish: 'cel-shaded',
      palette: {
        primary: '#1E293B',
        secondary: '#991B1B',
        accent: '#F59E0B',
        skin: '#FDE2C8',
        hair: '#F8FAFC',
        emissive: '#38BDF8',
      },
      proportions: {
        heightScale: 1.0,
        headScale: 1.05,
        torsoWidth: 0.96,
        shoulderWidth: 1.05,
        limbLength: 1.0,
      },
      headgear: 'fox-ears',
      backAccessory: 'scarf',
      weapon: 'katana',
      hairStyle: 'spiky',
      rigProfile: 'biped-hero',
      cloth: {
        preset: 'sakura-kimono',
        tiling: 2,
        sheen: 0.72,
      },
    },
    rigData: {
      rigProfile: 'biped-hero',
      riggingNotes:
        '17-joint humanoid rig calibrated with spherical SLERP constraints and spring scarf follow-through.',
      boneIds: [...STANDARD_BONE_IDS],
      ikChains: [
        { name: 'Right Arm IK', targetBone: 'handR', chainBones: ['upperArmR', 'forearmR', 'handR'] },
        { name: 'Left Arm IK', targetBone: 'handL', chainBones: ['upperArmL', 'forearmL', 'handL'] },
      ],
      boneConstraints: [],
      stageBuildings: [],
      audioClips: [],
    },
    keyframes: preset.keyframes.map((k, idx) => ({
      ...k,
      id: `kf_init_${idx}`,
    })),
    isShared: false,
    shareRole: 'editor',
    currentVersion: 1,
    lastEditedBy: 'Animator',
    lastDevice: detectDeviceType(),
    createdAtMs: now,
    updatedAtMs: now,
    syncStatus: 'local-only',
  };
}

function StudioInner() {
  const viewportRef = useRef<Viewport3DHandle | null>(null);
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [project, setProject] = useState<AnimationProject>(() => createDefaultProject());
  const [activeCastId, setActiveCastId] = useState<string>('primary');
  const [uploadedRigsMap, setUploadedRigsMap] = useState<Record<string, BuiltRigCharacter>>({});
  const [customClothAssets, setCustomClothAssets] = useState<CustomClothRuntimeAssets>({});
  const [resolvedBackdropUrl, setResolvedBackdropUrl] = useState<string | undefined>(undefined);

  // Camera projection state: Perspective vs Orthographic
  const [cameraProjection, setCameraProjection] = useState<CameraProjectionMode>('perspective');

  // Timeline & Playback state
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopPlayback, setLoopPlayback] = useState(true);
  const [autoKey, setAutoKey] = useState(true);
  const [timelineCollapsed, setTimelineCollapsed] = useState(false);
  const [isGeneratingMotion, setIsGeneratingMotion] = useState(false);

  // Viewport, Posing & 3D Sculpting state
  const [selectedBoneId, setSelectedBoneId] = useState('chest');
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [moveArea, setMoveArea] = useState<MoveAreaMode>('all');
  const [gizmoMode, setGizmoMode] = useState<TransformGizmoMode>('rotate');
  const [transformSpace, setTransformSpace] = useState<'local' | 'world'>('local');
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [viewportShading, setViewportShading] = useState<ViewportShadingMode>('rendered');
  const [animateCamera, setAnimateCamera] = useState(true);
  const [showAddShapeMenu, setShowAddShapeMenu] = useState(false);
  const [showRigXray, setShowRigXray] = useState(true);
  const [showOnionSkin, setShowOnionSkin] = useState(false);
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('studio');
  const [sculptTool, setSculptTool] = useState<SculptToolState>({
    enabled: false,
    brush: 'inflate',
    radius: 0.11,
    strength: 0.5,
    mirrorX: true,
  });
  const [manualPose, setManualPose] = useState<{
    rootOffset: [number, number, number];
    boneRotations: Record<string, BoneRotationEuler>;
  } | null>(null);

  // Panels, Outliner & Clean Workspace state
  const [activeTab, setActiveTab] = useState<StudioTab>('character');
  const [showOutliner, setShowOutliner] = useState(true);
  const [mobileOutlinerOpen, setMobileOutlinerOpen] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [showInspector, setShowInspector] = useState(true);
  const [showCanvasToolbar, setShowCanvasToolbar] = useState(true);
  const [hideOptions, setHideOptions] = useState(false);

  // Recovery Draft state
  const [recoveryDraft, setRecoveryDraft] = useState<RecoveryDraftSnapshot | null>(null);

  // Owner-only ChatGPT state
  const isOwner = Boolean(
    user?.email &&
      user.email.toLowerCase() === OWNER_EMAIL &&
      user.emailVerified
  );
  const [showOwnerChatModal, setShowOwnerChatModal] = useState(false);
  const [ownerChatModel, setOwnerChatModel] = useState<'gpt-4o-mini' | 'gpt-4o' | 'gpt-4.1'>('gpt-4o-mini');
  const [ownerChatInput, setOwnerChatInput] = useState('');
  const [ownerChatMessages, setOwnerChatMessages] = useState<
    Array<{ role: 'user' | 'assistant'; content: string }>
  >([]);
  const [ownerChatBusy, setOwnerChatBusy] = useState(false);
  const [ownerHasOpenAIKey, setOwnerHasOpenAIKey] = useState<boolean | null>(null);

  // Collab, Feedback, Render and Modal state
  const [followPresenter, setFollowPresenter] = useState(false);
  const [pinCommentMode, setPinCommentMode] = useState(false);
  const [pendingCommentAnchor, setPendingCommentAnchor] = useState<{ x: number; y: number; z: number } | null>(null);
  const [pendingCommentBody, setPendingCommentBody] = useState('');
  const [comments, setComments] = useState<ViewportComment[]>([]);
  const [versions, setVersions] = useState<ProjectVersion[]>([]);
  const [previewVersion, setPreviewVersion] = useState<ProjectVersion | null>(null);
  const [renderReports, setRenderReports] = useState<CloudRenderReport[]>([]);
  const [isRenderingCloud, setIsRenderingCloud] = useState(false);
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const videoRecorderRef = useRef<{ stop: () => Promise<Blob>; prevShowRig: boolean; prevLoop: boolean } | null>(null);
  const [cloudProjects, setCloudProjects] = useState<UserProjectSummary[]>([]);
  const [offlineProjects, setOfflineProjects] = useState<AnimationProject[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [showIOSInstallModal, setShowIOSInstallModal] = useState(false);
  const [showAddCharacterModal, setShowAddCharacterModal] = useState(false);
  const [showMonetizationModal, setShowMonetizationModal] = useState(false);

  const projectRef = useRef(project);
  projectRef.current = project;
  const cloudSyncTimerRef = useRef<number | null>(null);
  const cloudSyncWarnedRef = useRef(false);

  const { undoCount, redoCount, pushSnapshot, popUndo, popRedo } = useProjectHistory();

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Project Recovery detection on initial load
  useEffect(() => {
    const draft = loadRecoveryDraft();
    if (draft && draft.dirtySinceCloudSave) {
      setRecoveryDraft(draft);
    }
  }, []);

  // Verify owner status on sign in
  useEffect(() => {
    if (!isOwner || !user) {
      setShowOwnerChatModal(false);
      setOwnerHasOpenAIKey(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const status = await aiService.getOwnerStatus(token);
        if (!cancelled) setOwnerHasOpenAIKey(status.hasOpenAIKey);
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOwner, user]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        try {
          await syncUserProfile(u);
          if (isOnline) {
            const flushed = await flushPendingSyncQueue(u);
            if (flushed > 0) notify(`Synced ${flushed} offline edit(s) to cloud.`);
          }
          const { cloudRefs, offlineProjects: off } = await fetchUserProjects(u, isOnline);
          setCloudProjects(cloudRefs);
          setOfflineProjects(off);

          const params = new URLSearchParams(window.location.search);
          const sharedId = params.get('project');
          if (sharedId) {
            const loaded = await loadProjectById(sharedId, u, isOnline);
            if (loaded) {
              setProject(loaded);
              notify(`Loaded synced shot "${loaded.title}".`);
            }
          }
        } catch (err) {
          console.warn('Cloud sync initialization warning:', err);
        }
      } else {
        const { offlineProjects: off } = await fetchUserProjects(null, false);
        setOfflineProjects(off);
        if (off.length > 0) {
          setProject(off[0]);
        }
      }
    });
    return unsub;
  }, [isOnline, notify]);

  // Auto-flush offline queue when reconnecting
  useEffect(() => {
    if (isOnline && user) {
      void flushPendingSyncQueue(user).then((count) => {
        if (count > 0) notify(`Back online — synced ${count} offline change(s).`);
      });
    }
  }, [isOnline, user, notify]);

  // Restore custom cloth assets from IndexedDB
  useEffect(() => {
    let active = true;
    (async () => {
      const cloth = project.character.cloth;
      if (!cloth) {
        if (active) setCustomClothAssets({});
        return;
      }
      const next: CustomClothRuntimeAssets = {};
      if (cloth.customPatternId) {
        const pat = await getOfflineAsset(cloth.customPatternId);
        if (pat?.dataUrl) next.patternImageDataUrl = pat.dataUrl;
      }
      if (cloth.customGarmentId) {
        const gar = await getOfflineAsset(cloth.customGarmentId);
        if (gar?.buffer) {
          next.garmentBuffer = gar.buffer;
          next.garmentName = cloth.customGarmentName || gar.name;
        }
      }
      if (active) setCustomClothAssets(next);
    })();
    return () => {
      active = false;
    };
  }, [project.id, project.character.cloth?.customPatternId, project.character.cloth?.customGarmentId]);

  // Restore custom green screen / backdrop
  useEffect(() => {
    const assetId = project.rigData.stageBackdrop?.customAssetId;
    if (!assetId) {
      setResolvedBackdropUrl(undefined);
      return;
    }
    let active = true;
    let createdUrl: string | undefined;
    (async () => {
      const asset = await getOfflineAsset(assetId);
      if (!active) return;
      if (asset?.buffer) {
        createdUrl = URL.createObjectURL(
          new Blob([asset.buffer], { type: asset.mimeType || 'video/mp4' })
        );
        setResolvedBackdropUrl(createdUrl);
      } else if (asset?.dataUrl) {
        setResolvedBackdropUrl(asset.dataUrl);
      } else {
        setResolvedBackdropUrl(undefined);
      }
    })();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [project.id, project.rigData.stageBackdrop?.customAssetId]);

  // Real-time Firestore sync
  useEffect(() => {
    if (!authReady) return;
    if (!user || (project.syncStatus === 'local-only' && project.ownerId === 'local_offline')) {
      void fetchProjectVersions(project.id, null, false).then(setVersions);
      return;
    }
    const unsub = subscribeToProjectRealtime(
      project.id,
      user,
      (remoteProj) => {
        setProject((prev) => (remoteProj.updatedAtMs > prev.updatedAtMs ? remoteProj : prev));
      },
      setComments,
      setVersions
    );
    return unsub;
  }, [authReady, user, project.id, project.syncStatus, project.ownerId]);

  // Real-time collaboration socket
  const collab = useCollabSocket({
    projectId: project.id,
    uid: user?.uid || 'guest',
    displayName: user?.displayName || 'Animator',
    device: detectDeviceType(),
    enabled: isOnline,
    onRemotePose: (boneId, rot) => {
      setManualPose((prev) => {
        const base = prev ?? evaluateKeyframesAtFrame(project.keyframes, currentFrame, project.rigData.boneIds);
        return {
          rootOffset: base.rootOffset,
          boneRotations: { ...base.boneRotations, [boneId]: rot },
        };
      });
    },
    onRemoteScrub: (frame) => {
      if (followPresenter) {
        setIsPlaying(false);
        setManualPose(null);
        setCurrentFrame(frame);
      }
    },
    onRemoteSyncNotice: (kind, message) => {
      if (message) notify(message);
      if (kind === 'version:reverted' || kind === 'version:created') {
        void fetchProjectVersions(project.id, user, isOnline).then(setVersions);
      }
    },
  });

  // Playback loop with synchronized audio playback
  const lastAudioCheckFrameRef = useRef<number>(-1);
  useEffect(() => {
    if (!isPlaying) {
      studioAudioEngine.stopAll();
      lastAudioCheckFrameRef.current = -1;
      return;
    }
    setManualPose(null);
    let lastTs = performance.now();
    let frameAcc = currentFrame;
    let raf = 0;

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      frameAcc += dt * project.fps;

      if (frameAcc >= project.durationFrames) {
        if (loopPlayback) {
          frameAcc = frameAcc % Math.max(1, project.durationFrames);
          lastAudioCheckFrameRef.current = -1;
        } else {
          setCurrentFrame(project.durationFrames);
          setIsPlaying(false);
          return;
        }
      }

      const floored = Math.floor(frameAcc);
      if (floored !== lastAudioCheckFrameRef.current) {
        const prevChecked = lastAudioCheckFrameRef.current;
        lastAudioCheckFrameRef.current = floored;
        const clips = project.rigData.audioClips || [];
        for (const clip of clips) {
          if (
            !clip.muted &&
            clip.startFrame <= floored &&
            clip.startFrame > prevChecked
          ) {
            void studioAudioEngine.previewClip(clip);
          }
        }
      }

      setCurrentFrame(floored);
      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, project.fps, project.durationFrames, loopPlayback, project.rigData.audioClips]);

  // Debounced background save with project recovery snapshotting
  const saveProject = useCallback(
    async (nextProj: AnimationProject, skipUndo = false) => {
      if (!skipUndo && nextProj.id === projectRef.current.id) {
        pushSnapshot(projectRef.current);
      }
      const stampedLocal: AnimationProject = {
        ...nextProj,
        updatedAtMs: Date.now(),
        syncStatus: user && isOnline ? 'pending' : nextProj.syncStatus,
      };
      setProject(stampedLocal);
      saveRecoveryDraft(stampedLocal, true);

      try {
        await putOfflineProject(stampedLocal);
      } catch (err) {
        console.warn('Offline IndexedDB save warning:', err);
      }

      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
      }

      cloudSyncTimerRef.current = window.setTimeout(async () => {
        cloudSyncTimerRef.current = null;
        const latest = projectRef.current;
        try {
          const saved = await saveProjectToCloudAndOffline(latest, user, isOnline);
          if (saved.id === projectRef.current.id && saved.updatedAtMs >= projectRef.current.updatedAtMs) {
            setProject(saved);
          }
          const { cloudRefs, offlineProjects: off } = await fetchUserProjects(user, isOnline);
          setCloudProjects(cloudRefs);
          setOfflineProjects(off);
          cloudSyncWarnedRef.current = false;
        } catch (err) {
          console.warn('Cloud background sync paused (kept safely offline):', err);
          if (!cloudSyncWarnedRef.current) {
            cloudSyncWarnedRef.current = true;
            notify('Saved locally. Cloud sync will retry automatically.');
          }
        }
      }, user && isOnline ? 450 : 80);
    },
    [user, isOnline, pushSnapshot, notify]
  );

  useEffect(() => {
    return () => {
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
      }
    };
  }, []);

  const handleUndo = useCallback(() => {
    const prev = popUndo(projectRef.current);
    if (!prev) return;
    setManualPose(null);
    void saveProject(prev, true);
    notify('Undid last edit.');
  }, [popUndo, saveProject, notify]);

  const handleRedo = useCallback(() => {
    const next = popRedo(projectRef.current);
    if (!next) return;
    setManualPose(null);
    void saveProject(next, true);
    notify('Redid edit.');
  }, [popRedo, saveProject, notify]);

  // Derived scene display state
  const displayedPrimaryCharacter = previewVersion ? previewVersion.snapshot.character : project.character;
  const displayedRigData = previewVersion ? previewVersion.snapshot.rigData : project.rigData;
  const displayedPrimaryKeyframes = previewVersion ? previewVersion.snapshot.keyframes : project.keyframes;
  const extraCharacters = displayedRigData.extraCharacters ?? [];
  const primaryActive = !displayedRigData.primaryRemoved;
  const primaryVisible = primaryActive && displayedRigData.primaryVisible !== false;
  const activeExtra =
    activeCastId !== 'primary'
      ? extraCharacters.find((c) => c.id === activeCastId)
      : !primaryActive
        ? extraCharacters[0]
        : undefined;
  const effectiveCastId = activeExtra ? activeExtra.id : 'primary';

  const displayedCharacter = activeExtra ? activeExtra.character : displayedPrimaryCharacter;
  const displayedKeyframes = activeExtra ? activeExtra.keyframes : displayedPrimaryKeyframes;
  const displayedSculptDeltas = activeExtra ? activeExtra.sculptDeltas : displayedRigData.sculptDeltas;
  const activeUploadedRig = uploadedRigsMap[effectiveCastId] ?? null;
  const aspectRatio: AspectRatioPreset = displayedRigData.aspectRatio ?? 'free';
  const stageProps = displayedRigData.stageProps ?? [];
  const stageShapes = displayedRigData.stageShapes ?? [];
  const cameraKeyframes = displayedRigData.cameraKeyframes ?? [];
  const effectiveStageBackdrop: StageBackdropConfig | undefined = displayedRigData.stageBackdrop
    ? {
        ...displayedRigData.stageBackdrop,
        customUrl: resolvedBackdropUrl ?? displayedRigData.stageBackdrop.customUrl,
      }
    : undefined;
  const lightingConfig: StageLightingConfig = displayedRigData.lighting ?? {
    preset: lightingPreset,
    shadowMode: 'soft-cinematic',
    sunAzimuthDeg: 38,
    sunElevationDeg: 52,
    keyIntensity: 1.7,
    rimIntensity: 0.85,
    shadowDarkness: 0.38,
  };

  const activeStageTransform = activeExtra
    ? {
        position: activeExtra.stagePosition,
        rotationY: activeExtra.stageRotationY,
        visible: activeExtra.visible,
      }
    : {
        position: displayedRigData.primaryStagePosition ?? ([0, 0, 0] as [number, number, number]),
        rotationY: displayedRigData.primaryStageRotationY ?? 0,
        visible: primaryVisible,
      };

  const castList: CastMemberSummary[] = useMemo(() => [
    ...(primaryActive
      ? [
          {
            id: 'primary',
            isPrimary: true,
            character: displayedPrimaryCharacter,
            stagePosition: displayedRigData.primaryStagePosition ?? [0, 0, 0],
            stageRotationY: displayedRigData.primaryStageRotationY ?? 0,
            visible: primaryVisible,
            keyframeCount: displayedPrimaryKeyframes.length,
          },
        ]
      : []),
    ...extraCharacters.map((c) => ({
      id: c.id,
      isPrimary: false,
      character: c.character,
      stagePosition: c.stagePosition,
      stageRotationY: c.stageRotationY,
      visible: c.visible,
      keyframeCount: c.keyframes.length,
    })),
  ], [
    primaryActive,
    displayedPrimaryCharacter,
    displayedRigData.primaryStagePosition,
    displayedRigData.primaryStageRotationY,
    primaryVisible,
    displayedPrimaryKeyframes.length,
    extraCharacters,
  ]);

  const companionCharacters: CompanionRenderEntry[] = useMemo(() => {
    const list: CompanionRenderEntry[] = [];
    if (effectiveCastId !== 'primary' && primaryActive) {
      list.push({
        id: 'primary',
        character: displayedPrimaryCharacter,
        keyframes: displayedPrimaryKeyframes,
        stagePosition: displayedRigData.primaryStagePosition ?? [0, 0, 0],
        stageRotationY: displayedRigData.primaryStageRotationY ?? 0,
        visible: primaryVisible,
        sculptDeltas: displayedRigData.sculptDeltas,
        uploadedRig: uploadedRigsMap.primary ?? null,
      });
    }
    for (const extra of extraCharacters) {
      if (extra.id === effectiveCastId) continue;
      list.push({
        id: extra.id,
        character: extra.character,
        keyframes: extra.keyframes,
        stagePosition: extra.stagePosition,
        stageRotationY: extra.stageRotationY,
        visible: extra.visible,
        sculptDeltas: extra.sculptDeltas,
        uploadedRig: uploadedRigsMap[extra.id] ?? null,
      });
    }
    return list;
  }, [
    effectiveCastId,
    primaryActive,
    primaryVisible,
    displayedPrimaryCharacter,
    displayedPrimaryKeyframes,
    displayedRigData.primaryStagePosition,
    displayedRigData.primaryStageRotationY,
    displayedRigData.sculptDeltas,
    extraCharacters,
    uploadedRigsMap,
  ]);

  const currentEvaluated =
    manualPose ?? evaluateKeyframesAtFrame(displayedKeyframes, currentFrame, displayedRigData.boneIds);

  const patchActiveCastInProject = useCallback(
    (
      base: AnimationProject,
      castId: string,
      patch: {
        character?: CharacterBlueprint;
        keyframes?: KeyframeEntry[];
        sculptDeltas?: Record<string, number[]>;
      }
    ): AnimationProject => {
      if (castId === 'primary') {
        return {
          ...base,
          character: patch.character ?? base.character,
          keyframes: patch.keyframes ?? base.keyframes,
          rigData: {
            ...base.rigData,
            sculptDeltas:
              patch.sculptDeltas !== undefined ? patch.sculptDeltas : base.rigData.sculptDeltas,
          },
          updatedAtMs: Date.now(),
        };
      }
      const nextExtras = (base.rigData.extraCharacters ?? []).map((ex) =>
        ex.id === castId
          ? {
              ...ex,
              character: patch.character ?? ex.character,
              keyframes: patch.keyframes ?? ex.keyframes,
              sculptDeltas: patch.sculptDeltas !== undefined ? patch.sculptDeltas : ex.sculptDeltas,
            }
          : ex
      );
      return {
        ...base,
        rigData: {
          ...base.rigData,
          extraCharacters: nextExtras,
        },
        updatedAtMs: Date.now(),
      };
    },
    []
  );

  const upsertKeyframeFromPose = useCallback(
    (
      pose: { rootOffset: [number, number, number]; boneRotations: Record<string, BoneRotationEuler> },
      frame: number
    ) => {
      setProject((prev) => {
        pushSnapshot(prev);
        const isPrimary = effectiveCastId === 'primary';
        const targetKfs = isPrimary
          ? prev.keyframes
          : prev.rigData.extraCharacters?.find((e) => e.id === effectiveCastId)?.keyframes ?? [];
        const existingIdx = targetKfs.findIndex((k) => Math.round(k.frame) === Math.round(frame));
        const nextKfs = [...targetKfs];
        if (existingIdx >= 0) {
          nextKfs[existingIdx] = {
            ...nextKfs[existingIdx],
            rootOffset: pose.rootOffset,
            boneRotations: pose.boneRotations,
          };
        } else {
          nextKfs.push({
            id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            frame: Math.round(frame),
            interpolation: 'cubic',
            rootOffset: pose.rootOffset,
            boneRotations: pose.boneRotations,
          });
          nextKfs.sort((a, b) => a.frame - b.frame);
        }
        const updated = patchActiveCastInProject(prev, effectiveCastId, { keyframes: nextKfs });
        saveRecoveryDraft(updated, true);
        void putOfflineProject(updated);
        return updated;
      });
    },
    [effectiveCastId, patchActiveCastInProject, pushSnapshot]
  );

  const handleBonePoseEdit = useCallback(
    (boneId: string, rotation: BoneRotationEuler, rootOffset?: [number, number, number]) => {
      setIsPlaying(false);
      setPreviewVersion(null);
      const base =
        manualPose ??
        evaluateKeyframesAtFrame(displayedKeyframes, currentFrame, displayedRigData.boneIds);
      const nextPose = {
        rootOffset: rootOffset ?? base.rootOffset,
        boneRotations: {
          ...base.boneRotations,
          [boneId]: rotation,
        },
      };
      setManualPose(nextPose);
      collab.sendPoseDelta(boneId, rotation);
      if (autoKey) {
        upsertKeyframeFromPose(nextPose, currentFrame);
      }
    },
    [manualPose, displayedKeyframes, displayedRigData.boneIds, currentFrame, autoKey, upsertKeyframeFromPose, collab]
  );

  const handleMultiBonePoseEdit = useCallback(
    (rotationsPatch: Record<string, BoneRotationEuler>, rootOffset?: [number, number, number]) => {
      setIsPlaying(false);
      setPreviewVersion(null);
      const base =
        manualPose ??
        evaluateKeyframesAtFrame(displayedKeyframes, currentFrame, displayedRigData.boneIds);
      const nextPose = {
        rootOffset: rootOffset ?? base.rootOffset,
        boneRotations: {
          ...base.boneRotations,
          ...rotationsPatch,
        },
      };
      setManualPose(nextPose);
      for (const [bId, rot] of Object.entries(rotationsPatch)) {
        collab.sendPoseDelta(bId, rot);
      }
      if (autoKey) {
        upsertKeyframeFromPose(nextPose, currentFrame);
      }
    },
    [manualPose, displayedKeyframes, displayedRigData.boneIds, currentFrame, autoKey, upsertKeyframeFromPose, collab]
  );

  const handleUpdateObjectTransform = useCallback(
    (
      objectId: string,
      position: [number, number, number],
      rotationY: number,
      rotationEuler?: [number, number, number],
      scale?: [number, number, number]
    ) => {
      const nextBuildings = (projectRef.current.rigData.stageBuildings || []).map((b) =>
        b.id === objectId ? { ...b, position, rotationY } : b
      );
      const nextProps = (projectRef.current.rigData.stageProps || []).map((p) =>
        p.id === objectId ? { ...p, position, rotationY } : p
      );
      const prevShapes = projectRef.current.rigData.stageShapes || [];
      const targetShape = prevShapes.find((s) => s.id === objectId);
      const nextShapes = prevShapes.map((s) =>
        s.id === objectId
          ? {
              ...s,
              position,
              rotation: rotationEuler ?? [s.rotation[0], rotationY, s.rotation[2]],
              scale: scale ?? s.scale,
            }
          : s
      );

      let nextKeyframes = projectRef.current.keyframes;
      if (targetShape && autoKey) {
        const frameRounded = Math.round(currentFrame);
        const existingIdx = nextKeyframes.findIndex((k) => Math.round(k.frame) === frameRounded);
        const objPatch = {
          position,
          rotation: rotationEuler ?? targetShape.rotation,
          scale: scale ?? targetShape.scale,
          morphFactor: targetShape.modifiers.morphToSphere,
          glowIntensity: targetShape.emissiveIntensity,
        };
        if (existingIdx >= 0) {
          nextKeyframes = nextKeyframes.map((k, idx) =>
            idx === existingIdx
              ? {
                  ...k,
                  objectTransforms: {
                    ...(k.objectTransforms ?? {}),
                    [objectId]: objPatch,
                  },
                }
              : k
          );
        } else {
          const evalPose = evaluateKeyframesAtFrame(
            nextKeyframes,
            frameRounded,
            projectRef.current.rigData.boneIds
          );
          nextKeyframes = [
            ...nextKeyframes,
            {
              id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              frame: frameRounded,
              interpolation: 'cubic' as const,
              rootOffset: evalPose.rootOffset,
              boneRotations: evalPose.boneRotations,
              objectTransforms: { [objectId]: objPatch },
            },
          ].sort((a, b) => a.frame - b.frame);
        }
      }

      void saveProject({
        ...projectRef.current,
        keyframes: nextKeyframes,
        rigData: {
          ...projectRef.current.rigData,
          stageBuildings: nextBuildings,
          stageProps: nextProps,
          stageShapes: nextShapes,
        },
      });
    },
    [autoKey, currentFrame, saveProject]
  );

  const handleSelectMoveArea = useCallback(
    (area: MoveAreaMode) => {
      setMoveArea(area);
      setSculptTool((s) => (s.enabled ? { ...s, enabled: false } : s));
      setShowRigXray(true);

      if (area === 'head') {
        setSelectedObjectId(null);
        setSelectedPartId(null);
        setSelectedBoneId((prev) => (prev === 'head' ? 'neck' : 'head'));
        setGizmoMode('rotate');
      } else if (area === 'upperBody') {
        setSelectedObjectId(null);
        setSelectedPartId(null);
        setSelectedBoneId((prev) => (prev === 'chest' ? 'spine' : 'chest'));
        setGizmoMode('rotate');
      } else if (area === 'hands') {
        setSelectedObjectId(null);
        const handCycle = ['mid_forearmR', 'mid_forearmL', 'ik_handR', 'ik_handL'];
        const curIdx = selectedPartId ? handCycle.indexOf(selectedPartId) : -1;
        setSelectedPartId(handCycle[(curIdx + 1) % handCycle.length]);
      } else if (area === 'lowerBody') {
        setSelectedObjectId(null);
        if (moveArea === 'lowerBody') {
          const legCycle = ['mid_shinR', 'mid_shinL', 'ik_footR', 'ik_footL'];
          const curIdx = selectedPartId ? legCycle.indexOf(selectedPartId) : -1;
          if (curIdx === legCycle.length - 1) {
            setSelectedPartId(null);
            setSelectedBoneId('hips');
            setGizmoMode('translate');
          } else {
            setSelectedPartId(legCycle[curIdx + 1]);
          }
        } else {
          setSelectedPartId(null);
          setSelectedBoneId('hips');
          setGizmoMode('translate');
        }
      } else if (area === 'objects') {
        setSelectedPartId(null);
        const visibleIds = [
          ...(displayedRigData.stageShapes ?? []).filter((s) => s.visible).map((s) => s.id),
          ...displayedRigData.stageBuildings.filter((b) => b.visible).map((b) => b.id),
          ...(displayedRigData.stageProps ?? []).filter((p) => p.visible).map((p) => p.id),
        ];
        if (visibleIds.length === 0) {
          setSelectedObjectId(null);
          setActiveTab('buildings');
          notify('Add a 3D shape, body part, or building first, then drag it on stage.');
          return;
        }
        const curIdx = selectedObjectId ? visibleIds.indexOf(selectedObjectId) : -1;
        setSelectedObjectId(visibleIds[(curIdx + 1) % visibleIds.length]);
        setGizmoMode('translate');
      } else {
        setSelectedObjectId(null);
      }
    },
    [
      displayedRigData.stageBuildings,
      displayedRigData.stageProps,
      displayedRigData.stageShapes,
      moveArea,
      notify,
      selectedObjectId,
      selectedPartId,
    ]
  );

  const handleScrubFrame = (frame: number) => {
    setIsPlaying(false);
    setManualPose(null);
    const clamped = Math.max(0, Math.min(project.durationFrames, Math.round(frame)));
    setCurrentFrame(clamped);
    collab.sendTimelineScrub(clamped);
  };

  const handleRecordKeyframe = () => {
    upsertKeyframeFromPose(currentEvaluated, currentFrame);
    setManualPose(null);
    notify(`Keyframe set at f${currentFrame} for ${displayedCharacter.name}.`);
  };

  const handleApplyMotionPreset = (key: string) => {
    const preset = MOTION_PRESETS[key];
    if (!preset) return;
    const mapped: KeyframeEntry[] = preset.keyframes.map((k, i) => ({
      ...k,
      id: `kf_${key}_${Date.now()}_${i}`,
    }));
    setManualPose(null);
    setCurrentFrame(0);
    const updated = patchActiveCastInProject(project, effectiveCastId, { keyframes: mapped });
    void saveProject({
      ...updated,
      durationFrames: Math.max(updated.durationFrames, preset.durationFrames),
    });
    notify(`Loaded "${preset.label}" onto ${displayedCharacter.name}.`);
  };

  const handleGenerateAIMotion = async (prompt: string) => {
    setIsGeneratingMotion(true);
    try {
      const motion = await aiService.generateMotion({
        prompt,
        durationFrames: project.durationFrames,
        boneIds: project.rigData.boneIds,
        characterStyle: displayedCharacter.style,
      });

      const kfs: KeyframeEntry[] = motion.keyframes.map((kf, idx) => {
        const rots: Record<string, BoneRotationEuler> = {};
        for (const b of kf.boneRotations) {
          rots[b.boneId] = [b.rx, b.ry, b.rz];
        }
        return {
          id: `kf_ai_${Date.now()}_${idx}`,
          frame: Math.max(0, Math.min(project.durationFrames, kf.frame)),
          interpolation: motion.interpolation || 'cubic',
          rootOffset: [
            kf.rootOffset?.[0] ?? 0,
            kf.rootOffset?.[1] ?? 0,
            kf.rootOffset?.[2] ?? 0,
          ],
          boneRotations: rots,
        };
      });
      setManualPose(null);
      setCurrentFrame(0);
      await saveProject(patchActiveCastInProject(project, effectiveCastId, { keyframes: kfs }));
      notify(`Generated "${motion.clipName}" with ${kfs.length} keyframes.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'AI motion failed.');
    } finally {
      setIsGeneratingMotion(false);
    }
  };

  const handleAddCharacterToScene = async (bp: CharacterBlueprint) => {
    if (project.rigData.primaryRemoved) {
      const idleKfs: KeyframeEntry[] = MOTION_PRESETS.idle.keyframes.map((k, i) => ({
        ...k,
        id: `kf_primary_${Date.now()}_${i}`,
      }));
      setUploadedRigsMap((prev) => {
        const next = { ...prev };
        delete next.primary;
        return next;
      });
      setActiveCastId('primary');
      setManualPose(null);
      await saveProject({
        ...project,
        character: bp,
        keyframes: idleKfs,
        rigData: {
          ...project.rigData,
          primaryRemoved: false,
          primaryVisible: true,
          primaryStagePosition: [0, 0, 0],
          primaryStageRotationY: 0,
          sculptDeltas: undefined,
          uploadedModelName: undefined,
        },
      });
      notify(`Added "${bp.name}" as your 3D character on stage.`);
      return;
    }

    const idx = (project.rigData.extraCharacters?.length ?? 0) + 1;
    const offsetX = idx % 2 === 1 ? -1.15 * Math.ceil(idx / 2) : 1.15 * Math.ceil(idx / 2);
    const newId = `char_${Date.now().toString(36)}`;
    const idleKfs: KeyframeEntry[] = MOTION_PRESETS.idle.keyframes.map((k, i) => ({
      ...k,
      id: `kf_${newId}_${i}`,
    }));
    const entry: SceneCharacterEntry = {
      id: newId,
      character: bp,
      stagePosition: [Number(offsetX.toFixed(2)), 0, -0.3 * idx],
      stageRotationY: offsetX < 0 ? 0.18 : -0.18,
      visible: true,
      keyframes: idleKfs,
    };
    const nextProj: AnimationProject = {
      ...project,
      rigData: {
        ...project.rigData,
        extraCharacters: [...(project.rigData.extraCharacters ?? []), entry],
      },
    };
    setActiveCastId(newId);
    setManualPose(null);
    await saveProject(nextProj);
    notify(`Added "${bp.name}" to the 3D scene.`);
  };

  const handleRemoveCharacterFromScene = async (castId: string) => {
    if (castId === 'primary') return;
    const nextExtras = (project.rigData.extraCharacters ?? []).filter((c) => c.id !== castId);
    if (activeCastId === castId) {
      setActiveCastId(nextExtras.length > 0 && project.rigData.primaryRemoved ? nextExtras[0].id : 'primary');
      setManualPose(null);
    }
    setUploadedRigsMap((prev) => {
      const next = { ...prev };
      delete next[castId];
      return next;
    });
    await saveProject({
      ...project,
      rigData: { ...project.rigData, extraCharacters: nextExtras },
    });
    notify('Removed character from scene.');
  };

  const handleRemoveMockCharacter = async () => {
    const extras = project.rigData.extraCharacters ?? [];
    if (extras.length > 0) {
      const [promoted, ...restExtras] = extras;
      setUploadedRigsMap((prev) => {
        const next = { ...prev };
        if (next[promoted.id]) {
          next.primary = next[promoted.id];
          delete next[promoted.id];
        } else {
          delete next.primary;
        }
        return next;
      });
      setActiveCastId('primary');
      setManualPose(null);
      await saveProject({
        ...project,
        character: promoted.character,
        keyframes: promoted.keyframes,
        rigData: {
          ...project.rigData,
          primaryRemoved: false,
          primaryVisible: promoted.visible,
          primaryStagePosition: promoted.stagePosition,
          primaryStageRotationY: promoted.stageRotationY,
          sculptDeltas: promoted.sculptDeltas,
          uploadedModelName: promoted.uploadedModelName,
          extraCharacters: restExtras,
        },
      });
      notify(`Removed mock character. "${promoted.character.name}" is now primary.`);
      return;
    }

    setUploadedRigsMap((prev) => {
      const next = { ...prev };
      delete next.primary;
      return next;
    });
    setSculptTool((s) => (s.enabled ? { ...s, enabled: false } : s));
    setManualPose(null);
    setSelectedPartId(null);
    setSelectedObjectId(null);
    await saveProject({
      ...project,
      rigData: {
        ...project.rigData,
        primaryRemoved: true,
        primaryVisible: false,
        sculptDeltas: undefined,
        uploadedModelName: undefined,
      },
    });
    notify('Removed current mock character. Add your own 3D character anytime.');
  };

  const handleUpdateCastTransform = (
    castId: string,
    patch: Partial<Pick<SceneCharacterEntry, 'stagePosition' | 'stageRotationY' | 'visible'>>
  ) => {
    if (castId === 'primary') {
      void saveProject({
        ...project,
        rigData: {
          ...project.rigData,
          primaryStagePosition: patch.stagePosition ?? project.rigData.primaryStagePosition ?? [0, 0, 0],
          primaryStageRotationY: patch.stageRotationY ?? project.rigData.primaryStageRotationY ?? 0,
          primaryVisible:
            patch.visible !== undefined ? patch.visible : (project.rigData.primaryVisible ?? true),
        },
      });
      return;
    }
    const nextExtras = (project.rigData.extraCharacters ?? []).map((ex) =>
      ex.id === castId ? { ...ex, ...patch } : ex
    );
    void saveProject({
      ...project,
      rigData: { ...project.rigData, extraCharacters: nextExtras },
    });
  };

  const handleUpload3DModel = async (file: File, addAsNew = false) => {
    try {
      const loaded = await loadUploadedCharacterModel(file, displayedCharacter.rigProfile);
      setShowRigXray(true);
      const modelName = file.name.replace(/\.[^.]+$/, '');
      if (addAsNew && !project.rigData.primaryRemoved) {
        const idx = (project.rigData.extraCharacters?.length ?? 0) + 1;
        const offsetX = idx % 2 === 1 ? -1.15 * Math.ceil(idx / 2) : 1.15 * Math.ceil(idx / 2);
        const newId = `char_${Date.now().toString(36)}`;
        setUploadedRigsMap((prev) => ({ ...prev, [newId]: loaded.built }));
        const entry: SceneCharacterEntry = {
          id: newId,
          character: {
            ...project.character,
            name: modelName,
            sourceType: 'uploaded-model',
          },
          stagePosition: [Number(offsetX.toFixed(2)), 0, -0.3 * idx],
          stageRotationY: 0,
          visible: true,
          keyframes: MOTION_PRESETS.idle.keyframes.map((k, i) => ({
            ...k,
            id: `kf_${newId}_${i}`,
          })),
          uploadedModelName: file.name,
        };
        setActiveCastId(newId);
        await saveProject({
          ...project,
          rigData: {
            ...project.rigData,
            extraCharacters: [...(project.rigData.extraCharacters ?? []), entry],
          },
        });
        notify(`Added "${file.name}" with 17-bone 3D skeleton & skin weights.`);
        return;
      }

      const targetId = project.rigData.primaryRemoved ? 'primary' : effectiveCastId;
      setUploadedRigsMap((prev) => ({ ...prev, [targetId]: loaded.built }));
      setActiveCastId(targetId);
      const nextChar: CharacterBlueprint = {
        ...(targetId === 'primary' ? project.character : displayedCharacter),
        name: modelName,
        sourceType: 'uploaded-model',
      };
      const patched = patchActiveCastInProject(project, targetId, { character: nextChar });
      const nextProj: AnimationProject = {
        ...patched,
        rigData: {
          ...patched.rigData,
          primaryRemoved: targetId === 'primary' ? false : patched.rigData.primaryRemoved,
          primaryVisible: targetId === 'primary' ? true : patched.rigData.primaryVisible,
          uploadedModelName: targetId === 'primary' ? file.name : patched.rigData.uploadedModelName,
          riggingNotes: `Loaded "${file.name}" (${loaded.meshNames.length} meshes) with 17-bone 3D skeleton & skinning.`,
        },
      };
      await saveProject(nextProj);
      notify(`Loaded "${file.name}" with 17-bone 3D skeleton into viewport.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load 3D model.');
    }
  };

  const handleUpload3DCharacterFiles = async (
    files: File[],
    splitMulti = true,
    addAsNew = true
  ) => {
    if (!files || files.length === 0) return;
    try {
      const addedEntries: SceneCharacterEntry[] = [];
      const newBuiltMap: Record<string, BuiltRigCharacter> = {};
      let baseExtraCount = project.rigData.extraCharacters?.length ?? 0;
      let replacedActiveName: string | null = null;
      let nextProjState: AnimationProject = project;
      let primaryAvailable = Boolean(nextProjState.rigData.primaryRemoved);

      for (const file of files) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.json')) {
          const text = await file.text();
          const parsed = JSON.parse(text) as unknown;
          const blueprints: CharacterBlueprint[] = [];
          const pushIfBlueprint = (cand: unknown) => {
            if (
              cand &&
              typeof cand === 'object' &&
              'name' in cand &&
              'palette' in cand &&
              typeof (cand as CharacterBlueprint).name === 'string'
            ) {
              blueprints.push({
                ...project.character,
                ...(cand as CharacterBlueprint),
              });
            }
          };

          if (Array.isArray(parsed)) {
            parsed.forEach(pushIfBlueprint);
          } else if (parsed && typeof parsed === 'object') {
            const obj = parsed as Record<string, unknown>;
            if (Array.isArray(obj.characters)) {
              obj.characters.forEach(pushIfBlueprint);
            } else if (obj.rigData && typeof obj.rigData === 'object') {
              pushIfBlueprint(obj.character);
              const extras = (obj.rigData as { extraCharacters?: unknown[] }).extraCharacters;
              if (Array.isArray(extras)) {
                extras.forEach((ex) => {
                  if (ex && typeof ex === 'object' && 'character' in ex) {
                    pushIfBlueprint((ex as SceneCharacterEntry).character);
                  }
                });
              }
            } else {
              pushIfBlueprint(obj);
            }
          }

          if (blueprints.length === 0) {
            throw new Error(`"${file.name}" did not contain recognizable 3D character blueprints.`);
          }

          if (!addAsNew && files.length === 1 && blueprints.length === 1) {
            nextProjState = patchActiveCastInProject(nextProjState, effectiveCastId, {
              character: blueprints[0],
            });
            if (effectiveCastId === 'primary') {
              nextProjState = {
                ...nextProjState,
                rigData: { ...nextProjState.rigData, primaryRemoved: false, primaryVisible: true },
              };
            }
            replacedActiveName = blueprints[0].name;
          } else {
            for (const bp of blueprints) {
              if (primaryAvailable) {
                primaryAvailable = false;
                nextProjState = {
                  ...nextProjState,
                  character: bp,
                  keyframes: MOTION_PRESETS.idle.keyframes.map((k, i) => ({
                    ...k,
                    id: `kf_primary_${Date.now()}_${i}`,
                  })),
                  rigData: {
                    ...nextProjState.rigData,
                    primaryRemoved: false,
                    primaryVisible: true,
                    primaryStagePosition: [0, 0, 0],
                    primaryStageRotationY: 0,
                    sculptDeltas: undefined,
                  },
                };
                replacedActiveName = bp.name;
                continue;
              }
              baseExtraCount += 1;
              const idx = baseExtraCount;
              const offsetX = idx % 2 === 1 ? -1.15 * Math.ceil(idx / 2) : 1.15 * Math.ceil(idx / 2);
              const newId = `char_${Date.now().toString(36)}_${idx}`;
              addedEntries.push({
                id: newId,
                character: bp,
                stagePosition: [Number(offsetX.toFixed(2)), 0, -0.3 * idx],
                stageRotationY: offsetX < 0 ? 0.16 : -0.16,
                visible: true,
                keyframes: MOTION_PRESETS.idle.keyframes.map((k, i) => ({
                  ...k,
                  id: `kf_${newId}_${i}`,
                })),
              });
            }
          }
          continue;
        }

        const loadedList = await loadUploadedCharactersFromFile(
          file,
          splitMulti,
          displayedCharacter.rigProfile
        );
        for (let j = 0; j < loadedList.length; j += 1) {
          const item = loadedList[j];
          if (primaryAvailable) {
            primaryAvailable = false;
            newBuiltMap.primary = item.built;
            nextProjState = {
              ...nextProjState,
              character: {
                ...nextProjState.character,
                name: item.name,
                sourceType: 'uploaded-model',
              },
              keyframes: MOTION_PRESETS.idle.keyframes.map((k, i) => ({
                ...k,
                id: `kf_primary_${Date.now()}_${i}`,
              })),
              rigData: {
                ...nextProjState.rigData,
                primaryRemoved: false,
                primaryVisible: true,
                primaryStagePosition: [0, 0, 0],
                primaryStageRotationY: 0,
                sculptDeltas: undefined,
                uploadedModelName: file.name,
                riggingNotes: `Loaded "${file.name}" (${item.meshNames.length} meshes, ${item.existingBones.length} native bones). Ready for AI Auto-Rig.`,
              },
            };
            replacedActiveName = item.name;
          } else if (!addAsNew && files.length === 1 && loadedList.length === 1 && addedEntries.length === 0) {
            newBuiltMap[effectiveCastId] = item.built;
            const nextChar: CharacterBlueprint = {
              ...displayedCharacter,
              name: item.name,
              sourceType: 'uploaded-model',
            };
            const patched = patchActiveCastInProject(nextProjState, effectiveCastId, {
              character: nextChar,
            });
            nextProjState = {
              ...patched,
              rigData: {
                ...patched.rigData,
                primaryRemoved: effectiveCastId === 'primary' ? false : patched.rigData.primaryRemoved,
                primaryVisible: effectiveCastId === 'primary' ? true : patched.rigData.primaryVisible,
                uploadedModelName:
                  effectiveCastId === 'primary' ? file.name : patched.rigData.uploadedModelName,
                riggingNotes: `Loaded "${file.name}" (${item.meshNames.length} meshes, ${item.existingBones.length} native bones). Ready for AI Auto-Rig.`,
              },
            };
            replacedActiveName = item.name;
          } else {
            baseExtraCount += 1;
            const idx = baseExtraCount;
            const offsetX = idx % 2 === 1 ? -1.15 * Math.ceil(idx / 2) : 1.15 * Math.ceil(idx / 2);
            const newId = `char_${Date.now().toString(36)}_${idx}`;
            newBuiltMap[newId] = item.built;
            addedEntries.push({
              id: newId,
              character: {
                ...project.character,
                name: item.name,
                sourceType: 'uploaded-model',
              },
              stagePosition: [Number(offsetX.toFixed(2)), 0, -0.3 * idx],
              stageRotationY: 0,
              visible: true,
              keyframes: MOTION_PRESETS.idle.keyframes.map((k, i) => ({
                ...k,
                id: `kf_${newId}_${i}`,
              })),
              uploadedModelName: file.name,
            });
          }
        }
      }

      if (Object.keys(newBuiltMap).length > 0) {
        setUploadedRigsMap((prev) => ({ ...prev, ...newBuiltMap }));
        setShowRigXray(true);
      }

      if (addedEntries.length > 0) {
        const finalProj: AnimationProject = {
          ...nextProjState,
          rigData: {
            ...nextProjState.rigData,
            extraCharacters: [...(nextProjState.rigData.extraCharacters ?? []), ...addedEntries],
          },
        };
        setActiveCastId(newBuiltMap.primary ? 'primary' : addedEntries[addedEntries.length - 1].id);
        setManualPose(null);
        await saveProject(finalProj);
        const totalImported = addedEntries.length + (replacedActiveName ? 1 : 0);
        notify(
          totalImported === 1
            ? `Added 3D character "${addedEntries[0].character.name}" to the stage.`
            : `Imported ${totalImported} 3D characters onto the stage.`
        );
      } else if (replacedActiveName) {
        setActiveCastId(newBuiltMap.primary ? 'primary' : effectiveCastId);
        setManualPose(null);
        await saveProject(nextProjState);
        notify(`Loaded "${replacedActiveName}" into 3D viewport.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to import 3D character file(s).');
    }
  };

  const handleMediaTo3D = async (
    file: File,
    mode: 'character' | 'prop' | 'motion',
    note: string
  ) => {
    try {
      const { extractMediaPartsFromFile } = await import('./engine/buildingBuilder');
      const frames = await extractMediaPartsFromFile(file);
      const data = await aiService.mediaTo3D({
        mediaParts: frames.map((f) => ({ data: f.data, mimeType: f.mimeType })),
        mode,
        prompt: note,
        style: displayedCharacter.style,
        durationFrames: project.durationFrames,
      });

      const resolvedChar = data.blueprint ?? data.character;
      if (mode === 'character' && resolvedChar) {
        await handleAddCharacterToScene({
          ...project.character,
          ...resolvedChar,
          sourceType: 'niji-prompt',
          prompt: note || file.name,
        });
        return;
      }

      const resolvedProp = data.propSpec ?? data.prop;
      if (mode === 'prop') {
        const previewImg = frames[0]?.previewUrl;
        if (!previewImg) throw new Error('Could not capture preview frame.');
        const existingProps = project.rigData.stageProps ?? [];
        const newProp: StageMediaProp = {
          id: `prop_${Date.now().toString(36)}`,
          name: resolvedProp?.name || file.name.replace(/\.[^.]+$/, ''),
          imageDataUrl: previewImg,
          shapeMode: resolvedProp?.shapeMode || 'sculpted-relief',
          width: resolvedProp?.width ?? 1.6,
          height: resolvedProp?.height ?? 1.8,
          depth: resolvedProp?.depth ?? 0.28,
          position: [existingProps.length % 2 === 0 ? -1.8 : 1.8, 0, -1.5],
          rotationY: 0,
          scale: 1,
          visible: true,
        };
        await saveProject({
          ...project,
          rigData: {
            ...project.rigData,
            stageProps: [...existingProps, newProp],
          },
        });
        setSelectedObjectId(newProp.id);
        notify(`Transformed "${file.name}" into 3D stage prop "${newProp.name}".`);
        return;
      }

      if (mode === 'motion' && data.motion) {
        const kfs: KeyframeEntry[] = data.motion.keyframes.map((kf, idx) => {
          const rots: Record<string, BoneRotationEuler> = {};
          for (const b of kf.boneRotations) {
            rots[b.boneId] = [b.rx, b.ry, b.rz];
          }
          return {
            id: `kf_vid_${Date.now()}_${idx}`,
            frame: Math.max(0, Math.min(project.durationFrames, kf.frame)),
            interpolation: data.motion!.interpolation || 'cubic',
            rootOffset: [
              kf.rootOffset?.[0] ?? 0,
              kf.rootOffset?.[1] ?? 0,
              kf.rootOffset?.[2] ?? 0,
            ],
            boneRotations: rots,
          };
        });
        setManualPose(null);
        setCurrentFrame(0);
        await saveProject(patchActiveCastInProject(project, effectiveCastId, { keyframes: kfs }));
        notify(`Extracted "${data.motion.clipName}" motion onto ${displayedCharacter.name}.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Media conversion failed.');
    }
  };

  const handleTransferAnimation = async (
    sourceKind:
      | { type: 'preset'; key: string }
      | { type: 'cast'; castId: string }
      | { type: 'project'; projectId: string },
    options: AnimationTransferOptions,
    resizeActiveCharacterToTarget: boolean
  ) => {
    try {
      let sourceKfs: KeyframeEntry[] = [];
      let inferredSourceProfile = options.sourceProfile;
      let sourceLabel = 'motion';

      if (sourceKind.type === 'preset') {
        const preset = MOTION_PRESETS[sourceKind.key];
        if (!preset) throw new Error('Motion preset not found.');
        sourceKfs = preset.keyframes.map((k, idx) => ({ ...k, id: `src_${idx}` }));
        sourceLabel = preset.label;
      } else if (sourceKind.type === 'cast') {
        const member = castList.find((c) => c.id === sourceKind.castId);
        if (!member) throw new Error('Source cast character not found.');
        sourceKfs =
          member.id === 'primary'
            ? project.keyframes
            : project.rigData.extraCharacters?.find((e) => e.id === member.id)?.keyframes ?? [];
        inferredSourceProfile = profileFromCharacter(member.character, member.character.name);
        sourceLabel = member.character.name;
      } else {
        const loaded = await loadProjectById(sourceKind.projectId, user, isOnline);
        if (!loaded) throw new Error('Could not load source shot.');
        sourceKfs = loaded.keyframes;
        inferredSourceProfile = profileFromCharacter(loaded.character, loaded.character.name);
        sourceLabel = loaded.title;
      }

      if (sourceKfs.length === 0) {
        throw new Error('Source animation has no keyframes to transfer.');
      }

      const finalOptions: AnimationTransferOptions = {
        ...options,
        sourceProfile:
          sourceKind.type === 'preset' ? options.sourceProfile : inferredSourceProfile,
      };

      // Offloaded via Web Worker for responsive 60fps UI
      const transferred = await retargetKeyframesAsync(
        sourceKfs,
        finalOptions,
        project.durationFrames
      );

      const nextChar: CharacterBlueprint = resizeActiveCharacterToTarget
        ? {
            ...displayedCharacter,
            proportions: {
              ...displayedCharacter.proportions,
              heightScale: options.targetProfile.heightScale,
              limbLength: options.targetProfile.limbLength,
              torsoWidth: options.targetProfile.torsoWidth,
              shoulderWidth: options.targetProfile.shoulderWidth,
            },
          }
        : displayedCharacter;

      const updated = patchActiveCastInProject(project, effectiveCastId, {
        character: nextChar,
        keyframes: transferred,
      });

      setManualPose(null);
      setCurrentFrame(0);
      const { project: saved } = await createVersionCheckpoint(
        updated,
        user,
        isOnline,
        `Transferred "${sourceLabel}" (${options.targetProfile.heightScale.toFixed(2)}x)`,
        'manual'
      );
      setProject(saved);
      clearRecoveryDraft();
      void fetchProjectVersions(saved.id, user, isOnline).then(setVersions);
      notify(
        `Transferred "${sourceLabel}" to ${nextChar.name} (${options.targetProfile.heightScale.toFixed(2)}x).`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Animation transfer failed.');
    }
  };

  const handleBuildSkeletonFor3D = (profile: RigProfile) => {
    setShowRigXray(true);
    setSculptTool((s) => (s.enabled ? { ...s, enabled: false } : s));

    const existingUploaded = uploadedRigsMap[effectiveCastId];
    if (existingUploaded) {
      const rebuilt = rebuildUploadedRigSkeleton(existingUploaded, profile);
      if (rebuilt) {
        setUploadedRigsMap((prev) => ({ ...prev, [effectiveCastId]: rebuilt.built }));
        const patched = patchActiveCastInProject(project, effectiveCastId, {
          character: { ...displayedCharacter, rigProfile: profile },
        });
        void saveProject({
          ...patched,
          rigData: {
            ...patched.rigData,
            rigProfile: profile,
            riggingNotes: `Fitted 17-bone "${profile}" skeleton & bound ${rebuilt.meshNames.length} skinned mesh(es) on ${displayedCharacter.name}.`,
          },
        });
        notify(`Fitted ${profile} 3D skeleton & skin weights onto "${displayedCharacter.name}".`);
        return;
      }
    }

    const patched = patchActiveCastInProject(project, effectiveCastId, {
      character: { ...displayedCharacter, rigProfile: profile },
    });
    void saveProject({
      ...patched,
      rigData: {
        ...patched.rigData,
        rigProfile: profile,
        riggingNotes: `Active 17-bone 3D skeleton set to "${profile}" on ${displayedCharacter.name}.`,
      },
    });
    notify(`Updated 3D skeleton to ${profile} on "${displayedCharacter.name}".`);
  };

  const handleRunAutoRig = async () => {
    try {
      const rigResult = await aiService.runAutoRig({
        modelName: displayedCharacter.name,
        sourceType: displayedCharacter.sourceType,
        meshNames: [displayedCharacter.name, displayedCharacter.headgear, displayedCharacter.backAccessory],
        existingBones: project.rigData.boneIds,
      });

      const existingUploaded = uploadedRigsMap[effectiveCastId];
      if (existingUploaded) {
        const rebuilt = rebuildUploadedRigSkeleton(existingUploaded, rigResult.rigProfile);
        if (rebuilt) {
          setUploadedRigsMap((prev) => ({ ...prev, [effectiveCastId]: rebuilt.built }));
        }
      }
      setShowRigXray(true);

      const patched = patchActiveCastInProject(project, effectiveCastId, {
        character: { ...displayedCharacter, rigProfile: rigResult.rigProfile },
      });
      const nextProj: AnimationProject = {
        ...patched,
        rigData: {
          ...patched.rigData,
          rigProfile: rigResult.rigProfile,
          riggingNotes: rigResult.riggingNotes,
          ikChains: rigResult.ikChains,
          boneConstraints: rigResult.boneConstraints,
        },
      };
      const { project: saved } = await createVersionCheckpoint(
        nextProj,
        user,
        isOnline,
        `AI Auto-Rig (${rigResult.rigProfile})`,
        'ai-rig'
      );
      setProject(saved);
      clearRecoveryDraft();
      void fetchProjectVersions(saved.id, user, isOnline).then(setVersions);
      notify(`AI Auto-Rig skeleton (${rigResult.rigProfile}) applied & snapshot saved.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Auto-rig error.');
    }
  };

  const handleRunCloudRender = async () => {
    const dataUrl = viewportRef.current?.captureFrameDataUrl();
    if (!dataUrl) {
      notify('Viewport is not ready for cloud capture.');
      return;
    }
    setIsRenderingCloud(true);
    try {
      const report = await aiService.evaluateRenderFeedback({
        imageDataUrl: dataUrl,
        projectTitle: project.title,
        frame: currentFrame,
        preset: `${lightingPreset} (${aspectRatio})`,
        keyframeCount: displayedKeyframes.length,
      });

      const savedReport = await saveCloudRenderReport(project.id, user, {
        frame: currentFrame,
        preset: `${lightingPreset} · ${aspectRatio}`,
        critiqueSummary: report.critiqueSummary,
        scores: report.scores,
        suggestions: report.suggestions,
        previewDataUrl: dataUrl,
      });
      setRenderReports((prev) => [savedReport, ...prev]);
      notify('Cloud quick-render critique complete.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cloud render failed.');
    } finally {
      setIsRenderingCloud(false);
    }
  };

  const handleExportGLB = async (scaleMultiplier = 1, label?: string) => {
    try {
      if (!viewportRef.current) return;
      const blob = await viewportRef.current.exportGLB(
        project.title,
        displayedKeyframes,
        project.fps,
        scaleMultiplier
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const suffix = label ? `_${label}` : '';
      a.download = `${displayedCharacter.name.replace(/[^a-zA-Z0-9_-]/g, '_')}${suffix}.glb`;
      a.click();
      URL.revokeObjectURL(url);
      notify(`Exported animated .GLB${label ? ` (${label})` : ''} with baked keyframes.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'GLB export failed.');
    }
  };

  const handleExportFramePng = () => {
    const dataUrl = viewportRef.current?.captureFrameDataUrl('image/png');
    if (!dataUrl) {
      notify('Viewport is not ready for image export.');
      return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    const ratioTag = aspectRatio === 'free' ? 'free' : aspectRatio.replace(':', 'x');
    a.download = `${project.title.replace(/[^a-zA-Z0-9_-]/g, '_')}_f${currentFrame}_${ratioTag}.png`;
    a.click();
    notify(`Saved PNG snapshot (${aspectRatio}).`);
  };

  const finishVideoExport = useCallback(async () => {
    const rec = videoRecorderRef.current;
    if (!rec) return;
    videoRecorderRef.current = null;
    setIsPlaying(false);
    setLoopPlayback(rec.prevLoop);
    setShowRigXray(rec.prevShowRig);
    setIsRecordingVideo(false);
    const blob = await rec.stop();
    if (blob.size > 0) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const ratioTag = aspectRatio === 'free' ? 'free' : aspectRatio.replace(':', 'x');
      a.download = `${project.title.replace(/[^a-zA-Z0-9_-]/g, '_')}_${ratioTag}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      notify(`Exported ${aspectRatio} animated video (.webm).`);
    }
  }, [aspectRatio, notify, project.title]);

  useEffect(() => {
    if (isRecordingVideo && !isPlaying && videoRecorderRef.current) {
      void finishVideoExport();
    }
  }, [isRecordingVideo, isPlaying, finishVideoExport]);

  const handleToggleVideoExport = () => {
    if (isRecordingVideo) {
      void finishVideoExport();
      return;
    }
    if (!viewportRef.current) return;
    const prevShowRig = showRigXray;
    const prevLoop = loopPlayback;
    setShowRigXray(false);
    setLoopPlayback(false);
    setCurrentFrame(0);
    setManualPose(null);

    const recorder = viewportRef.current.startVideoRecording();
    if (!recorder) {
      setShowRigXray(prevShowRig);
      setLoopPlayback(prevLoop);
      notify('Video recording is not supported in this browser.');
      return;
    }
    videoRecorderRef.current = { ...recorder, prevShowRig, prevLoop };
    setIsRecordingVideo(true);
    setIsPlaying(true);
    notify(`Recording ${aspectRatio} shot from frame 0 to ${project.durationFrames}...`);
  };

  const handleAddShape = useCallback(
    (kind: AxumiShapeKind, parentBoneId?: string | null) => {
      const existing = projectRef.current.rigData.stageShapes ?? [];
      const newShape = createDefaultStageShape(kind, existing.length, parentBoneId);
      setSelectedPartId(null);
      setSelectedObjectId(newShape.id);
      setSculptTool((s) => (s.enabled ? { ...s, enabled: false } : s));
      setGizmoMode('translate');
      setShowAddShapeMenu(false);
      void saveProject({
        ...projectRef.current,
        rigData: {
          ...projectRef.current.rigData,
          stageShapes: [...existing, newShape],
        },
      });
      notify(
        parentBoneId
          ? `Attached "${newShape.name}" to ${BONE_LABELS[parentBoneId] || parentBoneId}.`
          : `Added 3D "${newShape.name}" to stage.`
      );
    },
    [notify, saveProject]
  );

  const handleUpdateShapes = useCallback(
    (nextShapes: StageShapeObject[]) => {
      void saveProject({
        ...projectRef.current,
        rigData: {
          ...projectRef.current.rigData,
          stageShapes: nextShapes,
        },
      });
    },
    [saveProject]
  );

  const handleDuplicateShape = useCallback(
    (id: string) => {
      const existing = projectRef.current.rigData.stageShapes ?? [];
      const src = existing.find((s) => s.id === id);
      if (!src) return;
      const copy: StageShapeObject = {
        ...src,
        id: `shape_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        name: `${src.name} Copy`,
        position: [src.position[0] + 0.45, src.position[1], src.position[2]],
        modifiers: { ...src.modifiers },
      };
      setSelectedObjectId(copy.id);
      void saveProject({
        ...projectRef.current,
        rigData: {
          ...projectRef.current.rigData,
          stageShapes: [...existing, copy],
        },
      });
      notify(`Duplicated "${src.name}".`);
    },
    [notify, saveProject]
  );

  const handleDeleteShape = useCallback(
    (id: string) => {
      const existing = projectRef.current.rigData.stageShapes ?? [];
      const target = existing.find((s) => s.id === id);
      if (!target) return;
      const nextShapes = existing.filter((s) => s.id !== id);
      if (selectedObjectId === id) {
        setSelectedObjectId(nextShapes[0]?.id ?? null);
      }
      const nextKeyframes = projectRef.current.keyframes.map((kf) => {
        if (!kf.objectTransforms || !(id in kf.objectTransforms)) return kf;
        const { [id]: _removed, ...rest } = kf.objectTransforms;
        return { ...kf, objectTransforms: rest };
      });
      void saveProject({
        ...projectRef.current,
        keyframes: nextKeyframes,
        rigData: {
          ...projectRef.current.rigData,
          stageShapes: nextShapes,
        },
      });
      notify(`Deleted "${target.name}".`);
    },
    [notify, saveProject, selectedObjectId]
  );

  const handleRecordShapeKeyframe = useCallback(
    (shapeIdOverride?: string) => {
      const targetId = shapeIdOverride || selectedObjectId;
      if (!targetId) return;
      const shapes = projectRef.current.rigData.stageShapes ?? [];
      const shape = shapes.find((s) => s.id === targetId);
      if (!shape) return;
      const frameRounded = Math.round(currentFrame);
      const nextKfs = [...projectRef.current.keyframes];
      const existingIdx = nextKfs.findIndex((k) => Math.round(k.frame) === frameRounded);
      const objPatch = {
        position: [...shape.position] as [number, number, number],
        rotation: [...shape.rotation] as [number, number, number],
        scale: [...shape.scale] as [number, number, number],
        morphFactor: shape.modifiers.morphToSphere,
        glowIntensity: shape.emissiveIntensity,
      };
      if (existingIdx >= 0) {
        nextKfs[existingIdx] = {
          ...nextKfs[existingIdx],
          objectTransforms: {
            ...(nextKfs[existingIdx].objectTransforms ?? {}),
            [targetId]: objPatch,
          },
        };
      } else {
        const evalPose = evaluateKeyframesAtFrame(
          nextKfs,
          frameRounded,
          projectRef.current.rigData.boneIds
        );
        nextKfs.push({
          id: `kf_shape_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          frame: frameRounded,
          interpolation: 'cubic',
          rootOffset: evalPose.rootOffset,
          boneRotations: evalPose.boneRotations,
          objectTransforms: { [targetId]: objPatch },
        });
        nextKfs.sort((a, b) => a.frame - b.frame);
      }
      void saveProject({
        ...projectRef.current,
        keyframes: nextKfs,
      });
      notify(`Keyframed "${shape.name}" at f${frameRounded}.`);
    },
    [currentFrame, notify, saveProject, selectedObjectId]
  );

  const handleApplyShapeMotionPreset = useCallback(
    (preset: ShapeAnimationPresetKey, shapeIdOverride?: string) => {
      const targetId = shapeIdOverride || selectedObjectId;
      if (!targetId) return;
      const shapes = projectRef.current.rigData.stageShapes ?? [];
      const shape = shapes.find((s) => s.id === targetId);
      if (!shape) return;

      import('./engine/interpolation').then(({ buildShapeMotionKeyframes }) => {
        const presetEntries = buildShapeMotionKeyframes(
          shape,
          preset,
          projectRef.current.durationFrames
        );
        const mergedKfs = [...projectRef.current.keyframes];
        for (const pe of presetEntries) {
          const idx = mergedKfs.findIndex((k) => Math.round(k.frame) === Math.round(pe.frame));
          if (idx >= 0) {
            mergedKfs[idx] = {
              ...mergedKfs[idx],
              objectTransforms: {
                ...(mergedKfs[idx].objectTransforms ?? {}),
                [shape.id]: pe.transform,
              },
            };
          } else {
            const evalPose = evaluateKeyframesAtFrame(
              mergedKfs,
              pe.frame,
              projectRef.current.rigData.boneIds
            );
            mergedKfs.push({
              id: `kf_shp_${Date.now()}_${pe.frame}`,
              frame: pe.frame,
              interpolation: pe.interpolation,
              rootOffset: evalPose.rootOffset,
              boneRotations: evalPose.boneRotations,
              objectTransforms: { [shape.id]: pe.transform },
            });
          }
        }
        mergedKfs.sort((a, b) => a.frame - b.frame);
        setCurrentFrame(0);
        void saveProject({
          ...projectRef.current,
          keyframes: mergedKfs,
        });
        notify(`Applied "${preset}" animation to "${shape.name}".`);
      });
    },
    [notify, saveProject, selectedObjectId]
  );

  const handleRecordCameraKeyframe = useCallback(() => {
    const camState = viewportRef.current?.getCameraState();
    if (!camState) {
      notify('Camera viewport is not ready yet.');
      return;
    }
    const frameRounded = Math.round(currentFrame);
    const existing = [...(projectRef.current.rigData.cameraKeyframes ?? [])];
    const idx = existing.findIndex((c) => Math.round(c.frame) === frameRounded);
    const entry: CameraKeyframeEntry = {
      id: idx >= 0 ? existing[idx].id : `cam_${Date.now().toString(36)}`,
      frame: frameRounded,
      position: camState.position,
      target: camState.target,
      fov: camState.fov,
      interpolation: 'easeInOut',
    };
    if (idx >= 0) {
      existing[idx] = entry;
    } else {
      existing.push(entry);
      existing.sort((a, b) => a.frame - b.frame);
    }
    setAnimateCamera(true);
    void saveProject({
      ...projectRef.current,
      rigData: {
        ...projectRef.current.rigData,
        cameraKeyframes: existing,
      },
    });
    notify(`Camera keyframed at f${frameRounded}.`);
  }, [currentFrame, notify, saveProject]);

  const handleDeleteCameraKeyframe = useCallback(
    (id: string) => {
      const existing = projectRef.current.rigData.cameraKeyframes ?? [];
      void saveProject({
        ...projectRef.current,
        rigData: {
          ...projectRef.current.rigData,
          cameraKeyframes: existing.filter((c) => c.id !== id),
        },
      });
      notify('Removed camera keyframe.');
    },
    [notify, saveProject]
  );

  const toggleCameraProjection = useCallback(() => {
    setCameraProjection((prev) => (prev === 'perspective' ? 'orthographic' : 'perspective'));
    notify(`Camera projection: ${cameraProjection === 'perspective' ? 'Orthographic' : 'Perspective'}`);
  }, [cameraProjection, notify]);

  // Keyboard Shortcuts Hook
  useStudioShortcuts({
    onTogglePlay: () => setIsPlaying((p) => !p),
    onChangeGizmo: (m) => {
      setSculptTool((s) => (s.enabled ? { ...s, enabled: false } : s));
      if (m === 'rotate' || m === 'scale') setSelectedPartId(null);
      setGizmoMode(m);
    },
    onInsertKeyframe: () => {
      if (
        selectedObjectId &&
        (projectRef.current.rigData.stageShapes ?? []).some((s) => s.id === selectedObjectId)
      ) {
        handleRecordShapeKeyframe(selectedObjectId);
      } else {
        upsertKeyframeFromPose(currentEvaluated, currentFrame);
        setManualPose(null);
        notify(`Keyframe set at f${currentFrame}.`);
      }
    },
    onToggleOnionSkin: () => setShowOnionSkin((v) => !v),
    onFocusSelected: () => viewportRef.current?.focusSelected(),
    onDeleteSelectedObject: () => {
      if (
        selectedObjectId &&
        (projectRef.current.rigData.stageShapes ?? []).some((s) => s.id === selectedObjectId)
      ) {
        handleDeleteShape(selectedObjectId);
      }
    },
    onToggleProjection: toggleCameraProjection,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onSaveProject: () => {
      void (async () => {
        const { project: saved } = await createVersionCheckpoint(
          project,
          user,
          isOnline,
          `Snapshot v${project.currentVersion + 1}`,
          'manual'
        );
        setProject(saved);
        clearRecoveryDraft();
        collab.sendSyncNotice('version:created', `${saved.lastEditedBy} saved v${saved.currentVersion}`);
        void fetchProjectVersions(saved.id, user, isOnline).then(setVersions);
        notify(`Saved & snapshotted v${saved.currentVersion}.`);
      })();
    },
  });

  const cycleAspectRatio = () => {
    const order: AspectRatioPreset[] = ['free', '16:9', '9:16', '1:1', '4:5', '21:9'];
    const next = order[(order.indexOf(aspectRatio) + 1) % order.length];
    void saveProject({
      ...project,
      rigData: { ...project.rigData, aspectRatio: next },
    });
  };

  const handleUpdateLightingConfig = (next: StageLightingConfig) => {
    setLightingPreset(next.preset);
    void saveProject({
      ...project,
      rigData: { ...project.rigData, lighting: next },
    });
  };

  const handleUpdateStageBackdrop = (backdrop: StageBackdropConfig) => {
    void saveProject({
      ...projectRef.current,
      rigData: { ...projectRef.current.rigData, stageBackdrop: backdrop },
    });
  };

  const handleAddAudioClip = (clip: AudioClipEntry) => {
    const positionedClip: AudioClipEntry = {
      ...clip,
      startFrame: currentFrame,
    };
    const nextClips = [...(projectRef.current.rigData.audioClips || []), positionedClip];
    void saveProject({
      ...projectRef.current,
      rigData: { ...projectRef.current.rigData, audioClips: nextClips },
    });
  };

  const handleUpdateCharacter = useCallback(
    (nextChar: CharacterBlueprint) => {
      const prevProj = projectRef.current;
      const existingUploaded = uploadedRigsMap[effectiveCastId];
      if (existingUploaded) {
        if (nextChar.sourceType !== 'uploaded-model') {
          setUploadedRigsMap((prev) => {
            const next = { ...prev };
            delete next[effectiveCastId];
            return next;
          });
        } else if (nextChar.rigProfile !== displayedCharacter.rigProfile) {
          const rebuilt = rebuildUploadedRigSkeleton(existingUploaded, nextChar.rigProfile);
          if (rebuilt) {
            setUploadedRigsMap((prev) => ({ ...prev, [effectiveCastId]: rebuilt.built }));
          }
        }
      }
      let updated = patchActiveCastInProject(prevProj, effectiveCastId, { character: nextChar });
      if (effectiveCastId === 'primary' && updated.rigData.primaryRemoved) {
        updated = {
          ...updated,
          rigData: { ...updated.rigData, primaryRemoved: false, primaryVisible: true },
        };
      }
      void saveProject(updated);
    },
    [displayedCharacter.rigProfile, effectiveCastId, patchActiveCastInProject, saveProject, uploadedRigsMap]
  );

  const handleOwnerChatAction = useCallback(
    async (action: 'chat' | 'character' | 'motion', promptOverride?: string) => {
      const promptText = (promptOverride ?? ownerChatInput).trim();
      if (!isOwner || !user || !promptText || ownerChatBusy) return;
      const nextHistory = [...ownerChatMessages, { role: 'user' as const, content: promptText }];
      setOwnerChatMessages(nextHistory);
      if (!promptOverride) setOwnerChatInput('');
      setOwnerChatBusy(true);
      try {
        const token = await user.getIdToken();
        const sceneContext = `Project: "${projectRef.current.title}" | Active Subject: "${displayedCharacter.name}" (${displayedCharacter.rigProfile}) | Cast: ${castList.length} | Keyframes: ${displayedKeyframes.length} | Shapes: ${stageShapes.length}`;
        const data = await aiService.runOwnerChatGpt(token, {
          messages: nextHistory,
          model: ownerChatModel,
          action,
          sceneContext,
          durationFrames: projectRef.current.durationFrames,
          boneIds: projectRef.current.rigData.boneIds,
        });

        if (data.action === 'character' && data.blueprint) {
          const bp: CharacterBlueprint = {
            ...projectRef.current.character,
            ...data.blueprint,
            palette: {
              ...projectRef.current.character.palette,
              ...(data.blueprint.palette ?? {}),
            },
            proportions: {
              ...projectRef.current.character.proportions,
              ...(data.blueprint.proportions ?? {}),
            },
            sourceType: 'niji-prompt',
            prompt: promptText,
          };
          await handleAddCharacterToScene(bp);
        } else if (data.action === 'motion' && Array.isArray(data.motion?.keyframes)) {
          const kfs: KeyframeEntry[] = data.motion.keyframes.map((kf, idx) => {
            const rots: Record<string, BoneRotationEuler> = {};
            for (const b of kf.boneRotations ?? []) {
              rots[b.boneId] = [b.rx, b.ry, b.rz];
            }
            return {
              id: `kf_gpt_${Date.now()}_${idx}`,
              frame: Math.max(0, Math.min(projectRef.current.durationFrames, kf.frame)),
              interpolation: data.motion?.interpolation || 'cubic',
              rootOffset: [
                kf.rootOffset?.[0] ?? 0,
                kf.rootOffset?.[1] ?? 0,
                kf.rootOffset?.[2] ?? 0,
              ],
              boneRotations: rots,
            };
          });
          setManualPose(null);
          setCurrentFrame(0);
          await saveProject(
            patchActiveCastInProject(projectRef.current, effectiveCastId, { keyframes: kfs })
          );
        }

        setOwnerChatMessages((prev) => [
          ...prev,
          { role: 'assistant', content: data.reply || 'Done.' },
        ]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'ChatGPT error.';
        setOwnerChatMessages((prev) => [...prev, { role: 'assistant', content: `Error: ${msg}` }]);
        notify(msg);
      } finally {
        setOwnerChatBusy(false);
      }
    },
    [
      castList.length,
      displayedCharacter.name,
      displayedCharacter.rigProfile,
      displayedKeyframes.length,
      effectiveCastId,
      handleAddCharacterToScene,
      isOwner,
      notify,
      ownerChatBusy,
      ownerChatInput,
      ownerChatMessages,
      ownerChatModel,
      patchActiveCastInProject,
      saveProject,
      stageShapes.length,
      user,
    ]
  );

  // Shared StudioPanelsProps object for Desktop and Mobile Drawers
  const sharedStudioPanelsProps: StudioPanelsProps = {
    activeTab,
    onSelectTab: setActiveTab,
    onHideInspector: () => setShowInspector(false),
    onCloseMobileDrawer: () => setMobilePanelOpen(false),
    project,
    user,
    isOnline,
    castList,
    activeCastId: effectiveCastId,
    activeCharacter: displayedCharacter,
    sculptTool,
    hasSculptDeltas: Boolean(displayedSculptDeltas && Object.keys(displayedSculptDeltas).length > 0),
    selectedBoneId,
    selectedPartId,
    selectedObjectId,
    currentPoseRotations: currentEvaluated.boneRotations,
    lightingPreset,
    lightingConfig,
    aspectRatio,
    stageProps,
    stageShapes,
    gizmoMode,
    transformSpace,
    snapToGrid,
    viewportShading,
    cameraKeyframes,
    animateCamera,
    collabMembers: collab.members,
    collabConnected: collab.connected,
    followPresenter,
    pinCommentMode,
    comments,
    versions,
    previewingVersionId: previewVersion?.id ?? null,
    renderReports,
    cloudProjects,
    offlineProjects,
    onSignIn: () => void signInWithPopup(auth, googleProvider),
    onSignOut: () => void signOut(auth),
    onSelectCastMember: (id) => {
      setActiveCastId(id);
      setManualPose(null);
    },
    onAddCharacterToScene: (bp) => void handleAddCharacterToScene(bp),
    onOpenAddCharacterModal: () => setShowAddCharacterModal(true),
    onOpenMonetizationModal: () => setShowMonetizationModal(true),
    onRemoveCharacterFromScene: (id) => void handleRemoveCharacterFromScene(id),
    onUpdateCastTransform: handleUpdateCastTransform,
    onUpdateCharacter: handleUpdateCharacter,
    onUpdateCustomClothAssets: setCustomClothAssets,
    onUpload3DModel: handleUpload3DModel,
    onUpload3DCharacterFiles: handleUpload3DCharacterFiles,
    onMediaTo3D: handleMediaTo3D,
    onUpdateSculptTool: setSculptTool,
    onResetSculpt: () => {
      viewportRef.current?.resetSculpt();
      notify(`Reset sculpted geometry on ${displayedCharacter.name}.`);
    },
    onTransferAnimation: handleTransferAnimation,
    onExportScaledGLB: handleExportGLB,
    onRunAutoRig: handleRunAutoRig,
    showRigXray,
    onToggleRigXray: () => setShowRigXray((v) => !v),
    onBuildSkeletonFor3D: handleBuildSkeletonFor3D,
    onSelectBone: (bId) => {
      setSelectedObjectId(null);
      setSelectedPartId(null);
      setSelectedBoneId(bId);
    },
    onSelectPart: (pId) => {
      setSelectedObjectId(null);
      setSelectedPartId(pId);
    },
    onSelectObject: (oId) => {
      setSelectedObjectId(oId);
      if (oId) setSelectedPartId(null);
    },
    onSetBoneEuler: (boneId, rot) => handleBonePoseEdit(boneId, rot),
    onMirrorPose: () => {
      const mirrored: Record<string, BoneRotationEuler> = { ...currentEvaluated.boneRotations };
      const pairs = [
        ['upperArmL', 'upperArmR'],
        ['forearmL', 'forearmR'],
        ['handL', 'handR'],
        ['thighL', 'thighR'],
        ['shinL', 'shinR'],
        ['footL', 'footR'],
      ];
      for (const [l, r] of pairs) {
        const lv = mirrored[l] || [0, 0, 0];
        const rv = mirrored[r] || [0, 0, 0];
        mirrored[l] = [rv[0], -rv[1], -rv[2]];
        mirrored[r] = [lv[0], -lv[1], -lv[2]];
      }
      const nextPose = { rootOffset: currentEvaluated.rootOffset, boneRotations: mirrored };
      setManualPose(nextPose);
      if (autoKey) upsertKeyframeFromPose(nextPose, currentFrame);
      notify('Mirrored left and right limbs.');
    },
    onResetPose: () => {
      const zeroed: Record<string, BoneRotationEuler> = {};
      for (const id of project.rigData.boneIds) zeroed[id] = [0, 0, 0];
      const nextPose = { rootOffset: [0, 0, 0] as [number, number, number], boneRotations: zeroed };
      setManualPose(nextPose);
      if (autoKey) upsertKeyframeFromPose(nextPose, currentFrame);
    },
    onAddBuilding: (bp: BuildingBlueprint) => {
      const idx = project.rigData.stageBuildings.length;
      const newInst: StageBuildingInstance = {
        id: `b_${Date.now()}`,
        blueprint: bp,
        position: [idx % 2 === 0 ? -3.5 : 3.5, 0, -4.5 - idx * 1.2],
        rotationY: idx % 2 === 0 ? 0.25 : -0.25,
        scale: 1,
        visible: true,
      };
      void saveProject({
        ...project,
        rigData: {
          ...project.rigData,
          stageBuildings: [...project.rigData.stageBuildings, newInst],
        },
      });
    },
    onUpdateBuildings: (list) =>
      void saveProject({
        ...project,
        rigData: { ...project.rigData, stageBuildings: list },
      }),
    onUpdateStageProps: (list) =>
      void saveProject({
        ...project,
        rigData: { ...project.rigData, stageProps: list },
      }),
    onAddShape: handleAddShape,
    onUpdateShapes: handleUpdateShapes,
    onDuplicateShape: handleDuplicateShape,
    onDeleteShape: handleDeleteShape,
    onRecordShapeKeyframe: handleRecordShapeKeyframe,
    onApplyShapeMotionPreset: handleApplyShapeMotionPreset,
    onChangeGizmoMode: (m) => {
      setSculptTool((s) => (s.enabled ? { ...s, enabled: false } : s));
      setGizmoMode(m);
    },
    onToggleTransformSpace: () =>
      setTransformSpace((sp) => (sp === 'local' ? 'world' : 'local')),
    onToggleSnapToGrid: () => setSnapToGrid((v) => !v),
    onChangeViewportShading: setViewportShading,
    onRecordCameraKeyframe: handleRecordCameraKeyframe,
    onToggleAnimateCamera: () => setAnimateCamera((v) => !v),
    onDeleteCameraKeyframe: handleDeleteCameraKeyframe,
    onChangeLighting: (preset) =>
      handleUpdateLightingConfig({ ...lightingConfig, preset }),
    onUpdateLightingConfig: handleUpdateLightingConfig,
    onChangeAspectRatio: (ratio) =>
      void saveProject({
        ...project,
        rigData: { ...project.rigData, aspectRatio: ratio },
      }),
    onRunCloudRender: handleRunCloudRender,
    isRenderingCloud,
    onExportFramePng: handleExportFramePng,
    onToggleVideoExport: handleToggleVideoExport,
    isRecordingVideo,
    onCreateCheckpoint: async (msg) => {
      const { project: saved } = await createVersionCheckpoint(
        project,
        user,
        isOnline,
        msg,
        'manual'
      );
      setProject(saved);
      clearRecoveryDraft();
      collab.sendSyncNotice('version:created', `${saved.lastEditedBy} created v${saved.currentVersion}`);
      void fetchProjectVersions(saved.id, user, isOnline).then(setVersions);
      notify(`Snapshot v${saved.currentVersion} saved.`);
    },
    onPreviewVersion: setPreviewVersion,
    onRevertVersion: async (ver) => {
      setPreviewVersion(null);
      const { project: restored } = await revertProjectToVersion(project, ver, user, isOnline);
      setProject(restored);
      setManualPose(null);
      setCurrentFrame(0);
      collab.sendSyncNotice('version:reverted', `Reverted project to v${ver.versionNumber}`);
      void fetchProjectVersions(restored.id, user, isOnline).then(setVersions);
      notify(`Reverted to v${ver.versionNumber} and saved checkpoint v${restored.currentVersion}.`);
    },
    onToggleSharing: async (isShared, shareRole) => {
      await saveProject({ ...project, isShared, shareRole });
      notify(isShared ? `Sharing enabled (${shareRole}).` : 'Project set to private.');
    },
    onToggleFollowPresenter: () => setFollowPresenter((f) => !f),
    onTogglePinCommentMode: () => setPinCommentMode((p) => !p),
    onJumpToFrame: handleScrubFrame,
    onToggleCommentResolved: (id, res) => void toggleCommentResolved(project.id, id, res),
    onSwitchProject: async (projId) => {
      setPreviewVersion(null);
      setManualPose(null);
      setActiveCastId('primary');
      const loaded = await loadProjectById(projId, user, isOnline);
      if (loaded) {
        setProject(loaded);
        notify(`Switched to "${loaded.title}".`);
      }
    },
    onCreateNewProject: () => {
      setPreviewVersion(null);
      setManualPose(null);
      setActiveCastId('primary');
      setUploadedRigsMap({});
      const fresh = createDefaultProject();
      void saveProject(fresh);
      notify('Created new animation project.');
    },
    onNotify: notify,
    onUpdateStageBackdrop: handleUpdateStageBackdrop,
    onRemoveMockCharacter: handleRemoveMockCharacter,
    onAddAudioClip: handleAddAudioClip,
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-[#131417] text-slate-100 overflow-hidden select-none">
      {/* Project Recovery Banner */}
      {recoveryDraft && (
        <div className="h-9 shrink-0 bg-amber-500/15 border-b border-amber-400/40 px-3 flex items-center justify-between text-xs text-amber-200 z-40">
          <span className="truncate">
            Unsaved studio draft from{' '}
            {new Date(recoveryDraft.savedAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{' '}
            found in local storage.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setProject(recoveryDraft.project);
                setRecoveryDraft(null);
                notify('Restored unsaved studio draft.');
              }}
              className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-semibold text-[11px]"
            >
              Restore Draft
            </button>
            <button
              type="button"
              onClick={() => {
                clearRecoveryDraft();
                setRecoveryDraft(null);
              }}
              className="text-slate-400 hover:text-white text-[11px]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* 3-Zone Top Studio Bar */}
      {!hideOptions && (
        <header className="h-12 shrink-0 bg-[#181a20] border-b border-white/10 px-3 sm:px-5 flex items-center justify-between gap-4 z-30">
          {/* Zone 1: Brand Wordmark & Official Logo */}
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/axumi-logo.jpg"
              alt="Axumi Forge Studio"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-lg object-cover border border-amber-400/40 shadow-sm shrink-0"
            />
            <span className="text-sm sm:text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              Axumi Forge Studio
            </span>
            <input
              type="text"
              value={project.title}
              onChange={(e) => setProject({ ...project, title: e.target.value })}
              onBlur={() => void saveProject(project)}
              aria-label="Project title"
              className="hidden sm:block bg-transparent border border-transparent hover:border-white/10 focus:border-amber-400/50 rounded px-2 py-0.5 text-xs text-slate-300 focus:text-white focus:outline-none max-w-[180px] truncate"
            />
          </div>

          {/* Zone 2: Camera, Viewport Mode & Projection Controls */}
          <nav className="hidden md:flex items-center gap-3 text-xs font-medium text-slate-300">
            {(['hero', 'front', 'side', 'top'] as CameraPreset[]).map((cp) => (
              <button
                key={cp}
                type="button"
                onClick={() => viewportRef.current?.setCameraPreset(cp)}
                className="hover:text-white capitalize whitespace-nowrap shrink-0"
              >
                {cp === 'hero' ? '3/4 Cam' : `${cp} View`}
              </button>
            ))}
            <button
              type="button"
              onClick={toggleCameraProjection}
              className={`px-2 py-0.5 rounded border text-[11px] font-mono whitespace-nowrap shrink-0 ${
                cameraProjection === 'orthographic'
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                  : 'bg-[#242730] border-white/10 text-slate-300'
              }`}
              title="Toggle Perspective / Orthographic Camera (Shortcut: P or Numpad5)"
            >
              {cameraProjection === 'orthographic' ? 'Ortho (5)' : 'Persp (5)'}
            </button>
            <button
              type="button"
              onClick={() => setShowRigXray((v) => !v)}
              className={`whitespace-nowrap shrink-0 ${showRigXray ? 'text-sky-300' : 'text-slate-400'}`}
            >
              {showRigXray ? 'Skeleton On' : 'Skeleton Off'}
            </button>
          </nav>

          {/* Zone 3: Actions + Clean Workspace Toggles */}
          <div className="flex items-center gap-1.5 shrink-0">
            {!isOnline && (
              <span className="flex items-center gap-1 text-[11px] font-medium text-amber-300 whitespace-nowrap">
                <WifiOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Offline</span>
              </span>
            )}

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#242730] text-xs font-medium text-slate-200 hover:bg-[#2e323f] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-sky-400" />
                <span>Install</span>
              </button>
            )}

            {!isInstalled && !isInstallable && isIOS && (
              <button
                type="button"
                onClick={() => setShowIOSInstallModal(true)}
                className="px-2.5 py-1.5 rounded-lg bg-[#242730] text-xs font-medium text-slate-200 whitespace-nowrap"
              >
                Install iOS
              </button>
            )}

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoCount === 0}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-[#242730] text-slate-200 hover:bg-[#2e323f] disabled:opacity-35"
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoCount === 0}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-[#242730] text-slate-200 hover:bg-[#2e323f] disabled:opacity-35"
                title="Redo (Ctrl+Shift+Z / Ctrl+Y)"
                aria-label="Redo"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {isOwner && (
              <button
                type="button"
                onClick={() => setShowOwnerChatModal(true)}
                className="min-h-[34px] px-2.5 rounded-lg bg-emerald-500/20 border border-emerald-400/60 hover:bg-emerald-500/30 text-emerald-200 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                title="Owner-Only ChatGPT Studio Assistant"
              >
                <Bot className="w-3.5 h-3.5 text-emerald-300" />
                <span className="hidden sm:inline">ChatGPT</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowMonetizationModal(true)}
              className="hidden xl:flex min-h-[34px] px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 hover:bg-emerald-500/25 text-emerald-300 font-semibold text-xs items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              title="Monetization roadmap, Pro tiers & commercial licensing"
            >
              <Coins className="w-3.5 h-3.5 text-emerald-400" />
              <span>Earn &amp; Pro</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const { project: saved } = await createVersionCheckpoint(
                  project,
                  user,
                  isOnline,
                  `Snapshot v${project.currentVersion + 1}`,
                  'manual'
                );
                setProject(saved);
                clearRecoveryDraft();
                collab.sendSyncNotice('version:created', `${saved.lastEditedBy} saved v${saved.currentVersion}`);
                void fetchProjectVersions(saved.id, user, isOnline).then(setVersions);
                notify(`Saved & snapshotted v${saved.currentVersion}.`);
              }}
              className="min-h-[34px] px-3 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs flex items-center gap-1.5 hover:bg-amber-400 whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save v{project.currentVersion}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowOutliner((v) => !v)}
              className={`hidden xl:flex min-h-[34px] px-2.5 rounded-lg border text-xs font-medium items-center gap-1 whitespace-nowrap shrink-0 ${
                showOutliner
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-[#242730] border-white/10 text-slate-300'
              }`}
              title="Toggle Left Scene Outliner"
            >
              <FolderTree className="w-3.5 h-3.5" />
              <span>Outliner</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCanvasToolbar((v) => !v)}
              className={`hidden md:flex min-h-[34px] px-2 rounded-lg border text-xs font-medium items-center gap-1 whitespace-nowrap shrink-0 ${
                showCanvasToolbar
                  ? 'bg-[#242730] border-white/10 text-slate-300 hover:text-white'
                  : 'bg-sky-500/20 border-sky-400/50 text-sky-200'
              }`}
              title="Toggle Viewport Quick Tools Bar"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{showCanvasToolbar ? 'Clean Canvas' : 'Tools On'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowInspector((v) => !v)}
              className="hidden lg:flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg bg-[#242730] border border-white/10 text-slate-200 hover:bg-[#2e323f]"
              title={showInspector ? 'Hide Right Inspector' : 'Show Right Inspector'}
              aria-label="Toggle Inspector"
            >
              {showInspector ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setHideOptions(true)}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#242730] border border-white/10 text-slate-200 hover:bg-[#2e323f] text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
              title="Hide UI for Clean Viewport (Shortcut: H)"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Hide UI</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileOutlinerOpen(true)}
              className="xl:hidden min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-[#242730] text-slate-200"
              aria-label="Open Outliner"
            >
              <FolderTree className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setMobilePanelOpen(true)}
              className="lg:hidden min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-[#242730] text-slate-200"
              aria-label="Open Studio Inspector"
            >
              <PanelRightOpen className="w-4 h-4" />
            </button>
          </div>
        </header>
      )}

      {/* Main Split 3-Panel Creative Workstation */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Left Scene Outliner & Asset Browser (Collapsible on Desktop) */}
        {!hideOptions && showOutliner && (
          <aside className="hidden xl:block w-[240px] shrink-0 h-full">
            <OutlinerPanel
              castList={castList}
              activeCastId={effectiveCastId}
              selectedBoneId={selectedBoneId}
              selectedPartId={selectedPartId}
              selectedObjectId={selectedObjectId}
              stageShapes={stageShapes}
              stageBuildings={displayedRigData.stageBuildings}
              stageProps={stageProps}
              cameraProjection={cameraProjection}
              lightingPreset={lightingPreset}
              onSelectCastMember={(id) => {
                setActiveCastId(id);
                setManualPose(null);
              }}
              onUpdateCastTransform={handleUpdateCastTransform}
              onSelectBone={(bId) => {
                setSelectedObjectId(null);
                setSelectedPartId(null);
                setSelectedBoneId(bId);
              }}
              onSelectPart={(pId) => {
                setSelectedObjectId(null);
                setSelectedPartId(pId);
              }}
              onSelectObject={(oId) => {
                setSelectedObjectId(oId);
                if (oId) setSelectedPartId(null);
              }}
              onUpdateShapes={handleUpdateShapes}
              onDeleteShape={handleDeleteShape}
              onUpdateBuildings={(list) =>
                void saveProject({
                  ...project,
                  rigData: { ...project.rigData, stageBuildings: list },
                })
              }
              onUpdateStageProps={(list) =>
                void saveProject({
                  ...project,
                  rigData: { ...project.rigData, stageProps: list },
                })
              }
              onAddShape={handleAddShape}
              onToggleCameraProjection={toggleCameraProjection}
              onFocusSelected={() => viewportRef.current?.focusSelected()}
              onOpenAddCharacterModal={() => setShowAddCharacterModal(true)}
              onHideOutliner={() => setShowOutliner(false)}
            />
          </aside>
        )}

        {/* Center: 3D Viewport + Floating Toolbar + Bottom Timeline */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
          <div className="flex-1 relative min-h-0">
            <ErrorBoundary inline label="3D Viewport">
              <Viewport3D
                ref={viewportRef}
                cameraProjection={cameraProjection}
                character={displayedCharacter}
                activeStageTransform={activeStageTransform}
                companionCharacters={companionCharacters}
                customClothAssets={customClothAssets}
                uploadedRig={activeUploadedRig}
                stageBuildings={displayedRigData.stageBuildings}
                stageProps={stageProps}
                stageShapes={stageShapes}
                stageBackdrop={effectiveStageBackdrop}
                keyframes={displayedKeyframes}
                stageKeyframes={displayedPrimaryKeyframes}
                cameraKeyframes={cameraKeyframes}
                animateCamera={animateCamera}
                currentFrame={currentFrame}
                isPlaying={isPlaying}
                manualPoseOverride={manualPose}
                selectedBoneId={selectedBoneId}
                selectedPartId={selectedPartId}
                selectedObjectId={selectedObjectId}
                moveArea={moveArea}
                gizmoMode={gizmoMode}
                transformSpace={transformSpace}
                snapToGrid={snapToGrid}
                viewportShading={viewportShading}
                showRigXray={showRigXray}
                showOnionSkin={showOnionSkin}
                lightingPreset={lightingPreset}
                lightingConfig={lightingConfig}
                aspectRatio={aspectRatio}
                sculptTool={sculptTool}
                sculptDeltas={displayedSculptDeltas}
                pinCommentMode={pinCommentMode}
                comments={comments}
                onSelectBone={(bId) => {
                  setSelectedObjectId(null);
                  setSelectedPartId(null);
                  setSelectedBoneId(bId);
                }}
                onSelectPart={(pId) => {
                  setSelectedObjectId(null);
                  setSelectedPartId(pId);
                }}
                onSelectObject={(oId) => {
                  setSelectedObjectId(oId);
                  if (oId) setSelectedPartId(null);
                }}
                onBonePoseEdit={handleBonePoseEdit}
                onMultiBonePoseEdit={handleMultiBonePoseEdit}
                onUpdateObjectTransform={handleUpdateObjectTransform}
                onSculptCommit={(deltas) => {
                  void saveProject(
                    patchActiveCastInProject(project, effectiveCastId, { sculptDeltas: deltas })
                  );
                }}
                onViewportPinClick={(anchor3D) => {
                  setPinCommentMode(false);
                  setPendingCommentAnchor(anchor3D);
                }}
                onSelectComment={(c) => {
                  handleScrubFrame(c.frame);
                  setActiveTab('team');
                  setMobilePanelOpen(true);
                }}
              />
            </ErrorBoundary>

            {/* Empty Stage Callout */}
            {displayedRigData.primaryRemoved && extraCharacters.length === 0 && !hideOptions && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
                <div className="pointer-events-auto max-w-xs w-full rounded-xl bg-[#181a20] border border-amber-400/40 p-4 text-center space-y-2.5 shadow-2xl">
                  <p className="text-xs font-semibold text-white">Stage Cleared — Ready for Your Character</p>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Add your own 3D model (.glb, .fbx, .obj), describe one with AI, or drop in a preset.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowAddCharacterModal(true)}
                      className="flex-1 py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>+ Add Character</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('character');
                        setMobilePanelOpen(true);
                      }}
                      className="lg:hidden py-2 px-3 rounded-lg bg-[#242730] border border-white/10 text-xs font-medium text-slate-200"
                    >
                      Studio Panel
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Minimal Top-Left Viewport Quick Toolbar */}
            {!hideOptions && showCanvasToolbar ? (
              <div className="absolute top-3 left-3 z-10 flex flex-col items-start gap-1.5 max-w-[calc(100%-24px)]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSculptTool((s) => ({ ...s, enabled: false }));
                      setSelectedPartId(null);
                      setGizmoMode('rotate');
                    }}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 border ${
                      !sculptTool.enabled && !selectedPartId && gizmoMode === 'rotate'
                        ? 'bg-[#1b1d22] border-amber-400/60 text-amber-300'
                        : 'bg-[#1b1d22] border-white/10 text-slate-300'
                    }`}
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Rotate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSculptTool((s) => ({ ...s, enabled: false }));
                      setGizmoMode('translate');
                      if (!selectedObjectId && !selectedPartId) {
                        setSelectedBoneId('hips');
                      }
                    }}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 border ${
                      !sculptTool.enabled && (gizmoMode === 'translate' || Boolean(selectedPartId))
                        ? 'bg-[#1b1d22] border-amber-400/60 text-amber-300'
                        : 'bg-[#1b1d22] border-white/10 text-slate-300'
                    }`}
                  >
                    <Move className="w-3.5 h-3.5" />
                    <span>{selectedPartId ? 'Move Whole Part' : selectedObjectId ? 'Move Object' : 'Move Root'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSculptTool((s) => ({ ...s, enabled: false }));
                      setSelectedPartId(null);
                      setGizmoMode('scale');
                    }}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 border ${
                      !sculptTool.enabled && !selectedPartId && gizmoMode === 'scale'
                        ? 'bg-[#1b1d22] border-amber-400/60 text-amber-300'
                        : 'bg-[#1b1d22] border-white/10 text-slate-300'
                    }`}
                    title="Scale Transform (Shortcut: S)"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Scale</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTransformSpace((sp) => (sp === 'local' ? 'world' : 'local'))
                    }
                    className="min-h-[34px] px-2 rounded-lg bg-[#1b1d22] border border-white/10 text-[11px] font-mono text-sky-300 hover:border-sky-400/50 uppercase"
                    title="Toggle Local vs World Transform Space"
                  >
                    {transformSpace}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSnapToGrid((s) => !s)}
                    className={`min-h-[34px] px-2 rounded-lg text-[11px] font-medium border ${
                      snapToGrid
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-[#1b1d22] border-white/10 text-slate-300'
                    }`}
                    title="Snap Move, Rotate, Scale"
                  >
                    Snap
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const order: ViewportShadingMode[] = ['rendered', 'solid', 'clay', 'wireframe'];
                      setViewportShading((cur) => order[(order.indexOf(cur) + 1) % order.length]);
                    }}
                    className={`min-h-[34px] px-2 rounded-lg text-[11px] font-medium border capitalize ${
                      viewportShading !== 'rendered'
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-[#1b1d22] border-white/10 text-slate-300'
                    }`}
                    title="Cycle Shading: Rendered / Solid / Clay / Wireframe"
                  >
                    {viewportShading}
                  </button>
                  <button
                    type="button"
                    onClick={() => viewportRef.current?.focusSelected()}
                    className="min-h-[34px] px-2 rounded-lg bg-[#1b1d22] border border-white/10 text-xs text-slate-200 hover:border-amber-400/50 flex items-center gap-1"
                    title="Focus Selected (F)"
                  >
                    <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleCameraProjection}
                    className="min-h-[34px] px-2 rounded-lg bg-[#1b1d22] border border-cyan-400/40 text-cyan-200 text-xs font-mono"
                    title="Toggle Camera Projection: Perspective / Orthographic (P)"
                  >
                    {cameraProjection === 'orthographic' ? 'Ortho' : 'Persp'}
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowAddShapeMenu((v) => !v)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#1b1d22] hover:bg-[#262a34] border border-fuchsia-400/50 text-fuchsia-200 font-semibold text-xs flex items-center gap-1"
                      title="Add 3D Shape or Body Part (Shift+A)"
                    >
                      <Box className="w-3.5 h-3.5 text-fuchsia-300" />
                      <span>+ Shape</span>
                    </button>
                    {showAddShapeMenu && (
                      <div className="absolute left-0 top-10 z-30 w-64 rounded-xl bg-[#181a20] border border-fuchsia-400/40 p-2.5 shadow-2xl space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-fuchsia-200">
                          <span>Add Mesh / Body Part</span>
                          <button
                            type="button"
                            onClick={() => setShowAddShapeMenu(false)}
                            className="text-slate-400 hover:text-white"
                          >
                            ×
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {AXUMI_SHAPE_CATALOG.filter((c) => !c.kind.startsWith('part-')).map((item) => (
                            <button
                              key={item.kind}
                              type="button"
                              onClick={() => handleAddShape(item.kind, null)}
                              className="px-1.5 py-1.5 rounded bg-[#242730] hover:bg-amber-500/20 border border-white/10 text-[10px] font-medium text-slate-100 truncate"
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                        <div className="text-[10px] font-medium text-emerald-300 pt-1 border-t border-white/10">
                          Ready-Made 3D Body Parts
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {AXUMI_SHAPE_CATALOG.filter((c) => c.kind.startsWith('part-')).map((item) => (
                            <button
                              key={item.kind}
                              type="button"
                              onClick={() => handleAddShape(item.kind, null)}
                              className="px-1.5 py-1.5 rounded bg-[#242730] hover:bg-emerald-500/20 border border-white/10 text-[10px] font-medium text-emerald-200 truncate"
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleRecordCameraKeyframe}
                    className="min-h-[34px] px-2 rounded-lg bg-[#1b1d22] border border-cyan-400/40 text-xs font-medium text-cyan-200 hover:bg-cyan-500/15 flex items-center gap-1"
                    title="Keyframe Current Viewport Camera"
                  >
                    <Video className="w-3.5 h-3.5 text-cyan-300" />
                    <span className="hidden xl:inline">Key Cam</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSculptTool((s) => ({ ...s, enabled: !s.enabled }));
                      setActiveTab('rig');
                    }}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 border ${
                      sculptTool.enabled
                        ? 'bg-[#1b1d22] border-amber-400 text-amber-300'
                        : 'bg-[#1b1d22] border-white/10 text-slate-300'
                    }`}
                  >
                    <Paintbrush className="w-3.5 h-3.5" />
                    <span>Sculpt</span>
                  </button>
                  <button
                    type="button"
                    onClick={cycleAspectRatio}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-mono flex items-center gap-1 border ${
                      aspectRatio !== 'free'
                        ? 'bg-[#1b1d22] border-sky-400/60 text-sky-300'
                        : 'bg-[#1b1d22] border-white/10 text-slate-300'
                    }`}
                    title="Cycle Camera Aspect Ratio"
                  >
                    <span>{aspectRatio === 'free' ? 'Ratio' : aspectRatio}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddCharacterModal(true)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-amber-500/95 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1 shadow-sm"
                    title="Add 3D character or import pack"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>+ Character</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRigXray((v) => !v)}
                    className="md:hidden min-h-[34px] px-2.5 rounded-lg bg-[#1b1d22] border border-white/10 text-xs text-slate-200 flex items-center gap-1"
                  >
                    {showRigXray ? <Eye className="w-3.5 h-3.5 text-sky-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                    <span>Skeleton</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('render');
                      setMobilePanelOpen(true);
                      void handleRunCloudRender();
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#1b1d22] border border-white/10 text-xs font-medium text-slate-200 hover:border-amber-400/50 flex items-center gap-1"
                  >
                    <Camera className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden sm:inline">Quick Render</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('history');
                      setMobilePanelOpen(true);
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#1b1d22] border border-white/10 text-xs font-mono text-slate-300 flex items-center gap-1"
                  >
                    <GitBranch className="w-3.5 h-3.5 text-sky-400" />
                    <span>v{project.currentVersion}</span>
                  </button>
                </div>

                {/* Move Area Selector */}
                <div className="flex flex-wrap items-center gap-1 bg-[#181a20]/95 p-1 rounded-lg border border-white/10">
                  <span className="px-1.5 text-[10px] font-medium text-slate-400">Move Area:</span>
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'head', label: 'Head' },
                      { id: 'upperBody', label: 'Upper Body' },
                      { id: 'hands', label: 'Hands / Arms' },
                      { id: 'lowerBody', label: 'Lower Body' },
                      { id: 'objects', label: 'Objects' },
                    ] as Array<{ id: MoveAreaMode; label: string }>
                  ).map((areaBtn) => (
                    <button
                      key={areaBtn.id}
                      type="button"
                      onClick={() => handleSelectMoveArea(areaBtn.id)}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                        moveArea === areaBtn.id
                          ? 'bg-emerald-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:bg-[#242730] hover:text-white'
                      }`}
                    >
                      {areaBtn.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="min-h-[34px] px-3 rounded-lg bg-[#1b1d22] border border-white/15 text-xs font-medium text-slate-100"
                >
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (hideOptions) setHideOptions(false);
                    else setShowCanvasToolbar(true);
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{hideOptions ? 'Show UI (H)' : 'Show Tools'}</span>
                </button>
              </div>
            )}

            {/* Unboxed Status Metadata */}
            {!hideOptions && (
              <div className="hidden sm:flex absolute bottom-3 left-3 z-10 items-center gap-2 text-[11px] text-slate-400 bg-[#181a20]/90 px-2.5 py-1 rounded border border-white/10">
                <span className="text-slate-200 font-medium">
                  {castList.length === 0 ? 'Empty Stage' : displayedCharacter.name}
                </span>
                <span>·</span>
                <span className={selectedPartId ? 'text-emerald-300' : selectedObjectId ? 'text-amber-300' : ''}>
                  {selectedObjectId
                    ? `Object: ${
                        stageShapes.find((s) => s.id === selectedObjectId)?.name ||
                        displayedRigData.stageBuildings.find((b) => b.id === selectedObjectId)?.blueprint.name ||
                        stageProps.find((p) => p.id === selectedObjectId)?.name ||
                        'Prop'
                      }`
                    : selectedPartId
                      ? PART_LABELS[selectedPartId] || selectedPartId
                      : BONE_LABELS[selectedBoneId] || selectedBoneId}
                </span>
                <span>·</span>
                <span>{cameraProjection === 'orthographic' ? 'Orthographic' : 'Perspective'}</span>
              </div>
            )}

            {/* Viewport Comment Pin Modal */}
            {pendingCommentAnchor && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!pendingCommentBody.trim()) return;
                    if (!user) {
                      notify('Sign in under Sync to post shared review notes.');
                      setPendingCommentAnchor(null);
                      return;
                    }
                    try {
                      if (project.syncStatus === 'local-only' || project.ownerId === 'local_offline') {
                        const syncedProj = await saveProjectToCloudAndOffline(project, user, isOnline);
                        setProject(syncedProj);
                      }
                      await addViewportComment(
                        project.id,
                        user,
                        currentFrame,
                        pendingCommentAnchor,
                        pendingCommentBody.trim()
                      );
                      collab.sendSyncNotice('comment:added', `${user.displayName || 'Teammate'} pinned a note at f${currentFrame}`);
                      setPendingCommentAnchor(null);
                      setPendingCommentBody('');
                      notify(`Pinned 3D note at f${currentFrame}.`);
                    } catch (err) {
                      console.warn('Comment submit notice:', err);
                      notify('Could not pin note while offline or awaiting sync.');
                    }
                  }}
                  className="w-full max-w-sm bg-[#1b1d22] border border-white/15 rounded-xl p-4 space-y-3"
                >
                  <h4 className="text-sm font-semibold text-white">
                    Pin Review Note @ Frame {currentFrame}
                  </h4>
                  <textarea
                    rows={3}
                    autoFocus
                    value={pendingCommentBody}
                    onChange={(e) => setPendingCommentBody(e.target.value)}
                    placeholder="Feedback on pose, silhouette, timing, or lighting..."
                    className="w-full p-2.5 rounded-lg bg-[#131417] border border-white/10 text-xs text-slate-100"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingCommentAnchor(null)}
                      className="px-3 py-1.5 rounded-lg bg-[#242730] text-xs text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs"
                    >
                      Post Pin
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* Bottom Timeline Dock */}
          {!hideOptions && (
            <TimelineDock
              collapsed={timelineCollapsed}
              onToggleCollapse={() => setTimelineCollapsed((c) => !c)}
              currentFrame={currentFrame}
              durationFrames={project.durationFrames}
              fps={project.fps}
              isPlaying={isPlaying}
              loopPlayback={loopPlayback}
              autoKey={autoKey}
              showOnionSkin={showOnionSkin}
              keyframes={displayedKeyframes}
              shapeKeyframes={displayedPrimaryKeyframes}
              stageShapes={stageShapes}
              selectedObjectId={selectedObjectId}
              cameraKeyframes={cameraKeyframes}
              animateCamera={animateCamera}
              audioClips={displayedRigData.audioClips || []}
              isGeneratingMotion={isGeneratingMotion}
              onScrubFrame={handleScrubFrame}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onToggleLoop={() => setLoopPlayback((l) => !l)}
              onToggleAutoKey={() => setAutoKey((a) => !a)}
              onToggleOnionSkin={() => setShowOnionSkin((o) => !o)}
              onChangeFps={(nextFps) => void saveProject({ ...project, fps: nextFps })}
              onRecordKeyframe={handleRecordKeyframe}
              onDeleteKeyframe={(id) =>
                void saveProject(
                  patchActiveCastInProject(project, effectiveCastId, {
                    keyframes: displayedKeyframes.filter((k) => k.id !== id),
                  })
                )
              }
              onChangeInterpolation={(id, mode) =>
                void saveProject(
                  patchActiveCastInProject(project, effectiveCastId, {
                    keyframes: displayedKeyframes.map((k) =>
                      k.id === id ? { ...k, interpolation: mode } : k
                    ),
                  })
                )
              }
              onApplyMotionPreset={handleApplyMotionPreset}
              onGenerateAIMotion={handleGenerateAIMotion}
              onRecordShapeKeyframe={() => handleRecordShapeKeyframe()}
              onApplyShapeMotionPreset={(p) => handleApplyShapeMotionPreset(p)}
              onRecordCameraKeyframe={handleRecordCameraKeyframe}
              onDeleteCameraKeyframe={handleDeleteCameraKeyframe}
              onToggleAnimateCamera={() => setAnimateCamera((v) => !v)}
              onUpdateAudioClips={(clips: AudioClipEntry[]) =>
                void saveProject({
                  ...project,
                  rigData: { ...project.rigData, audioClips: clips },
                })
              }
              onExportGLB={() => void handleExportGLB()}
            />
          )}
        </div>

        {/* Desktop Right Inspector Sidebar */}
        {!hideOptions && showInspector && (
          <aside className="hidden lg:block w-[360px] xl:w-[390px] shrink-0 h-full">
            <StudioPanels {...sharedStudioPanelsProps} />
          </aside>
        )}

        {/* Mobile Left Outliner Drawer Overlay */}
        {mobileOutlinerOpen && (
          <div className="fixed inset-0 z-40 xl:hidden flex justify-start bg-black/60">
            <div className="w-full max-w-[320px] h-full shadow-2xl">
              <OutlinerPanel
                castList={castList}
                activeCastId={effectiveCastId}
                selectedBoneId={selectedBoneId}
                selectedPartId={selectedPartId}
                selectedObjectId={selectedObjectId}
                stageShapes={stageShapes}
                stageBuildings={displayedRigData.stageBuildings}
                stageProps={stageProps}
                cameraProjection={cameraProjection}
                lightingPreset={lightingPreset}
                onSelectCastMember={(id) => {
                  setActiveCastId(id);
                  setManualPose(null);
                }}
                onUpdateCastTransform={handleUpdateCastTransform}
                onSelectBone={(bId) => {
                  setSelectedObjectId(null);
                  setSelectedPartId(null);
                  setSelectedBoneId(bId);
                }}
                onSelectPart={(pId) => {
                  setSelectedObjectId(null);
                  setSelectedPartId(pId);
                }}
                onSelectObject={(oId) => {
                  setSelectedObjectId(oId);
                  if (oId) setSelectedPartId(null);
                }}
                onUpdateShapes={handleUpdateShapes}
                onDeleteShape={handleDeleteShape}
                onUpdateBuildings={(list) =>
                  void saveProject({
                    ...project,
                    rigData: { ...project.rigData, stageBuildings: list },
                  })
                }
                onUpdateStageProps={(list) =>
                  void saveProject({
                    ...project,
                    rigData: { ...project.rigData, stageProps: list },
                  })
                }
                onAddShape={handleAddShape}
                onToggleCameraProjection={toggleCameraProjection}
                onFocusSelected={() => viewportRef.current?.focusSelected()}
                onOpenAddCharacterModal={() => {
                  setMobileOutlinerOpen(false);
                  setShowAddCharacterModal(true);
                }}
                onCloseMobile={() => setMobileOutlinerOpen(false)}
              />
            </div>
          </div>
        )}

        {/* Mobile Right Inspector Drawer Overlay */}
        {mobilePanelOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex justify-end bg-black/60">
            <div className="w-full max-w-[380px] h-full shadow-2xl">
              <StudioPanels {...sharedStudioPanelsProps} />
            </div>
          </div>
        )}
      </div>

      {/* Non-intrusive Toast Banner */}
      {toast && (
        <div className="fixed top-14 right-4 z-50 px-3.5 py-2 rounded-lg bg-[#1b1d22] border border-amber-400/50 text-xs font-medium text-slate-100 shadow-xl">
          {toast}
        </div>
      )}

      {/* Modals */}
      {showAddCharacterModal && (
        <AddCharacterModal
          baseCharacter={project.character}
          onClose={() => setShowAddCharacterModal(false)}
          onAddCharacterToScene={handleAddCharacterToScene}
          onUpload3DCharacterFiles={handleUpload3DCharacterFiles}
          onMediaTo3D={handleMediaTo3D}
          onOpenAiCharacterStudio={() => {
            setActiveTab('character');
            setMobilePanelOpen(true);
          }}
        />
      )}

      {showMonetizationModal && (
        <MonetizationModal
          onClose={() => setShowMonetizationModal(false)}
          onExportCommercialGLB={() => {
            notify('Exporting active character as commercial GLB...');
            void handleExportGLB();
          }}
        />
      )}

      {showIOSInstallModal && (
        <IosInstallModal onClose={() => setShowIOSInstallModal(false)} />
      )}

      {isOwner && showOwnerChatModal && (
        <OwnerChatModal
          userEmail={user?.email || OWNER_EMAIL}
          model={ownerChatModel}
          hasOpenAIKey={ownerHasOpenAIKey}
          messages={ownerChatMessages}
          input={ownerChatInput}
          busy={ownerChatBusy}
          onChangeModel={setOwnerChatModel}
          onChangeInput={setOwnerChatInput}
          onRunAction={handleOwnerChatAction}
          onClear={() => setOwnerChatMessages([])}
          onClose={() => setShowOwnerChatModal(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioInner />
    </ErrorBoundary>
  );
}
