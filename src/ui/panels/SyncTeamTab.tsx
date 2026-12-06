import React, { useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Laptop,
  LogIn,
  LogOut,
  MessageSquarePlus,
  Smartphone,
} from 'lucide-react';
import type { StudioPanelsProps } from './studioPanelTypes';

export const SyncTeamTab: React.FC<StudioPanelsProps> = (props) => {
  const {
    project,
    user,
    collabMembers,
    collabConnected,
    followPresenter,
    pinCommentMode,
    comments,
    cloudProjects,
    offlineProjects,
  } = props;

  const [copiedLink, setCopiedLink] = useState(false);

  return (
    <>
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">Cloud Account &amp; Sync</h3>
          <span className="text-[11px] font-mono text-slate-400">
            {project.syncStatus === 'synced'
              ? 'Synced'
              : project.syncStatus === 'pending'
              ? 'Queued Offline'
              : 'Local Draft'}
          </span>
        </div>

        {user ? (
          <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#131417] border border-white/10">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-100 truncate">
                {user.displayName || 'Animator'}
              </p>
              <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={props.onSignOut}
              className="px-2.5 py-1.5 rounded bg-[#242730] text-xs text-slate-300 hover:text-white flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={props.onSignIn}
            className="w-full min-h-[40px] rounded-lg bg-sky-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 hover:bg-sky-400"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In with Google to Sync Devices</span>
          </button>
        )}

        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">Your Desktop &amp; Mobile Shots</span>
            <button
              type="button"
              onClick={props.onCreateNewProject}
              className="text-[11px] text-amber-400 hover:text-amber-300 font-medium"
            >
              + New Shot
            </button>
          </div>
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {cloudProjects.map((cp) => (
              <button
                key={cp.projectId}
                type="button"
                onClick={() => void props.onSwitchProject(cp.projectId)}
                className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between border ${
                  cp.projectId === project.id
                    ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                    : 'bg-[#131417] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                <span className="truncate font-medium">{cp.title}</span>
                <span className="text-[10px] font-mono text-slate-400 ml-2 shrink-0">
                  <Cloud className="w-3 h-3 inline mr-1 text-sky-400" />
                  {cp.role}
                </span>
              </button>
            ))}
            {offlineProjects
              .filter((op) => !cloudProjects.some((cp) => cp.projectId === op.id))
              .map((op) => (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => void props.onSwitchProject(op.id)}
                  className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between border ${
                    op.id === project.id
                      ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                      : 'bg-[#131417] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <span className="truncate font-medium">{op.title}</span>
                  <span className="text-[10px] font-mono text-slate-400 ml-2 shrink-0">
                    Offline
                  </span>
                </button>
              ))}
          </div>
        </div>
      </section>

      <hr className="border-white/10" />

      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">Live Team Collaboration</h3>
          <span className="text-[11px] font-mono text-slate-400">
            {collabConnected ? `${collabMembers.length} live` : 'Connecting'}
          </span>
        </div>

        {collabMembers.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {collabMembers.map((m) => (
              <div
                key={m.clientId}
                className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#131417] border border-white/10 text-[11px]"
              >
                {m.device === 'mobile' ? (
                  <Smartphone className="w-3 h-3 text-sky-400" />
                ) : (
                  <Laptop className="w-3 h-3 text-amber-400" />
                )}
                <span className="text-slate-200">{m.displayName}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={props.onToggleFollowPresenter}
            className={`flex-1 py-2 rounded-lg text-xs font-medium border ${
              followPresenter
                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                : 'bg-[#131417] border-white/10 text-slate-300'
            }`}
          >
            {followPresenter ? 'Following Live Scrub' : 'Follow Teammates'}
          </button>
          <button
            type="button"
            disabled={!user}
            onClick={() =>
              void props.onToggleSharing(!project.isShared, project.shareRole)
            }
            className={`flex-1 py-2 rounded-lg text-xs font-medium border disabled:opacity-50 ${
              project.isShared
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : 'bg-[#131417] border-white/10 text-slate-300'
            }`}
          >
            {project.isShared ? 'Shared Room On' : 'Enable Share Link'}
          </button>
        </div>

        {project.isShared && (
          <div className="flex items-center gap-1.5">
            <select
              value={project.shareRole}
              onChange={(e) =>
                void props.onToggleSharing(true, e.target.value as 'viewer' | 'editor')
              }
              className="h-8 px-2 rounded bg-[#131417] border border-white/10 text-xs text-slate-200"
            >
              <option value="editor">Can Edit</option>
              <option value="viewer">Can Review</option>
            </select>
            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}/?project=${project.id}`;
                void navigator.clipboard.writeText(url);
                setCopiedLink(true);
                setTimeout(() => setCopiedLink(false), 2000);
              }}
              className="flex-1 h-8 px-2.5 rounded bg-[#242730] border border-white/10 text-xs text-slate-100 flex items-center justify-center gap-1.5"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'Copied Room URL' : 'Copy Share Link'}</span>
            </button>
          </div>
        )}
      </section>

      <hr className="border-white/10" />

      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">3D Viewport Feedback</h3>
          <button
            type="button"
            onClick={props.onTogglePinCommentMode}
            className={`px-2.5 py-1 rounded text-[11px] font-medium flex items-center gap-1 border ${
              pinCommentMode
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-[#242730] border-white/10 text-slate-200'
            }`}
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>{pinCommentMode ? 'Cancel Pin' : 'Pin Note in 3D'}</span>
          </button>
        </div>

        {comments.length === 0 ? (
          <p className="text-xs text-slate-500">
            No 3D notes yet. Tap Pin Note in 3D then tap anywhere on the model.
          </p>
        ) : (
          <div className="space-y-1.5">
            {comments.map((c) => (
              <div
                key={c.id}
                className="p-2.5 rounded-lg bg-[#131417] border border-white/10 space-y-1"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-200">{c.authorName}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => props.onJumpToFrame(c.frame)}
                      className="font-mono text-amber-300 hover:underline"
                    >
                      f{c.frame}
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onToggleCommentResolved(c.id, !c.resolved)}
                      className={`text-[10px] px-1.5 py-0.5 rounded border ${
                        c.resolved
                          ? 'border-emerald-500/40 text-emerald-300'
                          : 'border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {c.resolved ? 'Resolved' : 'Resolve'}
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-300">{c.body}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
};
