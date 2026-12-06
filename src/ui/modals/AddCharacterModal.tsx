import React, { useRef, useState } from 'react';
import { Upload, UserPlus, X } from 'lucide-react';
import type { CharacterBlueprint, RigProfile } from '../../types/studio';
import { QUICK_CAST_PRESETS, RIG_PROFILE_OPTIONS } from '../panels/studioPanelTypes';

interface AddCharacterModalProps {
  baseCharacter: CharacterBlueprint;
  onClose: () => void;
  onAddCharacterToScene: (bp: CharacterBlueprint) => Promise<void>;
  onUpload3DCharacterFiles: (files: File[], splitMulti: boolean, addAsNew: boolean) => Promise<void>;
  onMediaTo3D: (file: File, mode: 'character' | 'prop' | 'motion', note: string) => Promise<void>;
  onOpenAiCharacterStudio: () => void;
}

export const AddCharacterModal: React.FC<AddCharacterModalProps> = ({
  baseCharacter,
  onClose,
  onAddCharacterToScene,
  onUpload3DCharacterFiles,
  onMediaTo3D,
  onOpenAiCharacterStudio,
}) => {
  const [newCharName, setNewCharName] = useState('Axumi Hero');
  const [newCharRig, setNewCharRig] = useState<RigProfile>('biped-hero');
  const [newCharColor, setNewCharColor] = useState('#2563EB');
  const [splitMultiCharPack, setSplitMultiCharPack] = useState(true);

  const modalModelFilesInputRef = useRef<HTMLInputElement | null>(null);
  const modalMediaInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-xl bg-[#1b1d22] border border-white/10 p-5 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-amber-400" />
            <h3 className="text-base font-semibold text-white">Add 3D Character to Stage</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Close Add 3D Character Modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Option 1: Quick Custom 3D Character */}
        <div className="rounded-lg bg-[#131417] border border-white/10 p-3 space-y-2.5">
          <div className="text-xs font-semibold text-slate-200">1. Create Custom 3D Character</div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
            <input
              type="text"
              value={newCharName}
              onChange={(e) => setNewCharName(e.target.value)}
              placeholder="Character name (e.g. Axumi Hero)"
              className="rounded-lg bg-[#1b1d22] border border-white/10 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400/60"
            />
            <label className="flex items-center gap-2 rounded-lg bg-[#1b1d22] border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 cursor-pointer">
              <span>Color</span>
              <input
                type="color"
                value={newCharColor}
                onChange={(e) => setNewCharColor(e.target.value)}
                className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {RIG_PROFILE_OPTIONS.map((rp) => (
              <button
                key={rp.id}
                type="button"
                onClick={() => setNewCharRig(rp.id)}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border text-left truncate ${
                  newCharRig === rp.id
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#1b1d22] border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {rp.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              const cleanName = newCharName.trim() || 'Axumi Hero';
              const customBp: CharacterBlueprint = {
                ...baseCharacter,
                name: cleanName,
                sourceType: 'preset',
                rigProfile: newCharRig,
                palette: {
                  ...baseCharacter.palette,
                  primary: newCharColor,
                },
              };
              void onAddCharacterToScene(customBp);
              onClose();
            }}
            className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Custom 3D Character</span>
          </button>
        </div>

        {/* Option 2: Upload File(s) with 3D Characters */}
        <div className="rounded-lg bg-[#131417] border border-white/10 p-3 space-y-2.5">
          <div className="text-xs font-semibold text-slate-200">
            2. Upload File with 3D Character(s) (.glb, .gltf, .obj, .fbx, .json)
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Select one or more 3D model files, or a multi-character scene / JSON pack file. Each character gets full rig controls and can be animated independently.
          </p>
          <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={splitMultiCharPack}
              onChange={(e) => setSplitMultiCharPack(e.target.checked)}
              className="rounded border-white/20 bg-[#1b1d22]"
            />
            <span>Split multi-character 3D scene files into separate cast characters</span>
          </label>
          <input
            ref={modalModelFilesInputRef}
            type="file"
            multiple
            accept=".glb,.gltf,.obj,.fbx,.json"
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (files.length > 0) {
                onClose();
                void onUpload3DCharacterFiles(files, splitMultiCharPack, true);
              }
            }}
          />
          <button
            type="button"
            onClick={() => modalModelFilesInputRef.current?.click()}
            className="w-full py-2 rounded-lg bg-[#242730] hover:bg-[#2d313c] border border-sky-400/40 text-sky-200 font-semibold text-xs flex items-center justify-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5 text-sky-400" />
            <span>Choose 3D Character File(s)</span>
          </button>
        </div>

        {/* Option 3: Instant 3D Roster */}
        <div className="rounded-lg bg-[#131417] border border-white/10 p-3 space-y-2">
          <div className="text-xs font-semibold text-slate-200">
            3. Instant 3D Characters, Animals, Trees &amp; Fantasy
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {QUICK_CAST_PRESETS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                onClick={() => {
                  void onAddCharacterToScene(qp.bp);
                  onClose();
                }}
                className="px-2.5 py-2 rounded-lg bg-[#1b1d22] hover:bg-[#252832] border border-white/10 text-[11px] font-medium text-slate-200 text-left truncate"
              >
                + {qp.label}
              </button>
            ))}
          </div>
        </div>

        {/* Option 4: From Image / Video or AI Prompt */}
        <div className="rounded-lg bg-[#131417] border border-white/10 p-3 space-y-2">
          <div className="text-xs font-semibold text-slate-200">
            4. Turn Image / Video into 3D or Generate with AI
          </div>
          <input
            ref={modalMediaInputRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) {
                onClose();
                void onMediaTo3D(file, 'character', '');
              }
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => modalMediaInputRef.current?.click()}
              className="py-2 px-3 rounded-lg bg-[#1b1d22] hover:bg-[#252832] border border-white/10 text-xs font-medium text-slate-200"
            >
              Upload Image / Video
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAiCharacterStudio();
              }}
              className="py-2 px-3 rounded-lg bg-[#1b1d22] hover:bg-[#252832] border border-white/10 text-xs font-medium text-amber-300"
            >
              Open AI Character Studio
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
