import * as THREE from 'three';

export type CameraPreset = '3/4' | 'front' | 'side' | 'top';
export type CameraProjectionMode = 'perspective' | 'orthographic';

export function getCameraPresetPose(preset: CameraPreset): {
  position: THREE.Vector3;
  target: THREE.Vector3;
} {
  if (preset === 'front') {
    return {
      position: new THREE.Vector3(0, 1.2, 4.1),
      target: new THREE.Vector3(0, 1.0, 0),
    };
  }
  if (preset === 'side') {
    return {
      position: new THREE.Vector3(4.1, 1.2, 0),
      target: new THREE.Vector3(0, 1.0, 0),
    };
  }
  if (preset === 'top') {
    return {
      position: new THREE.Vector3(0, 4.6, 0.2),
      target: new THREE.Vector3(0, 0.9, 0),
    };
  }
  return {
    position: new THREE.Vector3(2.5, 1.6, 3.6),
    target: new THREE.Vector3(0, 1.05, 0),
  };
}

export function updateOrthographicFrustum(
  orthoCam: THREE.OrthographicCamera,
  aspect: number,
  distanceToTarget: number
): void {
  const halfHeight = Math.max(0.65, Math.min(18, distanceToTarget * 0.46));
  const halfWidth = halfHeight * Math.max(0.2, aspect);
  orthoCam.left = -halfWidth;
  orthoCam.right = halfWidth;
  orthoCam.top = halfHeight;
  orthoCam.bottom = -halfHeight;
  orthoCam.updateProjectionMatrix();
}
