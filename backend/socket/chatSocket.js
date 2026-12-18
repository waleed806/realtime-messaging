const jwt = require("jsonwebtoken");
const Message = require("../models/Message");
const User = require("../models/User");
const { JWT_SECRET } = require("../middleware/auth");

// Keep track of which users are currently online: Map<userId, Set<socketId>>
const onlineUsers = new Map();

// Helper to parse cookies from Socket.IO's handshake header
function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  cookieHeader.split(";").forEach((part) => {
    const [key, ...rest] = part.trim().split("=");
    if (key) {
      cookies[key] = decodeURIComponent(rest.join("="));
    }
  });
  return cookies;
}

function initChatSocket(io) {
  // 1. Authenticate every Socket.IO connection using the httpOnly "chat_token" cookie
  io.use((socket, next) => {
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const token = cookies.chat_token || (socket.handshake.auth && socket.handshake.auth.token);
    if (!token) {
      return next(new Error("Authentication error: token missing"));
    }

    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      socket.user = { id: decoded.id, name: decoded.name, username: decoded.username };
      next();
    } catch (err) {
      return next(new Error("Authentication error: invalid token"));
    }
  });

  // 2. Handle connected user
  io.on("connection", (socket) => {
    const myId = String(socket.user.id);

    // Join personal room so we can send direct notifications even when chat isn't open
    socket.join(`user:${myId}`);

    // Mark user online
    if (!onlineUsers.has(myId)) {
      onlineUsers.set(myId, new Set());
    }
    onlineUsers.get(myId).add(socket.id);
    io.emit("presence:online", Array.from(onlineUsers.keys()));

    // Join a 1-on-1 DM room
    socket.on("dm:join", ({ peerId }) => {
      if (!peerId) return;
      const chatId = Message.buildChatId(myId, peerId);
      socket.join(`dm:${chatId}`);
    });

    // Leave a 1-on-1 DM room
    socket.on("dm:leave", ({ peerId }) => {
      if (!peerId) return;
      const chatId = Message.buildChatId(myId, peerId);
      socket.leave(`dm:${chatId}`);
    });

    // Send a realtime message (with clientId for optimistic UI & duplicate protection)
    socket.on("dm:send", async (payload) => {
      try {
        const { receiverId, text, clientId, replyTo } = payload || {};
        if (!receiverId || !text || !text.trim()) return;

        const cleanText = text.trim().slice(0, 1500);
        const chatId = Message.buildChatId(myId, receiverId);

        // Duplicate check using clientId
        if (clientId) {
          const existing = await Message.findOne({ chatId, clientId }).lean();
          if (existing) {
            socket.emit("dm:ack", { clientId, message: existing });
            return;
          }
        }

        // Save to MongoDB
        const created = await Message.create({
          chatId,
          senderId: myId,
          receiverId,
          text: cleanText,
          clientId: clientId || null,
          replyTo: replyTo || null,
        });

        const populated = await Message.findById(created._id)
          .populate("replyTo", "text senderId unsent")
          .lean();

        // Confirm to sender so optimistic temp message gets its real MongoDB _id
        socket.emit("dm:ack", { clientId, message: populated });

        // Broadcast to the DM room (the other user if they have this chat open)
        socket.to(`dm:${chatId}`).emit("dm:new", populated);

        // Also notify receiver's personal room (for sidebar unread count & preview)
        io.to(`user:${receiverId}`).emit("dm:sidebar_update", {
          peerId: myId,
          message: populated,
        });
      } catch (err) {
        console.error("dm:send error:", err.message);
        socket.emit("dm:error", { error: "Failed to send message" });
      }
    });

    // Mark messages from peerId as read
    socket.on("dm:read", async ({ peerId }) => {
      try {
        if (!peerId) return;
        const chatId = Message.buildChatId(myId, peerId);

        await Message.updateMany(
          { chatId, receiverId: myId, read: false },
          { $set: { read: true } }
        );

        // Tell the peer their messages were read (for blue/double ticks)
        socket.to(`dm:${chatId}`).emit("dm:read", { chatId, readBy: myId });
      } catch (err) {
        console.error("dm:read error:", err.message);
      }
    });

    // Typing indicators
    socket.on("dm:typing:start", ({ peerId }) => {
      if (!peerId) return;
      const chatId = Message.buildChatId(myId, peerId);
      socket.to(`dm:${chatId}`).emit("dm:typing:start", { userId: myId });
    });

    socket.on("dm:typing:stop", ({ peerId }) => {
      if (!peerId) return;
      const chatId = Message.buildChatId(myId, peerId);
      socket.to(`dm:${chatId}`).emit("dm:typing:stop", { userId: myId });
    });

    // Handle disconnect
    socket.on("disconnect", async () => {
      const sockets = onlineUsers.get(myId);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          onlineUsers.delete(myId);
          await User.findByIdAndUpdate(myId, { lastActive: new Date() }).catch(() => {});
        }
      }
      io.emit("presence:online", Array.from(onlineUsers.keys()));
    });
  });
}

module.exports = initChatSocket;
