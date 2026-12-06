import * as THREE from 'three';
import type { SculptToolState } from '../types/studio';

export function applySculptBrushStroke(
  hitMesh: THREE.Mesh,
  worldHitPoint: THREE.Vector3,
  worldHitNormal: THREE.Vector3,
  brushDeltaWorld: THREE.Vector3,
  sculptMeshes: THREE.Mesh[],
  sculptTool: SculptToolState
): boolean {
  const invMat = new THREE.Matrix4().copy(hitMesh.matrixWorld).invert();
  const localHit = worldHitPoint.clone().applyMatrix4(invMat);
  const localDelta = brushDeltaWorld
    .clone()
    .transformDirection(invMat)
    .multiplyScalar(brushDeltaWorld.length() * 1.15);
  const localNorm = worldHitNormal.clone().transformDirection(invMat).normalize();

  const hitPosAttr = hitMesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
  const hitNormAttr = hitMesh.geometry.attributes.normal as THREE.BufferAttribute | undefined;
  if (!hitPosAttr) return false;

  const radius = Math.max(0.03, sculptTool.radius);
  const strength = THREE.MathUtils.clamp(sculptTool.strength, 0.05, 1.0);

  const deformLocalSpace = (
    mesh: THREE.Mesh,
    centerLocal: THREE.Vector3,
    dirLocal: THREE.Vector3,
    grabLocal: THREE.Vector3
  ): boolean => {
    const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
    const normAttr = mesh.geometry.attributes.normal as THREE.BufferAttribute | undefined;
    if (!posAttr) return false;

    const arr = posAttr.array as Float32Array;
    const nArr = normAttr?.array as Float32Array | undefined;
    const v = new THREE.Vector3();
    let avgX = 0;
    let avgY = 0;
    let avgZ = 0;
    let avgCount = 0;
    const matched: number[] = [];

    for (let i = 0; i < posAttr.count; i++) {
      const b = i * 3;
      v.set(arr[b], arr[b + 1], arr[b + 2]);
      const d = v.distanceTo(centerLocal);
      if (d < radius) {
        matched.push(i);
        avgX += arr[b];
        avgY += arr[b + 1];
        avgZ += arr[b + 2];
        avgCount += 1;
      }
    }
    if (matched.length === 0) return false;
    avgX /= avgCount;
    avgY /= avgCount;
    avgZ /= avgCount;

    for (const i of matched) {
      const b = i * 3;
      v.set(arr[b], arr[b + 1], arr[b + 2]);
      const dist = v.distanceTo(centerLocal);
      const t = 1 - dist / radius;
      const falloff = t * t * (3 - 2 * t);

      if (sculptTool.brush === 'inflate') {
        const nx = nArr ? nArr[b] : dirLocal.x;
        const ny = nArr ? nArr[b + 1] : dirLocal.y;
        const nz = nArr ? nArr[b + 2] : dirLocal.z;
        const push = 0.018 * strength * falloff;
        arr[b] += nx * push;
        arr[b + 1] += ny * push;
        arr[b + 2] += nz * push;
      } else if (sculptTool.brush === 'carve') {
        const nx = nArr ? nArr[b] : dirLocal.x;
        const ny = nArr ? nArr[b + 1] : dirLocal.y;
        const nz = nArr ? nArr[b + 2] : dirLocal.z;
        const push = -0.018 * strength * falloff;
        arr[b] += nx * push;
        arr[b + 1] += ny * push;
        arr[b + 2] += nz * push;
      } else if (sculptTool.brush === 'grab') {
        arr[b] += grabLocal.x * falloff * strength;
        arr[b + 1] += grabLocal.y * falloff * strength;
        arr[b + 2] += grabLocal.z * falloff * strength;
      } else if (sculptTool.brush === 'smooth') {
        const lerpF = 0.28 * strength * falloff;
        arr[b] += (avgX - arr[b]) * lerpF;
        arr[b + 1] += (avgY - arr[b + 1]) * lerpF;
        arr[b + 2] += (avgZ - arr[b + 2]) * lerpF;
      }
    }

    posAttr.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingSphere();
    return true;
  };

  let modified = deformLocalSpace(hitMesh, localHit, localNorm, localDelta);

  if (sculptTool.mirrorX) {
    const mirrorWorld = worldHitPoint.clone();
    mirrorWorld.x = -mirrorWorld.x;
    const mirrorDelta = brushDeltaWorld.clone();
    mirrorDelta.x = -mirrorDelta.x;
    const mirrorNorm = worldHitNormal.clone();
    mirrorNorm.x = -mirrorNorm.x;

    for (const candidate of sculptMeshes) {
      const mInv = new THREE.Matrix4().copy(candidate.matrixWorld).invert();
      const mCenter = mirrorWorld.clone().applyMatrix4(mInv);
      const mBox = candidate.geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(
        candidate.geometry.attributes.position as THREE.BufferAttribute
      );
      candidate.geometry.boundingBox = mBox;
      if (mBox.distanceToPoint(mCenter) <= radius * 1.4) {
        const mNorm = mirrorNorm.clone().transformDirection(mInv).normalize();
        const mGrab = mirrorDelta.clone().transformDirection(mInv).multiplyScalar(mirrorDelta.length() * 1.15);
        if (deformLocalSpace(candidate, mCenter, mNorm, mGrab)) {
          modified = true;
        }
      }
    }
  }

  void hitPosAttr;
  void hitNormAttr;
  return modified;
}
