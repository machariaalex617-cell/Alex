import { retargetKeyframesBetweenSizes } from '../engine/retargeter';
import type { AnimationTransferOptions, KeyframeEntry } from '../types/studio';

let sharedWorker: Worker | null = null;
let nextRequestId = 1;
const pending = new Map<
  number,
  { resolve: (val: unknown) => void; reject: (err: Error) => void }
>();

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (sharedWorker) return sharedWorker;
  try {
    const worker = new Worker(new URL('./studioWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
      const { id, ok, result, error } = ev.data;
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      if (ok) entry.resolve(result);
      else entry.reject(new Error(error || 'Worker task failed.'));
    };
    worker.onerror = () => {
      sharedWorker = null;
    };
    sharedWorker = worker;
    return worker;
  } catch {
    return null;
  }
}

export async function retargetKeyframesAsync(
  sourceKeyframes: KeyframeEntry[],
  options: AnimationTransferOptions,
  targetDurationFrames?: number
): Promise<KeyframeEntry[]> {
  const worker = getWorker();
  if (!worker) {
    return retargetKeyframesBetweenSizes(sourceKeyframes, options, targetDurationFrames);
  }
  const id = nextRequestId++;
  return new Promise<KeyframeEntry[]>((resolve) => {
    pending.set(id, {
      resolve: (val) => resolve(val as KeyframeEntry[]),
      reject: () =>
        resolve(retargetKeyframesBetweenSizes(sourceKeyframes, options, targetDurationFrames)),
    });
    worker.postMessage({
      id,
      type: 'retarget-keyframes',
      payload: { sourceKeyframes, options, targetDurationFrames },
    });
  });
}

export async function serializeProjectJsonAsync(data: unknown): Promise<string> {
  const worker = getWorker();
  if (!worker) {
    return JSON.stringify(data, null, 2);
  }
  const id = nextRequestId++;
  return new Promise<string>((resolve) => {
    pending.set(id, {
      resolve: (val) => resolve(val as string),
      reject: () => resolve(JSON.stringify(data, null, 2)),
    });
    worker.postMessage({
      id,
      type: 'serialize-project',
      payload: data,
    });
  });
}
