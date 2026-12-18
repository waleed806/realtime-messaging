import { io } from "socket.io-client";
import { API_URL } from "./api";

let socket = null;

export function connectSocket() {
  if (socket) {
    socket.disconnect();
  }
  socket = io(API_URL, {
    withCredentials: true, // Send httpOnly "chat_token" cookie on handshake
    transports: ["websocket", "polling"],
  });
  return socket;
}

export function getSocket() {
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
