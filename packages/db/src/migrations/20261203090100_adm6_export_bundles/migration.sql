CREATE TABLE "export_bundles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"scope" jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"file_ref" text,
	"checksum" text,
	"byte_size" bigint,
	"requested_by" text,
	"error" text,
	"completed_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "export_bundles_status_check" CHECK ("status" in ('queued', 'building', 'ready', 'failed', 'expired'))
);
--> statement-breakpoint
CREATE INDEX "export_bundles_status_idx" ON "export_bundles" ("status");--> statement-breakpoint
CREATE INDEX "export_bundles_created_at_idx" ON "export_bundles" ("created_at");--> statement-breakpoint
ALTER TABLE "export_bundles" ADD CONSTRAINT "export_bundles_requested_by_users_id_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE SET NULL;