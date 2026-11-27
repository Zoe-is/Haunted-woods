import { useEffect, useState } from 'react';
import type { AuthUser, CameraMode, RoomStatePayload, RoomSummary } from '../game/types';

interface MultiplayerModalProps {
  open: boolean;
  user: AuthUser | null;
  roomState: RoomStatePayload | null;
  cameraMode: CameraMode;
  error: string | null;
  onSelectCameraMode: (mode: CameraMode) => void;
  onAuthSuccess: (user: AuthUser) => void;
  onCreateRoom: (roomName: string) => void;
  onJoinRoom: (roomId: string) => void;
  onLeaveRoom: () => void;
  onStartMatch: () => void;
  onClose: () => void;
}

export function MultiplayerModal({
  open,
  user,
  roomState,
  cameraMode,
  error,
  onSelectCameraMode,
  onAuthSuccess,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onStartMatch,
  onClose,
}: MultiplayerModalProps) {
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [googleNotice, setGoogleNotice] = useState<string | null>(null);
  const [callsign, setCallsign] = useState('');
  const [roomNameInput, setRoomNameInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [localErr, setLocalErr] = useState<string | null>(null);
  const [busyAuth, setBusyAuth] = useState(false);

  useEffect(() => {
    if (!open) return;
    fetch('/api/auth/config')
      .then((r) => r.json())
      .then((data: { googleClientId?: string | null }) => {
        setGoogleClientId(data.googleClientId || null);
      })
      .catch(() => setGoogleClientId(null));
  }, [open]);

  const refreshRooms = async () => {
    setLoadingRooms(true);
    try {
      const resp = await fetch('/api/rooms');
      const data = (await resp.json()) as { rooms?: RoomSummary[] };
      setRooms(data.rooms ?? []);
    } catch {
      setRooms([]);
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    if (open && user && !roomState) {
      void refreshRooms();
    }
  }, [open, user, roomState]);

  if (!open) return null;

  const handleGoogleSignIn = () => {
    setLocalErr(null);
    if (!googleClientId) {
      setGoogleNotice(
        'Google OAuth Client ID is not configured in this environment. Enter a survivor callsign below (no password required) to join online multiplayer rooms immediately.',
      );
      return;
    }

    const gsi = (window as unknown as {
      google?: {
        accounts?: {
          id?: {
            initialize: (cfg: { client_id: string; callback: (r: { credential?: string }) => void }) => void;
            prompt: () => void;
          };
        };
      };
    }).google;

    if (!gsi?.accounts?.id) {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = () => handleGoogleSignIn();
      script.onerror = () => setLocalErr('Could not load Google Sign-In script.');
      document.head.appendChild(script);
      return;
    }

    gsi.accounts.id.initialize({
      client_id: googleClientId,
      callback: async (response: { credential?: string }) => {
        if (!response.credential) return;
        setBusyAuth(true);
        try {
          const resp = await fetch('/api/auth/google', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: response.credential }),
          });
          const data = (await resp.json()) as { user?: AuthUser; error?: string };
          if (!resp.ok || !data.user) {
            setLocalErr(data.error || 'Google Sign-In failed.');
          } else {
            onAuthSuccess(data.user);
          }
        } catch {
          setLocalErr('Network error verifying Google Sign-In.');
        } finally {
          setBusyAuth(false);
        }
      },
    });
    gsi.accounts.id.prompt();
  };

  const handleSurvivorSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalErr(null);
    const trimmed = callsign.trim();
    if (trimmed.length < 2) {
      setLocalErr('Enter a survivor callsign (at least 2 characters).');
      return;
    }
    setBusyAuth(true);
    try {
      const resp = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await resp.json()) as { user?: AuthUser; error?: string };
      if (!resp.ok || !data.user) {
        setLocalErr(data.error || 'Could not start online session.');
      } else {
        onAuthSuccess(data.user);
      }
    } catch {
      setLocalErr('Unable to reach multiplayer server.');
    } finally {
      setBusyAuth(false);
    }
  };

  const displayError = error || localErr;
  const isHost = Boolean(roomState && user && roomState.hostId === user.id);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#03060a]/85">
      <div className="w-full max-w-2xl rounded-lg border border-[#243742] bg-[#080f16] p-6 text-[#e2ece8] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1b2b34] pb-4 mb-5">
          <div>
            <h2 className="text-xl font-bold tracking-wider uppercase text-[#f0f7f4]">
              Multiplayer Survival
            </h2>
            <p className="text-xs text-[#88a39b] mt-0.5">
              Team up with up to 4 survivors, share water, and revive fallen teammates
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider rounded border border-[#2a3f4a] text-[#a7beb7] hover:text-white hover:border-[#5eead4]"
          >
            Back
          </button>
        </div>

        {displayError && (
          <div className="mb-4 rounded border border-[#ef4444]/60 bg-[#450a0a]/60 px-3.5 py-2.5 text-xs text-[#fecaca]">
            {displayError}
          </div>
        )}

        {/* Step 1: Secure Sign-In */}
        {!user && (
          <div className="space-y-5">
            <div className="rounded border border-[#1c2e38] bg-[#0b151e] p-4">
              <div className="text-sm font-semibold text-[#e2ece8] mb-1">
                Sign In to Enter Online Forest Rooms
              </div>
              <p className="text-xs text-[#8ea8a0] mb-4">
                Sign in with your Google account — the game never asks for your Google password.
              </p>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={busyAuth}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded bg-white text-[#111827] font-semibold text-sm hover:bg-[#e5e7eb] transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                Sign in with Google
              </button>

              {googleNotice && (
                <div className="mt-3 rounded border border-[#0284c7]/50 bg-[#082f49]/40 p-3 text-xs text-[#bae6fd]">
                  {googleNotice}
                </div>
              )}
            </div>

            <form onSubmit={handleSurvivorSession} className="rounded border border-[#1c2e38] bg-[#0b151e] p-4">
              <label htmlFor="survivor-callsign" className="block text-xs font-semibold uppercase tracking-wider text-[#9db6ae] mb-2">
                Online Survivor Callsign (Passwordless Session)
              </label>
              <div className="flex gap-2">
                <input
                  id="survivor-callsign"
                  type="text"
                  maxLength={24}
                  value={callsign}
                  onChange={(e) => setCallsign(e.target.value)}
                  placeholder="Enter your name (e.g. RangerAlex)"
                  className="flex-1 rounded border border-[#2a3d46] bg-[#050a0f] px-3.5 py-2.5 text-sm text-white placeholder-[#5a706b] focus:outline-none focus:border-[#38bdf8]"
                />
                <button
                  type="submit"
                  disabled={busyAuth}
                  className="px-5 py-2.5 rounded bg-[#0284c7] hover:bg-[#0ea5e9] text-white text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                >
                  Continue
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Step 2: Create or Join Room */}
        {user && !roomState && (
          <div className="space-y-5">
            <div className="flex items-center justify-between text-xs text-[#9eb8b0] bg-[#0b151e] border border-[#1c2e38] rounded px-3.5 py-2.5">
              <span>
                Signed in as <strong className="text-white">{user.name}</strong>
              </span>
              <span className="uppercase tracking-wider text-[#38bdf8] font-semibold">
                {user.provider === 'google' ? 'Google Verified' : 'Online Survivor'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded border border-[#1c2e38] bg-[#0b151e] p-4">
                <label htmlFor="room-name-input" className="block text-xs font-semibold uppercase tracking-wider text-[#9eb8b0] mb-2">
                  Create Room
                </label>
                <input
                  id="room-name-input"
                  type="text"
                  maxLength={24}
                  value={roomNameInput}
                  onChange={(e) => setRoomNameInput(e.target.value)}
                  placeholder={`${user.name}'s Woods`}
                  className="w-full rounded border border-[#2a3d46] bg-[#050a0f] px-3 py-2 text-sm text-white placeholder-[#586e68] mb-3 focus:outline-none focus:border-[#38bdf8]"
                />
                <button
                  type="button"
                  onClick={() => onCreateRoom(roomNameInput.trim() || `${user.name}'s Woods`)}
                  className="w-full py-2.5 rounded bg-[#b91c1c] hover:bg-[#dc2626] text-white text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                >
                  Create Room
                </button>
              </div>

              <div className="rounded border border-[#1c2e38] bg-[#0b151e] p-4">
                <label htmlFor="join-code-input" className="block text-xs font-semibold uppercase tracking-wider text-[#9eb8b0] mb-2">
                  Join Room by Code
                </label>
                <input
                  id="join-code-input"
                  type="text"
                  maxLength={8}
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="6-CHAR CODE"
                  className="w-full rounded border border-[#2a3d46] bg-[#050a0f] px-3 py-2 text-sm text-white uppercase tracking-widest placeholder-[#586e68] mb-3 focus:outline-none focus:border-[#38bdf8]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (joinCodeInput.trim().length < 3) {
                      setLocalErr('Enter a valid room code to join.');
                      return;
                    }
                    setLocalErr(null);
                    onJoinRoom(joinCodeInput.trim());
                  }}
                  className="w-full py-2.5 rounded bg-[#0284c7] hover:bg-[#0ea5e9] text-white text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                >
                  Join Room
                </button>
              </div>
            </div>

            {/* Active Rooms Browser */}
            <div className="rounded border border-[#1c2e38] bg-[#0b151e] p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#9eb8b0]">
                  Active Public Rooms
                </span>
                <button
                  type="button"
                  onClick={refreshRooms}
                  className="text-xs text-[#38bdf8] hover:underline"
                >
                  {loadingRooms ? 'Refreshing...' : 'Refresh List'}
                </button>
              </div>
              {rooms.length === 0 ? (
                <div className="text-xs text-[#6c857e] py-4 text-center">
                  No active rooms yet — create one to invite up to 3 teammates.
                </div>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {rooms.map((rm) => (
                    <div
                      key={rm.id}
                      className="flex items-center justify-between rounded border border-[#1f323c] bg-[#060c11] px-3 py-2"
                    >
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {rm.name} <span className="text-xs text-[#7dd3fc] ml-1">#{rm.id}</span>
                        </div>
                        <div className="text-[11px] text-[#7b968e]">
                          Host: {rm.hostName} &middot; {rm.playerCount}/{rm.maxPlayers} Players &middot; {rm.status}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={rm.playerCount >= rm.maxPlayers}
                        onClick={() => onJoinRoom(rm.id)}
                        className="px-3.5 py-1.5 rounded bg-[#0284c7] hover:bg-[#0ea5e9] disabled:opacity-40 text-xs font-bold uppercase text-white cursor-pointer"
                      >
                        Join
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 3: Waiting Room Lobby */}
        {user && roomState && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#1e313b] bg-[#0b151e] px-4 py-3">
              <div>
                <div className="text-base font-bold text-white">{roomState.roomName}</div>
                <div className="text-xs text-[#8ea8a0]">
                  Share Room Code:{' '}
                  <span className="font-mono text-sm font-bold text-[#7dd3fc] tracking-widest">
                    {roomState.roomId}
                  </span>
                </div>
              </div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#9db6ae]">
                {roomState.players.length} / 4 Survivors
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {roomState.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded border border-[#1f313a] bg-[#070e14] px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-3 h-3 rounded-full inline-block"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="text-sm font-semibold text-white">{p.name}</span>
                  </div>
                  <span className="text-[11px] uppercase tracking-wider text-[#7dd3fc]">
                    {p.id === roomState.hostId ? 'Host' : 'Ready'}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-[#1b2b34] pt-4">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#8ea8a0]">Camera:</span>
                <button
                  type="button"
                  onClick={() =>
                    onSelectCameraMode(cameraMode === 'first-person' ? 'third-person' : 'first-person')
                  }
                  className="px-3 py-1.5 rounded border border-[#2a3d46] text-xs font-semibold text-[#bae6fd] hover:border-[#38bdf8]"
                >
                  {cameraMode === 'first-person' ? 'First-Person' : 'Third-Person'}
                </button>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-4 py-2.5 rounded border border-[#334155] text-xs font-semibold uppercase tracking-wider text-[#cbd5e1] hover:text-white"
                >
                  Leave Room
                </button>
                {isHost ? (
                  <button
                    type="button"
                    onClick={onStartMatch}
                    className="px-6 py-2.5 rounded bg-[#b91c1c] hover:bg-[#dc2626] text-xs font-bold uppercase tracking-wider text-white cursor-pointer"
                  >
                    Enter Forest
                  </button>
                ) : (
                  <div className="px-4 py-2.5 text-xs text-[#8ea8a0]">
                    Waiting for host to start...
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
