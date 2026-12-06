import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AnimationProject,
  CloudRenderReport,
  DeviceType,
  ProjectVersion,
  UserProjectSummary,
  ViewportComment,
} from '../types/studio';
import {
  enqueueSyncOp,
  getOfflineProject,
  listOfflineProjects,
  listOfflineVersions,
  listPendingSyncOps,
  putOfflineProject,
  putOfflineVersion,
  removePendingSyncOp,
} from './offlineStore';

export function detectDeviceType(): DeviceType {
  if (typeof window === 'undefined') return 'desktop';
  return window.innerWidth < 768 ? 'mobile' : 'desktop';
}

function sanitizeForFirestore<T>(val: T): T {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out as T;
  }
  return val;
}

function stripLargeMediaForCloud(rigData: AnimationProject['rigData']): AnimationProject['rigData'] {
  let nextRig = rigData;
  if (rigData.stageBackdrop?.customUrl) {
    const url = rigData.stageBackdrop.customUrl;
    if (url.startsWith('blob:') || url.length > 50000) {
      nextRig = {
        ...nextRig,
        stageBackdrop: {
          ...rigData.stageBackdrop,
          customUrl: undefined,
        },
      };
    }
  }
  if (Array.isArray(nextRig.stageProps) && nextRig.stageProps.length > 0) {
    const hasHeavyProp = nextRig.stageProps.some(
      (p) => p.imageDataUrl && (p.imageDataUrl.startsWith('blob:') || p.imageDataUrl.length > 80000)
    );
    if (hasHeavyProp) {
      nextRig = {
        ...nextRig,
        stageProps: nextRig.stageProps.map((p) =>
          p.imageDataUrl && (p.imageDataUrl.startsWith('blob:') || p.imageDataUrl.length > 80000)
            ? { ...p, imageDataUrl: '' }
            : p
        ),
      };
    }
  }
  return nextRig;
}

function toMillis(ts: unknown, fallback: number): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number') return ts;
  return fallback;
}

export async function syncUserProfile(user: User): Promise<void> {
  if (!user.uid) return;
  const path = `users/${user.uid}`;
  try {
    await setDoc(
      doc(db, 'users', user.uid),
      {
        uid: user.uid,
        displayName: (user.displayName || 'Animator').slice(0, 100),
        email: (user.email || '').slice(0, 160),
        photoURL: (user.photoURL || '').slice(0, 500),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveProjectToCloudAndOffline(
  project: AnimationProject,
  user: User | null,
  isOnline: boolean
): Promise<AnimationProject> {
  const now = Date.now();
  const device = detectDeviceType();

  const updatedLocal: AnimationProject = {
    ...project,
    lastEditedBy: (user?.displayName || project.lastEditedBy || 'Animator').slice(0, 100),
    lastDevice: device,
    updatedAtMs: now,
    syncStatus: user && isOnline ? 'synced' : user ? 'pending' : 'local-only',
  };

  await putOfflineProject(updatedLocal);

  if (!user) {
    return updatedLocal;
  }

  if (!isOnline) {
    await enqueueSyncOp({
      id: `save_${project.id}`,
      projectId: project.id,
      kind: 'save-project',
      payload: updatedLocal,
      queuedAtMs: now,
    });
    return updatedLocal;
  }

  const safeTitle = (updatedLocal.title || '').trim().slice(0, 120) || 'Untitled Shot';
  const safeOwnerName = (user.displayName || '').trim().slice(0, 100) || 'Animator';
  const safeEditorName =
    (updatedLocal.lastEditedBy || user.displayName || '').trim().slice(0, 100) || 'Animator';
  const safeFps = Math.max(12, Math.min(120, Math.round(Number(updatedLocal.fps) || 30)));
  const safeDurationFrames = Math.max(
    12,
    Math.min(600, Math.round(Number(updatedLocal.durationFrames) || 90))
  );
  const safeVersion = Math.max(1, Math.round(Number(updatedLocal.currentVersion) || 1));
  const safeShareRole: 'viewer' | 'editor' =
    updatedLocal.shareRole === 'viewer' ? 'viewer' : 'editor';

  const projectPath = `projects/${project.id}`;
  try {
    const ref = doc(db, 'projects', project.id);
    const existingSnap = await getDoc(ref);
    const cleanChar = sanitizeForFirestore(updatedLocal.character);
    const cleanRig = sanitizeForFirestore(stripLargeMediaForCloud(updatedLocal.rigData));
    const cleanKeyframes = sanitizeForFirestore(updatedLocal.keyframes.slice(0, 150));

    const batch = writeBatch(db);
    if (!existingSnap.exists()) {
      batch.set(ref, {
        id: updatedLocal.id,
        ownerId: user.uid,
        ownerName: safeOwnerName,
        title: safeTitle,
        description: (updatedLocal.description || '').slice(0, 500),
        fps: safeFps,
        durationFrames: safeDurationFrames,
        character: cleanChar,
        rigData: cleanRig,
        keyframes: cleanKeyframes,
        isShared: Boolean(updatedLocal.isShared),
        shareRole: safeShareRole,
        currentVersion: safeVersion,
        lastEditedBy: safeEditorName,
        lastDevice: device,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, {
        title: safeTitle,
        description: (updatedLocal.description || '').slice(0, 500),
        fps: safeFps,
        durationFrames: safeDurationFrames,
        character: cleanChar,
        rigData: cleanRig,
        keyframes: cleanKeyframes,
        ...(existingSnap.data().ownerId === user.uid
          ? { isShared: Boolean(updatedLocal.isShared), shareRole: safeShareRole }
          : {}),
        currentVersion: safeVersion,
        lastEditedBy: safeEditorName,
        lastDevice: device,
        updatedAt: serverTimestamp(),
      });
    }

    const userRefDoc = doc(db, 'users', user.uid, 'projectRefs', project.id);
    batch.set(
      userRefDoc,
      {
        projectId: updatedLocal.id,
        ownerId: existingSnap.exists() ? existingSnap.data().ownerId : user.uid,
        title: safeTitle,
        role: existingSnap.exists() && existingSnap.data().ownerId !== user.uid ? 'editor' : 'owner',
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    await batch.commit();
    return {
      ...updatedLocal,
      title: safeTitle,
      fps: safeFps,
      durationFrames: safeDurationFrames,
      currentVersion: safeVersion,
      shareRole: safeShareRole,
      lastEditedBy: safeEditorName,
      ownerId: existingSnap.exists() ? existingSnap.data().ownerId : user.uid,
      syncStatus: 'synced',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, projectPath);
  }
}

export async function createVersionCheckpoint(
  project: AnimationProject,
  user: User | null,
  isOnline: boolean,
  message: string,
  triggerType: ProjectVersion['triggerType']
): Promise<{ project: AnimationProject; version: ProjectVersion }> {
  const nextVersionNumber = (project.currentVersion || 1) + 1;
  const now = Date.now();
  const device = detectDeviceType();
  const versionId = `v${nextVersionNumber}_${now}`;
  const authorName = (user?.displayName || project.lastEditedBy || 'Animator').slice(0, 100);

  const version: ProjectVersion = {
    id: versionId,
    versionNumber: nextVersionNumber,
    projectId: project.id,
    authorId: user?.uid || 'local_offline',
    authorName,
    message: message.trim().slice(0, 240) || `Checkpoint v${nextVersionNumber}`,
    deviceType: device,
    triggerType,
    snapshot: {
      title: project.title,
      description: project.description,
      fps: project.fps,
      durationFrames: project.durationFrames,
      character: sanitizeForFirestore(project.character),
      rigData: sanitizeForFirestore(stripLargeMediaForCloud(project.rigData)),
      keyframes: sanitizeForFirestore(project.keyframes.slice(0, 150)),
    },
    stats: {
      keyframeCount: project.keyframes.length,
      boneCount: project.rigData.boneIds.length,
      buildingCount: project.rigData.stageBuildings.length,
    },
    createdAtMs: now,
  };

  await putOfflineVersion(version);
  const updatedProject = await saveProjectToCloudAndOffline(
    { ...project, currentVersion: nextVersionNumber },
    user,
    isOnline
  );

  if (!user) {
    return { project: updatedProject, version };
  }

  if (!isOnline) {
    await enqueueSyncOp({
      id: `ver_${project.id}_${versionId}`,
      projectId: project.id,
      kind: 'create-version',
      payload: version,
      queuedAtMs: now,
    });
    return { project: updatedProject, version };
  }

  const versionPath = `projects/${project.id}/versions/${versionId}`;
  try {
    await setDoc(doc(db, 'projects', project.id, 'versions', versionId), {
      versionNumber: version.versionNumber,
      projectId: version.projectId,
      authorId: user.uid,
      authorName: version.authorName,
      message: version.message,
      deviceType: version.deviceType,
      triggerType: version.triggerType,
      snapshot: sanitizeForFirestore(version.snapshot),
      stats: sanitizeForFirestore(version.stats),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, versionPath);
  }

  return { project: updatedProject, version };
}

export async function revertProjectToVersion(
  currentProject: AnimationProject,
  targetVersion: ProjectVersion,
  user: User | null,
  isOnline: boolean
): Promise<{ project: AnimationProject; version: ProjectVersion }> {
  const restored: AnimationProject = {
    ...currentProject,
    title: targetVersion.snapshot.title,
    description: targetVersion.snapshot.description,
    fps: targetVersion.snapshot.fps,
    durationFrames: targetVersion.snapshot.durationFrames,
    character: targetVersion.snapshot.character,
    rigData: targetVersion.snapshot.rigData,
    keyframes: targetVersion.snapshot.keyframes,
  };

  return createVersionCheckpoint(
    restored,
    user,
    isOnline,
    `Reverted to v${targetVersion.versionNumber}: ${targetVersion.message}`,
    'revert'
  );
}

export async function fetchProjectVersions(
  projectId: string,
  user: User | null,
  isOnline: boolean
): Promise<ProjectVersion[]> {
  const localVersions = await listOfflineVersions(projectId);
  if (!user || !isOnline) {
    return localVersions;
  }

  const path = `projects/${projectId}/versions`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'versions'),
      orderBy('versionNumber', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    const map = new Map<string, ProjectVersion>();
    for (const lv of localVersions) map.set(lv.id, lv);
    for (const d of snap.docs) {
      const data = d.data();
      const pv: ProjectVersion = {
        id: d.id,
        versionNumber: Number(data.versionNumber || 1),
        projectId: String(data.projectId || projectId),
        authorId: String(data.authorId || ''),
        authorName: String(data.authorName || 'Animator'),
        message: String(data.message || ''),
        deviceType: data.deviceType === 'mobile' ? 'mobile' : 'desktop',
        triggerType: data.triggerType || 'manual',
        snapshot: data.snapshot as ProjectVersion['snapshot'],
        stats: data.stats as ProjectVersion['stats'],
        createdAtMs: toMillis(data.createdAt, Date.now()),
      };
      map.set(pv.id, pv);
      await putOfflineVersion(pv);
    }
    return Array.from(map.values()).sort((a, b) => b.versionNumber - a.versionNumber);
  } catch (error) {
    // Project might be local-only until first cloud save or user lacks cloud read yet
    console.warn(`fetchProjectVersions fallback (${path}):`, error);
    return localVersions;
  }
}

export async function fetchUserProjects(
  user: User | null,
  isOnline: boolean
): Promise<{ cloudRefs: UserProjectSummary[]; offlineProjects: AnimationProject[] }> {
  const offlineProjects = await listOfflineProjects();
  if (!user || !isOnline) {
    return { cloudRefs: [], offlineProjects };
  }

  const path = `users/${user.uid}/projectRefs`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'projectRefs'),
      orderBy('updatedAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    const cloudRefs: UserProjectSummary[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        projectId: String(data.projectId || d.id),
        ownerId: String(data.ownerId || user.uid),
        title: String(data.title || 'Untitled Shot'),
        role: (data.role as UserProjectSummary['role']) || 'owner',
        updatedAtMs: toMillis(data.updatedAt, Date.now()),
      };
    });
    return { cloudRefs, offlineProjects };
  } catch (error) {
    console.warn(`fetchUserProjects fallback (${path}):`, error);
    return { cloudRefs: [], offlineProjects };
  }
}

export async function loadProjectById(
  projectId: string,
  user: User | null,
  isOnline: boolean
): Promise<AnimationProject | null> {
  if (!user || !isOnline) {
    return getOfflineProject(projectId);
  }

  const path = `projects/${projectId}`;
  try {
    const snap = await getDoc(doc(db, 'projects', projectId));
    if (!snap.exists()) {
      return getOfflineProject(projectId);
    }
    const data = snap.data();

    // If user is opening a shared project link and isn't owner, register membership + projectRef
    if (data.ownerId !== user.uid && data.isShared === true) {
      const memberRef = doc(db, 'projects', projectId, 'members', user.uid);
      const memberSnap = await getDoc(memberRef);
      if (!memberSnap.exists()) {
        await setDoc(memberRef, {
          uid: user.uid,
          projectId,
          displayName: (user.displayName || 'Collaborator').slice(0, 100),
          role: data.shareRole === 'editor' ? 'editor' : 'viewer',
          joinedAt: serverTimestamp(),
        });
      }
      await setDoc(
        doc(db, 'users', user.uid, 'projectRefs', projectId),
        {
          projectId,
          ownerId: data.ownerId,
          title: String(data.title || 'Shared Shot').slice(0, 120),
          role: data.shareRole === 'editor' ? 'editor' : 'viewer',
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }

    const loaded: AnimationProject = {
      id: snap.id,
      ownerId: String(data.ownerId),
      ownerName: String(data.ownerName || 'Animator'),
      title: String(data.title || 'Untitled Shot'),
      description: String(data.description || ''),
      fps: Number(data.fps || 30),
      durationFrames: Number(data.durationFrames || 90),
      character: data.character as AnimationProject['character'],
      rigData: data.rigData as AnimationProject['rigData'],
      keyframes: (data.keyframes as AnimationProject['keyframes']) || [],
      isShared: Boolean(data.isShared),
      shareRole: data.shareRole === 'editor' ? 'editor' : 'viewer',
      currentVersion: Number(data.currentVersion || 1),
      lastEditedBy: String(data.lastEditedBy || 'Animator'),
      lastDevice: data.lastDevice === 'mobile' ? 'mobile' : 'desktop',
      createdAtMs: toMillis(data.createdAt, Date.now()),
      updatedAtMs: toMillis(data.updatedAt, Date.now()),
      syncStatus: 'synced',
    };
    await putOfflineProject(loaded);
    return loaded;
  } catch (error) {
    const local = await getOfflineProject(projectId);
    if (local) return local;
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function addViewportComment(
  projectId: string,
  user: User,
  frame: number,
  anchor3D: { x: number; y: number; z: number },
  body: string
): Promise<ViewportComment> {
  const commentId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `projects/${projectId}/comments/${commentId}`;
  const authorName = (user.displayName || 'Reviewer').slice(0, 100);
  try {
    await setDoc(doc(db, 'projects', projectId, 'comments', commentId), {
      projectId,
      authorId: user.uid,
      authorName,
      frame: Math.max(0, Math.min(600, Math.round(frame))),
      anchor3D,
      body: body.trim().slice(0, 500),
      resolved: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id: commentId,
      projectId,
      authorId: user.uid,
      authorName,
      frame: Math.round(frame),
      anchor3D,
      body: body.trim().slice(0, 500),
      resolved: false,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCommentResolved(
  projectId: string,
  commentId: string,
  resolved: boolean
): Promise<void> {
  const path = `projects/${projectId}/comments/${commentId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId, 'comments', commentId), {
      resolved,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCloudRenderReport(
  projectId: string,
  user: User | null,
  report: Omit<CloudRenderReport, 'id' | 'projectId' | 'authorId' | 'createdAtMs'>
): Promise<CloudRenderReport> {
  const renderId = `r_${Date.now()}`;
  const now = Date.now();
  const fullReport: CloudRenderReport = {
    id: renderId,
    projectId,
    authorId: user?.uid || 'local_offline',
    frame: report.frame,
    preset: report.preset,
    critiqueSummary: report.critiqueSummary.slice(0, 1200),
    scores: report.scores,
    suggestions: report.suggestions.slice(0, 10),
    previewDataUrl: report.previewDataUrl,
    createdAtMs: now,
  };

  if (!user) return fullReport;

  const path = `projects/${projectId}/renders/${renderId}`;
  try {
    await setDoc(doc(db, 'projects', projectId, 'renders', renderId), {
      projectId,
      authorId: user.uid,
      frame: fullReport.frame,
      preset: fullReport.preset.slice(0, 60),
      critiqueSummary: fullReport.critiqueSummary,
      scores: fullReport.scores,
      suggestions: fullReport.suggestions,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-fatal if project is still local-only before first cloud save
    console.warn('Cloud render history persistence skipped:', error);
  }
  return fullReport;
}

export function subscribeToProjectRealtime(
  projectId: string,
  user: User | null,
  onProject: (project: AnimationProject) => void,
  onComments: (comments: ViewportComment[]) => void,
  onVersions: (versions: ProjectVersion[]) => void
): () => void {
  if (!user) return () => {};

  const unsubs: Unsubscribe[] = [];

  const projRef = doc(db, 'projects', projectId);
  unsubs.push(
    onSnapshot(
      projRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        onProject({
          id: snap.id,
          ownerId: String(data.ownerId),
          ownerName: String(data.ownerName || 'Animator'),
          title: String(data.title || 'Untitled Shot'),
          description: String(data.description || ''),
          fps: Number(data.fps || 30),
          durationFrames: Number(data.durationFrames || 90),
          character: data.character as AnimationProject['character'],
          rigData: data.rigData as AnimationProject['rigData'],
          keyframes: (data.keyframes as AnimationProject['keyframes']) || [],
          isShared: Boolean(data.isShared),
          shareRole: data.shareRole === 'editor' ? 'editor' : 'viewer',
          currentVersion: Number(data.currentVersion || 1),
          lastEditedBy: String(data.lastEditedBy || 'Animator'),
          lastDevice: data.lastDevice === 'mobile' ? 'mobile' : 'desktop',
          createdAtMs: toMillis(data.createdAt, Date.now()),
          updatedAtMs: toMillis(data.updatedAt, Date.now()),
          syncStatus: 'synced',
        });
      },
      (error) => {
        console.warn('Project listener notice:', error.message);
      }
    )
  );

  const commentsQuery = query(
    collection(db, 'projects', projectId, 'comments'),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  unsubs.push(
    onSnapshot(
      commentsQuery,
      (snap) => {
        const list: ViewportComment[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId,
            authorId: String(data.authorId || ''),
            authorName: String(data.authorName || 'Reviewer'),
            frame: Number(data.frame || 0),
            anchor3D: (data.anchor3D as { x: number; y: number; z: number }) || { x: 0, y: 1.4, z: 0 },
            body: String(data.body || ''),
            resolved: Boolean(data.resolved),
            createdAtMs: toMillis(data.createdAt, Date.now()),
            updatedAtMs: toMillis(data.updatedAt, Date.now()),
          };
        });
        onComments(list);
      },
      (error) => {
        console.warn('Comments listener notice:', error.message);
      }
    )
  );

  const versionsQuery = query(
    collection(db, 'projects', projectId, 'versions'),
    orderBy('versionNumber', 'desc'),
    limit(30)
  );
  unsubs.push(
    onSnapshot(
      versionsQuery,
      (snap) => {
        const list: ProjectVersion[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            versionNumber: Number(data.versionNumber || 1),
            projectId,
            authorId: String(data.authorId || ''),
            authorName: String(data.authorName || 'Animator'),
            message: String(data.message || ''),
            deviceType: data.deviceType === 'mobile' ? 'mobile' : 'desktop',
            triggerType: data.triggerType || 'manual',
            snapshot: data.snapshot as ProjectVersion['snapshot'],
            stats: data.stats as ProjectVersion['stats'],
            createdAtMs: toMillis(data.createdAt, Date.now()),
          };
        });
        onVersions(list);
      },
      (error) => {
        console.warn('Versions listener notice:', error.message);
      }
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}

export async function flushPendingSyncQueue(user: User | null): Promise<number> {
  if (!user) return 0;
  const ops = await listPendingSyncOps();
  let flushed = 0;
  for (const op of ops) {
    try {
      if (op.kind === 'save-project') {
        const proj = op.payload as AnimationProject;
        await saveProjectToCloudAndOffline(proj, user, true);
      } else if (op.kind === 'create-version') {
        const ver = op.payload as ProjectVersion;
        await setDoc(doc(db, 'projects', ver.projectId, 'versions', ver.id), {
          versionNumber: ver.versionNumber,
          projectId: ver.projectId,
          authorId: user.uid,
          authorName: ver.authorName,
          message: ver.message,
          deviceType: ver.deviceType,
          triggerType: ver.triggerType,
          snapshot: sanitizeForFirestore(ver.snapshot),
          stats: sanitizeForFirestore(ver.stats),
          createdAt: serverTimestamp(),
        });
      }
      await removePendingSyncOp(op.id);
      flushed++;
    } catch (err) {
      console.warn('Failed flushing queued sync op:', op.id, err);
    }
  }
  return flushed;
}
