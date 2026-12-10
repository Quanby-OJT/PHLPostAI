CREATE TABLE "privacy_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"kind" text NOT NULL,
	"session_token_hash" text NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"handled_by" text,
	"fulfilled_at" timestamp with time zone,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "privacy_requests_kind_check" CHECK ("kind" in ('access', 'delete')),
	CONSTRAINT "privacy_requests_status_check" CHECK ("status" in ('received', 'fulfilled', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "customer_sessions" ADD COLUMN "reference_hash" text;--> statement-breakpoint
ALTER TABLE "customer_sessions" ADD CONSTRAINT "customer_sessions_reference_hash_key" UNIQUE("reference_hash");--> statement-breakpoint
CREATE INDEX "privacy_requests_status_idx" ON "privacy_requests" ("status");--> statement-breakpoint
CREATE INDEX "privacy_requests_created_at_idx" ON "privacy_requests" ("created_at");--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_handled_by_users_id_fkey" FOREIGN KEY ("handled_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
GRANT SELECT, UPDATE ON "privacy_requests" TO "phlpost_retention";--> statement-breakpoint
GRANT UPDATE ("reference_hash") ON "customer_sessions" TO "phlpost_retention";
