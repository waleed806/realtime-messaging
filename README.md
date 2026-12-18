# Realtime Messaging App

A clean, beginner-friendly 1-on-1 realtime messaging application built with **Node.js**, **Express**, **MongoDB (Mongoose)**, **Socket.IO**, and **React (Vite)**.

## Features

- **Authentication (`httpOnly` Cookies + JWT)**
  - Register, Sign In, and Sign Out
  - Passwords hashed with `bcryptjs`
  - JWT stored in an `httpOnly` cookie (`chat_token`) and shared with Socket.IO on handshake
- **Realtime Direct Messaging (Socket.IO)**
  - Instant 1-on-1 messaging in private `dm:<chatId>` rooms
  - Optimistic UI updates with `clientId` acknowledgment (`dm:ack`) to prevent duplicates
  - Live online presence indicators (`presence:online`)
  - Typing indicators (`dm:typing:start` / `dm:typing:stop`)
  - Read receipts (`dm:read` double-check ticks)
- **Message Actions**
  - Reply to messages
  - Edit your own messages
  - Unsend (soft-delete) your own messages
  - Toggle emoji reactions (`👍`, `❤️`, `😂`, `🔥`)
- **Clean Light-Mode UI**
  - Search conversations, unread message badges, date dividers (`Today`, `Yesterday`), and responsive mobile layout

---

## Project Structure

```text
realtime-messaging/
├── backend/
│   ├── config/
│   │   └── db.js              # MongoDB connection
│   ├── middleware/
│   │   └── auth.js            # JWT cookie verification middleware
│   ├── models/
│   │   ├── Message.js         # Message schema + buildChatId helper
│   │   └── User.js            # User schema
│   ├── routes/
│   │   ├── auth.js            # /api/auth (register, login, logout, me)
│   │   └── messages.js        # /api/messages (users, history, edit, unsend, react)
│   ├── socket/
│   │   └── chatSocket.js      # Socket.IO auth, rooms, presence, typing, read receipts
│   ├── .env.example
│   ├── package.json
│   └── server.js              # Express + HTTP server + Socket.IO entry point
└── frontend/
    ├── src/
    │   ├── pages/
    │   │   ├── AuthPage.jsx   # Sign In / Sign Up page
    │   │   └── ChatPage.jsx   # Sidebar + realtime chat window
    │   ├── api.js             # Fetch wrapper with credentials: "include"
    │   ├── App.jsx            # Auth session check & routing
    │   ├── index.css          # Light-theme styles
    │   ├── main.jsx
    │   └── socket.js          # Socket.IO client (withCredentials: true)
    ├── .env.example
    ├── index.html
    ├── package.json
    └── vite.config.js
```

---

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+)
- [MongoDB](https://www.mongodb.com/) running locally or a MongoDB Atlas connection string

### 1. Backend Setup

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

Default backend environment variables (`backend/.env.example`):

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/realtime-messaging
JWT_SECRET=change_this_to_a_long_random_secret
CLIENT_URL=http://localhost:5173
```

The backend runs on `http://localhost:5000`.

### 2. Frontend Setup

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Default frontend environment variable (`frontend/.env.example`):

```env
VITE_API_URL=http://localhost:5000
```

The frontend runs on `http://localhost:5173`.

### 3. Test Locally
1. Open `http://localhost:5173` in a normal browser window and create a user account.
2. Open `http://localhost:5173` in an **incognito/private window** and create a second user account.
3. Select the other user from the sidebar and start chatting in real time!

---

## API & Socket Events

### REST Endpoints
- `POST /api/auth/register` — Create account and set `chat_token` cookie
- `POST /api/auth/login` — Sign in and set `chat_token` cookie
- `POST /api/auth/logout` — Clear `chat_token` cookie
- `GET /api/auth/me` — Get current authenticated user
- `GET /api/messages/users` — List other users with last message & unread count
- `GET /api/messages/:peerId` — Load conversation history
- `PATCH /api/messages/:messageId/edit` — Edit own message
- `DELETE /api/messages/:messageId/unsend` — Unsend own message
- `POST /api/messages/:messageId/react` — Toggle emoji reaction

### Socket.IO Events
- `presence:online` — Broadcasts list of online user IDs
- `dm:join` / `dm:leave` — Join or leave a 1-on-1 room
- `dm:send` / `dm:new` / `dm:ack` — Send, receive, and acknowledge messages
- `dm:read` — Mark messages as read
- `dm:typing:start` / `dm:typing:stop` — Typing indicators
- `dm:updated` — Realtime broadcast for edits, unsends, and reactions
