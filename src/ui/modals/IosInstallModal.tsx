import React from 'react';

interface IosInstallModalProps {
  onClose: () => void;
}

export const IosInstallModal: React.FC<IosInstallModalProps> = ({ onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
    <div className="w-full max-w-sm rounded-xl bg-[#1b1d22] border border-white/10 p-5 space-y-3">
      <h3 className="text-base font-semibold text-white">Install Axumi Forge Studio on iPhone / iPad</h3>
      <p className="text-xs text-slate-300 leading-relaxed">
        1. Tap the <strong>Share</strong> icon in Safari.
        <br />
        2. Scroll down and tap <strong>Add to Home Screen</strong> for full offline studio editing on the go.
      </p>
      <button
        type="button"
        onClick={onClose}
        className="w-full py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs"
      >
        Got It
      </button>
    </div>
  </div>
);
