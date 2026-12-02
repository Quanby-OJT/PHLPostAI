ALTER TABLE "messages" ADD COLUMN "provider" text;
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "flagged_inaccurate_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "flagged_by" text;
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "flag_note" text;
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_flagged_by_users_id_fkey" FOREIGN KEY ("flagged_by") REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX "messages_flagged_inaccurate_at_idx" ON "messages" USING btree ("flagged_inaccurate_at");
