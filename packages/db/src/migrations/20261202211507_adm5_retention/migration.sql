-- ADM-5: retention and anonymization (Flow G). Adds the legal-hold flag and the
-- anonymization markers, and the least-privilege role the daily retention job runs under.
-- The role is NOLOGIN: DevOps grants it to the login used by RETENTION_DATABASE_URL.
-- The job blanks conversation text, anonymizes or deletes scam submissions, and clears
-- escalation contacts. Clearing a submission's image_ref or deleting it fires SCM-5's
-- scam_submission_image_cleanup trigger, which runs as this role. The screenshot table has
-- row-level security with no other policies, so the policies below let the trigger see and
-- delete the screenshot row by id. The role gets SELECT on the id column only: it cannot
-- read the image bytes.
ALTER TABLE "conversations" ADD COLUMN "legal_hold" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "anonymized_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "scam_submissions" ADD COLUMN "anonymized_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "conversations_created_at_idx" ON "conversations" ("created_at");

--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'phlpost_retention') THEN
		CREATE ROLE "phlpost_retention" NOLOGIN;
	END IF;
END
$$;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO "phlpost_retention";--> statement-breakpoint
GRANT SELECT, UPDATE ON "conversations" TO "phlpost_retention";--> statement-breakpoint
GRANT SELECT, UPDATE ON "messages" TO "phlpost_retention";--> statement-breakpoint
GRANT SELECT, UPDATE ON "tracking_lookups" TO "phlpost_retention";--> statement-breakpoint
GRANT SELECT, UPDATE, DELETE ON "scam_submissions" TO "phlpost_retention";--> statement-breakpoint
GRANT SELECT, UPDATE ON "escalations" TO "phlpost_retention";--> statement-breakpoint
GRANT SELECT ON "assistant_settings" TO "phlpost_retention";--> statement-breakpoint
GRANT INSERT ON "audit_log" TO "phlpost_retention";--> statement-breakpoint
GRANT USAGE, SELECT ON SEQUENCE "audit_log_id_seq" TO "phlpost_retention";--> statement-breakpoint
GRANT DELETE ON "scam_submission_images" TO "phlpost_retention";--> statement-breakpoint
GRANT SELECT ("id") ON "scam_submission_images" TO "phlpost_retention";--> statement-breakpoint
CREATE POLICY "phlpost_retention_delete_images" ON "scam_submission_images" FOR DELETE TO "phlpost_retention" USING (true);--> statement-breakpoint
CREATE POLICY "phlpost_retention_select_image_ids" ON "scam_submission_images" FOR SELECT TO "phlpost_retention" USING (true);
