-- Worst-case ceilings in rates.json: cents per million input, cached input,
-- and output tokens. Integer ledger units are hundred-millionths of a dollar.
CREATE TABLE IF NOT EXISTS reservations (
 id TEXT PRIMARY KEY, source TEXT NOT NULL, deployment TEXT NOT NULL,
 createdAt INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'active',
 reserved INTEGER NOT NULL, cost INTEGER NOT NULL DEFAULT 0,
 inputTokens INTEGER NOT NULL DEFAULT 0, cachedInputTokens INTEGER NOT NULL DEFAULT 0,
 outputTokens INTEGER NOT NULL DEFAULT 0, status TEXT, meta TEXT
) STRICT;
CREATE VIEW IF NOT EXISTS totals AS
 SELECT source, sum(cost) AS spent,
 sum(CASE WHEN state='active' THEN reserved ELSE 0 END) AS held,
 sum(state='settled') AS totalRequests, sum(inputTokens) AS totalInputTokens,
 sum(cachedInputTokens) AS totalCachedTokens, sum(outputTokens) AS totalOutputTokens
 FROM reservations GROUP BY source;
CREATE VIEW IF NOT EXISTS recent AS
 SELECT id,source,deployment,createdAt,state,reserved/1e8 AS reservedUsd,
 cost/1e8 AS costUsd,inputTokens,cachedInputTokens,outputTokens
 FROM reservations ORDER BY createdAt DESC,rowid DESC LIMIT 30;
-- Per-job spending ceilings. Job requests are ordinary reservations linked here,
-- so runtimes that predate jobs still count them toward the total.
CREATE TABLE IF NOT EXISTS jobs (
 id TEXT PRIMARY KEY, source TEXT NOT NULL, createdAt INTEGER NOT NULL,
 expiresAt INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'open',
 ceiling INTEGER NOT NULL, status TEXT, meta TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS job_reservations (
 reservation TEXT PRIMARY KEY, job TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS job_reservations_by_job ON job_reservations(job);
