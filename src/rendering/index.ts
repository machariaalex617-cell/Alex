import * as THREE from 'three';

export function captureCanvasBase64Jpeg(canvas: HTMLCanvasElement, quality = 0.86): string {
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return dataUrl.split(',')[1] || '';
}

export function triggerPngScreenshot(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, filename: string): void {
  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
}
