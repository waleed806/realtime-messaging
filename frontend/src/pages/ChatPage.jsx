import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, CheckCheck, LogOut, MessageSquare, Send, X } from "lucide-react";
import { messagesApi } from "../api";
import { connectSocket, disconnectSocket } from "../socket";

const QUICK_EMOJIS = ["👍", "❤️", "😂", "🔥"];

// Turn timestamps into friendly labels like "Just now", "5m", "Yesterday"
function formatShortTime(dateStr) {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatDateHeading(dateStr) {
  const date = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

export default function ChatPage({ user, onLogout }) {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [activePeer, setActivePeer] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [onlineIds, setOnlineIds] = useState([]);
  const [peerTyping, setPeerTyping] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [editingMsg, setEditingMsg] = useState(null);

  const socketRef = useRef(null);
  const activePeerRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    activePeerRef.current = activePeer;
  }, [activePeer]);

  async function loadUsers() {
    try {
      const data = await messagesApi.getUsers();
      setUsers(data.users);
    } catch (err) {
      console.error("Failed to load users:", err.message);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  useEffect(() => {
    const socket = connectSocket();
    socketRef.current = socket;

    socket.on("presence:online", (ids) => setOnlineIds(ids));

    socket.on("dm:ack", ({ clientId, message }) => {
      setMessages((prev) => prev.map((m) => (m.clientId === clientId ? message : m)));
      loadUsers();
    });

    socket.on("dm:new", (message) => {
      const current = activePeerRef.current;
      if (current && String(message.senderId) === String(current.id)) {
        setMessages((prev) => [...prev, message]);
        socket.emit("dm:read", { peerId: current.id });
      }
      loadUsers();
    });

    socket.on("dm:sidebar_update", () => loadUsers());

    socket.on("dm:read", ({ readBy }) => {
      if (activePeerRef.current && String(readBy) === String(activePeerRef.current.id)) {
        setMessages((prev) => prev.map((m) => ({ ...m, read: true })));
      }
    });

    socket.on("dm:updated", (update) => {
      setMessages((prev) =>
        prev.map((m) => (String(m._id) === String(update.messageId) ? { ...m, ...update } : m))
      );
      loadUsers();
    });

    socket.on("dm:typing:start", ({ userId }) => {
      if (activePeerRef.current && String(userId) === String(activePeerRef.current.id)) {
        setPeerTyping(true);
      }
    });

    socket.on("dm:typing:stop", ({ userId }) => {
      if (activePeerRef.current && String(userId) === String(activePeerRef.current.id)) {
        setPeerTyping(false);
      }
    });

    return () => disconnectSocket();
  }, [user.id]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!activePeer || !socket) return;

    setPeerTyping(false);
    setReplyTo(null);
    setEditingMsg(null);
    setText("");

    socket.emit("dm:join", { peerId: activePeer.id });

    messagesApi.getMessages(activePeer.id).then((data) => {
      setMessages(data.messages);
      socket.emit("dm:read", { peerId: activePeer.id });
      setUsers((prev) =>
        prev.map((u) => (u.id === activePeer.id ? { ...u, unreadCount: 0 } : u))
      );
      setTimeout(() => inputRef.current?.focus(), 50);
    });

    return () => socket.emit("dm:leave", { peerId: activePeer.id });
  }, [activePeer]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, peerTyping]);

  function handleTyping(value) {
    setText(value);
    const socket = socketRef.current;
    if (!socket || !activePeer || editingMsg) return;

    socket.emit("dm:typing:start", { peerId: activePeer.id });
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit("dm:typing:stop", { peerId: activePeer.id });
    }, 1500);
  }

  async function handleSend(e) {
    e.preventDefault();
    if (!text.trim() || !activePeer) return;

    if (editingMsg) {
      try {
        await messagesApi.editMessage(editingMsg._id, text.trim());
        setEditingMsg(null);
        setText("");
      } catch (err) {
        alert(err.message);
      }
      return;
    }

    const clientId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimisticMsg = {
      _id: clientId,
      clientId,
      senderId: user.id,
      receiverId: activePeer.id,
      text: text.trim(),
      replyTo: replyTo ? { _id: replyTo._id, text: replyTo.text, unsent: replyTo.unsent } : null,
      read: false,
      reactions: [],
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    socketRef.current.emit("dm:send", {
      receiverId: activePeer.id,
      text: text.trim(),
      clientId,
      replyTo: replyTo ? replyTo._id : null,
    });
    socketRef.current.emit("dm:typing:stop", { peerId: activePeer.id });

    setText("");
    setReplyTo(null);
  }

  async function handleUnsend(msgId) {
    try {
      await messagesApi.unsendMessage(msgId);
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleReact(msgId, emoji) {
    try {
      await messagesApi.reactMessage(msgId, emoji);
    } catch (err) {
      console.error(err.message);
    }
  }

  function handleKeyDown(e) {
    if (e.key === "Escape" && (replyTo || editingMsg)) {
      setReplyTo(null);
      setEditingMsg(null);
      setText("");
    }
  }

  const filteredUsers = users.filter(
    (u) =>
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.username.toLowerCase().includes(search.toLowerCase())
  );

  const isPeerOnline = activePeer && onlineIds.includes(String(activePeer.id));

  return (
    <div className="chat-layout">
      {/* Sidebar */}
      <aside className={`sidebar ${activePeer ? "hidden-mobile" : ""}`}>
        <div className="sidebar-header">
          <div className="me-info">
            <div className="avatar" style={{ background: user.avatarColor || "#3b9b7b" }}>
              {user.name[0]?.toUpperCase()}
              <span className="online-dot" />
            </div>
            <div>
              <div className="user-name">{user.name}</div>
              <div className="user-preview">@{user.username}</div>
            </div>
          </div>
          <button className="icon-btn" onClick={onLogout} title="Sign Out">
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>

        <div className="sidebar-search">
          <input
            type="text"
            placeholder="Search people by name or @username..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="user-list">
          {filteredUsers.length === 0 ? (
            <div style={{ padding: 24, color: "#64748b", fontSize: 13, textAlign: "center", lineHeight: 1.5 }}>
              {users.length === 0
                ? "Nobody else is here yet. Open an incognito window and create a second account to say hi!"
                : "No people match that search."}
            </div>
          ) : (
            filteredUsers.map((u) => {
              const isOnline = onlineIds.includes(String(u.id));
              const lastFromMe = u.lastMessage && String(u.lastMessage.senderId) === String(user.id);

              return (
                <div
                  key={u.id}
                  className={`user-item ${activePeer?.id === u.id ? "active" : ""}`}
                  onClick={() => setActivePeer(u)}
                >
                  <div className="avatar" style={{ background: u.avatarColor || "#3b9b7b" }}>
                    {u.name[0]?.toUpperCase()}
                    {isOnline && <span className="online-dot" />}
                  </div>
                  <div className="user-meta">
                    <div className="user-name-row">
                      <span className="user-name">{u.name}</span>
                      {u.lastMessage && (
                        <span className="user-time">{formatShortTime(u.lastMessage.createdAt)}</span>
                      )}
                    </div>
                    <div className="user-preview-row">
                      <span className={`user-preview ${u.unreadCount > 0 ? "unread" : ""}`}>
                        {u.lastMessage
                          ? `${lastFromMe ? "You: " : ""}${u.lastMessage.text}`
                          : `@${u.username}`}
                      </span>
                      {u.unreadCount > 0 && <span className="unread-badge">{u.unreadCount}</span>}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Chat Window */}
      <main className={`chat-main ${!activePeer ? "hidden-mobile" : ""}`}>
        {!activePeer ? (
          <div className="chat-empty">
            <div className="chat-empty-icon">
              <MessageSquare size={28} />
            </div>
            <h2 style={{ fontSize: 18, color: "#f1f5f9" }}>Your messages</h2>
            <p style={{ fontSize: 14, maxWidth: 280 }}>
              Pick someone from the left to catch up or start a new conversation.
            </p>
          </div>
        ) : (
          <>
            <div className="chat-header">
              <div className="chat-header-left">
                <button className="icon-btn" onClick={() => setActivePeer(null)} title="Back">
                  <ArrowLeft size={16} />
                </button>
                <div className="avatar" style={{ background: activePeer.avatarColor || "#3b9b7b" }}>
                  {activePeer.name[0]?.toUpperCase()}
                  {isPeerOnline && <span className="online-dot" />}
                </div>
                <div>
                  <div className="user-name">{activePeer.name}</div>
                  <div
                    className={`chat-status ${
                      peerTyping ? "typing" : isPeerOnline ? "online" : ""
                    }`}
                  >
                    {peerTyping
                      ? "typing..."
                      : isPeerOnline
                      ? "Active now"
                      : activePeer.lastActive
                      ? `Last seen ${formatShortTime(activePeer.lastActive)} ago`
                      : `@${activePeer.username}`}
                  </div>
                </div>
              </div>
            </div>

            <div className="messages-list">
              {messages.length === 0 && !peerTyping && (
                <div className="chat-empty">
                  <p style={{ fontSize: 14 }}>
                    No messages yet — say hi to <strong style={{ color: "#111827" }}>{activePeer.name}</strong>!
                  </p>
                </div>
              )}

              {messages.map((msg, idx) => {
                const isMe = String(msg.senderId) === String(user.id);
                const prevMsg = messages[idx - 1];
                const showDate =
                  !prevMsg ||
                  new Date(prevMsg.createdAt).toDateString() !==
                    new Date(msg.createdAt).toDateString();

                const groupedReactions = (msg.reactions || []).reduce((acc, r) => {
                  acc[r.emoji] = (acc[r.emoji] || 0) + 1;
                  return acc;
                }, {});

                return (
                  <div key={msg._id} style={{ display: "flex", flexDirection: "column" }}>
                    {showDate && (
                      <div className="date-divider">
                        <span>{formatDateHeading(msg.createdAt)}</span>
                      </div>
                    )}

                    <div className={`msg-row ${isMe ? "me" : "them"}`}>
                      <div className="msg-bubble-wrap">
                        <div className={`msg-bubble ${msg.unsent ? "unsent" : ""}`}>
                          {msg.replyTo && !msg.unsent && (
                            <div className="reply-quote">
                              {msg.replyTo.unsent ? "Original message unsent" : msg.replyTo.text}
                            </div>
                          )}
                          {msg.unsent ? "Message unsent" : msg.text}
                        </div>

                        {!msg.unsent && (
                          <div className="msg-actions">
                            {QUICK_EMOJIS.map((emoji) => (
                              <button
                                key={emoji}
                                className="msg-action-btn"
                                onClick={() => handleReact(msg._id, emoji)}
                              >
                                {emoji}
                              </button>
                            ))}
                            <button
                              className="msg-action-btn"
                              onClick={() => {
                                setEditingMsg(null);
                                setReplyTo(msg);
                                inputRef.current?.focus();
                              }}
                            >
                              Reply
                            </button>
                            {isMe && (
                              <>
                                <button
                                  className="msg-action-btn"
                                  onClick={() => {
                                    setReplyTo(null);
                                    setEditingMsg(msg);
                                    setText(msg.text);
                                    inputRef.current?.focus();
                                  }}
                                >
                                  Edit
                                </button>
                                <button
                                  className="msg-action-btn"
                                  onClick={() => handleUnsend(msg._id)}
                                >
                                  Unsend
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {!msg.unsent && Object.keys(groupedReactions).length > 0 && (
                        <div className="reactions-bar">
                          {Object.entries(groupedReactions).map(([emoji, count]) => (
                            <button
                              key={emoji}
                              className="reaction-pill"
                              onClick={() => handleReact(msg._id, emoji)}
                            >
                              {emoji} {count > 1 ? count : ""}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="msg-footer">
                        <span>
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {msg.edited && !msg.unsent && <span>• edited</span>}
                        {isMe && !msg.unsent && (
                          msg.read ? <CheckCheck size={14} color="#4ade80" /> : <Check size={14} />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {peerTyping && (
                <div className="typing-bubble" aria-label="Typing">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {(replyTo || editingMsg) && (
              <div className="reply-banner">
                <span>
                  {editingMsg
                    ? `Editing message: "${editingMsg.text}"`
                    : `Replying to ${
                        String(replyTo.senderId) === String(user.id) ? "yourself" : activePeer.name
                      }: "${replyTo.text}"`}
                </span>
                <button
                  className="icon-btn"
                  onClick={() => {
                    setReplyTo(null);
                    setEditingMsg(null);
                    setText("");
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            )}

            <form className="chat-input-bar" onSubmit={handleSend}>
              <input
                ref={inputRef}
                type="text"
                placeholder={
                  editingMsg
                    ? "Edit your message (Esc to cancel)..."
                    : `Message ${activePeer.name}...`
                }
                value={text}
                onChange={(e) => handleTyping(e.target.value)}
                onKeyDown={handleKeyDown}
              />
              <button className="send-btn" type="submit" disabled={!text.trim()}>
                <Send size={15} />
                {editingMsg ? "Save" : "Send"}
              </button>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
