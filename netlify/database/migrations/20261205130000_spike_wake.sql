-- Spike 2 (throwaway): one tiny table, so a query has something to read. Applied only on this
-- spike's Deploy Preview branch; the spike PR is never merged, so production never gets it.
CREATE TABLE spike_wake (
  id SERIAL PRIMARY KEY,
  deploy_context TEXT NOT NULL,
  called_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
