import React, { useState } from 'react';
import {
  Box,
  Building2,
  Camera,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  FolderTree,
  GitBranch,
  Image as ImageIcon,
  Plus,
  Sun,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { BONE_LABELS, STANDARD_BONE_IDS } from '../engine/characterBuilder';
import { AXUMI_SHAPE_CATALOG } from '../engine/shapeBuilder';
import type { CameraProjectionMode } from '../camera/cameraUtils';
import type {
  AxumiShapeKind,
  SceneCharacterEntry,
  StageBuildingInstance,
  StageMediaProp,
  StageShapeObject,
} from '../types/studio';
import type { CastMemberSummary } from '../ui/panels/studioPanelTypes';

interface OutlinerPanelProps {
  castList: CastMemberSummary[];
  activeCastId: string;
  selectedBoneId: string;
  selectedPartId: string | null;
  selectedObjectId: string | null;
  stageShapes: StageShapeObject[];
  stageBuildings: StageBuildingInstance[];
  stageProps: StageMediaProp[];
  cameraProjection: CameraProjectionMode;
  lightingPreset: string;
  onSelectCastMember: (castId: string) => void;
  onUpdateCastTransform: (
    castId: string,
    patch: Partial<Pick<SceneCharacterEntry, 'stagePosition' | 'stageRotationY' | 'visible'>>
  ) => void;
  onSelectBone: (boneId: string) => void;
  onSelectPart: (partId: string | null) => void;
  onSelectObject: (objectId: string | null) => void;
  onUpdateShapes: (next: StageShapeObject[]) => void;
  onDeleteShape: (id: string) => void;
  onUpdateBuildings: (next: StageBuildingInstance[]) => void;
  onUpdateStageProps: (next: StageMediaProp[]) => void;
  onAddShape: (kind: AxumiShapeKind, parentBoneId?: string | null) => void;
  onToggleCameraProjection: () => void;
  onFocusSelected: () => void;
  onOpenAddCharacterModal: () => void;
  onHideOutliner?: () => void;
  onCloseMobile?: () => void;
}

export const OutlinerPanel: React.FC<OutlinerPanelProps> = (props) => {
  const [expandSkeleton, setExpandSkeleton] = useState(true);
  const [expandObjects, setExpandObjects] = useState(true);
  const [expandBrowser, setExpandBrowser] = useState(true);

  const totalSceneItems =
    props.castList.length +
    props.stageShapes.length +
    props.stageBuildings.length +
    props.stageProps.length;

  return (
    <div className="flex flex-col h-full bg-[#181a20] border-r border-white/10 text-slate-100 select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <FolderTree className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-xs font-semibold tracking-tight truncate">Scene Outliner</span>
          <span className="text-[10px] font-mono text-slate-400">{totalSceneItems}</span>
        </div>
        <div className="flex items-center gap-1">
          {props.onHideOutliner && (
            <button
              type="button"
              onClick={props.onHideOutliner}
              className="hidden xl:flex px-1.5 py-0.5 rounded bg-[#242730] text-slate-300 hover:text-white text-[10px]"
              title="Hide Outliner"
            >
              Hide
            </button>
          )}
          {props.onCloseMobile && (
            <button
              type="button"
              onClick={props.onCloseMobile}
              className="p-1 rounded bg-[#242730] text-slate-300 xl:hidden"
              aria-label="Close Outliner"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Tree Content */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3 text-xs">
        {/* Stage Rig: Camera & Lights */}
        <section className="space-y-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
            Stage Environment
          </div>
          <div className="flex items-center justify-between gap-1 px-2 py-1.5 rounded bg-[#131417] border border-white/10">
            <div className="flex items-center gap-1.5 min-w-0">
              <Camera className="w-3 h-3 text-cyan-400 shrink-0" />
              <span className="text-[11px] text-slate-200 truncate">Main Camera</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={props.onToggleCameraProjection}
                className="px-1.5 py-0.5 rounded bg-[#242730] hover:bg-[#2e323f] text-[10px] font-mono text-cyan-300"
                title="Switch Perspective / Orthographic (P)"
              >
                {props.cameraProjection === 'orthographic' ? 'Ortho' : 'Persp'}
              </button>
              <button
                type="button"
                onClick={props.onFocusSelected}
                className="p-1 rounded bg-[#242730] hover:bg-[#2e323f] text-slate-300"
                title="Focus Selected (F)"
              >
                <Crosshair className="w-3 h-3" />
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-1 px-2 py-1.5 rounded bg-[#131417] border border-white/10">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sun className="w-3 h-3 text-amber-400 shrink-0" />
              <span className="text-[11px] text-slate-200 truncate">Lumen 3-Point Rig</span>
            </div>
            <span className="text-[10px] font-mono text-slate-400 capitalize">
              {props.lightingPreset}
            </span>
          </div>
        </section>

        {/* Characters & Skeleton */}
        <section className="space-y-1">
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => setExpandSkeleton((v) => !v)}
              className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200"
            >
              {expandSkeleton ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              <span>Cast &amp; Skeleton ({props.castList.length})</span>
            </button>
            <button
              type="button"
              onClick={props.onOpenAddCharacterModal}
              className="text-[10px] text-amber-300 hover:text-amber-200 flex items-center gap-0.5"
              title="Add Character"
            >
              <UserPlus className="w-3 h-3" />
              <span>Add</span>
            </button>
          </div>

          {props.castList.map((member) => {
            const isActive = member.id === props.activeCastId;
            return (
              <div key={member.id} className="space-y-1">
                <div
                  className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded border ${
                    isActive
                      ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                      : 'bg-[#131417] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      props.onSelectObject(null);
                      props.onSelectCastMember(member.id);
                    }}
                    className="flex-1 text-left truncate text-[11px] font-medium flex items-center gap-1.5"
                  >
                    <GitBranch className="w-3 h-3 text-amber-400 shrink-0" />
                    <span className="truncate">{member.character.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      props.onUpdateCastTransform(member.id, { visible: !member.visible })
                    }
                    className="p-1 rounded bg-[#242730] text-slate-300 hover:text-white"
                    title="Toggle Character Visibility"
                  >
                    {member.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  </button>
                </div>

                {isActive && expandSkeleton && (
                  <div className="pl-2.5 space-y-0.5 border-l border-white/10 ml-2 max-h-40 overflow-y-auto">
                    {STANDARD_BONE_IDS.map((boneId) => {
                      const activeBone =
                        !props.selectedObjectId &&
                        !props.selectedPartId &&
                        props.selectedBoneId === boneId;
                      return (
                        <button
                          key={boneId}
                          type="button"
                          onClick={() => {
                            props.onSelectObject(null);
                            props.onSelectPart(null);
                            props.onSelectBone(boneId);
                          }}
                          className={`w-full px-2 py-1 rounded text-left text-[11px] truncate transition-colors ${
                            activeBone
                              ? 'bg-amber-500/20 text-amber-200 font-medium'
                              : 'text-slate-400 hover:bg-[#242730] hover:text-slate-200'
                          }`}
                        >
                          {BONE_LABELS[boneId] || boneId}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {/* Stage Objects, Shapes, Buildings, Media Props */}
        <section className="space-y-1">
          <button
            type="button"
            onClick={() => setExpandObjects((v) => !v)}
            className="flex items-center gap-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200"
          >
            {expandObjects ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            <span>
              Scene Objects ({props.stageShapes.length + props.stageBuildings.length + props.stageProps.length})
            </span>
          </button>

          {expandObjects && (
            <div className="space-y-1">
              {props.stageShapes.length === 0 &&
                props.stageBuildings.length === 0 &&
                props.stageProps.length === 0 && (
                  <p className="px-2 py-1.5 text-[11px] text-slate-500">
                    No objects on stage yet.
                  </p>
                )}

              {props.stageShapes.map((sh) => {
                const isSel = props.selectedObjectId === sh.id;
                return (
                  <div
                    key={sh.id}
                    className={`flex items-center justify-between gap-1 px-2 py-1 rounded border text-[11px] ${
                      isSel
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                        : 'bg-[#131417] border-white/10 text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => props.onSelectObject(sh.id)}
                      className="flex-1 min-w-0 text-left flex items-center gap-1.5 truncate"
                    >
                      <Box className="w-3 h-3 text-sky-400 shrink-0" />
                      <span className="truncate">
                        {sh.name}
                        {sh.parentBoneId ? ` · ${sh.parentBoneId}` : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        props.onUpdateShapes(
                          props.stageShapes.map((item) =>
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
                      onClick={() => props.onDeleteShape(sh.id)}
                      className="p-1 rounded bg-[#242730] text-rose-400"
                      title="Delete Shape"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}

              {props.stageBuildings.map((b) => {
                const isSel = props.selectedObjectId === b.id;
                return (
                  <div
                    key={b.id}
                    className={`flex items-center justify-between gap-1 px-2 py-1 rounded border text-[11px] ${
                      isSel
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                        : 'bg-[#131417] border-white/10 text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => props.onSelectObject(b.id)}
                      className="flex-1 min-w-0 text-left flex items-center gap-1.5 truncate"
                    >
                      <Building2 className="w-3 h-3 text-amber-400 shrink-0" />
                      <span className="truncate">{b.blueprint.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        props.onUpdateBuildings(
                          props.stageBuildings.map((item) =>
                            item.id === b.id ? { ...item, visible: !item.visible } : item
                          )
                        )
                      }
                      className="p-1 rounded bg-[#242730] text-slate-300"
                    >
                      {b.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>
                  </div>
                );
              })}

              {props.stageProps.map((sp) => {
                const isSel = props.selectedObjectId === sp.id;
                return (
                  <div
                    key={sp.id}
                    className={`flex items-center justify-between gap-1 px-2 py-1 rounded border text-[11px] ${
                      isSel
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                        : 'bg-[#131417] border-white/10 text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => props.onSelectObject(sp.id)}
                      className="flex-1 min-w-0 text-left flex items-center gap-1.5 truncate"
                    >
                      <ImageIcon className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span className="truncate">{sp.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        props.onUpdateStageProps(
                          props.stageProps.map((item) =>
                            item.id === sp.id ? { ...item, visible: !item.visible } : item
                          )
                        )
                      }
                      className="p-1 rounded bg-[#242730] text-slate-300"
                    >
                      {sp.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Quick Asset Browser (Primitives + Ready Body Parts) */}
        <section className="space-y-1.5 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => setExpandBrowser((v) => !v)}
            className="flex items-center gap-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200"
          >
            {expandBrowser ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            <span>Quick Asset Browser</span>
          </button>

          {expandBrowser && (
            <div className="grid grid-cols-2 gap-1">
              {AXUMI_SHAPE_CATALOG.slice(0, 8).map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => props.onAddShape(item.kind, null)}
                  className="px-2 py-1.5 rounded bg-[#131417] hover:bg-[#242730] border border-white/10 hover:border-amber-400/40 text-[10px] text-slate-200 text-left flex items-center gap-1 truncate"
                >
                  <Plus className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                  <span className="truncate">{item.short}</span>
                </button>
              ))}
              {AXUMI_SHAPE_CATALOG.filter((c) => c.kind.startsWith('part-')).map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => props.onAddShape(item.kind, null)}
                  className="px-2 py-1.5 rounded bg-[#131417] hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-400/40 text-[10px] text-emerald-200 text-left flex items-center gap-1 truncate"
                >
                  <Plus className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                  <span className="truncate">{item.short}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
