# Campus Chronicles

One Node/Express server (hosted on Render) serves both the website and the API; PostgreSQL lives on Neon. Everyone opens the same link and sees the same stories, accounts, roles and moderation queue.

```
web/        the website (index.html, auth.html, styles.css, script.js, stories.js, frontend-sdk/)
backend/    Express API, migrations, tests
render.yaml Render Blueprint
```

## Setup (about 10 minutes)
1. **Neon**: Connect button > keep *Connection pooling* on > show password > copy the connection string.
2. **GitHub**: push this folder to a repository (`main` branch), with `render.yaml` at the top level.
3. **Render**: New > Blueprint > choose the repo. When asked, paste the Neon string as `DATABASE_URL`. Wait for the deploy; `https://YOUR-SERVICE.onrender.com/health` should show `{"status":"ok"}`.
4. **Create the original DEV password**: copy `SETUP_TOKEN` from Render > Environment, open `https://YOUR-SERVICE.onrender.com/auth.html?mode=setup`, enter the token and choose a password for `jordan.agaba@student.rusinga.ac.ke`. Then delete `SETUP_TOKEN` from Render.

Pushes to `main` redeploy automatically. Database migrations run on every start. The free Render service sleeps when idle, so the first visit after a quiet spell takes about a minute.

## Email (optional)
Verification and password recovery use the Resend HTTPS API (Render's free tier blocks SMTP). Set `RESEND_API_KEY` and `MAIL_FROM` (a sender on a domain verified in Resend). Without them accounts work, no emails are sent, nobody is marked verified, and `/forgot` returns 501.

## Sessions
Login gives a 15-minute access token (kept in memory) and an HttpOnly refresh cookie (rotating, 30 days, reuse detection). Because the site and API share one address, the cookie is first-party and works in Safari. If you ever host the site elsewhere, set `FRONTEND_ORIGINS` and see `.env.example`.

## Roles
| Role | Highlights |
|---|---|
| DEV | everything; manage all roles; set Admin permissions; max **3 additional** DEVs besides the original |
| Junior DEV | manage Admins/users, stories, moderation; cannot touch DEV or other Junior DEV; can self-demote (max 10) |
| Admin | moderation, users, history, as granted by DEV; cannot touch developers; can self-demote |
| User | own account, submit stories (always `PENDING_REVIEW`), see status, reading history |

The original DEV is protected from demotion, disabling and deletion by everyone. Admin actions are written to `audit_log`; roles are re-read from the database on every request. Only `PUBLISHED` stories are public.

## Local development
```
cd backend && cp .env.example .env     # fill DATABASE_URL, JWT_SECRET, SETUP_TOKEN
npm install && npm start               # then open http://localhost:8000
```

## Tests and verification status
`cd backend && npm test` runs the permission-rule unit tests (11 passing when last run).
**Not yet run** (no network/Postgres in the build sandbox): installing dependencies, the SQL migrations, HTTP-level tests, a browser run of the UI, live email. First-deploy checklist:
1. `/health` is ok; Render logs show both migrations applied.
2. Setup page creates the DEV; sign in; the Manage button appears.
3. Register a second account, submit a story: "Waiting for review" under My account, invisible to guests.
4. Approve it as DEV: it appears on the home page and on another device.
5. Promoting a 4th extra DEV fails (409); an Admin demoting a DEV fails (403).
