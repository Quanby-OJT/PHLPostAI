CREATE TABLE "integration_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"connector_code" text NOT NULL,
	"direction" text NOT NULL,
	"endpoint" text NOT NULL,
	"outcome" text NOT NULL,
	"latency_ms" integer NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "integration_log_connector_created_idx" ON "integration_log" ("connector_code","created_at");