import type { CameraMode } from '../game/types';

interface TitleScreenProps {
  cameraMode: CameraMode;
  onSelectCameraMode: (mode: CameraMode) => void;
  onStartSolo: () => void;
  onOpenMultiplayer: () => void;
  onOpenSettings: () => void;
  onOpenCredits: () => void;
}

export function TitleScreen({
  cameraMode,
  onSelectCameraMode,
  onStartSolo,
  onOpenMultiplayer,
  onOpenSettings,
  onOpenCredits,
}: TitleScreenProps) {
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10 pointer-events-none"
      style={{
        background:
          'linear-gradient(90deg, rgba(4,7,12,0.86) 0%, rgba(4,7,12,0.52) 44%, rgba(4,7,12,0.12) 100%)',
      }}
    >
      {/* Top Row: Subtle Utility Actions */}
      <div className="flex items-center justify-between">
        <div className="text-xs tracking-[0.25em] uppercase text-[#88a39b] font-semibold">
          Forest Survival Horror
        </div>
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-[#cde0d8] bg-[#091017]/90 border border-[#24363d] hover:border-[#5eead4] hover:text-white transition-colors rounded"
          >
            Settings
          </button>
          <button
            type="button"
            onClick={onOpenCredits}
            className="px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-[#cde0d8] bg-[#091017]/90 border border-[#24363d] hover:border-[#5eead4] hover:text-white transition-colors rounded"
          >
            Credits
          </button>
        </div>
      </div>

      {/* Main Left-Third Lockup over Calm Negative Space */}
      <div className="max-w-lg my-auto pointer-events-auto">
        {/* Bespoke Inline SVG Title Emblem */}
        <div className="mb-6">
          <svg
            viewBox="0 0 460 132"
            className="w-full max-w-[430px] h-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.9)]"
            role="img"
            aria-label="HAUNTED WOODS"
          >
            {/* Pale Moon */}
            <circle cx="52" cy="48" r="28" fill="#cbd5e1" opacity="0.22" />
            <circle cx="52" cy="48" r="21" fill="#e2e8f0" opacity="0.85" />
            <circle cx="60" cy="43" r="19" fill="#060b10" />
            {/* Pine Silhouette Trio */}
            <polygon points="34,82 44,44 54,82" fill="#0d1715" />
            <polygon points="48,84 62,36 76,84" fill="#0a1210" />
            <polygon points="20,84 30,52 40,84" fill="#0a1210" />
            {/* Ghost Eyes */}
            <circle cx="58" cy="60" r="2.2" fill="#f43f5e" />
            <circle cx="66" cy="60" r="2.2" fill="#f43f5e" />
            {/* Title Typography */}
            <text
              x="96"
              y="62"
              fill="#e2ede8"
              fontSize="44"
              fontWeight="800"
              letterSpacing="5"
              fontFamily="Georgia, Cambria, serif"
            >
              HAUNTED
            </text>
            <text
              x="98"
              y="108"
              fill="#7dd3fc"
              fontSize="38"
              fontWeight="700"
              letterSpacing="10"
              fontFamily="Georgia, Cambria, serif"
            >
              WOODS
            </text>
            <line x1="98" y1="74" x2="430" y2="74" stroke="#334155" strokeWidth="1.5" />
          </svg>
        </div>

        {/* Camera Perspective Switch */}
        <div className="mb-5">
          <div className="text-[11px] uppercase tracking-[0.2em] text-[#8ba5a0] mb-2 font-semibold">
            Camera Perspective
          </div>
          <div className="inline-flex rounded border border-[#23343b] bg-[#070d12]/95 p-1 gap-1">
            <button
              type="button"
              onClick={() => onSelectCameraMode('first-person')}
              className={`px-4 py-1.5 text-xs font-semibold tracking-wide rounded transition-colors ${
                cameraMode === 'first-person'
                  ? 'bg-[#0ea5e9] text-[#041019]'
                  : 'text-[#9cb4ae] hover:text-white'
              }`}
            >
              First-Person
            </button>
            <button
              type="button"
              onClick={() => onSelectCameraMode('third-person')}
              className={`px-4 py-1.5 text-xs font-semibold tracking-wide rounded transition-colors ${
                cameraMode === 'third-person'
                  ? 'bg-[#0ea5e9] text-[#041019]'
                  : 'text-[#9cb4ae] hover:text-white'
              }`}
            >
              Third-Person
            </button>
          </div>
        </div>

        {/* Primary Mode Actions */}
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStartSolo}
            className="flex-1 px-6 py-3.5 text-sm font-bold uppercase tracking-[0.16em] bg-[#b91c1c] hover:bg-[#dc2626] text-white border border-[#ef4444]/60 rounded shadow-lg transition-colors cursor-pointer"
          >
            Solo Mode
          </button>
          <button
            type="button"
            onClick={onOpenMultiplayer}
            className="flex-1 px-6 py-3.5 text-sm font-bold uppercase tracking-[0.16em] bg-[#0b151e] hover:bg-[#122434] text-[#bae6fd] border border-[#0284c7]/70 rounded shadow-lg transition-colors cursor-pointer"
          >
            Multiplayer Mode
          </button>
        </div>
      </div>

      {/* Bottom Safe-Margin Single Flat Control Hint Line */}
      <div className="text-center text-xs tracking-wider text-[#89a19a] font-medium">
        WASD Move &nbsp;&middot;&nbsp; Mouse Look &nbsp;&middot;&nbsp; Left-Click Spray Water &nbsp;&middot;&nbsp; E Interact / Revive &nbsp;&middot;&nbsp; Shift Sprint &nbsp;&middot;&nbsp; C Camera &nbsp;&middot;&nbsp; Esc Pause
      </div>
    </div>
  );
}
