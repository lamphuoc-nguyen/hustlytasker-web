import { io, type Socket } from "socket.io-client";

import type { ClientToServerEvents, ServerToClientEvents } from "@/lib/realtime/events";

const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: AppSocket | null = null;

/**
 * Lazily creates the shared Socket.IO connection.
 *
 * Auth matches the REST client (`lib/api/client.ts`): the backend's
 * HttpOnly `accessToken` cookie is sent automatically via `withCredentials`,
 * so there is no token to attach by hand here. The connection is opened on
 * first use and reused for the lifetime of the tab — call `disconnectSocket()`
 * on logout so a stale session doesn't keep receiving events.
 */
export function getSocket(): AppSocket {
  if (!socket) {
    socket = io(SOCKET_URL, {
      withCredentials: true,
      autoConnect: false,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });
  }
  return socket;
}

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
}
