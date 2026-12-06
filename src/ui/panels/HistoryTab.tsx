import React, { useState } from 'react';
import { GitBranch } from 'lucide-react';
import type { StudioPanelsProps } from './studioPanelTypes';

export const HistoryTab: React.FC<StudioPanelsProps> = (props) => {
  const { project, versions, previewingVersionId } = props;
  const [checkpointMsg, setCheckpointMsg] = useState('');
  const [savingCheckpoint, setSavingCheckpoint] = useState(false);

  return (
    <>
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">Snapshot Version History</h3>
          <span className="font-mono text-[11px] text-amber-300">
            Current v{project.currentVersion}
          </span>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSavingCheckpoint(true);
            try {
              await props.onCreateCheckpoint(
                checkpointMsg.trim() ||
                  `Manual snapshot from ${window.innerWidth < 768 ? 'mobile' : 'desktop'}`
              );
              setCheckpointMsg('');
            } finally {
              setSavingCheckpoint(false);
            }
          }}
          className="space-y-2"
        >
          <input
            type="text"
            value={checkpointMsg}
            onChange={(e) => setCheckpointMsg(e.target.value)}
            placeholder="Checkpoint note (e.g. Polished walk cycle & cape)..."
            className="w-full h-9 px-2.5 rounded-lg bg-[#131417] border border-white/10 text-xs text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={savingCheckpoint}
            className="w-full min-h-[40px] rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-amber-400 disabled:opacity-50"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>{savingCheckpoint ? 'Snapshotting...' : 'Create Snapshot Checkpoint'}</span>
          </button>
        </form>

        {previewingVersionId && (
          <div className="flex items-center justify-between p-2 rounded-lg bg-sky-500/15 border border-sky-400/40 text-xs text-sky-200">
            <span>Previewing historical snapshot</span>
            <button
              type="button"
              onClick={() => props.onPreviewVersion(null)}
              className="px-2 py-0.5 rounded bg-sky-500 text-slate-950 font-semibold text-[11px]"
            >
              Exit Preview
            </button>
          </div>
        )}
      </section>

      <hr className="border-white/10" />

      <section className="space-y-2">
        {versions.length === 0 ? (
          <p className="text-xs text-slate-500">
            No snapshots recorded yet. Create your first checkpoint above to track changes across desktop &amp; mobile.
          </p>
        ) : (
          versions.map((ver) => {
            const isPreviewing = previewingVersionId === ver.id;
            return (
              <div
                key={ver.id}
                className={`p-3 rounded-lg border space-y-2 ${
                  isPreviewing
                    ? 'bg-sky-500/10 border-sky-400/50'
                    : 'bg-[#131417] border-white/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                      <span className="font-mono text-amber-300">v{ver.versionNumber}</span>
                      <span className="text-slate-500">·</span>
                      <span className="truncate">{ver.message}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                      <span>{ver.authorName}</span>
                      <span>·</span>
                      <span>{ver.deviceType}</span>
                      <span>·</span>
                      <span>
                        {new Date(ver.createdAtMs).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {ver.triggerType}
                  </span>
                </div>

                <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2">
                  <span>{ver.stats?.keyframeCount ?? 0} keys</span>
                  <span>·</span>
                  <span>{ver.stats?.boneCount ?? 17} bones</span>
                  <span>·</span>
                  <span>{ver.stats?.buildingCount ?? 0} buildings</span>
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => props.onPreviewVersion(isPreviewing ? null : ver)}
                    className="flex-1 py-1.5 rounded bg-[#242730] hover:bg-[#2e3340] text-xs font-medium text-slate-200"
                  >
                    {isPreviewing ? 'Stop Preview' : 'Preview'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void props.onRevertVersion(ver)}
                    className="flex-1 py-1.5 rounded bg-amber-500/20 border border-amber-400/40 hover:bg-amber-500/30 text-xs font-semibold text-amber-200"
                  >
                    Revert Here
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>
    </>
  );
};
