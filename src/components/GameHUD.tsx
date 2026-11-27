import type { HudSnapshot } from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onInteractClick: () => void;
  onShareWaterClick: () => void;
}

export function GameHUD({
  hud,
  muted,
  onToggleCamera,
  onToggleMute,
  onPause,
  onInteractClick,
  onShareWaterClick,
}: GameHUDProps) {
  const threatAlpha =
    hud.jumpscareActive
      ? 0.72
      : hud.nearestGhostDist < 15
        ? Math.min(0.55, ((15 - hud.nearestGhostDist) / 15) * 0.55)
        : 0;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Peripheral Threat & Jumpscare Vignette */}
      {threatAlpha > 0.02 && (
        <div
          className="fixed inset-0 transition-opacity duration-150"
          style={{
            boxShadow: `inset 0 0 120px rgba(185, 28, 28, ${threatAlpha.toFixed(2)})`,
          }}
        />
      )}

      {/* Center Crosshair */}
      {hud.healthState === 'alive' && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        >
          <svg width="20" height="20" viewBox="0 0 20 20">
            <circle cx="10" cy="10" r="2" fill="#e2e8f0" opacity="0.85" />
            <circle cx="10" cy="10" r="6" fill="none" stroke="#94a3b8" strokeWidth="1" opacity="0.45" />
          </svg>
        </div>
      )}

      {/* Top-Left Cluster: Water Supply Bar + Objectives */}
      <div className="fixed top-4 left-4 flex flex-col gap-2.5 max-w-[260px]">
        {/* Water Supply */}
        <div
          className={`rounded border px-3.5 py-2.5 bg-[#060c12]/88 ${
            hud.lowWaterWarning ? 'border-[#ef4444]' : 'border-[#1e3540]'
          }`}
        >
          <div className="flex items-center justify-between gap-3 mb-1.5">
            <div className="flex items-center gap-1.5">
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 2.5C12 2.5 6 10.2 6 14.5C6 17.8 8.7 20.5 12 20.5C15.3 20.5 18 17.8 18 14.5C18 10.2 12 2.5 12 2.5Z"
                  fill={hud.lowWaterWarning ? '#ef4444' : '#38bdf8'}
                  stroke="#020617"
                  strokeWidth="1.5"
                />
              </svg>
              <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#9cb8b3]">
                Water Supply
              </span>
            </div>
            <span
              className={`text-lg font-extrabold tabular-nums leading-none ${
                hud.lowWaterWarning ? 'text-[#f87171]' : 'text-[#7dd3fc]'
              }`}
            >
              {hud.water}%
            </span>
          </div>
          <div className="h-2 w-full rounded-sm bg-[#0f1c24] overflow-hidden border border-[#1d313d]">
            <div
              className={`h-full transition-all duration-100 ${
                hud.lowWaterWarning ? 'bg-[#ef4444]' : 'bg-[#0ea5e9]'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, (hud.water / hud.maxWater) * 100))}%` }}
            />
          </div>
          {hud.lowWaterWarning && (
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#fca5a5] mt-1">
              {hud.water <= 0 ? 'Empty — Find Water Station!' : 'Low Water Warning'}
            </div>
          )}
        </div>

        {/* Objectives */}
        <div className="rounded border border-[#1a2b34] bg-[#060c12]/86 px-3.5 py-2.5">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#839f98]">
              Objectives
            </span>
            <span className="text-[10px] tabular-nums text-[#748c86]">
              {Math.floor(hud.elapsedSeconds / 60)}:{String(hud.elapsedSeconds % 60).padStart(2, '0')}
            </span>
          </div>
          <ul className="space-y-1">
            {hud.objectives.map((obj) => (
              <li
                key={obj.id}
                className={`flex items-center justify-between gap-2 text-[11px] ${
                  obj.completed ? 'text-[#6ee7b7] line-through opacity-75' : 'text-[#d8e6e1]'
                }`}
              >
                <span className="truncate">{obj.title}</span>
                <span className="tabular-nums font-semibold shrink-0 text-[#7dd3fc]">
                  {obj.current}/{obj.target}
                </span>
              </li>
            ))}
          </ul>
          {hud.invulnerable && (
            <div className="mt-2 rounded bg-[#064e3b]/70 border border-[#10b981]/50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#a7f3d0]">
              Spirit Shield Active
            </div>
          )}
        </div>
      </div>

      {/* Top-Right Compact Utility Controls */}
      <div className="fixed top-4 right-4 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Switch Camera Mode (C)"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleCamera();
          }}
          className="px-2.5 py-2 rounded border border-[#223540] bg-[#060c12]/90 hover:border-[#38bdf8] text-[11px] font-bold uppercase tracking-wider text-[#bae6fd] cursor-pointer"
        >
          {hud.cameraMode === 'first-person' ? '1P [C]' : '3P [C]'}
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={muted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="px-2.5 py-2 rounded border border-[#223540] bg-[#060c12]/90 hover:border-[#38bdf8] text-[11px] font-bold uppercase tracking-wider text-[#cde0d8] cursor-pointer"
        >
          {muted ? 'Muted [M]' : 'Audio [M]'}
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Pause Game (Esc)"
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          className="px-2.5 py-2 rounded border border-[#223540] bg-[#060c12]/90 hover:border-[#ef4444] text-[11px] font-bold uppercase tracking-wider text-[#f1f5f9] cursor-pointer"
        >
          Pause [Esc]
        </button>
      </div>

      {/* Bottom-Left Multiplayer Teammates Status */}
      {hud.mode === 'multiplayer' && hud.teammates.length > 0 && (
        <div className="fixed bottom-4 left-4 rounded border border-[#1b2d36] bg-[#060c12]/88 px-3.5 py-2.5 min-w-[220px]">
          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#839f98] mb-2">
            Teammates
          </div>
          <div className="space-y-1.5">
            {hud.teammates.map((mate) => (
              <div key={mate.id} className="flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: mate.color }}
                  />
                  <span className="truncate font-semibold text-white">{mate.name}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="text-[#7dd3fc] text-[11px]">{Math.round(mate.water)}%</span>
                  {mate.healthState === 'downed' ? (
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#7f1d1d] text-[#fecaca]">
                      Down {Math.ceil(mate.downedTimer)}s
                    </span>
                  ) : mate.healthState === 'eliminated' ? (
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#1f2937] text-[#9ca3af]">
                      Lost
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold uppercase text-[#6ee7b7]">Alive</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Center-Lower Contextual Prompts & Revive Progress */}
      <div className="fixed bottom-20 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2.5">
        {/* Local Player Downed State */}
        {hud.healthState === 'downed' && (
          <div className="rounded border border-[#ef4444] bg-[#2a0808]/92 px-6 py-4 text-center shadow-xl min-w-[300px]">
            <div className="text-sm font-extrabold uppercase tracking-[0.18em] text-[#fecaca]">
              You Are Downed!
            </div>
            <div className="text-2xl font-black tabular-nums text-white mt-1">
              {Math.ceil(hud.downedTimer)}s
            </div>
            <div className="text-xs text-[#fca5a5] mt-1">
              {hud.reviveProgress > 0
                ? 'Teammate is reviving you — hold on!'
                : 'Wait for a teammate to hold [E] near you'}
            </div>
            {hud.reviveProgress > 0 && (
              <div className="mt-2.5 h-2.5 w-full rounded bg-[#450a0a] overflow-hidden border border-[#f87171]/40">
                <div
                  className="h-full bg-[#34d399]"
                  style={{ width: `${Math.round(hud.reviveProgress * 100)}%` }}
                />
              </div>
            )}
          </div>
        )}

        {/* Reviving a Fallen Teammate */}
        {hud.healthState === 'alive' && hud.nearbyTeammateRevive && (
          <div className="rounded border border-[#10b981] bg-[#051d17]/92 px-5 py-3 text-center min-w-[270px]">
            <div className="text-xs font-bold uppercase tracking-wider text-[#a7f3d0]">
              Hold [E] to Revive {hud.nearbyTeammateRevive.name} (
              {Math.ceil(hud.nearbyTeammateRevive.downedTimer)}s left)
            </div>
            <div className="mt-2 h-2.5 w-full rounded bg-[#064e3b] overflow-hidden">
              <div
                className="h-full bg-[#34d399]"
                style={{ width: `${Math.round(hud.nearbyTeammateRevive.progress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Nearby Interact Prompt */}
        {hud.healthState === 'alive' && hud.nearbyPrompt && !hud.nearbyTeammateRevive && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onInteractClick();
            }}
            className="pointer-events-auto rounded border border-[#38bdf8]/70 bg-[#06111a]/92 px-4 py-2 text-xs font-bold tracking-wider uppercase text-[#e0f2fe] shadow-lg cursor-pointer"
          >
            {hud.nearbyPrompt}
          </button>
        )}

        {/* Nearby Water Share Prompt */}
        {hud.healthState === 'alive' && hud.nearbyWaterShare && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onShareWaterClick();
            }}
            className="pointer-events-auto rounded border border-[#0ea5e9]/60 bg-[#071824]/92 px-4 py-1.5 text-[11px] font-semibold tracking-wider text-[#bae6fd] cursor-pointer"
          >
            [G] Share 25% Water with {hud.nearbyWaterShare.name} ({hud.nearbyWaterShare.water}%)
          </button>
        )}
      </div>

      {/* Discovered Mysterious Note Toast */}
      {hud.activeLoreNote && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 max-w-md rounded border border-[#d97706]/70 bg-[#1a1308]/95 px-5 py-3.5 text-center shadow-2xl">
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#fbbf24]">
            {hud.activeLoreNote.title}
          </div>
          <p className="text-xs text-[#fef3c7] mt-1 leading-relaxed">{hud.activeLoreNote.text}</p>
        </div>
      )}

      {/* Subtle Bottom Pointer Lock Tip */}
      {!hud.pointerLocked && hud.healthState === 'alive' && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-[#8ba5a0]/85 tracking-wide">
          Click game view to lock mouse &amp; spray water &middot; Left-Click Spray &middot; E Interact &middot; C Camera
        </div>
      )}
    </div>
  );
}
