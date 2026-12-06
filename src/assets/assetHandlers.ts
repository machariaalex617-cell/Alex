import { putOfflineAsset } from '../services/offlineStore';
import type { AudioClipEntry, StageBackdropConfig } from '../types/studio';

export async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export async function measureAudioDurationFrames(buffer: ArrayBuffer, fps: number, fallbackMaxFrames: number): Promise<number> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const tempCtx = new AudioCtx();
    const decoded = await tempCtx.decodeAudioData(buffer.slice(0));
    const durSec = decoded.duration;
    void tempCtx.close();
    return Math.max(6, Math.round(durSec * Math.max(1, fps)));
  } catch {
    return Math.min(fallbackMaxFrames, Math.round(2 * Math.max(1, fps)));
  }
}

export async function storeClothPatternAsset(file: File): Promise<{
  assetId: string;
  dataUrl: string;
  name: string;
}> {
  const dataUrl = await readFileAsDataUrl(file);
  const assetId = `cloth_pat_${Date.now()}`;
  await putOfflineAsset({
    id: assetId,
    kind: 'cloth-pattern',
    name: file.name,
    mimeType: file.type || 'image/png',
    dataUrl,
    updatedAtMs: Date.now(),
  });
  return {
    assetId,
    dataUrl,
    name: file.name.slice(0, 32),
  };
}

export async function storeGarmentMeshAsset(file: File): Promise<{
  assetId: string;
  buffer: ArrayBuffer;
  name: string;
}> {
  const buffer = await file.arrayBuffer();
  const assetId = `garment_${Date.now()}`;
  await putOfflineAsset({
    id: assetId,
    kind: 'garment-mesh',
    name: file.name,
    mimeType: 'application/octet-stream',
    buffer,
    updatedAtMs: Date.now(),
  });
  return {
    assetId,
    buffer,
    name: file.name.slice(0, 32),
  };
}

export async function storeUploadedAudioClipAsset(
  file: File,
  lane: 'voice' | 'sfx',
  fps: number,
  durationFrames: number
): Promise<AudioClipEntry> {
  const buffer = await file.arrayBuffer();
  const prefix = lane === 'voice' ? 'voice' : 'sfx';
  const assetId = `${prefix}_${Date.now()}`;
  await putOfflineAsset({
    id: assetId,
    kind: 'audio-clip',
    name: file.name,
    mimeType: file.type || 'audio/mpeg',
    buffer,
    updatedAtMs: Date.now(),
  });
  const durFrames = await measureAudioDurationFrames(buffer, fps, durationFrames);
  return {
    id: `ac_${prefix}_${Date.now()}`,
    lane,
    label: `${lane === 'voice' ? 'Voice' : 'SFX'}: ${file.name.replace(/\.[^.]+$/, '').slice(0, 18)}`,
    startFrame: 0,
    durationFrames: Math.min(durationFrames, durFrames),
    volume: lane === 'voice' ? 1.0 : 0.9,
    muted: false,
    sourceKind: 'uploaded-audio',
    assetId,
  };
}

export async function storeStageBackdropAsset(file: File): Promise<{
  config: StageBackdropConfig;
  isVideo: boolean;
}> {
  const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);
  const buffer = await file.arrayBuffer();
  const assetId = `bg_${Date.now()}`;
  const mimeType = file.type || (isVideo ? 'video/mp4' : 'image/png');
  await putOfflineAsset({
    id: assetId,
    kind: 'stage-backdrop',
    name: file.name,
    mimeType,
    buffer,
    updatedAtMs: Date.now(),
  });
  const objectUrl = URL.createObjectURL(new Blob([buffer], { type: mimeType }));
  return {
    isVideo,
    config: {
      type: isVideo ? 'custom-video' : 'custom-image',
      customUrl: objectUrl,
      customName: file.name,
      customAssetId: assetId,
      loop: true,
    },
  };
}
