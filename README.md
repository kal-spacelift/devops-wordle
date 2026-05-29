# DevOps Wordle

Wordle clone where the answers are five-letter cloud/DevOps terms. Six-character usernames, shared leaderboard, one hint per round (-15 points). Built for a live demo deployed via [Spacelift Intent](https://spacelift.io) into AWS.

Stack: Node 20 + Express, PostgreSQL 16, plain HTML/CSS/JS frontend (no bundler, no TypeScript).

## Run it locally

```bash
docker compose up --build
```

Then open <http://localhost:3000>. The Postgres volume persists between restarts.

To run without Docker (you need a local Postgres):

```bash
cp .env.example .env
# edit DATABASE_URL if needed
npm install
npm start
```

## Tests

```bash
npm test
```

Runs profanity, scoring, and session-route tests with the built-in `node --test` runner. No DB required — the session test mocks `pg`.

## Configuration

| Env var | Default | Notes |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `DATABASE_URL` | `postgres://wordle:wordle@db:5432/wordle` | Postgres connection string |
| `WORD_TTL_SECONDS` | `600` | How long a `word_id` stays valid in the in-memory answer map |

## Database schema

`db/init.sql` runs automatically on first start when the `users` table doesn't exist.

- `users(id, username UNIQUE, session_token UUID UNIQUE, total_score, best_streak, current_streak, created_at)` — index on `total_score DESC`.
- `rounds(id, user_id FK, word, guesses, hints_used, won, round_score, played_at)` — index on `user_id`.

## API

All bodies are JSON.

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| `POST` | `/api/session` | none | `{ username }`. 2–6 chars, `^[a-zA-Z0-9_-]+$`, passes profanity check. **Idempotent resume**: if the username exists, returns the same user's data and rotates a fresh `dw_session` cookie. See *Caveats* below. |
| `GET`  | `/api/word`    | none | Issues a new round. Returns `{ word_id, length: 5 }`. The actual answer stays server-side in an in-memory `Map` with `WORD_TTL_SECONDS` TTL. |
| `POST` | `/api/guess`   | cookie | `{ word_id, guess }` — server colors the tiles. Returns `{ result: ['correct'\|'present'\|'absent', …], won: boolean }`. |
| `POST` | `/api/hint`    | cookie | `{ word_id, revealed_positions: [int] }` — returns `{ position, letter }` for an unrevealed position. |
| `POST` | `/api/round`   | cookie | `{ word_id, guesses: ["KAFKA", …], hints_used, won }` — persists the round, updates totals, **consumes** the word_id. Score = `won ? max(0, (7 - guesses.length) * 10 - hints_used * 15) : 0`. |
| `GET`  | `/api/leaderboard` | none | Top 10 by `total_score DESC`. |
| `GET`  | `/healthz`     | none | `200` if `SELECT 1` succeeds, else `503`. |

`/api/guess` and `/api/hint` are not in the original brief but are necessary so the client can color tiles and reveal hints without ever seeing the answer.

### Session cookie

`POST /api/session` sets `dw_session=<uuid>` with `HttpOnly`, `SameSite=Lax`, `Path=/`, 30-day max-age. The token is the row's `session_token` (also stored on `users`).

### Caveats

- **Username squat**: any client can POST `/api/session` with someone else's name and resume their session. Acceptable for the demo. Production would want a join-code claim flow or OAuth.
- **In-memory word store**: the answer map lives in the app process, so horizontal scaling needs sticky sessions or a shared store (Redis, DynamoDB). Single-instance behind a load balancer is fine for the demo.

## Profanity filter

`src/profanity.js` combines `obscenity`'s English dataset with a custom list (extends to common misspellings and slurs). Input is normalized before substring matching: lowercase, then `0→o`, `1→i`, `3→e`, `4→a`, `5→s`, `7→t`, `$→s`, `@→a`, then strip non-alpha. So `f.u.c.k`, `h1tler`, `n1gga`, `btch`, etc. all get rejected.

## Deploying via Spacelift Intent

The app is stateless apart from the in-memory word map (see caveats). It logs to stdout.

What Intent should provision:
- VPC with public/private subnets
- ECS Fargate (or EC2) for the app container, behind an ALB
- RDS Postgres (16), private subnet, security group accepting traffic from the app SG
- An S3 bucket for the asset-bucket adoption beat in the demo

What Intent needs to wire into the container:
- `PORT` (set by ALB target group)
- `DATABASE_URL` (composed from RDS endpoint + secret)
- `WORD_TTL_SECONDS` (optional override)

Health check: `GET /healthz` → 200/503.

## Project layout

```
Dockerfile
docker-compose.yml
package.json
.env.example
README.md
db/init.sql
src/
  server.js          Express bootstrapping, static, /healthz
  db.js              pg pool, query, ping, schema init
  auth.js            requireUser middleware, cookie config
  words.js           60-word list
  wordStore.js       In-memory answer map with TTL
  profanity.js       obscenity + custom list + leet normalize
  scoring.js         scoreRound, colorGuess (tile colors)
  routes/
    session.js       POST /api/session
    round.js         GET /api/word, POST /api/guess|hint|round
    leaderboard.js   GET /api/leaderboard
public/
  index.html
  app.css
  app.js             Frontend logic; fetch() for everything
tests/
  profanity.test.js
  scoring.test.js
  session.test.js
```
