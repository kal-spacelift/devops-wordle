CREATE TABLE IF NOT EXISTS users (
  id              SERIAL PRIMARY KEY,
  username        VARCHAR(6) UNIQUE NOT NULL,
  session_token   UUID UNIQUE NOT NULL,
  total_score     INT NOT NULL DEFAULT 0,
  best_streak     INT NOT NULL DEFAULT 0,
  current_streak  INT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS users_total_score_idx ON users (total_score DESC);

CREATE TABLE IF NOT EXISTS rounds (
  id           SERIAL PRIMARY KEY,
  user_id      INT NOT NULL REFERENCES users(id),
  word         VARCHAR(5) NOT NULL,
  guesses      INT NOT NULL,
  hints_used   INT NOT NULL,
  won          BOOLEAN NOT NULL,
  round_score  INT NOT NULL,
  played_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rounds_user_id_idx ON rounds (user_id);
