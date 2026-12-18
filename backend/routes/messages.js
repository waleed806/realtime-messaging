const express = require("express");
const Message = require("../models/Message");
const User = require("../models/User");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// All routes here require a valid JWT
router.use(requireAuth);

// GET /api/messages/users — list all other users + unread counts + last message
router.get("/users", async (req, res) => {
  try {
    const myId = req.user.id;
    const users = await User.find({ _id: { $ne: myId } })
      .select("name username avatarColor lastActive")
      .sort({ name: 1 })
      .lean();

    // Attach last message and unread count for each user
    const usersWithChatInfo = await Promise.all(
      users.map(async (u) => {
        const chatId = Message.buildChatId(myId, u._id);

        const [lastMessage, unreadCount] = await Promise.all([
          Message.findOne({ chatId }).sort({ createdAt: -1 }).lean(),
          Message.countDocuments({ chatId, receiverId: myId, read: false }),
        ]);

        return {
          id: u._id,
          name: u.name,
          username: u.username,
          avatarColor: u.avatarColor,
          lastActive: u.lastActive,
          unreadCount,
          lastMessage: lastMessage
            ? {
                text: lastMessage.unsent ? "Message unsent" : lastMessage.text,
                createdAt: lastMessage.createdAt,
                senderId: lastMessage.senderId,
              }
            : null,
        };
      })
    );

    // Sort conversations with recent messages to the top
    usersWithChatInfo.sort((a, b) => {
      const timeA = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
      const timeB = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
      return timeB - timeA;
    });

    res.json({ success: true, users: usersWithChatInfo });
  } catch (err) {
    console.error("Get users error:", err.message);
    res.status(500).json({ success: false, error: "Failed to load users" });
  }
});

// GET /api/messages/:peerId — load chat history between me and peerId
router.get("/:peerId", async (req, res) => {
  try {
    const myId = req.user.id;
    const { peerId } = req.params;
    const chatId = Message.buildChatId(myId, peerId);

    const messages = await Message.find({ chatId })
      .sort({ createdAt: 1 })
      .limit(100)
      .populate("replyTo", "text senderId unsent")
      .lean();

    res.json({ success: true, chatId, messages });
  } catch (err) {
    console.error("Get messages error:", err.message);
    res.status(500).json({ success: false, error: "Failed to load messages" });
  }
});

// PATCH /api/messages/:messageId/edit — edit my own message
router.patch("/:messageId/edit", async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, error: "Message text cannot be empty" });
    }

    const message = await Message.findById(req.params.messageId);
    if (!message) {
      return res.status(404).json({ success: false, error: "Message not found" });
    }
    if (String(message.senderId) !== String(req.user.id)) {
      return res.status(403).json({ success: false, error: "You can only edit your own messages" });
    }
    if (message.unsent) {
      return res.status(400).json({ success: false, error: "Cannot edit an unsent message" });
    }

    message.text = text.trim();
    message.edited = true;
    await message.save();

    // Notify everyone in the chat room via Socket.IO
    const io = req.app.get("io");
    io.to(`dm:${message.chatId}`).emit("dm:updated", {
      messageId: message._id,
      chatId: message.chatId,
      text: message.text,
      edited: true,
    });

    res.json({ success: true, message });
  } catch (err) {
    console.error("Edit message error:", err.message);
    res.status(500).json({ success: false, error: "Failed to edit message" });
  }
});

// DELETE /api/messages/:messageId/unsend — unsend (soft-delete) my own message
router.delete("/:messageId/unsend", async (req, res) => {
  try {
    const message = await Message.findById(req.params.messageId);
    if (!message) {
      return res.status(404).json({ success: false, error: "Message not found" });
    }
    if (String(message.senderId) !== String(req.user.id)) {
      return res.status(403).json({ success: false, error: "You can only unsend your own messages" });
    }

    message.text = "";
    message.unsent = true;
    message.reactions = [];
    await message.save();

    const io = req.app.get("io");
    io.to(`dm:${message.chatId}`).emit("dm:updated", {
      messageId: message._id,
      chatId: message.chatId,
      text: "",
      unsent: true,
      reactions: [],
    });

    res.json({ success: true, message });
  } catch (err) {
    console.error("Unsend message error:", err.message);
    res.status(500).json({ success: false, error: "Failed to unsend message" });
  }
});

// POST /api/messages/:messageId/react — toggle an emoji reaction
router.post("/:messageId/react", async (req, res) => {
  try {
    const { emoji } = req.body;
    if (!emoji) {
      return res.status(400).json({ success: false, error: "Emoji is required" });
    }

    const message = await Message.findById(req.params.messageId);
    if (!message) {
      return res.status(404).json({ success: false, error: "Message not found" });
    }

    const myId = String(req.user.id);
    const existingIndex = message.reactions.findIndex(
      (r) => String(r.userId) === myId && r.emoji === emoji
    );

    if (existingIndex >= 0) {
      // Remove reaction if already reacted with the same emoji
      message.reactions.splice(existingIndex, 1);
    } else {
      message.reactions.push({ userId: req.user.id, emoji });
    }

    await message.save();

    const io = req.app.get("io");
    io.to(`dm:${message.chatId}`).emit("dm:updated", {
      messageId: message._id,
      chatId: message.chatId,
      reactions: message.reactions,
    });

    res.json({ success: true, reactions: message.reactions });
  } catch (err) {
    console.error("React error:", err.message);
    res.status(500).json({ success: false, error: "Failed to update reaction" });
  }
});

module.exports = router;
