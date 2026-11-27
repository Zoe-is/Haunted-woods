import { useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { CreditsModal, GameOverModal, PauseModal, SettingsModal } from './components/Modals';
import { MultiplayerModal } from './components/MultiplayerModal';
import { TitleScreen } from './components/TitleScreen';
import { HauntedWoodsEngine } from './game/HauntedWoodsEngine';
import { MultiplayerClient } from './game/multiplayerClient';
import type {
  AuthUser,
  CameraMode,
  GamePhase,
  GameSettings,
  HudSnapshot,
  RoomStatePayload,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mode: 'solo',
  cameraMode: 'first-person',
  water: 100,
  maxWater: 100,
  lowWaterWarning: false,
  healthState: 'alive',
  downedTimer: 0,
  reviveProgress: 0,
  invulnerable: false,
  hasKey: false,
  cabinUnlocked: false,
  exitUnlocked: false,
  objectives: [],
  teammates: [],
  nearbyPrompt: null,
  nearbyTeammateRevive: null,
  nearbyWaterShare: null,
  nearestGhostDist: 99,
  elapsedSeconds: 0,
  ghostsRepelled: 0,
  activeLoreNote: null,
  jumpscareActive: false,
  outcomeReason: '',
  pointerLocked: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HauntedWoodsEngine | null>(null);
  const mpClientRef = useRef<MultiplayerClient | null>(null);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [settings, setSettings] = useState<GameSettings>({
    cameraMode: 'first-person',
    mouseSensitivity: 0.0022,
    masterVolume: 0.7,
    muted: false,
    fov: 72,
  });

  const [mpOpen, setMpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [roomState, setRoomState] = useState<RoomStatePayload | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);

  const authUserRef = useRef<AuthUser | null>(null);
  authUserRef.current = authUser;
  const phaseRef = useRef<GamePhase>('title');
  phaseRef.current = phase;

  // Mount Three.js WebGL Engine once (never torn down by React HUD state updates)
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new HauntedWoodsEngine(mount, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onPhaseChange: (nextPhase) => setPhase(nextPhase),
      onSendMultiplayerInput: (input) => mpClientRef.current?.sendInput(input),
      onSendInteract: (kind, id) => mpClientRef.current?.sendInteract(kind, id),
      onSendShareWater: (targetId) => mpClientRef.current?.sendShareWater(targetId),
    });
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startSolo(undefined, false);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
      mpClientRef.current?.close();
    };
  }, []);

  // Enter / Space handshake on Title Screen when no modal is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'title' || mpOpen || settingsOpen || creditsOpen) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        engineRef.current?.startSolo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mpOpen, settingsOpen, creditsOpen]);

  const handleUpdateSettings = (partial: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      engineRef.current?.updateSettings(next);
      return next;
    });
  };

  const handleSelectCameraMode = (mode: CameraMode) => {
    handleUpdateSettings({ cameraMode: mode });
  };

  const ensureMpClient = async (user: AuthUser): Promise<MultiplayerClient> => {
    if (mpClientRef.current) return mpClientRef.current;
    const client = new MultiplayerClient({
      onAuthOk: () => {},
      onRoomJoined: () => setMpError(null),
      onRoomLeft: () => setRoomState(null),
      onRoomState: (state) => {
        setRoomState(state);
        if (state.status === 'playing' && phaseRef.current === 'title' && authUserRef.current) {
          setMpOpen(false);
          engineRef.current?.startMultiplayerMatch(authUserRef.current.id, state);
        } else if (state.status === 'playing' && (phaseRef.current === 'gameover' || phaseRef.current === 'victory') && authUserRef.current) {
          engineRef.current?.startMultiplayerMatch(authUserRef.current.id, state);
        } else {
          engineRef.current?.applyMultiplayerState(state);
        }
      },
      onError: (msg) => setMpError(msg),
      onDisconnect: () => {
        mpClientRef.current = null;
      },
    });
    await client.connect(user);
    mpClientRef.current = client;
    return client;
  };

  const handleAuthSuccess = async (user: AuthUser) => {
    setMpError(null);
    setAuthUser(user);
    try {
      await ensureMpClient(user);
    } catch (err) {
      setMpError(err instanceof Error ? err.message : 'Failed to connect to multiplayer server.');
    }
  };

  const handleCreateRoom = async (roomName: string) => {
    if (!authUser) return;
    try {
      const client = await ensureMpClient(authUser);
      client.createRoom(roomName);
    } catch (err) {
      setMpError(err instanceof Error ? err.message : 'Unable to create room.');
    }
  };

  const handleJoinRoom = async (roomId: string) => {
    if (!authUser) return;
    try {
      const client = await ensureMpClient(authUser);
      client.joinRoom(roomId);
    } catch (err) {
      setMpError(err instanceof Error ? err.message : 'Unable to join room.');
    }
  };

  const handleLeaveRoom = () => {
    mpClientRef.current?.leaveRoom();
    setRoomState(null);
  };

  const handleReturnTitle = () => {
    if (hud.mode === 'multiplayer') {
      mpClientRef.current?.leaveRoom();
      setRoomState(null);
    }
    engineRef.current?.returnToTitle();
  };

  const handleRestart = () => {
    if (hud.mode === 'multiplayer') {
      mpClientRef.current?.restartMatch();
    } else {
      engineRef.current?.startSolo();
    }
  };

  const isMultiplayerHost = Boolean(roomState && authUser && roomState.hostId === authUser.id);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#04070a]">
      {/* Isolated WebGL Mount Container */}
      <div
        ref={canvasMountRef}
        data-testid="game-canvas-container"
        className="fixed inset-0 w-full h-full"
      />

      {/* Title Screen */}
      {phase === 'title' && (
        <TitleScreen
          cameraMode={settings.cameraMode}
          onSelectCameraMode={handleSelectCameraMode}
          onStartSolo={() => engineRef.current?.startSolo()}
          onOpenMultiplayer={() => {
            setMpError(null);
            setMpOpen(true);
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenCredits={() => setCreditsOpen(true)}
        />
      )}

      {/* Active Gameplay HUD */}
      {(phase === 'playing' || phase === 'paused') && (
        <GameHUD
          hud={hud}
          muted={settings.muted}
          onToggleCamera={() => {
            const next = engineRef.current?.toggleCameraMode();
            if (next) setSettings((prev) => ({ ...prev, cameraMode: next }));
          }}
          onToggleMute={() => handleUpdateSettings({ muted: !settings.muted })}
          onPause={() => engineRef.current?.setPhase('paused')}
          onInteractClick={() => engineRef.current?.triggerInteract()}
          onShareWaterClick={() => engineRef.current?.triggerShareWater()}
        />
      )}

      {/* Pause Modal */}
      <PauseModal
        open={phase === 'paused'}
        cameraMode={settings.cameraMode}
        muted={settings.muted}
        onResume={() => engineRef.current?.setPhase('playing')}
        onToggleCamera={() => {
          const next = engineRef.current?.toggleCameraMode();
          if (next) setSettings((prev) => ({ ...prev, cameraMode: next }));
        }}
        onToggleMute={() => handleUpdateSettings({ muted: !settings.muted })}
        onOpenSettings={() => setSettingsOpen(true)}
        onRestart={handleRestart}
        onReturnTitle={handleReturnTitle}
      />

      {/* Game Over / Victory Modal */}
      <GameOverModal
        hud={hud}
        isMultiplayerHost={isMultiplayerHost}
        onRestart={handleRestart}
        onReturnTitle={handleReturnTitle}
      />

      {/* Multiplayer Lobby Modal */}
      <MultiplayerModal
        open={mpOpen && phase === 'title'}
        user={authUser}
        roomState={roomState}
        cameraMode={settings.cameraMode}
        error={mpError}
        onSelectCameraMode={handleSelectCameraMode}
        onAuthSuccess={handleAuthSuccess}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onLeaveRoom={handleLeaveRoom}
        onStartMatch={() => mpClientRef.current?.startMatch()}
        onClose={() => setMpOpen(false)}
      />

      {/* Settings & Credits Modals */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onUpdate={handleUpdateSettings}
        onClose={() => setSettingsOpen(false)}
      />
      <CreditsModal open={creditsOpen} onClose={() => setCreditsOpen(false)} />
    </main>
  );
}
