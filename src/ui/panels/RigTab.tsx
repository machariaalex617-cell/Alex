import React, { useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  FlipHorizontal,
  Paintbrush,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { BONE_LABELS, STANDARD_BONE_IDS } from '../../engine/characterBuilder';
import { MOTION_PRESETS } from '../../engine/interpolation';
import { CHARACTER_SIZE_PRESETS, profileFromCharacter } from '../../engine/retargeter';
import type {
  BoneRotationEuler,
  CharacterSizeProfile,
  RigProfile,
  SculptBrushMode,
} from '../../types/studio';
import { RIG_PROFILE_OPTIONS, type StudioPanelsProps } from './studioPanelTypes';

export const RigTab: React.FC<StudioPanelsProps> = (props) => {
  const {
    project,
    castList,
    activeCharacter,
    sculptTool,
    hasSculptDeltas,
    selectedBoneId,
    selectedPartId = null,
    currentPoseRotations,
    offlineProjects,
  } = props;

  const [rigSubMode, setRigSubMode] = useState<'pose' | 'sculpt' | 'transfer'>('pose');
  const [rigBusy, setRigBusy] = useState(false);
  const [skeletonProfileChoice, setSkeletonProfileChoice] = useState<RigProfile>(
    activeCharacter.rigProfile || 'biped-hero'
  );

  const [transferSource, setTransferSource] = useState<string>('preset:walk');
  const [sourceSizeId, setSourceSizeId] = useState<string>('standard');
  const [targetSizeId, setTargetSizeId] = useState<string>('current');
  const [customTargetScale, setCustomTargetScale] = useState<number>(1.0);
  const [matchStride, setMatchStride] = useState(true);
  const [armClearance, setArmClearance] = useState(true);
  const [massInertia, setMassInertia] = useState(1.0);
  const [resizeCharOnTransfer, setResizeCharOnTransfer] = useState(true);
  const [transferBusy, setTransferBusy] = useState(false);

  const selectedEuler = currentPoseRotations[selectedBoneId] || [0, 0, 0];
  const radToDeg = (r: number) => Math.round((r * 180) / Math.PI);
  const degToRad = (d: number) => (d * Math.PI) / 180;

  return (
    <>
      <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#131417] border border-white/10">
        <button
          type="button"
          onClick={() => {
            setRigSubMode('pose');
            if (sculptTool.enabled) {
              props.onUpdateSculptTool({ ...sculptTool, enabled: false });
            }
          }}
          className={`py-1.5 rounded text-[11px] font-medium ${
            rigSubMode === 'pose'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Pose Rig
        </button>
        <button
          type="button"
          onClick={() => {
            setRigSubMode('sculpt');
            props.onUpdateSculptTool({ ...sculptTool, enabled: true });
          }}
          className={`py-1.5 rounded text-[11px] font-medium ${
            rigSubMode === 'sculpt'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          3D Sculpt
        </button>
        <button
          type="button"
          onClick={() => {
            setRigSubMode('transfer');
            if (sculptTool.enabled) {
              props.onUpdateSculptTool({ ...sculptTool, enabled: false });
            }
          }}
          className={`py-1.5 rounded text-[11px] font-medium ${
            rigSubMode === 'transfer'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Size Transfer
        </button>
      </div>

      {rigSubMode === 'pose' && (
        <>
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-200">3D Skeleton &amp; Auto-Rig</h3>
              <button
                type="button"
                onClick={props.onToggleRigXray}
                className={`px-2 py-1 rounded text-[11px] font-medium border flex items-center gap-1 ${
                  props.showRigXray
                    ? 'bg-sky-500/20 border-sky-400/60 text-sky-300'
                    : 'bg-[#242730] border-white/10 text-slate-400'
                }`}
              >
                {props.showRigXray ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                <span>{props.showRigXray ? 'Skeleton On' : 'Skeleton Off'}</span>
              </button>
            </div>

            <div className="rounded-lg bg-[#131417] border border-white/10 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Active 3D Fit</span>
                <span className="text-amber-300 font-medium">
                  {activeCharacter.sourceType === 'uploaded-model'
                    ? '17-Bone Skinned Mesh'
                    : '17-Bone Procedural Rig'}
                </span>
              </div>
              <div className="grid grid-cols-[1fr_auto] gap-1.5">
                <select
                  value={skeletonProfileChoice}
                  onChange={(e) => setSkeletonProfileChoice(e.target.value as RigProfile)}
                  aria-label="Skeleton Template Profile"
                  className="h-9 px-2 rounded-lg bg-[#1b1d22] border border-white/10 text-xs text-slate-100"
                >
                  {RIG_PROFILE_OPTIONS.map((rp) => (
                    <option key={rp.id} value={rp.id}>
                      {rp.label} Skeleton
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => props.onBuildSkeletonFor3D(skeletonProfileChoice)}
                  className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs whitespace-nowrap"
                >
                  Add / Fit Skeleton
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={rigBusy}
              onClick={async () => {
                setRigBusy(true);
                try {
                  await props.onRunAutoRig();
                } finally {
                  setRigBusy(false);
                }
              }}
              className="w-full min-h-[38px] rounded-lg bg-sky-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-sky-400 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{rigBusy ? 'Analyzing Skeleton...' : 'Run AI Auto-Rig & IK Fit'}</span>
            </button>
            <p className="text-[11px] text-slate-400 leading-relaxed bg-[#131417] p-2.5 rounded-lg border border-white/10">
              {project.rigData.riggingNotes}
            </p>
          </section>

          <hr className="border-white/10" />

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-200">
                Selected: <span className="text-amber-300">{BONE_LABELS[selectedBoneId] || selectedBoneId}</span>
              </h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={props.onMirrorPose}
                  className="px-2 py-1 rounded bg-[#242730] hover:bg-[#2d323f] text-[11px] text-slate-200 flex items-center gap-1"
                  title="Mirror Left/Right Pose"
                >
                  <FlipHorizontal className="w-3 h-3" />
                  <span>Mirror</span>
                </button>
                <button
                  type="button"
                  onClick={props.onResetPose}
                  className="px-2 py-1 rounded bg-[#242730] hover:bg-[#2d323f] text-[11px] text-slate-200 flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {(['X (Pitch)', 'Y (Yaw)', 'Z (Roll)'] as const).map((axisLabel, axisIdx) => {
              const deg = radToDeg(selectedEuler[axisIdx]);
              return (
                <div key={axisLabel} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-400">{axisLabel}</span>
                    <span className="font-mono text-slate-200">{deg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-160}
                    max={160}
                    value={deg}
                    onChange={(e) => {
                      const next: BoneRotationEuler = [...selectedEuler] as BoneRotationEuler;
                      next[axisIdx] = degToRad(Number(e.target.value));
                      props.onSetBoneEuler(selectedBoneId, next);
                    }}
                    className="w-full h-2 accent-amber-400"
                  />
                </div>
              );
            })}

            <div className="pt-1">
              <p className="text-[11px] text-slate-400 mb-1.5">
                Whole-Part IK (Move Between Joints)
              </p>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { id: 'mid_forearmL', label: 'L Elbow–Wrist' },
                    { id: 'mid_forearmR', label: 'R Elbow–Wrist' },
                    { id: 'mid_upperArmL', label: 'L Whole Arm' },
                    { id: 'mid_upperArmR', label: 'R Whole Arm' },
                    { id: 'mid_shinL', label: 'L Knee–Ankle' },
                    { id: 'mid_shinR', label: 'R Knee–Ankle' },
                    { id: 'mid_thighL', label: 'L Whole Leg' },
                    { id: 'mid_thighR', label: 'R Whole Leg' },
                  ] as const
                ).map((part) => (
                  <button
                    key={part.id}
                    type="button"
                    onClick={() => props.onSelectPart?.(part.id)}
                    className={`px-2 py-1.5 rounded text-left text-[11px] truncate border ${
                      selectedPartId === part.id
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-medium'
                        : 'bg-[#131417] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {part.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-1">
              <p className="text-[11px] text-slate-400 mb-1.5">Joint Hierarchy</p>
              <div className="grid grid-cols-2 gap-1">
                {STANDARD_BONE_IDS.map((bId) => (
                  <button
                    key={bId}
                    type="button"
                    onClick={() => {
                      props.onSelectPart?.(null);
                      props.onSelectBone(bId);
                    }}
                    className={`px-2 py-1.5 rounded text-left text-[11px] truncate border ${
                      !selectedPartId && selectedBoneId === bId
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-medium'
                        : 'bg-[#131417] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {BONE_LABELS[bId] || bId}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </>
      )}

      {rigSubMode === 'sculpt' && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Paintbrush className="w-3.5 h-3.5 text-amber-400" />
              <span>3D Mesh Sculpting</span>
            </h3>
            <button
              type="button"
              onClick={() =>
                props.onUpdateSculptTool({ ...sculptTool, enabled: !sculptTool.enabled })
              }
              className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                sculptTool.enabled
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-[#242730] text-slate-200 border-white/10'
              }`}
            >
              {sculptTool.enabled ? 'Sculpt Active' : 'Enable Sculpt'}
            </button>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Sculpt directly on {activeCharacter.name}&apos;s 3D meshes in the viewport. Drag on the model to shape; drag empty background to orbit.
          </p>

          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'inflate', label: 'Inflate / Clay' },
                { id: 'carve', label: 'Carve / Pinch' },
                { id: 'grab', label: 'Grab / Pull' },
                { id: 'smooth', label: 'Smooth' },
              ] as Array<{ id: SculptBrushMode; label: string }>
            ).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() =>
                  props.onUpdateSculptTool({ ...sculptTool, enabled: true, brush: b.id })
                }
                className={`py-2 px-2.5 rounded-lg text-xs font-medium border text-left ${
                  sculptTool.brush === b.id
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#131417] border-white/10 text-slate-300'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Brush Radius</span>
                <span className="font-mono text-slate-200">{sculptTool.radius.toFixed(2)}m</span>
              </div>
              <input
                type="range"
                min={0.04}
                max={0.28}
                step={0.01}
                value={sculptTool.radius}
                onChange={(e) =>
                  props.onUpdateSculptTool({ ...sculptTool, radius: Number(e.target.value) })
                }
                className="w-full h-2 accent-amber-400"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Brush Strength</span>
                <span className="font-mono text-slate-200">{Math.round(sculptTool.strength * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={sculptTool.strength}
                onChange={(e) =>
                  props.onUpdateSculptTool({ ...sculptTool, strength: Number(e.target.value) })
                }
                className="w-full h-2 accent-amber-400"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                props.onUpdateSculptTool({ ...sculptTool, mirrorX: !sculptTool.mirrorX })
              }
              className={`flex-1 py-2 rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 ${
                sculptTool.mirrorX
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-[#131417] border-white/10 text-slate-300'
              }`}
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
              <span>Mirror X: {sculptTool.mirrorX ? 'On' : 'Off'}</span>
            </button>
            <button
              type="button"
              disabled={!hasSculptDeltas}
              onClick={props.onResetSculpt}
              className="flex-1 py-2 rounded-lg bg-[#242730] border border-white/10 text-xs font-medium text-slate-200 hover:bg-[#2d323f] disabled:opacity-40 flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Sculpt</span>
            </button>
          </div>
        </section>
      )}

      {rigSubMode === 'transfer' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
              <span>Transfer Animation Across Sizes</span>
            </h3>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Retargets root strides, hip height, arm torso-clearance, and inertia between characters of different sizes.
          </p>

          <div className="space-y-2">
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">Source Animation</span>
              <select
                value={transferSource}
                onChange={(e) => setTransferSource(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-[#131417] border border-white/10 text-xs text-slate-100"
              >
                <optgroup label="Scene Cast Characters">
                  {castList.map((c) => (
                    <option key={c.id} value={`cast:${c.id}`}>
                      Cast: {c.character.name} ({c.keyframeCount} keys · {(c.character.proportions.heightScale || 1).toFixed(2)}x)
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Motion Library">
                  {Object.entries(MOTION_PRESETS).map(([key, mp]) => (
                    <option key={key} value={`preset:${key}`}>
                      Motion: {mp.label}
                    </option>
                  ))}
                </optgroup>
                {offlineProjects.length > 0 && (
                  <optgroup label="Saved Shots">
                    {offlineProjects.map((op) => (
                      <option key={op.id} value={`project:${op.id}`}>
                        Shot: {op.title} ({op.character.name})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Source Size</span>
                <select
                  value={sourceSizeId}
                  onChange={(e) => setSourceSizeId(e.target.value)}
                  className="w-full h-9 px-2 rounded-lg bg-[#131417] border border-white/10 text-[11px] text-slate-100"
                >
                  <option value="auto">Auto (From Source)</option>
                  {CHARACTER_SIZE_PRESETS.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Target Size</span>
                <select
                  value={targetSizeId}
                  onChange={(e) => {
                    const v = e.target.value;
                    setTargetSizeId(v);
                    const found = CHARACTER_SIZE_PRESETS.find((p) => p.id === v);
                    if (found) setCustomTargetScale(found.heightScale);
                    else if (v === 'current') setCustomTargetScale(activeCharacter.proportions.heightScale || 1);
                  }}
                  className="w-full h-9 px-2 rounded-lg bg-[#131417] border border-white/10 text-[11px] text-slate-100"
                >
                  <option value="current">
                    Active ({(activeCharacter.proportions.heightScale || 1).toFixed(2)}x)
                  </option>
                  {CHARACTER_SIZE_PRESETS.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.label}
                    </option>
                  ))}
                  <option value="custom">Custom Scale</option>
                </select>
              </label>
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Target Size Multiplier</span>
                <span className="font-mono text-amber-300">{customTargetScale.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.65}
                step={0.05}
                value={customTargetScale}
                onChange={(e) => {
                  setTargetSizeId('custom');
                  setCustomTargetScale(Number(e.target.value));
                }}
                className="w-full h-2 accent-amber-400"
              />
            </div>

            <div className="space-y-1.5 pt-1 text-[11px] text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={matchStride}
                  onChange={(e) => setMatchStride(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Scale hip height &amp; stride reach</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={armClearance}
                  onChange={(e) => setArmClearance(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Compensate shoulder/torso arm clearance</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resizeCharOnTransfer}
                  onChange={(e) => setResizeCharOnTransfer(e.target.checked)}
                  className="accent-sky-400"
                />
                <span>Apply target size to {activeCharacter.name}</span>
              </label>
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Mass &amp; Spine Inertia</span>
                <span className="font-mono text-slate-200">{massInertia.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={massInertia}
                onChange={(e) => setMassInertia(Number(e.target.value))}
                className="w-full h-2 accent-sky-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={transferBusy}
              onClick={async () => {
                setTransferBusy(true);
                try {
                  let parsedSource:
                    | { type: 'preset'; key: string }
                    | { type: 'cast'; castId: string }
                    | { type: 'project'; projectId: string };
                  if (transferSource.startsWith('cast:')) {
                    parsedSource = { type: 'cast', castId: transferSource.slice(5) };
                  } else if (transferSource.startsWith('project:')) {
                    parsedSource = { type: 'project', projectId: transferSource.slice(8) };
                  } else {
                    parsedSource = { type: 'preset', key: transferSource.replace('preset:', '') };
                  }

                  const srcPreset = CHARACTER_SIZE_PRESETS.find((p) => p.id === sourceSizeId);
                  const sourceProfile: CharacterSizeProfile =
                    srcPreset ?? profileFromCharacter(activeCharacter, 'Source');

                  const tgtPreset = CHARACTER_SIZE_PRESETS.find((p) => p.id === targetSizeId);
                  const baseTarget: CharacterSizeProfile =
                    tgtPreset ?? profileFromCharacter(activeCharacter, 'Target');
                  const targetProfile: CharacterSizeProfile = {
                    ...baseTarget,
                    heightScale: customTargetScale,
                    limbLength: tgtPreset ? tgtPreset.limbLength : customTargetScale,
                  };

                  await props.onTransferAnimation(
                    parsedSource,
                    {
                      sourceProfile,
                      targetProfile,
                      matchStride,
                      armClearance,
                      massInertia,
                    },
                    resizeCharOnTransfer
                  );
                } finally {
                  setTransferBusy(false);
                }
              }}
              className="min-h-[40px] rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-amber-400 disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{transferBusy ? 'Transferring...' : 'Transfer Motion'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void props.onExportScaledGLB(
                  customTargetScale / Math.max(0.4, activeCharacter.proportions.heightScale || 1),
                  `${customTargetScale.toFixed(2)}x`
                )
              }
              className="min-h-[40px] rounded-lg bg-[#242730] border border-white/10 text-xs font-medium text-slate-100 hover:bg-[#2d323f] flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span>Export {customTargetScale.toFixed(2)}x GLB</span>
            </button>
          </div>
        </section>
      )}
    </>
  );
};
