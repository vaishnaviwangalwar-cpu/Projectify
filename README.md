# Projectify

A real-time, multi-tenant project management app: workspaces, Kanban boards, task comments and checklists, live updates, and analytics.

**Live demo:** https://projectify-theta-one.vercel.app
*(The API runs on a free tier and sleeps when idle, so the first request can take up to a minute.)*

[Dashboard](docs/Screenshots(56).png)
[Kanban Board](docs/Screenshots(55).png)

---

## Features

- **Workspaces & roles**: invite members as owner / admin / member, with permissions enforced on the server
- **Kanban boards**: drag and drop tasks between columns, with epics, priorities, labels and due dates
- **Task details**: assignees, checklists with progress, and threaded comments
- **Real-time sync**: changes appear instantly for everyone on the board (Socket.io)
- **Notifications**: assignments, comments and membership changes, delivered live
- **Analytics**: project and workspace progress, status/priority breakdowns, completion trend
- **Auth**: email and password with HttpOnly cookies, password reset, "sign out of all devices", optional Google sign-in

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React, Vite, React Router, TanStack Query, Zustand, Tailwind, shadcn/ui, dnd-kit, Recharts |
| Backend | Node.js, Express 5, Mongoose, Zod, Socket.io, Passport |
| Database | MongoDB (Atlas) |
| Testing | Vitest, Supertest, socket.io-client (82 tests) |
| Hosting | Vercel (client) · Render (API) |

## Architecture

```mermaid
flowchart LR
  Browser["React SPA (Vercel)"] -- "REST + cookies" --> API["Express API (Render)"]
  Browser -- "WebSocket" --> API
  API --> DB[("MongoDB Atlas")]
  API -. optional .-> Redis[("Redis rate limits")]
```

- **Feature-based layout** on both sides (`auth`, `workspace`, `projects`, `tasks`, `comments`, `notifications`, `analytics`)
- **Multi-tenancy**: every query is scoped by workspace, and the member's role is checked per request
- **Security**: inputs validated and stripped with Zod, NoSQL operators sanitized, CSRF header required, rate limiting, versioned tokens for session revocation
- **Real-time**: Socket.io rooms are per workspace and per project, and joining requires membership

## Run it locally

Requires Node 18+ and a MongoDB instance (local or Atlas).

```bash
# API
cd server
cp .env.example .env      # set MONGODB_URI and two different JWT secrets
npm install
npm run seed              # optional demo data
npm start                 # http://localhost:5000

# Client (new terminal)
cd client
npm install
echo "VITE_API_URL=http://localhost:5000" > .env
npm run dev               # http://localhost:5173
```

Redis, Google OAuth and SMTP are optional. Without them the app uses in-memory rate limiting, hides Google sign-in, and prints password-reset links in the server log.

```bash
cd server && npm test     # runs the full suite (uses a local or in-memory MongoDB)
```

Deployment notes (Vercel + Render + Atlas) are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## About this repository

This is a fork of [Siddhi561/Projectify](https://github.com/Siddhi561/Projectify), which provided the original architecture and base features. My contributions:

- **Fixed** the server start script, a Socket.io emitter bug that stopped all real-time events, an auth rate limiter that locked users out on page loads, task-completion tracking, and several analytics and deletion bugs
- **Hardened security**: closed a mass-assignment hole that allowed cross-tenant writes, added membership checks on socket rooms, enforced CSRF protection, applied input sanitization, and stopped passwords from being logged
- **Added** password reset, session revocation, task comments, checklists, an assignee picker, and live member events
- **Testing**: repaired the broken test setup and grew it from 25 to 82 tests
- **Deployment**: made Redis and Google optional, added production cookie handling, and added Render and Vercel configs

The full list is in [`CHANGELOG.md`](CHANGELOG.md).

## Credits

Original project by [Siddhi561](https://github.com/Siddhi561). Modifications by [Vaishnavi Wangalwar](https://github.com/vaishnaviwangalwar-cpu).
