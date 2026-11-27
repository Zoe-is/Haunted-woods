import type { AuthUser, RoomStatePayload } from './types';

export interface MultiplayerClientHandlers {
  onAuthOk: (userId: string) => void;
  onRoomJoined: (roomId: string) => void;
  onRoomLeft: () => void;
  onRoomState: (state: RoomStatePayload) => void;
  onError: (message: string) => void;
  onDisconnect: () => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private handlers: MultiplayerClientHandlers;

  constructor(handlers: MultiplayerClientHandlers) {
    this.handlers = handlers;
  }

  public connect(user: AuthUser): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      let settled = false;
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token: user.token }));
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === 'auth_ok') {
          if (!settled) {
            settled = true;
            resolve();
          }
          this.handlers.onAuthOk(String(msg.userId || ''));
        } else if (msg.type === 'room_joined') {
          this.handlers.onRoomJoined(String(msg.roomId || ''));
        } else if (msg.type === 'room_left') {
          this.handlers.onRoomLeft();
        } else if (msg.type === 'room_state') {
          this.handlers.onRoomState(msg.state as RoomStatePayload);
        } else if (msg.type === 'error') {
          const message = String(msg.message || 'Multiplayer error');
          if (!settled) {
            settled = true;
            reject(new Error(message));
          }
          this.handlers.onError(message);
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('Unable to connect to multiplayer server.'));
        }
      };

      ws.onclose = () => {
        this.handlers.onDisconnect();
      };
    });
  }

  private send(obj: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  public createRoom(roomName: string): void {
    this.send({ type: 'create_room', roomName });
  }

  public joinRoom(roomId: string): void {
    this.send({ type: 'join_room', roomId });
  }

  public leaveRoom(): void {
    this.send({ type: 'leave_room' });
  }

  public startMatch(): void {
    this.send({ type: 'start_match' });
  }

  public restartMatch(): void {
    this.send({ type: 'restart_match' });
  }

  public sendInput(input: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    spraying: boolean;
    sprinting: boolean;
    holdingRevive: boolean;
  }): void {
    this.send({ type: 'player_input', ...input });
  }

  public sendInteract(targetKind: string, targetId: string): void {
    this.send({ type: 'interact', targetKind, targetId });
  }

  public sendShareWater(targetPlayerId: string): void {
    this.send({ type: 'share_water', targetPlayerId });
  }

  public close(): void {
    try {
      this.ws?.close();
    } catch {
      // Ignore
    }
    this.ws = null;
  }
}
