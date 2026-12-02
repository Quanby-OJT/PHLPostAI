ALTER TABLE "interaction_events"
	DROP CONSTRAINT "interaction_events_kind_check",
	ADD CONSTRAINT "interaction_events_kind_check"
	CHECK ("kind" IN (
		'conversation_started', 'conversation_context', 'message_received',
		'answer_sent', 'answer_classified', 'answer_blocked', 'tracking_lookup',
		'scam_assessed', 'scam_reported', 'scam_report_reviewed', 'escalated',
		'escalation_missed', 'conversation_closed'
	)) NOT VALID;
--> statement-breakpoint
CREATE INDEX "interaction_events_scam_submission_idx" ON "interaction_events" (("payload"->>'submissionId'),"occurred_at","id") WHERE "kind" = 'scam_assessed';
