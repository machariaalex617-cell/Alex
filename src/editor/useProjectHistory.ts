import { useCallback, useRef, useState } from 'react';
import type { AnimationProject } from '../types/studio';

const MAX_UNDO_HISTORY = 40;

export function useProjectHistory() {
  const undoStackRef = useRef<AnimationProject[]>([]);
  const redoStackRef = useRef<AnimationProject[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);

  const pushSnapshot = useCallback((snapshot: AnimationProject) => {
    const stack = undoStackRef.current;
    stack.push(snapshot);
    if (stack.length > MAX_UNDO_HISTORY) stack.shift();
    redoStackRef.current = [];
    setUndoCount(stack.length);
    setRedoCount(0);
  }, []);

  const popUndo = useCallback((current: AnimationProject): AnimationProject | null => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return null;
    const prev = stack.pop()!;
    redoStackRef.current.push(current);
    setUndoCount(stack.length);
    setRedoCount(redoStackRef.current.length);
    return prev;
  }, []);

  const popRedo = useCallback((current: AnimationProject): AnimationProject | null => {
    const rStack = redoStackRef.current;
    if (rStack.length === 0) return null;
    const next = rStack.pop()!;
    undoStackRef.current.push(current);
    setUndoCount(undoStackRef.current.length);
    setRedoCount(rStack.length);
    return next;
  }, []);

  const clearHistory = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoCount(0);
    setRedoCount(0);
  }, []);

  return {
    undoCount,
    redoCount,
    pushSnapshot,
    popUndo,
    popRedo,
    clearHistory,
  };
}
