CREATE TABLE "handoff_connectors" (
	"code" text PRIMARY KEY,
	"kind" text NOT NULL,
	"config" jsonb NOT NULL,
	"is_enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "handoff_connectors_kind_check" CHECK ("kind" in ('webhook', 'email')),
	CONSTRAINT "handoff_connectors_config_object_check" CHECK (jsonb_typeof("config") = 'object')
);
--> statement-breakpoint
CREATE TABLE "handoff_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"escalation_id" uuid NOT NULL,
	"connector_code" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"external_ref" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "handoff_deliveries_escalation_connector_uq" UNIQUE("escalation_id","connector_code"),
	CONSTRAINT "handoff_deliveries_status_check" CHECK ("status" in ('queued', 'delivering', 'delivered', 'failed')),
	CONSTRAINT "handoff_deliveries_attempts_check" CHECK ("attempts" >= 0)
);
--> statement-breakpoint
CREATE INDEX "handoff_deliveries_due_idx" ON "handoff_deliveries" ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "handoff_deliveries_escalation_idx" ON "handoff_deliveries" ("escalation_id","created_at");--> statement-breakpoint
ALTER TABLE "handoff_deliveries" ADD CONSTRAINT "handoff_deliveries_escalation_id_escalations_id_fkey" FOREIGN KEY ("escalation_id") REFERENCES "escalations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "handoff_deliveries" ADD CONSTRAINT "handoff_deliveries_connector_code_handoff_connectors_code_fkey" FOREIGN KEY ("connector_code") REFERENCES "handoff_connectors"("code") ON DELETE RESTRICT;