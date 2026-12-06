CREATE TABLE "saved_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_id" text NOT NULL,
	"text" text NOT NULL,
	"send_back_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_notes_actor_text" UNIQUE("site_id","actor_kind","actor_id","text"),
	CONSTRAINT "saved_notes_actor_kind" CHECK ("actor_kind" in ('visitor', 'reviewer'))
);
--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "rules_status" text;--> statement-breakpoint
ALTER TABLE "saved_notes" ADD CONSTRAINT "saved_notes_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id");--> statement-breakpoint
ALTER TABLE "saved_notes" ADD CONSTRAINT "saved_notes_site_id_sites_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id");--> statement-breakpoint
ALTER TABLE "saved_notes" ADD CONSTRAINT "saved_notes_send_back_id_send_backs_id_fkey" FOREIGN KEY ("send_back_id") REFERENCES "send_backs"("id");--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_rules_status" CHECK ("rules_status" is null or "rules_status" in ('ok', 'missing', 'too_large', 'no_sections', 'unreachable'));