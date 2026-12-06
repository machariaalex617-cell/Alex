import { useEffect } from 'react';
import type { TransformGizmoMode } from '../types/studio';

interface ShortcutHandlers {
  onTogglePlay: () => void;
  onChangeGizmo: (mode: TransformGizmoMode) => void;
  onInsertKeyframe: () => void;
  onToggleOnionSkin: () => void;
  onFocusSelected: () => void;
  onDeleteSelectedObject: () => void;
  onToggleProjection: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSaveProject: () => void;
}

export function useStudioShortcuts(handlers: ShortcutHandlers): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handlers.onSaveProject();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handlers.onRedo();
        } else {
          handlers.onUndo();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handlers.onRedo();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const lower = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        handlers.onTogglePlay();
      } else if (lower === 'g') {
        handlers.onChangeGizmo('translate');
      } else if (lower === 'r') {
        handlers.onChangeGizmo('rotate');
      } else if (lower === 's') {
        handlers.onChangeGizmo('scale');
      } else if (lower === 'i') {
        handlers.onInsertKeyframe();
      } else if (lower === 'o') {
        handlers.onToggleOnionSkin();
      } else if (lower === 'f') {
        handlers.onFocusSelected();
      } else if (e.key === 'Delete' || lower === 'x') {
        handlers.onDeleteSelectedObject();
      } else if (e.code === 'Numpad5' || lower === 'p') {
        handlers.onToggleProjection();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers]);
}
