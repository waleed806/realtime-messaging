# Realtime Messaging (Node + Express + MongoDB + Socket.IO + React)

A clean, beginner-friendly standalone extraction of Prolifier's 1-on-1 realtime messaging system.

## Features
- **Auth**: Register & Login with `bcryptjs` + JWT
- **Realtime DMs**: Socket.IO rooms (`dm:join`, `dm:leave`, `dm:send`, `dm:new`, `dm:ack`)
- **Optimistic UI + Duplicate Protection**: `clientId` reconciliation
- **Online Presence & Typing Indicators**: `presence:online`, `dm:typing:start` / `dm:typing:stop`
- **Read Receipts**: Double-check ticks via `dm:read`
- **Message Actions**: Reply, Edit, Unsend, and Emoji Reactions

## Folder Structure
- `backend/` — Express + Mongoose + Socket.IO server
- `frontend/` — React + Vite + Socket.IO client

## Quick Start

### 1. Backend
```bash
cd backend
cp .env.example .env
# Make sure MongoDB is running locally or put your MongoDB Atlas URI in .env
npm install
npm run dev
```

### 2. Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`, register two accounts (one in a normal window, one in an incognito window), and start chatting!
