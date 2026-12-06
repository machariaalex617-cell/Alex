import React, { useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  Layers,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  Repeat,
  Scissors,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BUILTIN_SFX_CATALOG, studioAudioEngine } from '../engine/audioEngine';
import { MOTION_PRESETS, type ShapeAnimationPresetKey } from '../engine/interpolation';
import { putOfflineAsset } from '../services/offlineStore';
import { aiService } from '../ai/aiService';
import type {
  AudioClipEntry,
  BuiltinSfxId,
  CameraKeyframeEntry,
  InterpolationMode,
  KeyframeEntry,
  StageShapeObject,
} from '../types/studio';

interface TimelineDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  currentFrame: number;
  durationFrames: number;
  fps: number;
  isPlaying: boolean;
  loopPlayback: boolean;
  autoKey: boolean;
  showOnionSkin: boolean;
  keyframes: KeyframeEntry[];
  shapeKeyframes?: KeyframeEntry[];
  stageShapes?: StageShapeObject[];
  selectedObjectId?: string | null;
  cameraKeyframes?: CameraKeyframeEntry[];
  animateCamera?: boolean;
  audioClips: AudioClipEntry[];
  isGeneratingMotion: boolean;
  onScrubFrame: (frame: number) => void;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onToggleAutoKey: () => void;
  onToggleOnionSkin: () => void;
  onChangeFps: (fps: number) => void;
  onRecordKeyframe: () => void;
  onDeleteKeyframe: (id: string) => void;
  onChangeInterpolation: (id: string, mode: InterpolationMode) => void;
  onApplyMotionPreset: (presetKey: string) => void;
  onGenerateAIMotion: (prompt: string) => Promise<void>;
  onRecordShapeKeyframe?: () => void;
  onApplyShapeMotionPreset?: (preset: ShapeAnimationPresetKey) => void;
  onRecordCameraKeyframe?: () => void;
  onDeleteCameraKeyframe?: (id: string) => void;
  onToggleAnimateCamera?: () => void;
  onUpdateAudioClips: (clips: AudioClipEntry[]) => void;
  onExportGLB: () => void;
}

export const TimelineDock: React.FC<TimelineDockProps> = ({
  collapsed,
  onToggleCollapse,
  currentFrame,
  durationFrames,
  fps,
  isPlaying,
  loopPlayback,
  autoKey,
  showOnionSkin,
  keyframes,
  shapeKeyframes,
  stageShapes = [],
  selectedObjectId = null,
  cameraKeyframes = [],
  animateCamera = true,
  audioClips,
  isGeneratingMotion,
  onScrubFrame,
  onTogglePlay,
  onToggleLoop,
  onToggleAutoKey,
  onToggleOnionSkin,
  onChangeFps,
  onRecordKeyframe,
  onDeleteKeyframe,
  onChangeInterpolation,
  onApplyMotionPreset,
  onGenerateAIMotion,
  onRecordShapeKeyframe,
  onApplyShapeMotionPreset,
  onRecordCameraKeyframe,
  onDeleteCameraKeyframe,
  onToggleAnimateCamera,
  onUpdateAudioClips,
  onExportGLB,
}) => {
  const [motionPrompt, setMotionPrompt] = useState('');
  const [showAudioCreator, setShowAudioCreator] = useState<'none' | 'tts' | 'sfx'>('none');
  const [ttsText, setTtsText] = useState('');
  const [ttsVoice, setTtsVoice] = useState('Kore');
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [selectedAudioId, setSelectedAudioId] = useState<string | null>(null);
  const [isRecordingMic, setIsRecordingMic] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micChunksRef = useRef<Blob[]>([]);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const voiceInputRef = useRef<HTMLInputElement | null>(null);
  const sfxInputRef = useRef<HTMLInputElement | null>(null);

  const activeKeyframe = keyframes.find((k) => Math.round(k.frame) === Math.round(currentFrame));
  const selectedShape = stageShapes.find((s) => s.id === selectedObjectId) || null;
  const effectiveShapeKfs = (shapeKeyframes ?? keyframes).filter(
    (k) => k.objectTransforms && Object.keys(k.objectTransforms).length > 0
  );
  const activeCameraKf = cameraKeyframes.find(
    (c) => Math.round(c.frame) === Math.round(currentFrame)
  );
  const selectedClip = audioClips.find((c) => c.id === selectedAudioId) || null;

  const formatTimecode = (f: number) => {
    const secs = Math.floor(f / Math.max(1, fps));
    const remFrames = Math.round(f % Math.max(1, fps));
    return `${String(secs).padStart(2, '0')}:${String(remFrames).padStart(2, '0')}`;
  };

  const handleRulerPointer = (clientX: number) => {
    const el = rulerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onScrubFrame(Math.round(ratio * durationFrames));
  };

  const handleGenerateTts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ttsText.trim()) return;
    setTtsLoading(true);
    setTtsError(null);
    try {
      const data = await aiService.generateSpeechTts({
        text: ttsText.trim(),
        voiceName: ttsVoice,
      });

      const assetId = `tts_${Date.now()}`;
      await putOfflineAsset({
        id: assetId,
        kind: 'audio-clip',
        name: `${ttsVoice}: ${ttsText.slice(0, 24)}`,
        mimeType: 'audio/wav',
        dataUrl: data.audioDataUrl,
        updatedAtMs: Date.now(),
      });

      const approxFrames = Math.max(18, Math.min(durationFrames, Math.round((ttsText.length / 11) * fps)));
      const newClip: AudioClipEntry = {
        id: `ac_${Date.now()}`,
        lane: 'voice',
        label: `${ttsVoice} · ${ttsText.slice(0, 18)}`,
        startFrame: currentFrame,
        durationFrames: approxFrames,
        volume: 1,
        muted: false,
        sourceKind: 'ai-tts',
        assetId,
        voiceName: data.voiceName || ttsVoice,
        transcript: ttsText.trim(),
      };
      onUpdateAudioClips([...audioClips, newClip]);
      setSelectedAudioId(newClip.id);
      setTtsText('');
      setShowAudioCreator('none');
      void studioAudioEngine.previewClip(newClip);
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'TTS error');
    } finally {
      setTtsLoading(false);
    }
  };

  const handleAddBuiltinSfx = (sfxId: BuiltinSfxId, label: string, durationSec: number) => {
    const durFrames = Math.max(8, Math.round(durationSec * fps));
    const newClip: AudioClipEntry = {
      id: `sfx_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      lane: 'sfx',
      label,
      startFrame: currentFrame,
      durationFrames: durFrames,
      volume: 0.9,
      muted: false,
      sourceKind: 'builtin-sfx',
      builtinSfxId: sfxId,
    };
    onUpdateAudioClips([...audioClips, newClip]);
    setSelectedAudioId(newClip.id);
    setShowAudioCreator('none');
    void studioAudioEngine.previewClip(newClip);
  };

  const handleToggleMic = async () => {
    if (isRecordingMic && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingMic(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      micChunksRef.current = [];
      const startAtFrame = currentFrame;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) micChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        try {
          const blob = new Blob(micChunksRef.current, { type: rec.mimeType || 'audio/webm' });
          const buffer = await blob.arrayBuffer();
          const assetId = `mic_${Date.now()}`;
          await putOfflineAsset({
            id: assetId,
            kind: 'audio-clip',
            name: 'Mic Voiceover',
            mimeType: blob.type,
            buffer,
            updatedAtMs: Date.now(),
          });
          const durFrames = await getAudioBufferDurationFrames(buffer);
          const newClip: AudioClipEntry = {
            id: `ac_${Date.now()}`,
            lane: 'voice',
            label: 'Mic Recording',
            startFrame: startAtFrame,
            durationFrames: Math.min(durationFrames, durFrames),
            volume: 1,
            muted: false,
            sourceKind: 'mic-recording',
            assetId,
          };
          onUpdateAudioClips([...audioClips, newClip]);
          setSelectedAudioId(newClip.id);
        } catch (err) {
          setTtsError(err instanceof Error ? err.message : 'Could not save microphone recording.');
        }
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setIsRecordingMic(true);
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Microphone permission denied.');
    }
  };

  const getAudioBufferDurationFrames = async (buffer: ArrayBuffer): Promise<number> => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const tempCtx = new AudioCtx();
      const decoded = await tempCtx.decodeAudioData(buffer.slice(0));
      const durSec = decoded.duration;
      void tempCtx.close();
      return Math.max(6, Math.round(durSec * fps));
    } catch {
      return Math.min(durationFrames, Math.round(2 * fps));
    }
  };

  const handleUploadVoice = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const assetId = `voice_${Date.now()}`;
      await putOfflineAsset({
        id: assetId,
        kind: 'audio-clip',
        name: file.name,
        mimeType: file.type || 'audio/mpeg',
        buffer,
        updatedAtMs: Date.now(),
      });
      const durFrames = await getAudioBufferDurationFrames(buffer);
      const newClip: AudioClipEntry = {
        id: `ac_voice_${Date.now()}`,
        lane: 'voice',
        label: `Voice: ${file.name.replace(/\.[^.]+$/, '').slice(0, 18)}`,
        startFrame: currentFrame,
        durationFrames: Math.min(durationFrames, durFrames),
        volume: 1.0,
        muted: false,
        sourceKind: 'uploaded-audio',
        assetId,
      };
      onUpdateAudioClips([...audioClips, newClip]);
      setSelectedAudioId(newClip.id);
      void studioAudioEngine.previewClip(newClip);
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Could not load uploaded voice file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadSfx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const assetId = `sfx_${Date.now()}`;
      await putOfflineAsset({
        id: assetId,
        kind: 'audio-clip',
        name: file.name,
        mimeType: file.type || 'audio/mpeg',
        buffer,
        updatedAtMs: Date.now(),
      });
      const durFrames = await getAudioBufferDurationFrames(buffer);
      const newClip: AudioClipEntry = {
        id: `ac_sfx_${Date.now()}`,
        lane: 'sfx',
        label: `SFX: ${file.name.replace(/\.[^.]+$/, '').slice(0, 18)}`,
        startFrame: currentFrame,
        durationFrames: Math.min(durationFrames, durFrames),
        volume: 0.9,
        muted: false,
        sourceKind: 'uploaded-audio',
        assetId,
      };
      onUpdateAudioClips([...audioClips, newClip]);
      setSelectedAudioId(newClip.id);
      void studioAudioEngine.previewClip(newClip);
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Could not load uploaded SFX file.');
    } finally {
      e.target.value = '';
    }
  };

  const nudgeSelectedClip = (deltaFrames: number) => {
    if (!selectedClip) return;
    onUpdateAudioClips(
      audioClips.map((c) =>
        c.id === selectedClip.id
          ? { ...c, startFrame: Math.max(0, Math.min(durationFrames - 4, c.startFrame + deltaFrames)) }
          : c
      )
    );
  };

  const splitSelectedClipAtPlayhead = () => {
    if (!selectedClip) return;
    if (
      currentFrame <= selectedClip.startFrame + 2 ||
      currentFrame >= selectedClip.startFrame + selectedClip.durationFrames - 2
    ) {
      return;
    }
    const leftDur = currentFrame - selectedClip.startFrame;
    const rightDur = selectedClip.durationFrames - leftDur;
    const updated = audioClips.flatMap((c) =>
      c.id === selectedClip.id
        ? [
            { ...c, durationFrames: leftDur },
            {
              ...c,
              id: `${c.id}_split_${Date.now()}`,
              label: `${c.label} (2)`,
              startFrame: currentFrame,
              durationFrames: rightDur,
            },
          ]
        : [c]
    );
    onUpdateAudioClips(updated);
  };

  const renderTrackClips = (lane: 'voice' | 'sfx') => {
    const laneClips = audioClips.filter((c) => c.lane === lane);
    return laneClips.map((clip) => {
      const leftPct = (clip.startFrame / Math.max(1, durationFrames)) * 100;
      const widthPct = Math.max(4, (clip.durationFrames / Math.max(1, durationFrames)) * 100);
      const isSelected = clip.id === selectedAudioId;
      return (
        <button
          key={clip.id}
          type="button"
          onClick={() => {
            setSelectedAudioId(clip.id);
            void studioAudioEngine.previewClip(clip);
          }}
          style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
          className={`absolute top-1 bottom-1 rounded px-2 text-left text-[11px] font-medium truncate flex items-center gap-1.5 border transition-colors ${
            lane === 'voice'
              ? isSelected
                ? 'bg-sky-500/35 border-sky-400 text-sky-100'
                : 'bg-sky-500/20 border-sky-500/40 text-sky-200 hover:bg-sky-500/30'
              : isSelected
              ? 'bg-emerald-500/35 border-emerald-400 text-emerald-100'
              : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/30'
          } ${clip.muted ? 'opacity-45' : ''}`}
        >
          <span className="truncate">{clip.label}</span>
        </button>
      );
    });
  };

  return (
    <div className="relative z-20 flex flex-col items-center w-full pointer-events-none">
      {/* Collapse / Expand Lip */}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-t-lg bg-[#1b1d22] border border-b-0 border-white/10 text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
      >
        {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        <span className="whitespace-nowrap">
          {collapsed ? `Timeline · f${currentFrame}` : 'Hide Timeline'}
        </span>
      </button>

      {!collapsed && (
        <div className="pointer-events-auto w-full bg-[#181a20] border-t border-white/10 px-3 py-2.5 space-y-2">
          {/* Top Transport & Motion Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onScrubFrame(0)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[#242730] text-slate-300 hover:text-white"
                title="Jump to Start"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                className="min-h-[36px] px-3 flex items-center gap-1.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition-colors"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                onClick={() => onScrubFrame(durationFrames)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[#242730] text-slate-300 hover:text-white"
                title="Jump to End"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleLoop}
                className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border text-xs ${
                  loopPlayback
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                    : 'bg-[#242730] border-transparent text-slate-400 hover:text-slate-200'
                }`}
                title="Loop Playback"
              >
                <Repeat className="w-4 h-4" />
              </button>

              <div className="px-2.5 py-1 rounded-lg bg-[#131417] border border-white/10 font-mono text-xs text-slate-200 whitespace-nowrap">
                f{currentFrame} / {durationFrames} · {formatTimecode(currentFrame)}
              </div>
            </div>

            {/* Keyframe + Curve + Onion + Export */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onRecordKeyframe}
                className="min-h-[36px] px-2.5 flex items-center gap-1.5 rounded-lg bg-[#242730] border border-amber-500/40 text-amber-300 hover:bg-amber-500/15 text-xs font-medium whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{activeKeyframe ? 'Update Key' : 'Set Keyframe'}</span>
              </button>

              {selectedShape && onRecordShapeKeyframe && (
                <button
                  type="button"
                  onClick={onRecordShapeKeyframe}
                  className="min-h-[36px] px-2.5 flex items-center gap-1.5 rounded-lg bg-[#242730] border border-fuchsia-400/40 text-fuchsia-300 hover:bg-fuchsia-500/15 text-xs font-medium whitespace-nowrap"
                  title={`Keyframe transform, morph & glow for ${selectedShape.name}`}
                >
                  <Box className="w-3.5 h-3.5" />
                  <span>+ Key Shape</span>
                </button>
              )}

              {onRecordCameraKeyframe && (
                <button
                  type="button"
                  onClick={onRecordCameraKeyframe}
                  className="min-h-[36px] px-2.5 flex items-center gap-1.5 rounded-lg bg-[#242730] border border-cyan-400/40 text-cyan-300 hover:bg-cyan-500/15 text-xs font-medium whitespace-nowrap"
                  title="Keyframe current 3D viewport camera angle & FOV"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>{activeCameraKf ? 'Update Cam' : '+ Key Cam'}</span>
                </button>
              )}

              {activeCameraKf && onDeleteCameraKeyframe && (
                <button
                  type="button"
                  onClick={() => onDeleteCameraKeyframe(activeCameraKf.id)}
                  className="min-h-[36px] px-2 flex items-center justify-center rounded-lg bg-[#242730] border border-cyan-500/30 text-rose-400 hover:bg-rose-500/15 text-xs"
                  title="Delete Camera Keyframe at Playhead"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}

              {cameraKeyframes.length > 0 && onToggleAnimateCamera && (
                <button
                  type="button"
                  onClick={onToggleAnimateCamera}
                  className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium border whitespace-nowrap ${
                    animateCamera
                      ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                      : 'bg-[#242730] border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                  title="Follow animated camera keyframes during scrub & playback"
                >
                  Cam Lock
                </button>
              )}

              {activeKeyframe && (
                <>
                  <select
                    value={activeKeyframe.interpolation}
                    onChange={(e) =>
                      onChangeInterpolation(activeKeyframe.id, e.target.value as InterpolationMode)
                    }
                    className="h-[36px] px-2 rounded-lg bg-[#242730] border border-white/10 text-xs text-slate-200"
                    title="Smooth Motion Interpolation Curve"
                  >
                    <option value="cubic">Smooth Cubic</option>
                    <option value="easeInOut">Ease In-Out</option>
                    <option value="overshoot">Bounce Overshoot</option>
                    <option value="linear">Linear</option>
                    <option value="step">Step Hold</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => onDeleteKeyframe(activeKeyframe.id)}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[#242730] text-rose-400 hover:bg-rose-500/15"
                    title="Delete Keyframe"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={onToggleAutoKey}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium border whitespace-nowrap ${
                  autoKey
                    ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                    : 'bg-[#242730] border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                Auto-Key
              </button>

              <button
                type="button"
                onClick={onToggleOnionSkin}
                className={`min-h-[36px] px-2.5 flex items-center gap-1 rounded-lg text-xs font-medium border whitespace-nowrap ${
                  showOnionSkin
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                    : 'bg-[#242730] border-transparent text-slate-400 hover:text-slate-200'
                }`}
                title="Onion Skin Ghost Pose"
              >
                <Layers className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Onion</span>
              </button>

              <select
                value={fps}
                onChange={(e) => onChangeFps(Number(e.target.value))}
                className="h-[36px] px-2 rounded-lg bg-[#242730] border border-white/10 text-xs font-mono text-slate-200"
              >
                <option value={24}>24 fps</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>

              <button
                type="button"
                onClick={onExportGLB}
                className="min-h-[36px] px-2.5 flex items-center gap-1.5 rounded-lg bg-[#242730] border border-white/10 text-slate-200 hover:bg-[#2f3440] text-xs font-medium whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-sky-400" />
                <span>Export .GLB</span>
              </button>
            </div>
          </div>

          {/* CapCut-Style Quick Presets + AI Motion + Voice & SFX Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="text-[11px] text-slate-400 whitespace-nowrap mr-1">Motion:</span>
              {Object.entries(MOTION_PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onApplyMotionPreset(key)}
                  className="px-2.5 py-1 rounded-md bg-[#242730] hover:bg-[#2f3340] text-[11px] font-medium text-slate-200 whitespace-nowrap shrink-0"
                >
                  {preset.label}
                </button>
              ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (motionPrompt.trim()) {
                    void onGenerateAIMotion(motionPrompt.trim());
                    setMotionPrompt('');
                  }
                }}
                className="flex items-center gap-1 ml-1"
              >
                <input
                  type="text"
                  value={motionPrompt}
                  onChange={(e) => setMotionPrompt(e.target.value)}
                  placeholder="AI motion prompt (e.g. agile backflip)..."
                  className="h-7 w-44 sm:w-56 px-2.5 rounded-md bg-[#131417] border border-white/10 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={isGeneratingMotion || !motionPrompt.trim()}
                  className="h-7 px-2.5 rounded-md bg-sky-500 text-slate-950 font-semibold text-[11px] flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{isGeneratingMotion ? 'Rigging...' : 'Animate'}</span>
                </button>
              </form>
              {selectedShape && onApplyShapeMotionPreset && (
                <div className="flex items-center gap-1 ml-2 pl-2 border-l border-white/10">
                  <span className="text-[11px] text-fuchsia-300 whitespace-nowrap">Shape:</span>
                  {(
                    [
                      { id: 'levitate', label: 'Levitate' },
                      { id: 'squash-bounce', label: 'Bounce' },
                      { id: 'orbit', label: 'Orbit' },
                      { id: 'pulse-morph', label: 'Morph' },
                      { id: 'pendulum', label: 'Pendulum' },
                    ] as Array<{ id: ShapeAnimationPresetKey; label: string }>
                  ).map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => onApplyShapeMotionPreset(sp.id)}
                      className="px-2 py-1 rounded-md bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-400/30 text-[10px] font-medium text-fuchsia-200 whitespace-nowrap shrink-0"
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* CapCut Audio / Voice / SFX Controls */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setShowAudioCreator(showAudioCreator === 'tts' ? 'none' : 'tts')}
                className={`h-7 px-2.5 rounded-md text-[11px] font-medium flex items-center gap-1 border whitespace-nowrap ${
                  showAudioCreator === 'tts'
                    ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : 'bg-[#242730] border-white/10 text-slate-200 hover:bg-[#2f3340]'
                }`}
              >
                <Volume2 className="w-3 h-3 text-sky-400" />
                <span>AI Voice</span>
              </button>
              <button
                type="button"
                onClick={handleToggleMic}
                className={`h-7 px-2.5 rounded-md text-[11px] font-medium flex items-center gap-1 border whitespace-nowrap ${
                  isRecordingMic
                    ? 'bg-rose-500 text-white border-rose-400'
                    : 'bg-[#242730] border-white/10 text-slate-200 hover:bg-[#2f3340]'
                }`}
              >
                {isRecordingMic ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3 text-rose-400" />}
                <span>{isRecordingMic ? 'Stop Mic' : 'Record'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAudioCreator(showAudioCreator === 'sfx' ? 'none' : 'sfx')}
                className={`h-7 px-2.5 rounded-md text-[11px] font-medium flex items-center gap-1 border whitespace-nowrap ${
                  showAudioCreator === 'sfx'
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-[#242730] border-white/10 text-slate-200 hover:bg-[#2f3340]'
                }`}
              >
                <Film className="w-3 h-3 text-emerald-400" />
                <span>SFX</span>
              </button>
              <button
                type="button"
                onClick={() => voiceInputRef.current?.click()}
                className="h-7 px-2.5 rounded-md bg-[#242730] border border-sky-400/40 text-[11px] font-medium text-sky-200 hover:bg-[#2f3340] flex items-center gap-1 whitespace-nowrap"
                title="Upload your own character voice track with automatic lip-sync animation"
              >
                <Upload className="w-3 h-3 text-sky-400" />
                <span>Upload Voice</span>
              </button>
              <input
                ref={voiceInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={handleUploadVoice}
              />

              <button
                type="button"
                onClick={() => sfxInputRef.current?.click()}
                className="h-7 px-2.5 rounded-md bg-[#242730] border border-emerald-400/40 text-[11px] font-medium text-emerald-200 hover:bg-[#2f3340] flex items-center gap-1 whitespace-nowrap"
                title="Upload your own sound effects (impacts, footsteps, slashes, ambience)"
              >
                <Upload className="w-3 h-3 text-emerald-400" />
                <span>Upload SFX</span>
              </button>
              <input
                ref={sfxInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={handleUploadSfx}
              />
            </div>
          </div>

          {/* Inline AI Voice / SFX Drawer */}
          {showAudioCreator === 'tts' && (
            <form
              onSubmit={handleGenerateTts}
              className="flex flex-wrap items-center gap-2 p-2 rounded-lg bg-[#131417] border border-sky-500/30"
            >
              <select
                value={ttsVoice}
                onChange={(e) => setTtsVoice(e.target.value)}
                className="h-8 px-2 rounded bg-[#242730] text-xs text-slate-100 border border-white/10"
              >
                <option value="Kore">Kore (Bright Heroine)</option>
                <option value="Puck">Puck (Energetic Youth)</option>
                <option value="Zephyr">Zephyr (Calm Narrator)</option>
                <option value="Charon">Charon (Deep Rival)</option>
                <option value="Fenrir">Fenrir (Fierce Commander)</option>
              </select>
              <input
                type="text"
                value={ttsText}
                onChange={(e) => setTtsText(e.target.value)}
                placeholder='Type character dialogue (supports <laugh>, <gasp>)...'
                className="flex-1 min-w-[200px] h-8 px-2.5 rounded bg-[#242730] border border-white/10 text-xs text-slate-100"
              />
              <button
                type="submit"
                disabled={ttsLoading || !ttsText.trim()}
                className="h-8 px-3 rounded bg-sky-500 text-slate-950 font-semibold text-xs disabled:opacity-50"
              >
                {ttsLoading ? 'Generating...' : `Drop at f${currentFrame}`}
              </button>
              {ttsError && <span className="text-xs text-rose-400">{ttsError}</span>}
            </form>
          )}

          {showAudioCreator === 'sfx' && (
            <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-lg bg-[#131417] border border-emerald-500/30">
              <span className="text-[11px] text-emerald-300 font-medium mr-1">
                Drop SFX at f{currentFrame}:
              </span>
              {BUILTIN_SFX_CATALOG.map((sfx) => (
                <button
                  key={sfx.id}
                  type="button"
                  onClick={() => handleAddBuiltinSfx(sfx.id, sfx.label, sfx.durationSec)}
                  className="px-2.5 py-1 rounded bg-[#242730] hover:bg-emerald-500/20 border border-white/10 text-[11px] text-slate-100"
                >
                  {sfx.label}
                </button>
              ))}
            </div>
          )}

          {/* Selected Audio Clip Inspector Bar (CapCut Trim / Nudge / Split / Mute) */}
          {selectedClip && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#131417] border border-white/10 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-200">{selectedClip.label}</span>
                <span className="text-slate-400 font-mono text-[11px]">
                  f{selectedClip.startFrame}–f{selectedClip.startFrame + selectedClip.durationFrames}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => nudgeSelectedClip(-3)}
                  className="px-2 py-1 rounded bg-[#242730] text-slate-200 hover:bg-[#2f3440]"
                >
                  -3f
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelectedClip(3)}
                  className="px-2 py-1 rounded bg-[#242730] text-slate-200 hover:bg-[#2f3440]"
                >
                  +3f
                </button>
                <button
                  type="button"
                  onClick={splitSelectedClipAtPlayhead}
                  className="px-2 py-1 rounded bg-[#242730] text-slate-200 hover:bg-[#2f3440] flex items-center gap-1"
                  title="Split clip at playhead"
                >
                  <Scissors className="w-3 h-3" />
                  <span>Split</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAudioClips(
                      audioClips.map((c) => (c.id === selectedClip.id ? { ...c, muted: !c.muted } : c))
                    )
                  }
                  className="px-2 py-1 rounded bg-[#242730] text-slate-200 hover:bg-[#2f3440]"
                  title="Toggle Mute"
                >
                  {selectedClip.muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateAudioClips(audioClips.filter((c) => c.id !== selectedClip.id));
                    setSelectedAudioId(null);
                  }}
                  className="px-2 py-1 rounded bg-[#242730] text-rose-400 hover:bg-rose-500/15"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Multi-Track CapCut-Style Timeline Grid */}
          <div className="space-y-1 select-none">
            {/* Scrubbable Frame Ruler */}
            <div className="flex items-center gap-2">
              <div className="w-16 shrink-0 text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                Frames
              </div>
              <div
                ref={rulerRef}
                onPointerDown={(e) => {
                  handleRulerPointer(e.clientX);
                  const onMove = (ev: PointerEvent) => handleRulerPointer(ev.clientX);
                  const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                  };
                  window.addEventListener('pointermove', onMove);
                  window.addEventListener('pointerup', onUp);
                }}
                className="relative flex-1 h-6 bg-[#131417] rounded border border-white/10 cursor-ew-resize overflow-hidden"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((pct) => (
                  <span
                    key={pct}
                    style={{ left: `${pct * 100}%` }}
                    className="absolute top-1 -translate-x-1/2 text-[10px] font-mono text-slate-500 pointer-events-none"
                  >
                    {Math.round(pct * durationFrames)}
                  </span>
                ))}
                {/* Playhead Needle */}
                <div
                  style={{ left: `${(currentFrame / Math.max(1, durationFrames)) * 100}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-400 pointer-events-none"
                />
              </div>
            </div>

            {/* Track 1: 3D Pose Keyframes */}
            <div className="flex items-center gap-2">
              <div className="w-16 shrink-0 text-[11px] font-medium text-amber-300 truncate">
                Pose Keys
              </div>
              <div className="relative flex-1 h-7 bg-[#131417] rounded border border-white/10 overflow-hidden">
                {keyframes.map((kf) => {
                  const pct = (kf.frame / Math.max(1, durationFrames)) * 100;
                  const isCurrent = Math.round(kf.frame) === Math.round(currentFrame);
                  return (
                    <button
                      key={kf.id}
                      type="button"
                      onClick={() => onScrubFrame(kf.frame)}
                      style={{ left: `${pct}%` }}
                      title={`Keyframe @ f${kf.frame} (${kf.interpolation})`}
                      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rotate-45 border transition-transform ${
                        isCurrent
                          ? 'bg-amber-400 border-white scale-125'
                          : 'bg-amber-500/80 border-amber-200 hover:scale-125'
                      }`}
                    />
                  );
                })}
                <div
                  style={{ left: `${(currentFrame / Math.max(1, durationFrames)) * 100}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-400/60 pointer-events-none"
                />
              </div>
            </div>

            {/* Track 1B: Axumi Shape & Object Keyframes (only shown when shapes or shape keys exist) */}
            {(stageShapes.length > 0 || effectiveShapeKfs.length > 0) && (
              <div className="flex items-center gap-2">
                <div className="w-16 shrink-0 text-[11px] font-medium text-fuchsia-300 truncate">
                  Shape Keys
                </div>
                <div className="relative flex-1 h-6 bg-[#131417] rounded border border-white/10 overflow-hidden">
                  {effectiveShapeKfs.map((kf) => {
                    const pct = (kf.frame / Math.max(1, durationFrames)) * 100;
                    const isCurrent = Math.round(kf.frame) === Math.round(currentFrame);
                    const objCount = Object.keys(kf.objectTransforms || {}).length;
                    return (
                      <button
                        key={`shape_${kf.id}`}
                        type="button"
                        onClick={() => onScrubFrame(kf.frame)}
                        style={{ left: `${pct}%` }}
                        title={`Shape Key @ f${kf.frame} (${objCount} object${objCount === 1 ? '' : 's'})`}
                        className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border transition-transform ${
                          isCurrent
                            ? 'bg-fuchsia-400 border-white scale-125'
                            : 'bg-fuchsia-500/80 border-fuchsia-200 hover:scale-125'
                        }`}
                      />
                    );
                  })}
                  <div
                    style={{ left: `${(currentFrame / Math.max(1, durationFrames)) * 100}%` }}
                    className="absolute top-0 bottom-0 w-0.5 bg-amber-400/60 pointer-events-none"
                  />
                </div>
              </div>
            )}

            {/* Track 1C: Animated Axumi Camera Keyframes */}
            {cameraKeyframes.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="w-16 shrink-0 text-[11px] font-medium text-cyan-300 truncate">
                  Camera
                </div>
                <div className="relative flex-1 h-6 bg-[#131417] rounded border border-white/10 overflow-hidden">
                  {cameraKeyframes.map((ck) => {
                    const pct = (ck.frame / Math.max(1, durationFrames)) * 100;
                    const isCurrent = Math.round(ck.frame) === Math.round(currentFrame);
                    return (
                      <button
                        key={ck.id}
                        type="button"
                        onClick={() => onScrubFrame(ck.frame)}
                        style={{ left: `${pct}%` }}
                        title={`Camera Key @ f${ck.frame} (FOV ${Math.round(ck.fov ?? 45)}°)`}
                        className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border transition-transform ${
                          isCurrent
                            ? 'bg-cyan-300 border-white scale-125'
                            : 'bg-cyan-500/80 border-cyan-200 hover:scale-125'
                        }`}
                      />
                    );
                  })}
                  <div
                    style={{ left: `${(currentFrame / Math.max(1, durationFrames)) * 100}%` }}
                    className="absolute top-0 bottom-0 w-0.5 bg-amber-400/60 pointer-events-none"
                  />
                </div>
              </div>
            )}

            {/* Track 2: Voice & Dialogue */}
            <div className="flex items-center gap-2">
              <div className="w-16 shrink-0 text-[11px] font-medium text-sky-300 truncate">
                Voice
              </div>
              <div className="relative flex-1 h-7 bg-[#131417] rounded border border-white/10 overflow-hidden">
                {renderTrackClips('voice')}
                <div
                  style={{ left: `${(currentFrame / Math.max(1, durationFrames)) * 100}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-400/60 pointer-events-none"
                />
              </div>
            </div>

            {/* Track 3: SFX */}
            <div className="flex items-center gap-2">
              <div className="w-16 shrink-0 text-[11px] font-medium text-emerald-300 truncate">
                SFX
              </div>
              <div className="relative flex-1 h-7 bg-[#131417] rounded border border-white/10 overflow-hidden">
                {renderTrackClips('sfx')}
                <div
                  style={{ left: `${(currentFrame / Math.max(1, durationFrames)) * 100}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-400/60 pointer-events-none"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
