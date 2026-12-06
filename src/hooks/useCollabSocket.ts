import { useEffect, useRef, useState } from 'react';
import type { BoneRotationEuler, CollaboratorPresence, DeviceType } from '../types/studio';

interface CollabOptions {
  projectId: string;
  uid: string;
  displayName: string;
  device: DeviceType;
  enabled: boolean;
  onRemotePose?: (boneId: string, rotation: BoneRotationEuler) => void;
  onRemoteScrub?: (frame: number, senderName: string) => void;
  onRemoteSyncNotice?: (kind: string, message?: string) => void;
}

const AVATAR_COLORS = ['#38BDF8', '#F59E0B', '#34D399', '#A78BFA', '#FB7185'];

export function useCollabSocket(opts: CollabOptions) {
  const [connected, setConnected] = useState(false);
  const [members, setMembers] = useState<CollaboratorPresence[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const clientIdRef = useRef(`c_${Math.random().toString(36).slice(2, 9)}`);
  const colorRef = useRef(AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]);
  const callbacksRef = useRef(opts);
  callbacksRef.current = opts;

  useEffect(() => {
    if (!opts.enabled || !opts.projectId) {
      setConnected(false);
      setMembers([]);
      return;
    }

    let closedByEffect = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closedByEffect) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        ws.send(
          JSON.stringify({
            type: 'room:join',
            projectId: callbacksRef.current.projectId,
            clientId: clientIdRef.current,
            uid: callbacksRef.current.uid,
            displayName: callbacksRef.current.displayName,
            device: callbacksRef.current.device,
            color: colorRef.current,
          })
        );
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type: string;
            members?: CollaboratorPresence[];
            boneId?: string;
            rotation?: BoneRotationEuler;
            frame?: number;
            senderName?: string;
            message?: string;
          };
          if (msg.type === 'presence:update' && msg.members) {
            setMembers(msg.members);
          } else if (msg.type === 'pose:delta' && msg.boneId && msg.rotation) {
            callbacksRef.current.onRemotePose?.(msg.boneId, msg.rotation);
          } else if (msg.type === 'timeline:scrub' && typeof msg.frame === 'number') {
            callbacksRef.current.onRemoteScrub?.(msg.frame, msg.senderName || 'Teammate');
          } else if (
            msg.type === 'version:created' ||
            msg.type === 'version:reverted' ||
            msg.type === 'comment:added' ||
            msg.type === 'project:synced'
          ) {
            callbacksRef.current.onRemoteSyncNotice?.(msg.type, msg.message);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
        if (!closedByEffect) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [opts.enabled, opts.projectId, opts.uid, opts.displayName]);

  const sendEvent = (payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          ...payload,
          projectId: callbacksRef.current.projectId,
          clientId: clientIdRef.current,
          senderName: callbacksRef.current.displayName,
        })
      );
    }
  };

  return {
    connected,
    members,
    clientId: clientIdRef.current,
    sendPoseDelta: (boneId: string, rotation: BoneRotationEuler) =>
      sendEvent({ type: 'pose:delta', boneId, rotation }),
    sendTimelineScrub: (frame: number) => sendEvent({ type: 'timeline:scrub', frame }),
    sendSyncNotice: (type: 'version:created' | 'version:reverted' | 'comment:added' | 'project:synced', message?: string) =>
      sendEvent({ type, message }),
  };
}
