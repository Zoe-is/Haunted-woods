import type { CameraMode, GameSettings, HudSnapshot } from '../game/types';

export function PauseModal({
  open,
  cameraMode,
  muted,
  onResume,
  onToggleCamera,
  onToggleMute,
  onOpenSettings,
  onRestart,
  onReturnTitle,
}: {
  open: boolean;
  cameraMode: CameraMode;
  muted: boolean;
  onResume: () => void;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#03060a]/82">
      <div className="w-full max-w-sm rounded-lg border border-[#233640] bg-[#080f16] p-6 text-[#e4eeea] shadow-2xl">
        <h2 className="text-xl font-bold uppercase tracking-[0.2em] text-center text-white mb-5">
          Game Paused
        </h2>
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 rounded bg-[#0284c7] hover:bg-[#0ea5e9] text-white text-xs font-bold uppercase tracking-widest cursor-pointer"
          >
            Resume Survival
          </button>
          <button
            type="button"
            onClick={onToggleCamera}
            className="w-full py-2.5 rounded border border-[#263a45] bg-[#0b151e] hover:border-[#38bdf8] text-xs font-semibold uppercase tracking-wider text-[#bae6fd] cursor-pointer"
          >
            Camera: {cameraMode === 'first-person' ? 'First-Person' : 'Third-Person'}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="w-full py-2.5 rounded border border-[#263a45] bg-[#0b151e] hover:border-[#38bdf8] text-xs font-semibold uppercase tracking-wider text-[#cde0d8] cursor-pointer"
          >
            Audio: {muted ? 'Muted' : 'Enabled'}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full py-2.5 rounded border border-[#263a45] bg-[#0b151e] hover:border-[#38bdf8] text-xs font-semibold uppercase tracking-wider text-[#cde0d8] cursor-pointer"
          >
            Settings
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 rounded border border-[#7f1d1d] bg-[#2a0a0a] hover:bg-[#450a0a] text-xs font-semibold uppercase tracking-wider text-[#fecaca] cursor-pointer"
          >
            Restart Round
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full py-2.5 rounded border border-[#1f2f38] text-xs font-semibold uppercase tracking-wider text-[#8fa9a2] hover:text-white cursor-pointer"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}

export function SettingsModal({
  open,
  settings,
  onUpdate,
  onClose,
}: {
  open: boolean;
  settings: GameSettings;
  onUpdate: (partial: Partial<GameSettings>) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#03060a]/85">
      <div className="w-full max-w-md rounded-lg border border-[#243742] bg-[#080f16] p-6 text-[#e2ece8] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1b2b34] pb-3 mb-5">
          <h2 className="text-lg font-bold uppercase tracking-[0.16em] text-white">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded border border-[#2a3f4a] text-xs font-semibold uppercase text-[#9eb8b0] hover:text-white"
          >
            Done
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#9db6ae] mb-2">
              Default Camera Mode
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdate({ cameraMode: 'first-person' })}
                className={`py-2 rounded text-xs font-bold uppercase border cursor-pointer ${
                  settings.cameraMode === 'first-person'
                    ? 'bg-[#0284c7] border-[#38bdf8] text-white'
                    : 'bg-[#0b151e] border-[#22343e] text-[#9eb8b0]'
                }`}
              >
                First-Person
              </button>
              <button
                type="button"
                onClick={() => onUpdate({ cameraMode: 'third-person' })}
                className={`py-2 rounded text-xs font-bold uppercase border cursor-pointer ${
                  settings.cameraMode === 'third-person'
                    ? 'bg-[#0284c7] border-[#38bdf8] text-white'
                    : 'bg-[#0b151e] border-[#22343e] text-[#9eb8b0]'
                }`}
              >
                Third-Person
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="sens-range" className="flex justify-between text-xs font-semibold uppercase tracking-wider text-[#9db6ae] mb-1.5">
              <span>Mouse Sensitivity</span>
              <span className="tabular-nums text-[#7dd3fc]">
                {(settings.mouseSensitivity * 1000).toFixed(1)}
              </span>
            </label>
            <input
              id="sens-range"
              type="range"
              min={0.0008}
              max={0.005}
              step={0.0002}
              value={settings.mouseSensitivity}
              onChange={(e) => onUpdate({ mouseSensitivity: Number(e.target.value) })}
              className="w-full accent-[#38bdf8]"
            />
          </div>

          <div>
            <label htmlFor="fov-range" className="flex justify-between text-xs font-semibold uppercase tracking-wider text-[#9db6ae] mb-1.5">
              <span>Field of View</span>
              <span className="tabular-nums text-[#7dd3fc]">{settings.fov}&deg;</span>
            </label>
            <input
              id="fov-range"
              type="range"
              min={60}
              max={95}
              step={1}
              value={settings.fov}
              onChange={(e) => onUpdate({ fov: Number(e.target.value) })}
              className="w-full accent-[#38bdf8]"
            />
          </div>

          <div>
            <label htmlFor="vol-range" className="flex justify-between text-xs font-semibold uppercase tracking-wider text-[#9db6ae] mb-1.5">
              <span>Master Audio Volume</span>
              <span className="tabular-nums text-[#7dd3fc]">
                {Math.round(settings.masterVolume * 100)}%
              </span>
            </label>
            <input
              id="vol-range"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.masterVolume}
              onChange={(e) => onUpdate({ masterVolume: Number(e.target.value) })}
              className="w-full accent-[#38bdf8]"
            />
          </div>

          <label className="flex items-center justify-between pt-2 border-t border-[#1b2b34] cursor-pointer">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#9db6ae]">
              Mute All Sound
            </span>
            <input
              type="checkbox"
              checked={settings.muted}
              onChange={(e) => onUpdate({ muted: e.target.checked })}
              className="w-4 h-4 accent-[#38bdf8]"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

export function CreditsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#03060a]/85">
      <div className="w-full max-w-md rounded-lg border border-[#243742] bg-[#080f16] p-6 text-[#e2ece8] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1b2b34] pb-3 mb-4">
          <h2 className="text-lg font-bold uppercase tracking-[0.16em] text-white">Credits</h2>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded border border-[#2a3f4a] text-xs font-semibold uppercase text-[#9eb8b0] hover:text-white"
          >
            Close
          </button>
        </div>
        <div className="space-y-3 text-xs text-[#a8c0b8] leading-relaxed">
          <p>
            <strong className="text-white">HAUNTED WOODS</strong> — 3D Cooperative &amp; Solo Survival
            Horror Experience.
          </p>
          <p>
            Built with procedural WebGL forest geometry, dynamic PBR night lighting, spatial Web
            Audio horror synthesis, and real-time WebSocket multiplayer synchronization.
          </p>
          <p className="text-[#7dd3fc]">
            Tip: Ghosts recoil from clean water. Watch your canister gauge, listen for whispers
            behind the pines, and never leave a downed teammate behind.
          </p>
        </div>
      </div>
    </div>
  );
}

export function GameOverModal({
  hud,
  isMultiplayerHost,
  onRestart,
  onReturnTitle,
}: {
  hud: HudSnapshot;
  isMultiplayerHost: boolean;
  onRestart: () => void;
  onReturnTitle: () => void;
}) {
  if (hud.phase !== 'gameover' && hud.phase !== 'victory') return null;
  const isVictory = hud.phase === 'victory';
  const completedCount = hud.objectives.filter((o) => o.completed).length;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#030508]/88">
      <div
        className={`w-full max-w-md rounded-lg border p-7 text-center shadow-2xl ${
          isVictory
            ? 'border-[#10b981]/70 bg-[#071512]'
            : 'border-[#ef4444]/70 bg-[#140709]'
        }`}
      >
        <div
          className={`text-xs font-bold uppercase tracking-[0.25em] mb-1 ${
            isVictory ? 'text-[#6ee7b7]' : 'text-[#fca5a5]'
          }`}
        >
          {isVictory ? 'Escaped Alive' : 'Consumed By The Forest'}
        </div>
        <h2 className="text-3xl font-black uppercase tracking-[0.16em] text-white mb-2">
          {isVictory ? 'Victory' : 'Game Over'}
        </h2>
        <p className="text-xs text-[#cbd5e1] mb-6">
          {hud.outcomeReason || (isVictory ? 'You survived the Haunted Woods!' : 'The ghosts claimed the night.')}
        </p>

        <div className="grid grid-cols-3 gap-2.5 mb-6">
          <div className="rounded border border-white/10 bg-black/35 p-3">
            <div className="text-[10px] uppercase tracking-wider text-[#94a3b8]">Time</div>
            <div className="text-lg font-extrabold tabular-nums text-white mt-0.5">
              {Math.floor(hud.elapsedSeconds / 60)}:{String(hud.elapsedSeconds % 60).padStart(2, '0')}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-black/35 p-3">
            <div className="text-[10px] uppercase tracking-wider text-[#94a3b8]">Repelled</div>
            <div className="text-lg font-extrabold tabular-nums text-[#7dd3fc] mt-0.5">
              {hud.ghostsRepelled}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-black/35 p-3">
            <div className="text-[10px] uppercase tracking-wider text-[#94a3b8]">Objectives</div>
            <div className="text-lg font-extrabold tabular-nums text-[#6ee7b7] mt-0.5">
              {completedCount}/{hud.objectives.length}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          {(hud.mode === 'solo' || isMultiplayerHost) && (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="flex-1 py-3 rounded bg-[#b91c1c] hover:bg-[#dc2626] text-xs font-bold uppercase tracking-widest text-white cursor-pointer"
            >
              Restart
            </button>
          )}
          <button
            type="button"
            onClick={onReturnTitle}
            className="flex-1 py-3 rounded border border-[#334155] bg-[#0b131b] hover:border-[#64748b] text-xs font-bold uppercase tracking-widest text-[#e2e8f0] cursor-pointer"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
