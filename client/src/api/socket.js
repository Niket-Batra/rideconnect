import { io } from "socket.io-client";

const socketUrl =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.DEV ? "http://localhost:5001" : undefined);

const socket = io(socketUrl, {
  autoConnect: false,
});

export default socket;