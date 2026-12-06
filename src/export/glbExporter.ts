import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportObjectAsGLB(
  object: THREE.Object3D,
  filename: string,
  scaleMultiplier = 1
): Promise<void> {
  const exportTarget = scaleMultiplier === 1 ? object : object.clone(true);
  if (scaleMultiplier !== 1) {
    exportTarget.scale.multiplyScalar(scaleMultiplier);
    exportTarget.updateMatrixWorld(true);
  }
  const exporter = new GLTFExporter();
  const result = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      exportTarget,
      (res) => resolve(res as ArrayBuffer),
      (err) => reject(err),
      { binary: true }
    );
  });
  const blob = new Blob([result], { type: 'model/gltf-binary' });
  triggerFileDownload(blob, filename);
}
