CREATE TABLE mailboxes (
    email TEXT PRIMARY KEY,
    refresh_token TEXT NOT NULL,
    last_sync INTEGER NOT NULL DEFAULT 0,
    error TEXT NOT NULL DEFAULT ''
);

CREATE TABLE receipts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mailbox TEXT NOT NULL,
    message_id TEXT NOT NULL UNIQUE,
    at INTEGER NOT NULL,
    sender TEXT NOT NULL,
    vendor TEXT NOT NULL,
    label TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT NOT NULL,
    subscription_id INTEGER,
    month TEXT NOT NULL
);

CREATE INDEX idx_receipts_sub_month ON receipts (subscription_id, month);
