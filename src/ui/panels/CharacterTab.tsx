import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Plus,
  Shield,
  Shirt,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Volume2,
  Wand2,
} from 'lucide-react';
import { aiService } from '../../ai/aiService';
import {
  storeClothPatternAsset,
  storeGarmentMeshAsset,
  storeUploadedAudioClipAsset,
} from '../../assets/assetHandlers';
import { getErrorMessage } from '../../core/studioUtils';
import { studioAudioEngine } from '../../engine/audioEngine';
import { BONE_LABELS } from '../../engine/characterBuilder';
import { AXUMI_SHAPE_CATALOG } from '../../engine/shapeBuilder';
import { ARMOR_PRESETS, CLOTH_PRESETS } from '../../materials';
import type {
  ArmPartVariant,
  ArmorConfig,
  BodyPartStyleConfig,
  ClothTexturePreset,
  EyebrowStyle,
  FacialDetailsConfig,
  HeadPartVariant,
  LegPartVariant,
  LipStyle,
  MuscleTransformConfig,
  TorsoPartVariant,
} from '../../types/studio';
import {
  QUICK_CAST_PRESETS,
  RIG_PROFILE_OPTIONS,
  type StudioPanelsProps,
} from './studioPanelTypes';

const NIJI_STYLES = ['Niji Anime', 'Cel-Shaded Mecha', 'Chibi Vinyl', 'Arcane Fantasy'];

interface CharacterTabProps extends StudioPanelsProps {
  sectionExpandSignal?: { open: boolean; seq: number };
}

export const CharacterTab: React.FC<CharacterTabProps> = (props) => {
  const {
    project,
    castList,
    activeCastId,
    activeCharacter,
    selectedBoneId,
    sectionExpandSignal,
  } = props;

  const [charPrompt, setCharPrompt] = useState('');
  const [charStyle, setCharStyle] = useState('Niji Anime');
  const [charActionMode, setCharActionMode] = useState<'add' | 'replace'>('add');
  const [charBusy, setCharBusy] = useState(false);

  const [showCastSection, setShowCastSection] = useState(true);
  const [showAudioSection, setShowAudioSection] = useState(false);
  const [showNijiSection, setShowNijiSection] = useState(false);
  const [showUploadSection, setShowUploadSection] = useState(false);
  const [showBodyMusclesSection, setShowBodyMusclesSection] = useState(false);
  const [showDetailedChar, setShowDetailedChar] = useState(false);
  const [showClothSection, setShowClothSection] = useState(false);

  const [mediaTo3DNote, setMediaTo3DNote] = useState('');
  const [mediaTo3DBusy, setMediaTo3DBusy] = useState(false);
  const [pendingMediaMode, setPendingMediaMode] = useState<'character' | 'prop' | 'motion'>('prop');
  const pendingMediaModeRef = useRef<'character' | 'prop' | 'motion'>('prop');

  const modelInputRef = useRef<HTMLInputElement | null>(null);
  const mediaTo3DInputRef = useRef<HTMLInputElement | null>(null);
  const clothPatternInputRef = useRef<HTMLInputElement | null>(null);
  const garmentMeshInputRef = useRef<HTMLInputElement | null>(null);
  const charVoiceInputRef = useRef<HTMLInputElement | null>(null);
  const charSfxInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!sectionExpandSignal || sectionExpandSignal.seq === 0) return;
    const open = sectionExpandSignal.open;
    setShowCastSection(open);
    setShowAudioSection(open);
    setShowNijiSection(open);
    setShowUploadSection(open);
    setShowBodyMusclesSection(open);
    setShowDetailedChar(open);
    setShowClothSection(open);
  }, [sectionExpandSignal]);

  const clothCfg = activeCharacter.cloth ?? {
    preset: 'woven-matte' as ClothTexturePreset,
    tiling: 2,
    sheen: 0.65,
  };
  const facialCfg: FacialDetailsConfig = activeCharacter.facial ?? {
    eyebrowStyle: 'arched',
    eyebrowColor: activeCharacter.palette.hair,
    eyebrowTilt: 0,
    lipStyle: 'natural',
    lipColor: '#D9777B',
    lipSyncEnabled: true,
    mouthOpen: 0,
  };
  const armorCfg: ArmorConfig = activeCharacter.armor ?? {
    preset: 'brushed-steel',
    metalness: 0.85,
    roughness: 0.24,
    tiling: 2,
    armorPlatedTorso: false,
  };
  const musclesCfg: MuscleTransformConfig = activeCharacter.muscles ?? {
    overallBulk: 1.0,
    chestPecs: 1.0,
    shouldersDelts: 1.0,
    bicepsForearms: 1.0,
    absCore: 1.0,
    quadsCalves: 1.0,
    muscleDefinition: 0.25,
  };
  const bodyPartsCfg: BodyPartStyleConfig = activeCharacter.bodyParts ?? {
    headVariant: 'default',
    torsoVariant: 'default',
    armVariant: 'default',
    legVariant: 'default',
  };
  const activeCastSummary = castList.find((c) => c.id === activeCastId) || castList[0];

  const handleGenerateNijiCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!charPrompt.trim()) return;
    setCharBusy(true);
    try {
      const blueprint = await aiService.generateCharacter(charPrompt.trim(), charStyle);
      const nextBp = {
        ...blueprint,
        sourceType: 'niji-prompt' as const,
        prompt: charPrompt.trim(),
        cloth: clothCfg,
      };
      if (charActionMode === 'add') {
        props.onAddCharacterToScene(nextBp);
        props.onNotify(`Added "${blueprint.name}" to the 3D cast.`);
      } else {
        props.onUpdateCharacter(nextBp);
        props.onNotify(`Updated active character to "${blueprint.name}".`);
      }
      setCharPrompt('');
    } catch (err) {
      props.onNotify(getErrorMessage(err, 'Character generation failed.'));
    } finally {
      setCharBusy(false);
    }
  };

  const handleClothPatternUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const asset = await storeClothPatternAsset(file);
      props.onUpdateCustomClothAssets({ patternImageDataUrl: asset.dataUrl });
      props.onUpdateCharacter({
        ...activeCharacter,
        cloth: {
          ...clothCfg,
          customPatternId: asset.assetId,
          customPatternName: asset.name,
        },
      });
      props.onNotify(`Applied "${file.name}" cloth design.`);
    } catch (err) {
      props.onNotify(getErrorMessage(err, 'Failed to apply cloth design.'));
    }
  };

  const handleGarmentMeshUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const asset = await storeGarmentMeshAsset(file);
      props.onUpdateCustomClothAssets({ garmentBuffer: asset.buffer, garmentName: file.name });
      props.onUpdateCharacter({
        ...activeCharacter,
        cloth: {
          ...clothCfg,
          customGarmentId: asset.assetId,
          customGarmentName: asset.name,
        },
      });
      props.onNotify(`Attached 3D garment "${file.name}" to chest rig.`);
    } catch (err) {
      props.onNotify(getErrorMessage(err, 'Failed to attach 3D garment.'));
    }
  };

  const handleUploadAudio = async (
    e: React.ChangeEvent<HTMLInputElement>,
    lane: 'voice' | 'sfx'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const newClip = await storeUploadedAudioClipAsset(
        file,
        lane,
        project.fps,
        project.durationFrames
      );
      props.onAddAudioClip(newClip);
      void studioAudioEngine.previewClip(newClip);
      props.onNotify(
        lane === 'voice'
          ? `Uploaded character voice "${file.name}" with lip-sync.`
          : `Uploaded sound effect "${file.name}".`
      );
    } catch (err) {
      props.onNotify(getErrorMessage(err, 'Failed to upload audio clip.'));
    }
  };

  return (
    <>
      {/* Quick Editing Toolbar Shortcut */}
      <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#131417] border border-amber-500/30">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-amber-300">Editing Options Ready</p>
          <p className="text-[10px] text-slate-400 truncate">
            Pose joints, sculpt mesh, voiceover &amp; green screen
          </p>
        </div>
        <button
          type="button"
          onClick={() => props.onSelectTab('rig')}
          className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px] shrink-0"
        >
          Edit Rig &amp; Sculpt
        </button>
      </div>

      {/* Scene Cast — Multi-Character Stage */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowCastSection((v) => !v)}
            className="text-xs font-semibold text-slate-200 flex items-center gap-1.5 hover:text-white"
          >
            <UserPlus className="w-3.5 h-3.5 text-amber-400" />
            <span>Scene Characters ({castList.length})</span>
            {showCastSection ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>
          <div className="flex items-center gap-1 text-[10px]">
            <button
              type="button"
              onClick={() => setCharActionMode('add')}
              className={`px-2 py-0.5 rounded border ${
                charActionMode === 'add'
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-[#131417] border-white/10 text-slate-400'
              }`}
            >
              + Add New
            </button>
            <button
              type="button"
              onClick={() => setCharActionMode('replace')}
              className={`px-2 py-0.5 rounded border ${
                charActionMode === 'replace'
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-[#131417] border-white/10 text-slate-400'
              }`}
            >
              Replace Active
            </button>
          </div>
        </div>

        {showCastSection && (
          <>
            {castList.length === 0 ? (
              <div className="p-3 rounded-lg bg-[#131417] border border-dashed border-white/15 text-center space-y-2">
                <p className="text-xs text-slate-300 font-medium">
                  Stage is clear — no mock character on screen.
                </p>
                <p className="text-[11px] text-slate-400">
                  Add your own 3D character, upload a .GLB/.FBX/.OBJ file, or pick a preset below.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {castList.map((member) => {
                  const isActive = member.id === activeCastId;
                  return (
                    <div
                      key={member.id}
                      className={`p-2 rounded-lg border flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-amber-500/15 border-amber-400/60'
                          : 'bg-[#131417] border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => props.onSelectCastMember(member.id)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <p className="text-xs font-medium text-slate-100 truncate">
                          {member.character.name}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400">
                          {(member.character.proportions.heightScale || 1).toFixed(2)}x · {member.keyframeCount} keys
                        </p>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            props.onUpdateCastTransform(member.id, { visible: !member.visible })
                          }
                          className="p-1 rounded bg-[#242730] text-slate-300"
                          title="Toggle Character Visibility"
                        >
                          {member.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            member.isPrimary
                              ? props.onRemoveMockCharacter()
                              : props.onRemoveCharacterFromScene(member.id)
                          }
                          className="p-1 rounded bg-[#242730] text-rose-400 hover:bg-rose-500/20"
                          title={member.isPrimary ? 'Remove Current Character From Screen' : 'Remove Character'}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!project.rigData.primaryRemoved && (
              <button
                type="button"
                onClick={props.onRemoveMockCharacter}
                className="w-full py-2 px-3 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove Current Mock Character</span>
              </button>
            )}

            {props.onOpenAddCharacterModal && (
              <button
                type="button"
                onClick={props.onOpenAddCharacterModal}
                className="w-full min-h-[38px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Your Own 3D Character</span>
              </button>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
              {QUICK_CAST_PRESETS.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  onClick={() => props.onAddCharacterToScene(qp.bp)}
                  className="px-2 py-1.5 rounded bg-[#242730] hover:bg-[#2d323f] border border-white/10 text-[10px] font-medium text-slate-200 flex items-center justify-center gap-1"
                >
                  <Plus className="w-3 h-3 text-amber-400 shrink-0" />
                  <span className="truncate">{qp.label.split(' (')[0]}</span>
                </button>
              ))}
            </div>

            {activeCastSummary && (
              <div className="p-2.5 rounded-lg bg-[#131417] border border-white/10 space-y-2">
                <div className="flex justify-between text-[11px] text-slate-300">
                  <span className="font-medium truncate">Placement: {activeCharacter.name}</span>
                  <span className="font-mono text-amber-300">
                    {(activeCharacter.proportions.heightScale || 1).toFixed(2)}x size
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[10px]">
                  <label className="space-y-0.5">
                    <span className="text-slate-400">X ({activeCastSummary.stagePosition[0].toFixed(1)}m)</span>
                    <input
                      type="range"
                      min={-4}
                      max={4}
                      step={0.1}
                      value={activeCastSummary.stagePosition[0]}
                      onChange={(e) =>
                        props.onUpdateCastTransform(activeCastSummary.id, {
                          stagePosition: [
                            Number(e.target.value),
                            activeCastSummary.stagePosition[1],
                            activeCastSummary.stagePosition[2],
                          ],
                        })
                      }
                      className="w-full accent-amber-400"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Z ({activeCastSummary.stagePosition[2].toFixed(1)}m)</span>
                    <input
                      type="range"
                      min={-4}
                      max={4}
                      step={0.1}
                      value={activeCastSummary.stagePosition[2]}
                      onChange={(e) =>
                        props.onUpdateCastTransform(activeCastSummary.id, {
                          stagePosition: [
                            activeCastSummary.stagePosition[0],
                            activeCastSummary.stagePosition[1],
                            Number(e.target.value),
                          ],
                        })
                      }
                      className="w-full accent-amber-400"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Scale ({(activeCharacter.proportions.heightScale || 1).toFixed(2)}x)</span>
                    <input
                      type="range"
                      min={0.65}
                      max={1.6}
                      step={0.05}
                      value={activeCharacter.proportions.heightScale || 1}
                      onChange={(e) =>
                        props.onUpdateCharacter({
                          ...activeCharacter,
                          proportions: {
                            ...activeCharacter.proportions,
                            heightScale: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <hr className="border-white/10" />

      {/* Character Voice & SFX */}
      <section className="space-y-2.5">
        <button
          type="button"
          onClick={() => setShowAudioSection((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-slate-200 hover:text-white"
        >
          <span className="flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-sky-400" />
            <span>Character Voice &amp; Sound Effects ({(project.rigData.audioClips ?? []).length})</span>
          </span>
          {showAudioSection ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showAudioSection && (
          <div className="space-y-2 p-2.5 rounded-lg bg-[#131417] border border-white/10">
            <p className="text-[11px] text-slate-400">
              Upload your own voiceover (triggers auto lip-sync) or custom sound effects (.mp3, .wav, .m4a, .ogg).
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => charVoiceInputRef.current?.click()}
                className="py-2 px-2 rounded-lg bg-sky-500/15 border border-sky-400/50 hover:bg-sky-500/25 text-[11px] font-semibold text-sky-200 flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-sky-400" />
                <span>Upload Voice</span>
              </button>
              <button
                type="button"
                onClick={() => charSfxInputRef.current?.click()}
                className="py-2 px-2 rounded-lg bg-emerald-500/15 border border-emerald-400/50 hover:bg-emerald-500/25 text-[11px] font-semibold text-emerald-200 flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-400" />
                <span>Upload SFX</span>
              </button>
            </div>
          </div>
        )}
        <input
          ref={charVoiceInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => void handleUploadAudio(e, 'voice')}
        />
        <input
          ref={charSfxInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => void handleUploadAudio(e, 'sfx')}
        />
      </section>

      <hr className="border-white/10" />

      {/* Niji Prompt-to-3D Character */}
      <section className="space-y-2.5">
        <button
          type="button"
          onClick={() => setShowNijiSection((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-slate-200 hover:text-white"
        >
          <span>Niji Prompt-to-3D Character</span>
          <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span>{activeCharacter.style}</span>
            {showNijiSection ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>
        {showNijiSection && (
          <>
            <div className="flex flex-wrap gap-1">
              {NIJI_STYLES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCharStyle(st)}
                  className={`px-2 py-1 rounded text-[11px] font-medium border ${
                    charStyle === st
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-[#131417] border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <form onSubmit={handleGenerateNijiCharacter} className="space-y-2">
              <textarea
                rows={2}
                value={charPrompt}
                onChange={(e) => setCharPrompt(e.target.value)}
                placeholder="Describe your character (e.g. Cyber kitsune samurai with twin energy blades and glowing scarf)..."
                className="w-full p-2.5 rounded-lg bg-[#131417] border border-white/10 text-xs text-slate-100 placeholder:text-slate-500 resize-none"
              />
              <button
                type="submit"
                disabled={charBusy || !charPrompt.trim()}
                className="w-full min-h-[40px] rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-amber-400 disabled:opacity-50 transition-colors"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>
                  {charBusy
                    ? 'Building 3D Character...'
                    : charActionMode === 'add'
                    ? 'Generate & Add Character'
                    : 'Generate & Replace Active'}
                </span>
              </button>
            </form>
          </>
        )}
      </section>

      <hr className="border-white/10" />

      {/* Upload Custom 3D Character(s) */}
      <section className="space-y-2">
        <button
          type="button"
          onClick={() => setShowUploadSection((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-slate-200 hover:text-white"
        >
          <span>Upload 3D Character File(s)</span>
          {showUploadSection ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>
        {showUploadSection && (
          <>
            <p className="text-[11px] text-slate-400">
              Supports single or multi-character .GLB, .GLTF, .OBJ, .FBX, or .JSON character packs.
            </p>
            <button
              type="button"
              onClick={() => modelInputRef.current?.click()}
              className="w-full min-h-[40px] rounded-lg bg-[#242730] border border-white/10 hover:bg-[#2d313d] text-xs font-medium text-slate-100 flex items-center justify-center gap-2"
            >
              <Upload className="w-3.5 h-3.5 text-sky-400" />
              <span>
                {charActionMode === 'add'
                  ? 'Upload File(s) with 3D Characters'
                  : project.rigData.uploadedModelName
                  ? `Replace (${project.rigData.uploadedModelName})`
                  : 'Upload 3D Character'}
              </span>
            </button>
            <input
              ref={modelInputRef}
              type="file"
              multiple
              accept=".glb,.gltf,.obj,.fbx,.json"
              className="hidden"
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                if (files.length > 0) {
                  if (props.onUpload3DCharacterFiles) {
                    void props.onUpload3DCharacterFiles(files, true, charActionMode === 'add');
                  } else {
                    void props.onUpload3DModel(files[0], charActionMode === 'add');
                  }
                }
                e.target.value = '';
              }}
            />
          </>
        )}
      </section>

      <hr className="border-white/10" />

      {/* Image / Video -> 3D */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
            <span>Image / Any Video to 3D</span>
          </h3>
          <span className="text-[10px] text-slate-400">Any format</span>
        </div>
        <input
          type="text"
          value={mediaTo3DNote}
          onChange={(e) => setMediaTo3DNote(e.target.value)}
          placeholder="Optional note (e.g. Wolf, Ancient Oak, Sword)..."
          className="w-full h-8 px-2.5 rounded-lg bg-[#131417] border border-white/10 text-xs text-slate-100 placeholder:text-slate-500"
        />
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={mediaTo3DBusy}
            onClick={() => {
              pendingMediaModeRef.current = 'character';
              setPendingMediaMode('character');
              mediaTo3DInputRef.current?.click();
            }}
            className="py-2 px-1.5 rounded-lg bg-amber-500/20 border border-amber-400/50 hover:bg-amber-500/30 text-[10px] font-semibold text-amber-200 disabled:opacity-50"
          >
            {mediaTo3DBusy && pendingMediaMode === 'character' ? 'Building...' : 'To 3D Subject'}
          </button>
          <button
            type="button"
            disabled={mediaTo3DBusy}
            onClick={() => {
              pendingMediaModeRef.current = 'prop';
              setPendingMediaMode('prop');
              mediaTo3DInputRef.current?.click();
            }}
            className="py-2 px-1.5 rounded-lg bg-sky-500/20 border border-sky-400/50 hover:bg-sky-500/30 text-[10px] font-semibold text-sky-200 disabled:opacity-50"
          >
            {mediaTo3DBusy && pendingMediaMode === 'prop' ? 'Sculpting...' : 'To 3D Prop'}
          </button>
          <button
            type="button"
            disabled={mediaTo3DBusy}
            onClick={() => {
              pendingMediaModeRef.current = 'motion';
              setPendingMediaMode('motion');
              mediaTo3DInputRef.current?.click();
            }}
            className="py-2 px-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 hover:bg-emerald-500/30 text-[10px] font-semibold text-emerald-200 disabled:opacity-50"
          >
            {mediaTo3DBusy && pendingMediaMode === 'motion' ? 'Tracking...' : 'Video Motion'}
          </button>
        </div>
        <input
          ref={mediaTo3DInputRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setMediaTo3DBusy(true);
            try {
              await props.onMediaTo3D(file, pendingMediaModeRef.current, mediaTo3DNote.trim());
              setMediaTo3DNote('');
            } finally {
              setMediaTo3DBusy(false);
            }
          }}
        />
      </section>

      <hr className="border-white/10" />

      {/* Body Parts & Muscle Transformation */}
      <section className="space-y-2.5">
        <button
          type="button"
          onClick={() => setShowBodyMusclesSection((v) => !v)}
          className="w-full py-2 px-2.5 rounded-lg bg-[#131417] border border-emerald-500/35 hover:border-emerald-400/60 flex items-center justify-between text-xs font-semibold text-emerald-200"
        >
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>Body Parts &amp; Muscle Transform</span>
          </span>
          {showBodyMusclesSection ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showBodyMusclesSection && (
          <div className="space-y-3 p-2.5 rounded-lg bg-[#131417] border border-white/10">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-300">Muscle Presets</span>
                <button
                  type="button"
                  onClick={() =>
                    props.onUpdateCharacter({
                      ...activeCharacter,
                      muscles: {
                        overallBulk: 1.0,
                        chestPecs: 1.0,
                        shouldersDelts: 1.0,
                        bicepsForearms: 1.0,
                        absCore: 1.0,
                        quadsCalves: 1.0,
                        muscleDefinition: 0.25,
                      },
                    })
                  }
                  className="text-[10px] text-slate-400 hover:text-amber-300"
                >
                  Reset
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    {
                      id: 'lean',
                      label: 'Lean / Slim',
                      cfg: { overallBulk: 0.8, chestPecs: 0.82, shouldersDelts: 0.84, bicepsForearms: 0.78, absCore: 0.82, quadsCalves: 0.85, muscleDefinition: 0.35 },
                    },
                    {
                      id: 'athletic',
                      label: 'Athletic Fit',
                      cfg: { overallBulk: 1.05, chestPecs: 1.15, shouldersDelts: 1.18, bicepsForearms: 1.15, absCore: 0.96, quadsCalves: 1.12, muscleDefinition: 0.65 },
                    },
                    {
                      id: 'shredded',
                      label: 'Heroic Shredded',
                      cfg: { overallBulk: 1.24, chestPecs: 1.4, shouldersDelts: 1.42, bicepsForearms: 1.38, absCore: 1.1, quadsCalves: 1.34, muscleDefinition: 0.95 },
                    },
                    {
                      id: 'titan',
                      label: 'Heavy Titan',
                      cfg: { overallBulk: 1.56, chestPecs: 1.65, shouldersDelts: 1.68, bicepsForearms: 1.62, absCore: 1.38, quadsCalves: 1.58, muscleDefinition: 0.85 },
                    },
                  ] as Array<{ id: string; label: string; cfg: MuscleTransformConfig }>
                ).map((mp) => (
                  <button
                    key={mp.id}
                    type="button"
                    onClick={() =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        muscles: mp.cfg,
                      })
                    }
                    className="py-1.5 px-2 rounded bg-[#181a20] hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-400/50 text-[10px] font-medium text-slate-200 text-left"
                  >
                    {mp.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[10px] pt-1 border-t border-white/10">
              {(
                [
                  { key: 'overallBulk', label: 'Overall Bulk', min: 0.65, max: 1.75, step: 0.05 },
                  { key: 'chestPecs', label: 'Chest / Pecs', min: 0.65, max: 1.8, step: 0.05 },
                  { key: 'shouldersDelts', label: 'Shoulders / Delts', min: 0.65, max: 1.8, step: 0.05 },
                  { key: 'bicepsForearms', label: 'Biceps / Arms', min: 0.65, max: 1.8, step: 0.05 },
                  { key: 'absCore', label: 'Core / Abs', min: 0.65, max: 1.6, step: 0.05 },
                  { key: 'quadsCalves', label: 'Quads / Calves', min: 0.65, max: 1.8, step: 0.05 },
                ] as Array<{
                  key: keyof MuscleTransformConfig;
                  label: string;
                  min: number;
                  max: number;
                  step: number;
                }>
              ).map((sl) => (
                <label key={sl.key} className="space-y-0.5">
                  <span className="text-slate-400">
                    {sl.label} ({musclesCfg[sl.key].toFixed(2)}x)
                  </span>
                  <input
                    type="range"
                    min={sl.min}
                    max={sl.max}
                    step={sl.step}
                    value={musclesCfg[sl.key]}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        muscles: { ...musclesCfg, [sl.key]: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-emerald-400"
                  />
                </label>
              ))}
            </div>
            <label className="block space-y-0.5 text-[10px]">
              <span className="text-slate-400">
                Sculpted Muscle Definition ({Math.round(musclesCfg.muscleDefinition * 100)}%)
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={musclesCfg.muscleDefinition}
                onChange={(e) =>
                  props.onUpdateCharacter({
                    ...activeCharacter,
                    muscles: { ...musclesCfg, muscleDefinition: Number(e.target.value) },
                  })
                }
                className="w-full accent-amber-400"
              />
            </label>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <span className="text-[11px] font-medium text-slate-300">
                Ready-Made Character Body Parts
              </span>
              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <label className="space-y-0.5">
                  <span className="text-slate-400">Head Part</span>
                  <select
                    value={bodyPartsCfg.headVariant}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        bodyParts: { ...bodyPartsCfg, headVariant: e.target.value as HeadPartVariant },
                      })
                    }
                    className="w-full h-8 px-1.5 rounded bg-[#181a20] border border-white/10 text-slate-100"
                  >
                    <option value="default">Standard Head</option>
                    <option value="hero-sculpt">Hero Sculpted Jaw</option>
                    <option value="mecha-helm">Mecha Battle Helm</option>
                    <option value="beast-muzzle">Beast Muzzle</option>
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-slate-400">Torso Part</span>
                  <select
                    value={bodyPartsCfg.torsoVariant}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        bodyParts: { ...bodyPartsCfg, torsoVariant: e.target.value as TorsoPartVariant },
                      })
                    }
                    className="w-full h-8 px-1.5 rounded bg-[#181a20] border border-white/10 text-slate-100"
                  >
                    <option value="default">Standard Torso</option>
                    <option value="athletic-v">Athletic V-Taper</option>
                    <option value="power-armor">Power Chestplate</option>
                    <option value="cyber-rig">Cyber Core Rig</option>
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-slate-400">Arm Part</span>
                  <select
                    value={bodyPartsCfg.armVariant}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        bodyParts: { ...bodyPartsCfg, armVariant: e.target.value as ArmPartVariant },
                      })
                    }
                    className="w-full h-8 px-1.5 rounded bg-[#181a20] border border-white/10 text-slate-100"
                  >
                    <option value="default">Standard Arms</option>
                    <option value="power-gauntlet">Power Gauntlets</option>
                    <option value="bionic-frame">Bionic Exo-Arms</option>
                    <option value="clawed-beast">Clawed Beast Arms</option>
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-slate-400">Leg Part</span>
                  <select
                    value={bodyPartsCfg.legVariant}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        bodyParts: { ...bodyPartsCfg, legVariant: e.target.value as LegPartVariant },
                      })
                    }
                    className="w-full h-8 px-1.5 rounded bg-[#181a20] border border-white/10 text-slate-100"
                  >
                    <option value="default">Standard Legs</option>
                    <option value="heavy-greaves">Heavy Greaves</option>
                    <option value="sprinter-blades">Sprinter Blades</option>
                    <option value="digitigrade">Digitigrade Beast</option>
                  </select>
                </label>
              </div>
            </div>

            {props.onAddShape && (
              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-medium text-slate-300">Spawn Ready-Made 3D Part</span>
                  <span className="text-amber-300 font-mono">
                    Bone: {BONE_LABELS[selectedBoneId] || selectedBoneId}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {AXUMI_SHAPE_CATALOG.filter((c) => c.kind.startsWith('part-')).map((bp) => (
                    <button
                      key={bp.kind}
                      type="button"
                      onClick={() => props.onAddShape?.(bp.kind, null)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        props.onAddShape?.(bp.kind, selectedBoneId);
                      }}
                      title={`Click to add ${bp.label} on stage (or right-click to attach to ${selectedBoneId})`}
                      className="py-1.5 px-1.5 rounded bg-[#181a20] hover:bg-amber-500/20 border border-white/10 hover:border-amber-400/50 text-[10px] font-medium text-slate-200 truncate"
                    >
                      + {bp.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => props.onAddShape?.('part-wing', 'chest')}
                  className="w-full py-1.5 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-[10px] font-semibold text-sky-200"
                >
                  + Attach Wing Blade Directly to Chest Bone
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <hr className="border-white/10" />

      {/* Detailed Styling */}
      <section className="space-y-2.5">
        <button
          type="button"
          onClick={() => setShowDetailedChar((v) => !v)}
          className="w-full py-2 px-2.5 rounded-lg bg-[#131417] border border-white/10 hover:border-amber-400/40 flex items-center justify-between text-xs font-semibold text-slate-200"
        >
          <span className="flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-amber-400" />
            <span>Detailed Styling (Face, Lip-Sync &amp; Armor)</span>
          </span>
          {showDetailedChar ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showDetailedChar && (
          <div className="space-y-3.5 p-2.5 rounded-lg bg-[#131417] border border-white/10">
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-300">
                Subject Body Form (Earth &amp; Fantasy)
              </span>
              <div className="grid grid-cols-2 gap-1">
                {RIG_PROFILE_OPTIONS.map((rp) => (
                  <button
                    key={rp.id}
                    type="button"
                    onClick={() => props.onUpdateCharacter({ ...activeCharacter, rigProfile: rp.id })}
                    className={`px-2 py-1.5 rounded text-left text-[10px] font-medium border ${
                      activeCharacter.rigProfile === rp.id
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#181a20] border-white/10 text-slate-300'
                    }`}
                  >
                    {rp.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-300">
                  Eyebrows, Lips &amp; Lip-Sync
                </span>
                <button
                  type="button"
                  onClick={() => void studioAudioEngine.previewSpeechTest()}
                  className="px-2 py-1 rounded bg-sky-500/20 border border-sky-400/50 text-[10px] font-medium text-sky-200 flex items-center gap-1"
                >
                  <Volume2 className="w-3 h-3" />
                  <span>Test Lip-Sync</span>
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {(['arched', 'sharp', 'thick', 'soft'] as EyebrowStyle[]).map((es) => (
                  <button
                    key={es}
                    type="button"
                    onClick={() =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        facial: { ...facialCfg, eyebrowStyle: es },
                      })
                    }
                    className={`py-1 rounded text-[10px] capitalize border ${
                      facialCfg.eyebrowStyle === es
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#181a20] border-white/10 text-slate-300'
                    }`}
                  >
                    {es}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-4 gap-1">
                {(['natural', 'bold', 'anime-line', 'smile'] as LipStyle[]).map((ls) => (
                  <button
                    key={ls}
                    type="button"
                    onClick={() =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        facial: { ...facialCfg, lipStyle: ls },
                      })
                    }
                    className={`py-1 rounded text-[10px] capitalize border ${
                      facialCfg.lipStyle === ls
                        ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                        : 'bg-[#181a20] border-white/10 text-slate-300'
                    }`}
                  >
                    {ls.replace('-', ' ')}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 text-[10px]">
                <label className="flex items-center justify-between bg-[#181a20] px-2 py-1 rounded border border-white/10">
                  <span className="text-slate-300">Brow Color</span>
                  <input
                    type="color"
                    value={facialCfg.eyebrowColor}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        facial: { ...facialCfg, eyebrowColor: e.target.value },
                      })
                    }
                    className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between bg-[#181a20] px-2 py-1 rounded border border-white/10">
                  <span className="text-slate-300">Lip Color</span>
                  <input
                    type="color"
                    value={facialCfg.lipColor}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        facial: { ...facialCfg, lipColor: e.target.value },
                      })
                    }
                    className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[10px]">
                <label className="space-y-0.5">
                  <span className="text-slate-400">Brow Tilt ({facialCfg.eyebrowTilt.toFixed(1)})</span>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.1}
                    value={facialCfg.eyebrowTilt}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        facial: { ...facialCfg, eyebrowTilt: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-amber-400"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-slate-400">Mouth Open ({Math.round(facialCfg.mouthOpen * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={facialCfg.mouthOpen}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        facial: { ...facialCfg, mouthOpen: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-rose-400"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={facialCfg.lipSyncEnabled}
                  onChange={(e) =>
                    props.onUpdateCharacter({
                      ...activeCharacter,
                      facial: { ...facialCfg, lipSyncEnabled: e.target.checked },
                    })
                  }
                  className="accent-sky-400"
                />
                <span>Auto Audio Lip-Sync During Playback</span>
              </label>
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-300">
                  Armor &amp; Metallic Parts
                </span>
                <label className="flex items-center gap-1.5 text-[10px] text-amber-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={armorCfg.armorPlatedTorso}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        armor: { ...armorCfg, armorPlatedTorso: e.target.checked },
                      })
                    }
                    className="accent-amber-400"
                  />
                  <span>Armored Chestplate</span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-1">
                {ARMOR_PRESETS.map((ap) => (
                  <button
                    key={ap.id}
                    type="button"
                    onClick={() =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        materialFinish: 'pbr-metallic',
                        armor: { ...armorCfg, preset: ap.id },
                      })
                    }
                    className={`px-2 py-1.5 rounded text-left text-[10px] border ${
                      armorCfg.preset === ap.id
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-[#181a20] border-white/10 text-slate-300'
                    }`}
                  >
                    {ap.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2 text-[10px]">
                <label className="space-y-0.5">
                  <span className="text-slate-400">Metal ({Math.round(armorCfg.metalness * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={armorCfg.metalness}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        armor: { ...armorCfg, metalness: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-sky-400"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-slate-400">Gloss ({Math.round((1 - armorCfg.roughness) * 100)}%)</span>
                  <input
                    type="range"
                    min={0.08}
                    max={0.85}
                    step={0.03}
                    value={armorCfg.roughness}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        armor: { ...armorCfg, roughness: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-sky-400"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-slate-400">Scale ({armorCfg.tiling}x)</span>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    step={1}
                    value={armorCfg.tiling}
                    onChange={(e) =>
                      props.onUpdateCharacter({
                        ...activeCharacter,
                        armor: { ...armorCfg, tiling: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-amber-400"
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </section>

      <hr className="border-white/10" />

      {/* Cloth Textures & Custom Garments */}
      <section className="space-y-3">
        <button
          type="button"
          onClick={() => setShowClothSection((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-slate-200 hover:text-white"
        >
          <span className="flex items-center gap-1.5">
            <Shirt className="w-3.5 h-3.5 text-amber-400" />
            <span>Cloth Textures &amp; Designs</span>
          </span>
          <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span>{clothCfg.preset}</span>
            {showClothSection ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {showClothSection && (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              {CLOTH_PRESETS.map((cp) => (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() =>
                    props.onUpdateCharacter({
                      ...activeCharacter,
                      cloth: { ...clothCfg, preset: cp.id },
                    })
                  }
                  className={`px-2.5 py-2 rounded-lg text-left text-[11px] font-medium border transition-colors ${
                    clothCfg.preset === cp.id
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-[#131417] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {cp.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Weave Tiling</span>
                  <span className="font-mono">{clothCfg.tiling}x</span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={6}
                  step={1}
                  value={clothCfg.tiling}
                  onChange={(e) =>
                    props.onUpdateCharacter({
                      ...activeCharacter,
                      cloth: { ...clothCfg, tiling: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-400"
                />
              </div>
              <div>
                <label className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Fabric Sheen</span>
                  <span className="font-mono">{Math.round(clothCfg.sheen * 100)}%</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={clothCfg.sheen}
                  onChange={(e) =>
                    props.onUpdateCharacter({
                      ...activeCharacter,
                      cloth: { ...clothCfg, sheen: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => clothPatternInputRef.current?.click()}
                className="min-h-[38px] px-2.5 rounded-lg bg-[#242730] border border-white/10 hover:bg-[#2e323e] text-[11px] font-medium text-slate-100 flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-amber-400" />
                <span className="truncate">
                  {clothCfg.customPatternName || 'Upload Design'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => garmentMeshInputRef.current?.click()}
                className="min-h-[38px] px-2.5 rounded-lg bg-[#242730] border border-white/10 hover:bg-[#2e323e] text-[11px] font-medium text-slate-100 flex items-center justify-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5 text-sky-400" />
                <span className="truncate">
                  {clothCfg.customGarmentName || 'Upload 3D Cloth'}
                </span>
              </button>
            </div>
            {(clothCfg.customPatternName || clothCfg.customGarmentName) && (
              <button
                type="button"
                onClick={() => {
                  props.onUpdateCustomClothAssets({});
                  props.onUpdateCharacter({
                    ...activeCharacter,
                    cloth: {
                      preset: clothCfg.preset,
                      tiling: clothCfg.tiling,
                      sheen: clothCfg.sheen,
                    },
                  });
                }}
                className="text-[11px] text-slate-400 hover:text-rose-400"
              >
                Clear custom cloth design / garment
              </button>
            )}

            <input
              ref={clothPatternInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleClothPatternUpload}
            />
            <input
              ref={garmentMeshInputRef}
              type="file"
              accept=".glb,.gltf,.obj,.fbx"
              className="hidden"
              onChange={handleGarmentMeshUpload}
            />
          </>
        )}
      </section>
    </>
  );
};
