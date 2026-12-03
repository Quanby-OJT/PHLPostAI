CREATE TABLE "feedback" (
	"conversation_id" uuid PRIMARY KEY NOT NULL,
	"rating" text NOT NULL,
	"comment_masked" text,
	"person_requested_at" timestamp with time zone,
	CONSTRAINT "feedback_rating_check" CHECK ("rating" in ('yes', 'no')),
	CONSTRAINT "feedback_conversation_id_conversations_id_fk"
		FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE
);
--> statement-breakpoint
-- Keep the canonical interaction-event check while admitting CHN-3 feedback.
ALTER TABLE "interaction_events"
	DROP CONSTRAINT "interaction_events_kind_check",
	ADD CONSTRAINT "interaction_events_kind_check"
	CHECK ("kind" IN (
		'conversation_started', 'conversation_context', 'message_received',
		'answer_sent', 'answer_classified', 'answer_blocked', 'injection_refused',
		'throttled', 'tracking_lookup', 'scam_assessed', 'scam_reported', 'scam_report_reviewed',
		'escalated', 'escalation_claimed', 'escalation_transferred',
		'escalation_missed', 'escalation_resolved', 'feedback_given',
		'sentiment_labelled', 'conversation_closed'
	)) NOT VALID;
