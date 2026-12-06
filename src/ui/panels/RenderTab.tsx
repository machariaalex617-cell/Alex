import React, { useEffect, useState } from 'react';
import { Camera, ChevronDown, ChevronUp, Download, Film, Sun } from 'lucide-react';
import type { LightingPreset } from '../../components/Viewport3D';
import type { AspectRatioPreset, ShadowStyleMode } from '../../types/studio';
import type { StudioPanelsProps } from './studioPanelTypes';

interface RenderTabProps extends StudioPanelsProps {
  sectionExpandSignal?: { open: boolean; seq: number };
}

export const RenderTab: React.FC<RenderTabProps> = (props) => {
  const {
    lightingPreset,
    lightingConfig,
    aspectRatio,
    renderReports,
    isOnline,
    sectionExpandSignal,
  } = props;

  const [showLightingSection, setShowLightingSection] = useState(true);

  useEffect(() => {
    if (!sectionExpandSignal || sectionExpandSignal.seq === 0) return;
    setShowLightingSection(sectionExpandSignal.open);
  }, [sectionExpandSignal]);

  return (
    <>
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">Camera Aspect Ratio</h3>
          <span className="text-[11px] font-mono text-amber-300">{aspectRatio}</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'free', label: 'Free' },
              { id: '16:9', label: '16:9 Wide' },
              { id: '9:16', label: '9:16 Reel' },
              { id: '1:1', label: '1:1 Square' },
              { id: '4:5', label: '4:5 Feed' },
              { id: '21:9', label: '21:9 Cine' },
            ] as Array<{ id: AspectRatioPreset; label: string }>
          ).map((ar) => (
            <button
              key={ar.id}
              type="button"
              onClick={() => props.onChangeAspectRatio(ar.id)}
              className={`py-2 px-2 rounded-lg text-[11px] font-medium border ${
                aspectRatio === ar.id
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-[#131417] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              {ar.label}
            </button>
          ))}
        </div>
      </section>

      <hr className="border-white/10" />

      <section className="space-y-3">
        <button
          type="button"
          onClick={() => setShowLightingSection((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-slate-200 hover:text-white"
        >
          <span className="flex items-center gap-1.5">
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            <span>Lumen Stage Lighting &amp; Shadows</span>
          </span>
          <span className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400">
            <span>{lightingConfig.shadowMode}</span>
            {showLightingSection ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </span>
        </button>

        {showLightingSection && (
          <>
            <div className="grid grid-cols-3 gap-1.5">
              {(['studio', 'sunset', 'cyber'] as LightingPreset[]).map((lp) => (
                <button
                  key={lp}
                  type="button"
                  onClick={() => {
                    props.onChangeLighting(lp);
                    props.onUpdateLightingConfig({ ...lightingConfig, preset: lp });
                  }}
                  className={`py-2 rounded-lg text-xs font-medium capitalize border ${
                    lightingPreset === lp
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-[#131417] border-white/10 text-slate-300'
                  }`}
                >
                  {lp}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'soft-cinematic', label: 'Soft Cinematic' },
                  { id: 'crisp-anime', label: 'Crisp Cel Shadow' },
                  { id: 'dramatic-noir', label: 'Dramatic Noir' },
                  { id: 'off', label: 'Shadows Off' },
                ] as Array<{ id: ShadowStyleMode; label: string }>
              ).map((sm) => (
                <button
                  key={sm.id}
                  type="button"
                  onClick={() =>
                    props.onUpdateLightingConfig({ ...lightingConfig, shadowMode: sm.id })
                  }
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border ${
                    lightingConfig.shadowMode === sm.id
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-[#131417] border-white/10 text-slate-300'
                  }`}
                >
                  {sm.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <label className="space-y-0.5">
                <span className="text-slate-400">Sun Angle ({lightingConfig.sunAzimuthDeg}°)</span>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={5}
                  value={lightingConfig.sunAzimuthDeg}
                  onChange={(e) =>
                    props.onUpdateLightingConfig({
                      ...lightingConfig,
                      sunAzimuthDeg: Number(e.target.value),
                    })
                  }
                  className="w-full accent-amber-400"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-slate-400">Sun Height ({lightingConfig.sunElevationDeg}°)</span>
                <input
                  type="range"
                  min={10}
                  max={85}
                  step={3}
                  value={lightingConfig.sunElevationDeg}
                  onChange={(e) =>
                    props.onUpdateLightingConfig({
                      ...lightingConfig,
                      sunElevationDeg: Number(e.target.value),
                    })
                  }
                  className="w-full accent-amber-400"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-slate-400">Key Power ({lightingConfig.keyIntensity.toFixed(1)})</span>
                <input
                  type="range"
                  min={0.4}
                  max={3.2}
                  step={0.1}
                  value={lightingConfig.keyIntensity}
                  onChange={(e) =>
                    props.onUpdateLightingConfig({
                      ...lightingConfig,
                      keyIntensity: Number(e.target.value),
                    })
                  }
                  className="w-full accent-sky-400"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-slate-400">Shadow Depth ({Math.round(lightingConfig.shadowDarkness * 100)}%)</span>
                <input
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.05}
                  value={lightingConfig.shadowDarkness}
                  onChange={(e) =>
                    props.onUpdateLightingConfig({
                      ...lightingConfig,
                      shadowDarkness: Number(e.target.value),
                    })
                  }
                  className="w-full accent-sky-400"
                />
              </label>
            </div>
            <label className="block space-y-0.5 text-[11px]">
              <span className="text-slate-400">Rim Backlight Glow ({lightingConfig.rimIntensity.toFixed(1)})</span>
              <input
                type="range"
                min={0}
                max={2.5}
                step={0.1}
                value={lightingConfig.rimIntensity}
                onChange={(e) =>
                  props.onUpdateLightingConfig({
                    ...lightingConfig,
                    rimIntensity: Number(e.target.value),
                  })
                }
                className="w-full accent-amber-400"
              />
            </label>
          </>
        )}
      </section>

      <hr className="border-white/10" />

      <section className="space-y-3">
        <h3 className="text-xs font-semibold text-slate-200">
          Cloud Quick-Render &amp; AI Critique
        </h3>
        <p className="text-[11px] text-slate-400">
          Captures the current camera frame and evaluates silhouette clarity, lighting contrast, and weight balance in the cloud.
        </p>
        <button
          type="button"
          disabled={props.isRenderingCloud || !isOnline}
          onClick={() => void props.onRunCloudRender()}
          className="w-full min-h-[42px] rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 hover:bg-amber-400 disabled:opacity-50"
        >
          <Camera className="w-4 h-4" />
          <span>
            {props.isRenderingCloud
              ? 'Rendering & Analyzing...'
              : 'Cloud Quick-Render & Critique'}
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={props.onExportFramePng}
            className="min-h-[38px] px-2.5 rounded-lg bg-[#242730] border border-white/10 hover:bg-[#2d323f] text-xs font-medium text-slate-100 flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            <span>Save PNG</span>
          </button>
          <button
            type="button"
            onClick={props.onToggleVideoExport}
            className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 ${
              props.isRecordingVideo
                ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                : 'bg-[#242730] border-white/10 hover:bg-[#2d323f] text-slate-100'
            }`}
          >
            <Film className="w-3.5 h-3.5 text-amber-400" />
            <span>{props.isRecordingVideo ? 'Stop Video' : 'Export .webm'}</span>
          </button>
        </div>

        {props.onOpenMonetizationModal && (
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-300">Earn with Axumi Studio</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                Playbook
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Learn how to package and sell your exported .GLB character packs, setup recurring Pro subscriptions, and take VTuber commissions.
            </p>
            <button
              type="button"
              onClick={props.onOpenMonetizationModal}
              className="w-full py-1.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-semibold transition-colors"
            >
              View Monetization Guide &amp; Calculator
            </button>
          </div>
        )}

        {renderReports.map((rep) => (
          <div
            key={rep.id}
            className="p-3 rounded-lg bg-[#131417] border border-white/10 space-y-2.5"
          >
            {rep.previewDataUrl && (
              <img
                src={rep.previewDataUrl}
                alt={`Cloud render frame ${rep.frame}`}
                referrerPolicy="no-referrer"
                className="w-full h-36 object-cover rounded border border-white/10"
              />
            )}
            <div className="grid grid-cols-4 gap-1 text-center font-mono text-[11px]">
              <div className="p-1.5 rounded bg-[#1b1d22]">
                <div className="text-slate-400 text-[10px]">Silh.</div>
                <div className="text-amber-300 font-semibold">{rep.scores.silhouette}</div>
              </div>
              <div className="p-1.5 rounded bg-[#1b1d22]">
                <div className="text-slate-400 text-[10px]">Light</div>
                <div className="text-sky-300 font-semibold">{rep.scores.lighting}</div>
              </div>
              <div className="p-1.5 rounded bg-[#1b1d22]">
                <div className="text-slate-400 text-[10px]">Weight</div>
                <div className="text-emerald-300 font-semibold">{rep.scores.balance}</div>
              </div>
              <div className="p-1.5 rounded bg-[#1b1d22]">
                <div className="text-slate-400 text-[10px]">Appeal</div>
                <div className="text-slate-100 font-semibold">{rep.scores.appeal}</div>
              </div>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{rep.critiqueSummary}</p>
            <ul className="space-y-1 text-[11px] text-slate-300 list-disc pl-4">
              {rep.suggestions.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </>
  );
};
