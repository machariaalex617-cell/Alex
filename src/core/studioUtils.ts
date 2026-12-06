import * as THREE from 'three';

export const STUDIO_OWNER_EMAIL = 'machariaalex617@gmail.com';

export function getErrorMessage(err: unknown, fallback = 'Unexpected studio error.'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err;
  return fallback;
}

export function disposeMaterialResources(material: THREE.Material): void {
  const rec = material as unknown as Record<string, unknown>;
  for (const val of Object.values(rec)) {
    if (val && typeof val === 'object' && 'isTexture' in val) {
      const tex = val as THREE.Texture;
      if (!tex.userData?.sharedEnvTexture) {
        tex.dispose();
      }
    }
  }
  material.dispose();
}

export function disposeObject3D(root: THREE.Object3D | null | undefined): void {
  if (!root) return;
  const disposedGeo = new Set<THREE.BufferGeometry>();
  const disposedMat = new Set<THREE.Material>();

  root.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Points) {
      if (child.geometry && !disposedGeo.has(child.geometry)) {
        disposedGeo.add(child.geometry);
        child.geometry.dispose();
      }
      if (child.material) {
        if (Array.isArray(child.material)) {
          for (const mat of child.material) {
            if (mat && !disposedMat.has(mat)) {
              disposedMat.add(mat);
              disposeMaterialResources(mat);
            }
          }
        } else if (!disposedMat.has(child.material)) {
          disposedMat.add(child.material);
          disposeMaterialResources(child.material);
        }
      }
    }
  });
}

export function detectIsWebGLAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}
