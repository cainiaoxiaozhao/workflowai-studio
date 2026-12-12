-- WorkflowAI Cloud D1 Schema (Auto-initialized at runtime for auth_codes & studio_history)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  plan TEXT NOT NULL DEFAULT 'free_trial',
  monthly_credits INTEGER NOT NULL DEFAULT 40,
  topup_credits INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS auth_codes (
  email TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER DEFAULT 0,
  sent_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS task_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  task_input TEXT NOT NULL,
  task_output TEXT NOT NULL,
  credits_cost INTEGER NOT NULL DEFAULT 10,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS studio_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  sku TEXT NOT NULL DEFAULT '',
  scene_preset TEXT NOT NULL DEFAULT 'amazon_white',
  task_input TEXT NOT NULL DEFAULT '',
  output_markdown TEXT NOT NULL DEFAULT '',
  structured_json TEXT NOT NULL DEFAULT '{}',
  compliance_spec TEXT NOT NULL DEFAULT '',
  main_image_key TEXT DEFAULT NULL,
  main_image_url TEXT DEFAULT NULL,
  infographic_image_key TEXT DEFAULT NULL,
  infographic_image_url TEXT DEFAULT NULL,
  credits_cost INTEGER NOT NULL DEFAULT 20,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_studio_history_user_created
  ON studio_history (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_studio_history_expires
  ON studio_history (expires_at);
