# Changes in this branch (`improvements`)

## Make it run
- `npm start` / `npm run dev` launched `src/app.js`, which only builds the Express app and never listens. They now start `src/server.js`.
- Redis and Google OAuth are **optional**. Without `REDIS_URL` rate limiting uses an in-memory store (and falls back to it if Redis drops); without `GOOGLE_*` the OAuth routes answer `501 NOT_CONFIGURED`. Required config is now just `MONGODB_URI` + two JWT secrets, validated at start-up.
- Graceful shutdown (SIGINT/SIGTERM), unhandled-rejection logging, `/api/health` that reflects DB state.

## Bugs fixed
| Area | Bug | Effect |
|---|---|---|
| Real-time | `getIO.to(...)` instead of `getIO().to(...)` | **No socket event was ever delivered**; the error was swallowed |
| Auth | `authLimiter` wrapped the whole auth router | `/auth/me` and `/auth/refresh` (every page load) were locked after 10 hits per 15 min |
| Rate limiting | Routers stacked on `/api/workspaces` each re-ran `authenticate` + `apiLimiter` | Each request counted 2–3×, and re-queried the user/workspace 2–3× |
| Auth | Refresh cookie `maxAge` = `7*24*60*1000` | Lasted 168 minutes, not 7 days |
| Client | `/auth/me` excluded from token refresh | Reloading the page after 15 min logged you out despite a valid refresh token |
| Tasks | `deleteTask` referenced an undefined `projectId` | Task was deleted, then the request 500'd and no event was emitted |
| Tasks | Drag-to-Done used `bulkWrite` (skips the pre-save hook) | `completedAt` never set → analytics trend / "completed this week" ignored them |
| Analytics | `projectId` string inside `aggregate()` (no auto-cast) | Project stats were always zero |
| Tasks | Raw user input used as a regex | `(`/`[` crashed with 500; ReDoS risk |
| Workspace | `DELETE /members/:id` validated with the role-update schema | Removing a member always returned 400 |
| Workspace | Deleting a workspace/project left children behind | Orphaned projects, tasks, epics, notifications |
| Routing | Client/server used `/:projectId/tasks`; README & tests used `/projects/:projectId/tasks` | Added the canonical route (old one kept as alias) |
| Misc | `requireRole` used an un-imported `ForbiddenError`; duplicate `success` key; invalid `required_error` (zod 4); `[object Object]` log lines; stray `console.log`s | |

## Security
- **Mass assignment**: `validate()` merged parsed data *onto* `req.body`, so unknown fields survived into `Object.assign(doc, req.body)`. A member could re-home a task/project into another tenant, or an admin rewrite `members`. It now *replaces* the body with the parsed (stripped) output.
- `validate()` logged every request body — including passwords — to the console. Removed.
- Socket rooms: `workspace:join` / `project:join` had no authorization (any user could subscribe to any board). Now membership-checked, with eviction when a member is removed.
- `assignees` / `epicId` are verified to belong to the workspace/project.
- NoSQL-operator sanitizing was defined but never applied (and `express-mongo-sanitize` is incompatible with Express 5). Replaced with a working middleware.
- CSRF header check was skipped outside production; now always enforced.
- Admins can no longer demote/remove other admins; only the owner can.
- Login does constant-time work for unknown e-mails; malformed ids / JSON return 400 not 500.

## Features
- **Password reset** (`forgot-password`, `reset-password`, new `/reset-password` page). Hashed single-use token, 1 h expiry, no account enumeration, revokes all sessions. SMTP via `SMTP_URL`, otherwise printed in the dev log.
- **Session revocation**: `tokenVersion` + `POST /auth/logout-all`; refresh now rotates tokens (sliding session).
- **Task comments** with live updates, edit/delete rules and notifications (the `comment_added` notification type existed but nothing used it).
- **Checklists** (the model field existed but had no API/UI) with progress on cards.
- **Assignee picker** in the task dialog (assignment was impossible from the UI) + assignment notifications on create.
- Member invite/removal now emit live events and notify the user.

## Tooling
- Test runner wired up (Vitest + Supertest); the existing suite could not run (no runner, wrong import paths, socket tests exercising handlers that did not exist). 25 → 82 tests; each bug above has a test that fails without its fix.
- Removed unused dependencies (`morgan` duplicate logging, Upstash/rate-limit-redis packages).
