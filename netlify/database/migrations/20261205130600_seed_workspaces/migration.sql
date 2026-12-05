-- The two workspaces (data-dictionary.md, workspaces). The demo replays recorded send-backs; the live
-- workspace is the sample site, collected each morning once a site row is added by a later migration.
INSERT INTO "workspaces" ("id", "name", "replays_send_backs") VALUES
  ('demo', 'Demo workspace', true),
  ('live', 'Live workspace', false)
ON CONFLICT ("id") DO NOTHING;
