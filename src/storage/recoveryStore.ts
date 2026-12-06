import type { AnimationProject } from '../types/studio';

const RECOVERY_DRAFT_KEY = 'axumi_studio_recovery_draft_v1';

export interface RecoveryDraftSnapshot {
  project: AnimationProject;
  savedAtMs: number;
  dirtySinceCloudSave: boolean;
}

export function saveRecoveryDraft(project: AnimationProject, dirtySinceCloudSave = true): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const snapshot: RecoveryDraftSnapshot = {
      project,
      savedAtMs: Date.now(),
      dirtySinceCloudSave,
    };
    const json = JSON.stringify(snapshot);
    // Keep localStorage snapshot under ~2.2MB to prevent quota errors on large embedded uploads
    if (json.length < 2_200_000) {
      window.localStorage.setItem(RECOVERY_DRAFT_KEY, json);
    }
  } catch {
    // Ignore storage quota exceptions gracefully
  }
}

export function loadRecoveryDraft(): RecoveryDraftSnapshot | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(RECOVERY_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RecoveryDraftSnapshot;
    if (!parsed?.project?.id || !parsed?.project?.rigData) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearRecoveryDraft(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(RECOVERY_DRAFT_KEY);
  } catch {
    // Ignore
  }
}
