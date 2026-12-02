CREATE TABLE "management_summaries" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "period" jsonb NOT NULL,
    "draft" text NOT NULL,
    "figures" jsonb NOT NULL,
    "status" text DEFAULT 'draft' NOT NULL,
    "approved_by" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "management_summaries_status_check" CHECK ("status" in ('draft', 'approved', 'discarded')),
    CONSTRAINT "management_summaries_approved_by_users_id_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id")
);
--> statement-breakpoint
CREATE INDEX "management_summaries_created_at_idx" ON "management_summaries" USING btree ("created_at");
