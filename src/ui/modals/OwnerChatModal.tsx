import React from 'react';
import { Bot, Send, X } from 'lucide-react';

interface OwnerChatModalProps {
  userEmail: string;
  model: 'gpt-4o-mini' | 'gpt-4o' | 'gpt-4.1';
  hasOpenAIKey: boolean | null;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  input: string;
  busy: boolean;
  onChangeModel: (model: 'gpt-4o-mini' | 'gpt-4o' | 'gpt-4.1') => void;
  onChangeInput: (val: string) => void;
  onRunAction: (action: 'chat' | 'character' | 'motion', promptOverride?: string) => Promise<void>;
  onClear: () => void;
  onClose: () => void;
}

export const OwnerChatModal: React.FC<OwnerChatModalProps> = ({
  userEmail,
  model,
  hasOpenAIKey,
  messages,
  input,
  busy,
  onChangeModel,
  onChangeInput,
  onRunAction,
  onClear,
  onClose,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
    <div className="w-full max-w-lg rounded-2xl bg-[#1b1d22] border border-emerald-400/50 p-4 sm:p-5 space-y-3.5 shadow-2xl max-h-[88vh] flex flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 text-emerald-300" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">Owner ChatGPT Studio</h3>
            <p className="text-[11px] text-emerald-300 truncate">{userEmail}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            value={model}
            onChange={(e) => onChangeModel(e.target.value as 'gpt-4o-mini' | 'gpt-4o' | 'gpt-4.1')}
            className="h-8 px-2 rounded-lg bg-[#131417] border border-white/10 text-xs text-slate-200"
          >
            <option value="gpt-4o-mini">gpt-4o-mini</option>
            <option value="gpt-4o">gpt-4o</option>
            <option value="gpt-4.1">gpt-4.1</option>
          </select>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Close Owner ChatGPT"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {hasOpenAIKey === false && (
        <div className="rounded-lg bg-amber-500/15 border border-amber-400/40 px-3 py-2 text-[11px] text-amber-200">
          Set <code className="font-mono font-semibold">OPENAI_API_KEY</code> in Settings &rarr; Secrets to connect live ChatGPT responses.
        </div>
      )}

      <div className="flex-1 min-h-[200px] max-h-[340px] overflow-y-auto space-y-2 rounded-xl bg-[#131417] border border-white/10 p-3">
        {messages.length === 0 ? (
          <div className="text-xs text-slate-400 space-y-2">
            <p>
              Private Owner Workspace: chat with ChatGPT about your 3D scene, or directly spawn characters &amp; keyframe motion into the stage.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  void onRunAction(
                    'character',
                    'Cyberpunk phoenix samurai with glowing obsidian armor'
                  )
                }
                className="px-2.5 py-1 rounded bg-[#242730] hover:bg-emerald-500/20 border border-white/10 text-[11px] text-emerald-200"
              >
                + Spawn Character via ChatGPT
              </button>
              <button
                type="button"
                onClick={() =>
                  void onRunAction(
                    'motion',
                    'Heroic sword draw and slash anticipation animation'
                  )
                }
                className="px-2.5 py-1 rounded bg-[#242730] hover:bg-sky-500/20 border border-white/10 text-[11px] text-sky-200"
              >
                + Animate Active Rig via ChatGPT
              </button>
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={idx}
              className={`rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-amber-500/15 border border-amber-400/30 text-amber-100 ml-6'
                  : 'bg-[#1b1d22] border border-white/10 text-slate-200 mr-6'
              }`}
            >
              {msg.content}
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void onRunAction('chat');
        }}
        className="space-y-2"
      >
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={input}
            onChange={(e) => onChangeInput(e.target.value)}
            placeholder="Ask ChatGPT or describe a 3D character / motion..."
            className="flex-1 h-9 px-3 rounded-lg bg-[#131417] border border-white/10 text-xs text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="h-9 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{busy ? '...' : 'Chat'}</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy || !input.trim()}
              onClick={() => void onRunAction('character')}
              className="px-2.5 py-1 rounded bg-[#242730] hover:bg-[#2d323e] border border-emerald-400/40 text-emerald-200 disabled:opacity-45"
            >
              Build 3D Character
            </button>
            <button
              type="button"
              disabled={busy || !input.trim()}
              onClick={() => void onRunAction('motion')}
              className="px-2.5 py-1 rounded bg-[#242730] hover:bg-[#2d323e] border border-sky-400/40 text-sky-200 disabled:opacity-45"
            >
              Generate Keyframes
            </button>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="text-slate-400 hover:text-slate-200"
            >
              Clear
            </button>
          )}
        </div>
      </form>
    </div>
  </div>
);
