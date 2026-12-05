-- Anything paid for by card: plans, seats, API keys, prepaid credit. Added by hand.
CREATE TABLE subscriptions (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  vendor TEXT NOT NULL,
  account TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,
  card TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL,
  period TEXT NOT NULL,
  started TEXT NOT NULL,
  ended TEXT,
  notes TEXT NOT NULL DEFAULT '',
  updated INTEGER NOT NULL
);

-- What a usage-billed subscription actually charged in a month.
CREATE TABLE bills (
  id INTEGER PRIMARY KEY,
  subscription_id INTEGER NOT NULL REFERENCES subscriptions (id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  amount REAL NOT NULL,
  UNIQUE (subscription_id, month)
);
