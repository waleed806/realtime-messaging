const mongoose = require("mongoose");

const reactionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    emoji: { type: String, required: true },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    // Sorted "smallerId_largerId" so both users share the same chatId
    chatId: {
      type: String,
      required: true,
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    receiverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    text: {
      type: String,
      default: "",
      maxlength: 1500,
    },
    // Prevents duplicate messages if the client retries on slow networks
    clientId: {
      type: String,
      default: null,
      index: true,
    },
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
    read: {
      type: Boolean,
      default: false,
    },
    edited: {
      type: Boolean,
      default: false,
    },
    unsent: {
      type: Boolean,
      default: false,
    },
    reactions: [reactionSchema],
  },
  { timestamps: true }
);

// Helper to build a consistent 1-on-1 chatId regardless of who sends first
messageSchema.statics.buildChatId = function (userA, userB) {
  return [String(userA), String(userB)].sort().join("_");
};

module.exports = mongoose.model("Message", messageSchema);
