import React, { Suspense, lazy, useState } from 'react';
import {
  Building2,
  Camera,
  ChevronDown,
  ChevronUp,
  History,
  Sparkles,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './ErrorBoundary';
import {
  QUICK_CAST_PRESETS,
  RIG_PROFILE_OPTIONS,
  type CastMemberSummary,
  type StudioPanelsProps,
  type StudioTab,
} from '../ui/panels/studioPanelTypes';

export { QUICK_CAST_PRESETS, RIG_PROFILE_OPTIONS };
export type { CastMemberSummary, StudioTab, StudioPanelsProps };

const CharacterTab = lazy(() =>
  import('../ui/panels/CharacterTab').then((m) => ({ default: m.CharacterTab }))
);
const RigTab = lazy(() =>
  import('../ui/panels/RigTab').then((m) => ({ default: m.RigTab }))
);
const StageShapesTab = lazy(() =>
  import('../ui/panels/StageShapesTab').then((m) => ({ default: m.StageShapesTab }))
);
const RenderTab = lazy(() =>
  import('../ui/panels/RenderTab').then((m) => ({ default: m.RenderTab }))
);
const SyncTeamTab = lazy(() =>
  import('../ui/panels/SyncTeamTab').then((m) => ({ default: m.SyncTeamTab }))
);
const HistoryTab = lazy(() =>
  import('../ui/panels/HistoryTab').then((m) => ({ default: m.HistoryTab }))
);

const TABS: Array<{ id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'character', label: 'Character', icon: Sparkles },
  { id: 'rig', label: 'Rig & Pose', icon: Wand2 },
  { id: 'buildings', label: 'Shapes / Set', icon: Building2 },
  { id: 'render', label: 'Render', icon: Camera },
  { id: 'team', label: 'Sync / Team', icon: Users },
  { id: 'history', label: 'History', icon: History },
];

export const StudioPanels: React.FC<StudioPanelsProps> = (props) => {
  const { activeTab, onSelectTab, onCloseMobileDrawer, onHideInspector } = props;
  const [expandAllOpen, setExpandAllOpen] = useState(true);
  const [sectionExpandSignal, setSectionExpandSignal] = useState<{ open: boolean; seq: number }>({
    open: true,
    seq: 0,
  });

  const handleToggleAllSections = () => {
    const nextOpen = !expandAllOpen;
    setExpandAllOpen(nextOpen);
    setSectionExpandSignal((prev) => ({ open: nextOpen, seq: prev.seq + 1 }));
  };

  return (
    <div className="flex flex-col h-full bg-[#181a20] border-l border-white/10 text-slate-100">
      {/* Tab Navigation */}
      <div className="flex items-center justify-between border-b border-white/10 px-2 pt-2 gap-1 shrink-0">
        <div className="flex items-center gap-0.5 overflow-x-auto pb-1.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTab(t.id)}
                className={`px-2 py-1.5 rounded-md text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-[#242730] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 mb-1.5 shrink-0">
          {(activeTab === 'character' || activeTab === 'buildings' || activeTab === 'render') && (
            <button
              type="button"
              onClick={handleToggleAllSections}
              className="px-2 py-1 rounded-md bg-[#242730] text-slate-300 hover:text-white text-[10px] font-medium flex items-center gap-1 whitespace-nowrap"
              title="Expand or Collapse Panel Sections"
            >
              {expandAllOpen ? (
                <>
                  <ChevronUp className="w-3 h-3" />
                  <span className="hidden xl:inline">Collapse</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3 h-3" />
                  <span className="hidden xl:inline">Expand</span>
                </>
              )}
            </button>
          )}
          {onHideInspector && (
            <button
              type="button"
              onClick={onHideInspector}
              className="hidden lg:flex px-2 py-1 rounded-md bg-[#242730] text-slate-300 hover:text-white text-[10px] font-medium whitespace-nowrap"
              title="Hide Inspector Panel"
            >
              Hide
            </button>
          )}
          {onCloseMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobileDrawer}
              className="p-1.5 rounded-md bg-[#242730] text-slate-300 lg:hidden"
              aria-label="Close panel"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Lazy-Loaded Tab Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        <ErrorBoundary inline label="Inspector Tab">
          <Suspense
            fallback={
              <div className="py-10 text-center text-xs text-slate-400">
                Loading studio tools...
              </div>
            }
          >
            {activeTab === 'character' && (
              <CharacterTab {...props} sectionExpandSignal={sectionExpandSignal} />
            )}
            {activeTab === 'rig' && <RigTab {...props} />}
            {activeTab === 'buildings' && (
              <StageShapesTab {...props} sectionExpandSignal={sectionExpandSignal} />
            )}
            {activeTab === 'render' && (
              <RenderTab {...props} sectionExpandSignal={sectionExpandSignal} />
            )}
            {activeTab === 'team' && <SyncTeamTab {...props} />}
            {activeTab === 'history' && <HistoryTab {...props} />}
          </Suspense>
        </ErrorBoundary>
      </div>
    </div>
  );
};
