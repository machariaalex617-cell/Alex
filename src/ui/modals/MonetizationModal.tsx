import React, { useState } from 'react';
import { Check, Download, Sparkles, X } from 'lucide-react';

interface MonetizationModalProps {
  onClose: () => void;
  onExportCommercialGLB: () => void;
}

export const MonetizationModal: React.FC<MonetizationModalProps> = ({
  onClose,
  onExportCommercialGLB,
}) => {
  const [calcSubscribers, setCalcSubscribers] = useState(25);
  const [calcAssetSales, setCalcAssetSales] = useState(12);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#1b1d22] border border-emerald-500/40 p-5 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <img
              src="/axumi-logo.jpg"
              alt="Axumi Forge"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover border border-amber-400/40 shadow-sm shrink-0"
            />
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white">
                How to Earn Before &amp; After Publishing
              </h3>
              <p className="text-xs text-slate-400">
                Axumi Monetization Playbook · 4 revenue streams for 3D animators and creators
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Close Monetization Modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4 Monetization Channels */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl bg-[#131417] border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-300">1. Commercial 3D Asset Packs</span>
              <span className="text-[11px] font-mono text-amber-200">Instant Revenue</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Export rigged <code className="text-amber-200">.GLB</code> / <code className="text-amber-200">.OBJ</code> characters, buildings, and motion clips and sell them on <strong>Sketchfab, CGTrader, TurboSquid, Unreal Marketplace, and Unity Asset Store</strong>.
            </p>
            <div className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 rounded px-2 py-1 tabular-nums">
              Average Price: $25–$120 / character pack
            </div>
          </div>

          <div className="rounded-xl bg-[#131417] border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-sky-300">2. Freemium Studio Subscription</span>
              <span className="text-[11px] font-mono text-sky-200">Recurring SaaS</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Offer free posing and timeline animation, then gate <strong>AI Auto-Rigging, AI Character Generation, Voiceover TTS, and 4K Cloud Renders</strong> behind <strong>Axumi Pro ($19/mo)</strong> or <strong>Studio Commercial ($49/mo)</strong>.
            </p>
            <div className="text-[11px] font-mono text-sky-400 bg-sky-500/10 rounded px-2 py-1 tabular-nums">
              100 subscribers @ $19 = $1,900 / month MRR
            </div>
          </div>

          <div className="rounded-xl bg-[#131417] border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-300">3. VTuber &amp; Previz Commissions</span>
              <span className="text-[11px] font-mono text-emerald-200">High Ticket</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Offer 3D character design, custom armature rigging, and synchronized voice animatics to indie game studios, VTubers, and YouTube content creators using this studio directly.
            </p>
            <div className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 rounded px-2 py-1 tabular-nums">
              Commission Rate: $150–$600 per animated shot
            </div>
          </div>

          <div className="rounded-xl bg-[#131417] border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-purple-300">4. AI Compute Token Packs</span>
              <span className="text-[11px] font-mono text-purple-200">Microtransactions</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Sell credit bundles for AI generative operations (e.g. 50 Auto-Rig credits for $9.99 or 200 Video-to-3D credits for $29.99) via Stripe or Lemon Squeezy checkout.
            </p>
            <div className="text-[11px] font-mono text-purple-400 bg-purple-500/10 rounded px-2 py-1 tabular-nums">
              Zero App Store Tax on Web PWA (Keep 95–97%)
            </div>
          </div>
        </div>

        {/* Interactive Revenue Calculator */}
        <div className="rounded-xl bg-[#131417] border border-emerald-500/30 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Estimated Monthly Creator Income Calculator
            </span>
            <span className="text-sm font-mono font-bold text-emerald-400 tabular-nums">
              ${(calcSubscribers * 19 + calcAssetSales * 35).toLocaleString()} / month
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <div className="flex justify-between text-slate-400 mb-1">
                <span>Axumi Pro Subscribers ($19/mo)</span>
                <span className="font-mono text-white tabular-nums">{calcSubscribers}</span>
              </div>
              <input
                type="range"
                min="0"
                max="200"
                value={calcSubscribers}
                onChange={(e) => setCalcSubscribers(Number(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-slate-400 mb-1">
                <span>3D Character Asset Sales ($35 avg)</span>
                <span className="font-mono text-white tabular-nums">{calcAssetSales}</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={calcAssetSales}
                onChange={(e) => setCalcAssetSales(Number(e.target.value))}
                className="w-full accent-amber-500 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Pre-Publish Launch Checklist */}
        <div className="rounded-xl bg-[#131417] border border-white/10 p-4 space-y-2.5">
          <div className="text-xs font-bold text-slate-200">Pre-Publish Launch Checklist:</div>
          <ul className="space-y-1.5 text-xs text-slate-300">
            <li className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span><strong>1. Set up a Lemon Squeezy or Stripe checkout link:</strong> Web checkout keeps 95%–97% of your revenue, bypassing mobile store fees.</span>
            </li>
            <li className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span><strong>2. Export your first 3 character packs (.GLB):</strong> Upload them to Sketchfab Store or TurboSquid to validate demand.</span>
            </li>
            <li className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span><strong>3. Custom Domain &amp; PWA:</strong> Connect your domain and allow one-click offline install on iOS, Android, and Desktop.</span>
            </li>
          </ul>
        </div>

        {/* Bottom Actions */}
        <div className="flex items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onExportCommercialGLB();
            }}
            className="py-2.5 px-4 rounded-xl bg-[#242730] hover:bg-[#2d313c] border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            <span>Export Commercial .GLB Asset</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs"
          >
            Close Playbook
          </button>
        </div>
      </div>
    </div>
  );
};
