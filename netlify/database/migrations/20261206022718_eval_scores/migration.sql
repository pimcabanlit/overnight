CREATE TABLE "eval_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"eval_version" text NOT NULL,
	"eval_source" text NOT NULL,
	"rules_version" text NOT NULL,
	"writer_provider" text NOT NULL,
	"writer_model" text NOT NULL,
	"auditor_provider" text NOT NULL,
	"auditor_model" text NOT NULL,
	"summary_prompt" text NOT NULL,
	"audit_prompt" text NOT NULL,
	"status" text NOT NULL,
	"planted" integer NOT NULL,
	"caught" integer NOT NULL,
	"clean" integer NOT NULL,
	"false_alarms" integer NOT NULL,
	"cases" integer NOT NULL,
	"verdicts_right" integer NOT NULL,
	"credits" numeric(10,4) DEFAULT '0' NOT NULL,
	"details" jsonb NOT NULL,
	CONSTRAINT "eval_scores_status" CHECK ("status" in ('complete', 'incomplete'))
);
--> statement-breakpoint
CREATE INDEX "eval_scores_created" ON "eval_scores" ("created_at");