CREATE TABLE "answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"flag_id" uuid NOT NULL,
	"workspace_id" text NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_id" text NOT NULL,
	"answer" text NOT NULL,
	"word" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "answers_flag_actor" UNIQUE("flag_id","actor_kind","actor_id"),
	CONSTRAINT "answers_answer" CHECK ("answer" in ('fixed', 'wrong', 'intentional', 'doesnt_matter')),
	CONSTRAINT "answers_actor_kind" CHECK ("actor_kind" in ('visitor', 'reviewer'))
);
--> statement-breakpoint
CREATE TABLE "audits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"diff_hash" text NOT NULL,
	"claim_hash" text NOT NULL,
	"summary_id" uuid,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"status" text NOT NULL,
	"marks" jsonb,
	"mismatch" jsonb,
	"needs_person" jsonb,
	"call_id" uuid,
	CONSTRAINT "audits_cache" UNIQUE("diff_hash","claim_hash","summary_id","model","prompt_version")
);
--> statement-breakpoint
CREATE TABLE "budget_days" (
	"day" date PRIMARY KEY,
	"credits" numeric(10,4) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" text NOT NULL,
	"day" date NOT NULL,
	"from" timestamp with time zone NOT NULL,
	"to" timestamp with time zone NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"error_code" text,
	"runs_seen" integer DEFAULT 0 NOT NULL,
	"runs_new" integer DEFAULT 0 NOT NULL,
	"sessions_new" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "collections_workspace_day" UNIQUE("workspace_id","day"),
	CONSTRAINT "collections_state" CHECK ("state" in ('queued', 'running', 'done', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" text NOT NULL,
	"run_id" uuid NOT NULL,
	"session_id" uuid,
	"actor_kind" text NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "diffs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"hash" text NOT NULL UNIQUE,
	"text" text NOT NULL,
	"bytes_received" integer NOT NULL,
	"files" jsonb NOT NULL,
	"fully_read" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"run_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"rule_id" text NOT NULL,
	"rules_version" text NOT NULL,
	"severity" text NOT NULL,
	"file" text NOT NULL,
	"line_start" integer,
	"line_end" integer,
	"side" text DEFAULT 'new' NOT NULL,
	"reason" text NOT NULL,
	"cleared_by" uuid,
	CONSTRAINT "flags_severity" CHECK ("severity" in ('person', 'look')),
	CONSTRAINT "flags_side" CHECK ("side" in ('new', 'old'))
);
--> statement-breakpoint
CREATE TABLE "gateway_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" text NOT NULL,
	"run_id" uuid,
	"purpose" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"sent" jsonb NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"credits" numeric(10,4),
	"ms" integer,
	"outcome" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"session_id" uuid NOT NULL,
	"flags_key" text NOT NULL,
	"prompt_version" text NOT NULL,
	"text" text NOT NULL,
	"call_id" uuid,
	CONSTRAINT "notes_cache" UNIQUE("session_id","flags_key","prompt_version")
);
--> statement-breakpoint
CREATE TABLE "reviewer_sessions" (
	"token_hash" text PRIMARY KEY,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"netlify_run_id" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"state" text NOT NULL,
	"branch" text,
	"preview_url" text,
	"created_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"latest_session_id" uuid,
	"tier" text,
	"tier_reasons" jsonb,
	"status" text DEFAULT 'open' NOT NULL,
	"send_backs" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "runs_workspace_run" UNIQUE("workspace_id","netlify_run_id"),
	CONSTRAINT "runs_tier" CHECK ("tier" is null or "tier" in ('look_closely', 'one_look', 'skim')),
	CONSTRAINT "runs_status" CHECK ("status" in ('open', 'approved', 'archived')),
	CONSTRAINT "runs_send_backs" CHECK ("send_backs" between 0 and 3)
);
--> statement-breakpoint
CREATE TABLE "send_backs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"run_id" uuid NOT NULL,
	"decision_id" uuid,
	"round" integer NOT NULL,
	"note" text NOT NULL,
	"flag_ids" jsonb NOT NULL,
	"netlify_session_id" text,
	"state" text NOT NULL,
	"refusal_code" text,
	"checks" jsonb
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"run_id" uuid NOT NULL,
	"netlify_session_id" text NOT NULL UNIQUE,
	"n" integer NOT NULL,
	"prompt" text DEFAULT '' NOT NULL,
	"claim" text DEFAULT '' NOT NULL,
	"agent" text,
	"model" text,
	"state" text NOT NULL,
	"credits" numeric(10,4),
	"deploy_url" text,
	"diff_id" uuid,
	"is_send_back" boolean DEFAULT false NOT NULL,
	"recorded" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" text NOT NULL,
	"netlify_site_id" text NOT NULL,
	"netlify_account_id" text NOT NULL,
	"name" text NOT NULL,
	"production_url" text NOT NULL,
	"rules_path" text DEFAULT 'OVERNIGHT.md' NOT NULL,
	"rules" jsonb,
	"rules_hash" text,
	"rules_read_at" timestamp with time zone,
	CONSTRAINT "sites_workspace_site" UNIQUE("workspace_id","netlify_site_id")
);
--> statement-breakpoint
CREATE TABLE "summaries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"diff_hash" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"status" text NOT NULL,
	"sentences" jsonb,
	"untouched" text,
	"call_id" uuid,
	CONSTRAINT "summaries_cache" UNIQUE("diff_hash","model","prompt_version")
);
--> statement-breakpoint
CREATE TABLE "usage_counters" (
	"key" text,
	"day" date,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "usage_counters_pkey" PRIMARY KEY("key","day")
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"replays_send_backs" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX "decisions_run" ON "decisions" ("run_id");--> statement-breakpoint
CREATE INDEX "flags_run" ON "flags" ("run_id");--> statement-breakpoint
CREATE INDEX "runs_workspace_state" ON "runs" ("workspace_id","state");--> statement-breakpoint
CREATE INDEX "sessions_run" ON "sessions" ("run_id");--> statement-breakpoint
ALTER TABLE "answers" ADD CONSTRAINT "answers_flag_id_flags_id_fkey" FOREIGN KEY ("flag_id") REFERENCES "flags"("id");--> statement-breakpoint
ALTER TABLE "answers" ADD CONSTRAINT "answers_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id");--> statement-breakpoint
ALTER TABLE "audits" ADD CONSTRAINT "audits_summary_id_summaries_id_fkey" FOREIGN KEY ("summary_id") REFERENCES "summaries"("id");--> statement-breakpoint
ALTER TABLE "audits" ADD CONSTRAINT "audits_call_id_gateway_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "gateway_calls"("id");--> statement-breakpoint
ALTER TABLE "collections" ADD CONSTRAINT "collections_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id");--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id");--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_run_id_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id");--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_session_id_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id");--> statement-breakpoint
ALTER TABLE "flags" ADD CONSTRAINT "flags_run_id_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id");--> statement-breakpoint
ALTER TABLE "flags" ADD CONSTRAINT "flags_session_id_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id");--> statement-breakpoint
ALTER TABLE "flags" ADD CONSTRAINT "flags_cleared_by_send_backs_id_fkey" FOREIGN KEY ("cleared_by") REFERENCES "send_backs"("id");--> statement-breakpoint
ALTER TABLE "gateway_calls" ADD CONSTRAINT "gateway_calls_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id");--> statement-breakpoint
ALTER TABLE "gateway_calls" ADD CONSTRAINT "gateway_calls_run_id_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id");--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_session_id_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id");--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_call_id_gateway_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "gateway_calls"("id");--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id");--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_site_id_sites_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id");--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_latest_session_id_sessions_id_fkey" FOREIGN KEY ("latest_session_id") REFERENCES "sessions"("id");--> statement-breakpoint
ALTER TABLE "send_backs" ADD CONSTRAINT "send_backs_run_id_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id");--> statement-breakpoint
ALTER TABLE "send_backs" ADD CONSTRAINT "send_backs_decision_id_decisions_id_fkey" FOREIGN KEY ("decision_id") REFERENCES "decisions"("id");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_run_id_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_diff_id_diffs_id_fkey" FOREIGN KEY ("diff_id") REFERENCES "diffs"("id");--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id");--> statement-breakpoint
ALTER TABLE "summaries" ADD CONSTRAINT "summaries_call_id_gateway_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "gateway_calls"("id");