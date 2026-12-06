import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Trash2,
  Upload,
} from 'lucide-react';
import { aiService } from '../../ai/aiService';
import { storeStageBackdropAsset } from '../../assets/assetHandlers';
import { getErrorMessage } from '../../core/studioUtils';
import { extractMediaPartsFromFile } from '../../engine/buildingBuilder';
import { BONE_LABELS, STANDARD_BONE_IDS } from '../../engine/characterBuilder';
import type { ShapeAnimationPresetKey } from '../../engine/interpolation';
import { AXUMI_SHAPE_CATALOG } from '../../engine/shapeBuilder';
import type {
  StageBackdropConfig,
  TransformGizmoMode,
  ViewportShadingMode,
} from '../../types/studio';
import type { StudioPanelsProps } from './studioPanelTypes';

interface StageShapesTabProps extends StudioPanelsProps {
  sectionExpandSignal?: { open: boolean; seq: number };
}

export const StageShapesTab: React.FC<StageShapesTabProps> = (props) => {
  const {
    project,
    selectedObjectId = null,
    stageProps,
    stageShapes = [],
    gizmoMode = 'rotate',
    transformSpace = 'local',
    snapToGrid = false,
    viewportShading = 'rendered',
    cameraKeyframes = [],
    animateCamera = true,
    sectionExpandSignal,
  } = props;

  const [showAxumiSection, setShowAxumiSection] = useState(true);
  const [showBackdropSection, setShowBackdropSection] = useState(true);
  const [showBuildingSection, setShowBuildingSection] = useState(false);

  const [buildingPrompt, setBuildingPrompt] = useState('');
  const [buildingBusy, setBuildingBusy] = useState(false);
  const [buildingThumbs, setBuildingThumbs] = useState<string[]>([]);

  const buildingMediaInputRef = useRef<HTMLInputElement | null>(null);
  const backdropFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!sectionExpandSignal || sectionExpandSignal.seq === 0) return;
    setShowAxumiSection(sectionExpandSignal.open);
    setShowBackdropSection(sectionExpandSignal.open);
    setShowBuildingSection(sectionExpandSignal.open);
  }, [sectionExpandSignal]);

  const selectedShape = stageShapes.find((s) => s.id === selectedObjectId) || null;

  const handleStageBackdropUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { config, isVideo } = await storeStageBackdropAsset(file);
      props.onUpdateStageBackdrop(config);
      props.onNotify(
        isVideo
          ? `Loaded animated green screen video "${file.name}".`
          : `Loaded green screen image "${file.name}".`
      );
    } catch (err) {
      props.onNotify(getErrorMessage(err));
    }
  };

  const handleBuildingMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBuildingBusy(true);
    try {
      const frames = await extractMediaPartsFromFile(file);
      setBuildingThumbs(frames.map((f) => f.previewUrl));
      const building = await aiService.generateBuilding({
        mediaParts: frames.map((f) => ({ data: f.data, mimeType: f.mimeType })),
        prompt: buildingPrompt.trim(),
        style: project.character.style,
      });
      props.onAddBuilding(building);
      setBuildingPrompt('');
      props.onNotify(`Built "${building.name}" onto the 3D stage.`);
    } catch (err) {
      props.onNotify(getErrorMessage(err));
    } finally {
      setBuildingBusy(false);
      e.target.value = '';
    }
  };

  const handleBuildingPromptOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buildingPrompt.trim()) return;
    setBuildingBusy(true);
    try {
      const building = await aiService.generateBuilding({
        mediaParts: [],
        prompt: buildingPrompt.trim(),
        style: project.character.style,
      });
      props.onAddBuilding(building);
      setBuildingPrompt('');
      props.onNotify(`Built "${building.name}" onto the 3D stage.`);
    } catch (err) {
      props.onNotify(getErrorMessage(err));
    } finally {
      setBuildingBusy(false);
    }
  };

  return (
    <>
      {props.onAddShape && (
        <section className="space-y-3">
          <button
            type="button"
            onClick={() => setShowAxumiSection((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-amber-300 hover:text-amber-200"
          >
            <span className="flex items-center gap-1.5">
              <Box className="w-3.5 h-3.5 text-amber-400" />
              <span>Axumi 3D Shapes, N-Panel &amp; Camera ({stageShapes.length})</span>
            </span>
            {showAxumiSection ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showAxumiSection && (
            <div className="space-y-3 p-2.5 rounded-lg bg-[#131417] border border-amber-500/25">
              {/* Viewport Mode, Transform Space, Snap & Shading Controls */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'translate', label: 'Move (G)' },
                      { id: 'rotate', label: 'Rotate (R)' },
                      { id: 'scale', label: 'Scale (S)' },
                    ] as Array<{ id: TransformGizmoMode; label: string }>
                  ).map((gm) => (
                    <button
                      key={gm.id}
                      type="button"
                      onClick={() => props.onChangeGizmoMode?.(gm.id)}
                      className={`py-1.5 rounded text-[10px] font-semibold border ${
                        gizmoMode === gm.id
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                          : 'bg-[#181a20] border-white/10 text-slate-300'
                      }`}
                    >
                      {gm.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => props.onToggleTransformSpace?.()}
                    className="py-1 px-2 rounded bg-[#181a20] border border-white/10 text-slate-200 hover:border-sky-400/50"
                  >
                    Space: <strong className="text-sky-300 uppercase">{transformSpace}</strong>
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onToggleSnapToGrid?.()}
                    className={`py-1 px-2 rounded border ${
                      snapToGrid
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-[#181a20] border-white/10 text-slate-300'
                    }`}
                  >
                    Grid Snap: {snapToGrid ? 'ON' : 'OFF'}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1 text-[10px]">
                  {(
                    [
                      { id: 'rendered', label: 'Rendered' },
                      { id: 'solid', label: 'Solid' },
                      { id: 'clay', label: 'Clay' },
                      { id: 'wireframe', label: 'Wire' },
                    ] as Array<{ id: ViewportShadingMode; label: string }>
                  ).map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => props.onChangeViewportShading?.(sh.id)}
                      className={`py-1 rounded border ${
                        viewportShading === sh.id
                          ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-semibold'
                          : 'bg-[#181a20] border-white/10 text-slate-400'
                      }`}
                    >
                      {sh.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Shift+A Mesh Primitives + Body Parts Adder */}
              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <span className="text-[11px] font-medium text-slate-200">
                  + Add Mesh Shape (Shift+A)
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {AXUMI_SHAPE_CATALOG.filter((c) => !c.kind.startsWith('part-')).map((item) => (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => props.onAddShape?.(item.kind, null)}
                      className="py-1.5 px-1.5 rounded bg-[#181a20] hover:bg-amber-500/20 border border-white/10 hover:border-amber-400/50 text-[10px] font-medium text-slate-200 truncate"
                    >
                      + {item.label}
                    </button>
                  ))}
                </div>
                <span className="block text-[10px] font-medium text-slate-400 pt-1">
                  + Ready-Made 3D Body Parts
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {AXUMI_SHAPE_CATALOG.filter((c) => c.kind.startsWith('part-')).map((item) => (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => props.onAddShape?.(item.kind, null)}
                      className="py-1.5 px-1.5 rounded bg-[#181a20] hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-400/50 text-[10px] font-medium text-emerald-200 truncate"
                    >
                      + {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scene Outliner (Stage Shapes) */}
              {stageShapes.length > 0 && (
                <div className="space-y-1 pt-2 border-t border-white/10">
                  <span className="text-[11px] font-medium text-slate-300">
                    Stage Shapes ({stageShapes.length})
                  </span>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {stageShapes.map((sh) => {
                      const isSel = sh.id === selectedObjectId;
                      return (
                        <div
                          key={sh.id}
                          className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded border text-[11px] ${
                            isSel
                              ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                              : 'bg-[#181a20] border-white/10 text-slate-300'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => props.onSelectObject?.(sh.id)}
                            className="flex-1 text-left truncate font-medium"
                          >
                            {sh.name}
                            {sh.parentBoneId ? ` → ${sh.parentBoneId}` : ''}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              props.onUpdateShapes?.(
                                stageShapes.map((item) =>
                                  item.id === sh.id ? { ...item, visible: !item.visible } : item
                                )
                              )
                            }
                            className="p-1 rounded bg-[#242730] text-slate-300"
                            title="Toggle Visibility"
                          >
                            {sh.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => props.onDuplicateShape?.(sh.id)}
                            className="p-1 rounded bg-[#242730] text-sky-300"
                            title="Duplicate Shape"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => props.onDeleteShape?.(sh.id)}
                            className="p-1 rounded bg-[#242730] text-rose-400"
                            title="Delete Shape (X)"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Axumi N-Panel Inspector for Selected Shape */}
              {selectedShape && props.onUpdateShapes && (
                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-fuchsia-300 truncate">
                      N-Panel: {selectedShape.name}
                    </span>
                    {props.onRecordShapeKeyframe && (
                      <button
                        type="button"
                        onClick={() => props.onRecordShapeKeyframe?.(selectedShape.id)}
                        className="px-2 py-1 rounded bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/50 text-[10px] font-semibold text-fuchsia-200 shrink-0"
                      >
                        + Keyframe (I)
                      </button>
                    )}
                  </div>

                  {/* Parent Bone Selector */}
                  <label className="block space-y-0.5 text-[10px]">
                    <span className="text-slate-400">Attach / Parent to Bone</span>
                    <select
                      value={selectedShape.parentBoneId || ''}
                      onChange={(e) => {
                        const val = e.target.value || null;
                        props.onUpdateShapes?.(
                          stageShapes.map((s) =>
                            s.id === selectedShape.id
                              ? {
                                  ...s,
                                  parentBoneId: val,
                                  position: val ? [0, 0.12, 0] : [0, 0.9, 0],
                                }
                              : s
                          )
                        );
                      }}
                      className="w-full h-8 px-2 rounded bg-[#181a20] border border-white/10 text-slate-100"
                    >
                      <option value="">World Stage (Free)</option>
                      {STANDARD_BONE_IDS.map((bId) => (
                        <option key={bId} value={bId}>
                          Bone: {BONE_LABELS[bId] || bId}
                        </option>
                      ))}
                    </select>
                  </label>

                  {/* Location X/Y/Z */}
                  <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                    {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                      <label key={`loc_${axis}`} className="space-y-0.5">
                        <span className="text-slate-400">Loc {axis}</span>
                        <input
                          type="number"
                          step={0.1}
                          value={Number(selectedShape.position[idx].toFixed(2))}
                          onChange={(e) => {
                            const nextPos = [...selectedShape.position] as [number, number, number];
                            nextPos[idx] = Number(e.target.value) || 0;
                            props.onUpdateShapes?.(
                              stageShapes.map((s) =>
                                s.id === selectedShape.id ? { ...s, position: nextPos } : s
                              )
                            );
                          }}
                          className="w-full h-7 px-1.5 rounded bg-[#181a20] border border-white/10 text-slate-100 font-mono tabular-nums"
                        />
                      </label>
                    ))}
                  </div>

                  {/* Rotation Degrees X/Y/Z */}
                  <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                    {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                      <label key={`rot_${axis}`} className="space-y-0.5">
                        <span className="text-slate-400">Rot {axis}°</span>
                        <input
                          type="number"
                          step={5}
                          value={Math.round((selectedShape.rotation[idx] * 180) / Math.PI)}
                          onChange={(e) => {
                            const nextRot = [...selectedShape.rotation] as [number, number, number];
                            nextRot[idx] = ((Number(e.target.value) || 0) * Math.PI) / 180;
                            props.onUpdateShapes?.(
                              stageShapes.map((s) =>
                                s.id === selectedShape.id ? { ...s, rotation: nextRot } : s
                              )
                            );
                          }}
                          className="w-full h-7 px-1.5 rounded bg-[#181a20] border border-white/10 text-slate-100 font-mono tabular-nums"
                        />
                      </label>
                    ))}
                  </div>

                  {/* Scale X/Y/Z */}
                  <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                    {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                      <label key={`scl_${axis}`} className="space-y-0.5">
                        <span className="text-slate-400">Scale {axis}</span>
                        <input
                          type="number"
                          step={0.1}
                          min={0.05}
                          max={10}
                          value={Number(selectedShape.scale[idx].toFixed(2))}
                          onChange={(e) => {
                            const nextScale = [...selectedShape.scale] as [number, number, number];
                            nextScale[idx] = Math.max(0.05, Number(e.target.value) || 0.1);
                            props.onUpdateShapes?.(
                              stageShapes.map((s) =>
                                s.id === selectedShape.id ? { ...s, scale: nextScale } : s
                              )
                            );
                          }}
                          className="w-full h-7 px-1.5 rounded bg-[#181a20] border border-white/10 text-slate-100 font-mono tabular-nums"
                        />
                      </label>
                    ))}
                  </div>

                  {/* Deformer Modifiers & Shape Keys */}
                  <div className="grid grid-cols-2 gap-2 text-[10px] pt-1 border-t border-white/10">
                    <label className="space-y-0.5">
                      <span className="text-slate-400">
                        Twist ({selectedShape.modifiers.twist.toFixed(1)})
                      </span>
                      <input
                        type="range"
                        min={-3.14}
                        max={3.14}
                        step={0.1}
                        value={selectedShape.modifiers.twist}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? {
                                    ...s,
                                    modifiers: { ...s.modifiers, twist: Number(e.target.value) },
                                  }
                                : s
                            )
                          )
                        }
                        className="w-full accent-amber-400"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-slate-400">
                        Taper ({selectedShape.modifiers.taper.toFixed(2)})
                      </span>
                      <input
                        type="range"
                        min={-0.8}
                        max={0.8}
                        step={0.05}
                        value={selectedShape.modifiers.taper}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? {
                                    ...s,
                                    modifiers: { ...s.modifiers, taper: Number(e.target.value) },
                                  }
                                : s
                            )
                          )
                        }
                        className="w-full accent-amber-400"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-slate-400">
                        Bend ({selectedShape.modifiers.bend.toFixed(1)})
                      </span>
                      <input
                        type="range"
                        min={-1.5}
                        max={1.5}
                        step={0.1}
                        value={selectedShape.modifiers.bend}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? {
                                    ...s,
                                    modifiers: { ...s.modifiers, bend: Number(e.target.value) },
                                  }
                                : s
                            )
                          )
                        }
                        className="w-full accent-sky-400"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-fuchsia-300">
                        Shape Morph ({Math.round(selectedShape.modifiers.morphToSphere * 100)}%)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={selectedShape.modifiers.morphToSphere}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? {
                                    ...s,
                                    modifiers: {
                                      ...s.modifiers,
                                      morphToSphere: Number(e.target.value),
                                    },
                                  }
                                : s
                            )
                          )
                        }
                        className="w-full accent-fuchsia-400"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-2 text-[10px]">
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedShape.modifiers.flatShading}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? {
                                    ...s,
                                    modifiers: { ...s.modifiers, flatShading: e.target.checked },
                                  }
                                : s
                            )
                          )
                        }
                        className="accent-amber-400"
                      />
                      <span>Flat Shading</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedShape.modifiers.wireframe}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? {
                                    ...s,
                                    modifiers: { ...s.modifiers, wireframe: e.target.checked },
                                  }
                                : s
                            )
                          )
                        }
                        className="accent-sky-400"
                      />
                      <span>Wireframe</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedShape.modifiers.autoFloat > 0}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? {
                                    ...s,
                                    modifiers: {
                                      ...s.modifiers,
                                      autoFloat: e.target.checked ? 0.14 : 0,
                                    },
                                  }
                                : s
                            )
                          )
                        }
                        className="accent-emerald-400"
                      />
                      <span>Auto-Float</span>
                    </label>
                  </div>

                  {/* PBR Material, Color & Glow */}
                  <div className="grid grid-cols-2 gap-2 text-[10px] pt-1 border-t border-white/10">
                    <label className="flex items-center justify-between bg-[#181a20] px-2 py-1 rounded border border-white/10">
                      <span className="text-slate-300">Base Color</span>
                      <input
                        type="color"
                        value={selectedShape.color}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id ? { ...s, color: e.target.value } : s
                            )
                          )
                        }
                        className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between bg-[#181a20] px-2 py-1 rounded border border-white/10">
                      <span className="text-slate-300">Glow Color</span>
                      <input
                        type="color"
                        value={selectedShape.emissiveColor}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? { ...s, emissiveColor: e.target.value }
                                : s
                            )
                          )
                        }
                        className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-slate-400">
                        Metal ({Math.round(selectedShape.metalness * 100)}%)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={selectedShape.metalness}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? { ...s, metalness: Number(e.target.value) }
                                : s
                            )
                          )
                        }
                        className="w-full accent-sky-400"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-slate-400">
                        Rough ({Math.round(selectedShape.roughness * 100)}%)
                      </span>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        value={selectedShape.roughness}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? { ...s, roughness: Number(e.target.value) }
                                : s
                            )
                          )
                        }
                        className="w-full accent-sky-400"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-slate-400">
                        Glow ({selectedShape.emissiveIntensity.toFixed(1)})
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={0.1}
                        value={selectedShape.emissiveIntensity}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? { ...s, emissiveIntensity: Number(e.target.value) }
                                : s
                            )
                          )
                        }
                        className="w-full accent-amber-400"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-slate-400">
                        Auto Spin ({selectedShape.modifiers.autoSpinY.toFixed(1)})
                      </span>
                      <input
                        type="range"
                        min={-4}
                        max={4}
                        step={0.2}
                        value={selectedShape.modifiers.autoSpinY}
                        onChange={(e) =>
                          props.onUpdateShapes?.(
                            stageShapes.map((s) =>
                              s.id === selectedShape.id
                                ? {
                                    ...s,
                                    modifiers: {
                                      ...s.modifiers,
                                      autoSpinY: Number(e.target.value),
                                    },
                                  }
                                : s
                            )
                          )
                        }
                        className="w-full accent-emerald-400"
                      />
                    </label>
                  </div>

                  {/* One-Click Shape Keyframe Motion Presets */}
                  {props.onApplyShapeMotionPreset && (
                    <div className="space-y-1 pt-1 border-t border-white/10">
                      <span className="text-[10px] font-medium text-fuchsia-300">
                        Shape Animation Presets
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'levitate', label: 'Levitate' },
                            { id: 'squash-bounce', label: 'Squash Bounce' },
                            { id: 'orbit', label: 'Orbit Spin' },
                            { id: 'pulse-morph', label: 'Pulse Morph' },
                            { id: 'pendulum', label: 'Pendulum' },
                          ] as Array<{ id: ShapeAnimationPresetKey; label: string }>
                        ).map((sp) => (
                          <button
                            key={sp.id}
                            type="button"
                            onClick={() => props.onApplyShapeMotionPreset?.(sp.id, selectedShape.id)}
                            className="py-1 px-1.5 rounded bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-400/30 text-[10px] text-fuchsia-200 truncate"
                          >
                            {sp.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Animated Axumi Camera Keyframes */}
              {props.onRecordCameraKeyframe && (
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-cyan-300">
                      Animated Camera Rig ({cameraKeyframes.length})
                    </span>
                    <div className="flex items-center gap-1">
                      {cameraKeyframes.length > 0 && props.onToggleAnimateCamera && (
                        <button
                          type="button"
                          onClick={props.onToggleAnimateCamera}
                          className={`px-2 py-0.5 rounded text-[10px] border ${
                            animateCamera
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                              : 'bg-[#181a20] border-white/10 text-slate-400'
                          }`}
                        >
                          {animateCamera ? 'Lock On' : 'Free'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={props.onRecordCameraKeyframe}
                        className="px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-[10px] font-semibold text-cyan-200"
                      >
                        + Key Cam
                      </button>
                    </div>
                  </div>
                  {cameraKeyframes.length > 0 && (
                    <div className="space-y-1 max-h-24 overflow-y-auto">
                      {cameraKeyframes.map((ck) => (
                        <div
                          key={ck.id}
                          className="flex items-center justify-between px-2 py-1 rounded bg-[#181a20] border border-white/10 text-[10px]"
                        >
                          <button
                            type="button"
                            onClick={() => props.onJumpToFrame(ck.frame)}
                            className="text-cyan-200 font-mono hover:underline"
                          >
                            f{ck.frame} · FOV {Math.round(ck.fov ?? 45)}°
                          </button>
                          <button
                            type="button"
                            onClick={() => props.onDeleteCameraKeyframe?.(ck.id)}
                            className="text-rose-400 hover:text-rose-300"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <hr className="border-white/10" />

      {/* Green Screen & Stage Backdrop Controls */}
      <section className="space-y-3">
        <button
          type="button"
          onClick={() => setShowBackdropSection((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-slate-200 hover:text-white"
        >
          <span className="flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
            <span>Stage Backdrop &amp; Green Screen</span>
          </span>
          <span className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-400">
            <span>{project.rigData.stageBackdrop?.type || 'studio'}</span>
            {showBackdropSection ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </span>
        </button>

        {showBackdropSection && (
          <>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'studio', label: 'Dark Studio' },
                  { id: 'green', label: 'Chroma Green' },
                  { id: 'blue', label: 'Chroma Blue' },
                  { id: 'white', label: 'Pure White' },
                  { id: 'black', label: 'Pitch Black' },
                ] as Array<{ id: StageBackdropConfig['type']; label: string }>
              ).map((bg) => {
                const currentType = project.rigData.stageBackdrop?.type || 'studio';
                return (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => props.onUpdateStageBackdrop({ type: bg.id })}
                    className={`py-2 rounded-lg text-[11px] font-medium border ${
                      currentType === bg.id
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                        : 'bg-[#131417] border-white/10 text-slate-300'
                    }`}
                  >
                    {bg.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 pt-1">
              <p className="text-[11px] text-slate-400">
                Upload a custom green screen image or animated looping video (.mp4, .webm, .mov, .gif, .png):
              </p>
              <button
                type="button"
                onClick={() => backdropFileInputRef.current?.click()}
                className="w-full py-2 rounded-lg bg-[#242730] border border-emerald-400/40 text-xs font-medium text-emerald-200 hover:bg-[#2d323f] flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-400" />
                <span>Upload Green Screen Image / Animated Video</span>
              </button>
              <input
                ref={backdropFileInputRef}
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={handleStageBackdropUpload}
              />

              {(project.rigData.stageBackdrop?.type === 'custom-image' ||
                project.rigData.stageBackdrop?.type === 'custom-video') && (
                <div className="p-2.5 rounded-lg bg-[#131417] border border-emerald-500/30 flex items-center justify-between gap-2 text-[11px]">
                  <div className="min-w-0">
                    <p className="text-emerald-300 font-medium truncate">
                      {project.rigData.stageBackdrop.customName || 'Custom Green Screen'}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {project.rigData.stageBackdrop.type === 'custom-video'
                        ? 'Animated looping video backdrop'
                        : 'Image plate backdrop'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {project.rigData.stageBackdrop.type === 'custom-video' && (
                      <button
                        type="button"
                        onClick={() =>
                          props.onUpdateStageBackdrop({
                            ...project.rigData.stageBackdrop!,
                            loop: project.rigData.stageBackdrop?.loop === false,
                          })
                        }
                        className="px-2 py-1 rounded bg-[#242730] text-slate-200 text-[10px]"
                      >
                        {project.rigData.stageBackdrop?.loop === false ? 'Loop Off' : 'Loop On'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => props.onUpdateStageBackdrop({ type: 'studio' })}
                      className="px-2 py-1 rounded bg-[#242730] text-rose-300 text-[10px]"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </section>

      <hr className="border-white/10" />

      <section className="space-y-2.5">
        <button
          type="button"
          onClick={() => setShowBuildingSection((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-slate-200 hover:text-white"
        >
          <span>Create Buildings from Images &amp; Videos</span>
          {showBuildingSection ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>
        {showBuildingSection && (
          <>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Upload a photo, concept art, or walkthrough video clip (.mp4/.webm/.mov) of any building to reconstruct it in 3D behind your character.
            </p>

            <form onSubmit={handleBuildingPromptOnly} className="space-y-2">
              <input
                type="text"
                value={buildingPrompt}
                onChange={(e) => setBuildingPrompt(e.target.value)}
                placeholder="Optional architectural notes (e.g. Cyberpunk noodle shop)..."
                className="w-full h-9 px-2.5 rounded-lg bg-[#131417] border border-white/10 text-xs text-slate-100 placeholder:text-slate-500"
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={buildingBusy}
                  onClick={() => buildingMediaInputRef.current?.click()}
                  className="min-h-[40px] rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-amber-400 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{buildingBusy ? 'Analyzing...' : 'Image / Video'}</span>
                </button>
                <button
                  type="submit"
                  disabled={buildingBusy || !buildingPrompt.trim()}
                  className="min-h-[40px] rounded-lg bg-[#242730] border border-white/10 text-xs font-medium text-slate-100 hover:bg-[#2d323e] disabled:opacity-50"
                >
                  Build from Text
                </button>
              </div>
            </form>

            <input
              ref={buildingMediaInputRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={handleBuildingMediaUpload}
            />

            {buildingThumbs.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto pt-1">
                {buildingThumbs.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt={`Reference frame ${i + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-14 w-20 object-cover rounded border border-white/10 shrink-0"
                  />
                ))}
              </div>
            )}
          </>
        )}
      </section>

      <hr className="border-white/10" />

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">Stage Buildings</h3>
          <span className="text-[11px] font-mono text-slate-400">
            {project.rigData.stageBuildings.length} active
          </span>
        </div>

        {project.rigData.stageBuildings.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">
            No stage buildings yet. Upload an image or video above to populate your 3D set.
          </p>
        ) : (
          <div className="space-y-2">
            {project.rigData.stageBuildings.map((b) => (
              <div
                key={b.id}
                className="p-2.5 rounded-lg bg-[#131417] border border-white/10 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-100 truncate">
                      {b.blueprint.name}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {b.blueprint.architecturalStyle} · {b.blueprint.floors} floors
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        props.onUpdateBuildings(
                          project.rigData.stageBuildings.map((item) =>
                            item.id === b.id ? { ...item, visible: !item.visible } : item
                          )
                        )
                      }
                      className="p-1.5 rounded bg-[#242730] text-slate-300"
                      title="Toggle Visibility"
                    >
                      {b.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        props.onUpdateBuildings(
                          project.rigData.stageBuildings.filter((item) => item.id !== b.id)
                        )
                      }
                      className="p-1.5 rounded bg-[#242730] text-rose-400"
                      title="Remove Building"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Depth Z ({b.position[2].toFixed(1)}m)</span>
                    <input
                      type="range"
                      min={-12}
                      max={4}
                      step={0.5}
                      value={b.position[2]}
                      onChange={(e) =>
                        props.onUpdateBuildings(
                          project.rigData.stageBuildings.map((item) =>
                            item.id === b.id
                              ? { ...item, position: [item.position[0], item.position[1], Number(e.target.value)] }
                              : item
                          )
                        )
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Scale ({b.scale.toFixed(1)}x)</span>
                    <input
                      type="range"
                      min={0.4}
                      max={2.2}
                      step={0.1}
                      value={b.scale}
                      onChange={(e) =>
                        props.onUpdateBuildings(
                          project.rigData.stageBuildings.map((item) =>
                            item.id === b.id ? { ...item, scale: Number(e.target.value) } : item
                          )
                        )
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <hr className="border-white/10" />

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">3D Image / Video Props</h3>
          <span className="text-[11px] font-mono text-slate-400">
            {stageProps.length} active
          </span>
        </div>
        {stageProps.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            Convert any image or video into a sculpted 3D stage prop from the Character tab.
          </p>
        ) : (
          <div className="space-y-2">
            {stageProps.map((sp) => (
              <div
                key={sp.id}
                className="p-2.5 rounded-lg bg-[#131417] border border-white/10 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={sp.imageDataUrl}
                      alt={sp.name}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded object-cover border border-white/10 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-100 truncate">{sp.name}</p>
                      <p className="text-[10px] text-slate-400">{sp.shapeMode}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        props.onUpdateStageProps(
                          stageProps.map((item) =>
                            item.id === sp.id ? { ...item, visible: !item.visible } : item
                          )
                        )
                      }
                      className="p-1.5 rounded bg-[#242730] text-slate-300"
                      title="Toggle Prop Visibility"
                    >
                      {sp.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        props.onUpdateStageProps(stageProps.filter((item) => item.id !== sp.id))
                      }
                      className="p-1.5 rounded bg-[#242730] text-rose-400"
                      title="Delete Prop"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'sculpted-relief', label: '3D Relief' },
                      { id: 'holo-standee', label: 'Standee' },
                      { id: 'extruded-crate', label: 'Cube' },
                    ] as const
                  ).map((modeBtn) => (
                    <button
                      key={modeBtn.id}
                      type="button"
                      onClick={() =>
                        props.onUpdateStageProps(
                          stageProps.map((item) =>
                            item.id === sp.id ? { ...item, shapeMode: modeBtn.id } : item
                          )
                        )
                      }
                      className={`py-1 rounded text-[10px] border ${
                        sp.shapeMode === modeBtn.id
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#181a20] border-white/10 text-slate-300'
                      }`}
                    >
                      {modeBtn.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Depth Z ({sp.position[2].toFixed(1)}m)</span>
                    <input
                      type="range"
                      min={-10}
                      max={4}
                      step={0.2}
                      value={sp.position[2]}
                      onChange={(e) =>
                        props.onUpdateStageProps(
                          stageProps.map((item) =>
                            item.id === sp.id
                              ? {
                                  ...item,
                                  position: [item.position[0], item.position[1], Number(e.target.value)],
                                }
                              : item
                          )
                        )
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Scale ({sp.scale.toFixed(1)}x)</span>
                    <input
                      type="range"
                      min={0.4}
                      max={3.0}
                      step={0.1}
                      value={sp.scale}
                      onChange={(e) =>
                        props.onUpdateStageProps(
                          stageProps.map((item) =>
                            item.id === sp.id ? { ...item, scale: Number(e.target.value) } : item
                          )
                        )
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
};
