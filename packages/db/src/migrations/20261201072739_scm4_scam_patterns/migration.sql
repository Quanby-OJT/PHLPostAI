CREATE TABLE "scam_patterns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"title" text NOT NULL,
	"signature" jsonb NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"source_report_id" uuid UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scam_patterns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE "scam_patterns" FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE
	api_role name;
BEGIN
	FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') LOOP
		EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.scam_patterns FROM %I', api_role);
	END LOOP;
END
$$;
--> statement-breakpoint
ALTER TABLE "scam_assessments" ADD COLUMN "matched_pattern_id" uuid;--> statement-breakpoint
ALTER TABLE "scam_submissions" ADD COLUMN "pattern_evidence" jsonb;--> statement-breakpoint
CREATE INDEX "scam_assessments_matched_pattern_idx" ON "scam_assessments" ("matched_pattern_id");--> statement-breakpoint
ALTER TABLE "scam_assessments" ADD CONSTRAINT "scam_assessments_matched_pattern_id_scam_patterns_id_fkey" FOREIGN KEY ("matched_pattern_id") REFERENCES "scam_patterns"("id");--> statement-breakpoint
ALTER TABLE "scam_patterns" ADD CONSTRAINT "scam_patterns_source_report_id_scam_reports_id_fkey" FOREIGN KEY ("source_report_id") REFERENCES "scam_reports"("id") ON DELETE SET NULL;
