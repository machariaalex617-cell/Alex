import type { AnimationProject, ProjectVersion } from '../types/studio';

const DB_NAME = 'nijirig-offline-db';
const DB_VERSION = 2;

const STORE_PROJECTS = 'projects';
const STORE_VERSIONS = 'versions';
const STORE_SYNC_QUEUE = 'syncQueue';
const STORE_ASSETS = 'assets';

export interface PendingSyncOp {
  id: string;
  projectId: string;
  kind: 'save-project' | 'create-version';
  payload: unknown;
  queuedAtMs: number;
}

export interface StoredLocalAsset {
  id: string;
  kind: 'cloth-pattern' | 'garment-mesh' | 'audio-clip' | 'stage-backdrop';
  name: string;
  mimeType: string;
  dataUrl?: string;
  buffer?: ArrayBuffer;
  updatedAtMs: number;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_VERSIONS)) {
        const vStore = db.createObjectStore(STORE_VERSIONS, { keyPath: 'id' });
        vStore.createIndex('byProject', 'projectId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        db.createObjectStore(STORE_ASSETS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putOfflineAsset(asset: StoredLocalAsset): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ASSETS, 'readwrite');
    tx.objectStore(STORE_ASSETS).put(asset);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineAsset(id: string): Promise<StoredLocalAsset | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ASSETS, 'readonly');
    const req = tx.objectStore(STORE_ASSETS).get(id);
    req.onsuccess = () => resolve((req.result as StoredLocalAsset | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function putOfflineProject(project: AnimationProject): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(project);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineProject(id: string): Promise<AnimationProject | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => resolve((req.result as AnimationProject | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function listOfflineProjects(): Promise<AnimationProject[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => {
      const list = (req.result as AnimationProject[]) || [];
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function putOfflineVersion(version: ProjectVersion): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VERSIONS, 'readwrite');
    tx.objectStore(STORE_VERSIONS).put(version);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineVersions(projectId: string): Promise<ProjectVersion[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VERSIONS, 'readonly');
    const idx = tx.objectStore(STORE_VERSIONS).index('byProject');
    const req = idx.getAll(projectId);
    req.onsuccess = () => {
      const list = (req.result as ProjectVersion[]) || [];
      list.sort((a, b) => b.versionNumber - a.versionNumber);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueSyncOp(op: PendingSyncOp): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
    tx.objectStore(STORE_SYNC_QUEUE).put(op);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listPendingSyncOps(): Promise<PendingSyncOp[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readonly');
    const req = tx.objectStore(STORE_SYNC_QUEUE).getAll();
    req.onsuccess = () => resolve((req.result as PendingSyncOp[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function removePendingSyncOp(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
    tx.objectStore(STORE_SYNC_QUEUE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
