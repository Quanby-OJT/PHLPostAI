CREATE TABLE "knowledge_gaps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"label" text NOT NULL,
	"category" text NOT NULL,
	"language" text NOT NULL,
	"question_count" integer DEFAULT 0 NOT NULL,
	"examples_masked" jsonb DEFAULT '[]' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"draft_article_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_gaps_status_check" CHECK ("status" in ('open', 'in_progress', 'resolved')),
	CONSTRAINT "knowledge_gaps_question_count_check" CHECK ("question_count" >= 0),
	CONSTRAINT "knowledge_gaps_examples_masked_array_check" CHECK (jsonb_typeof("examples_masked") = 'array')
);
--> statement-breakpoint
CREATE INDEX "knowledge_gaps_status_question_count_idx" ON "knowledge_gaps" ("status","question_count");--> statement-breakpoint
CREATE INDEX "knowledge_gaps_category_language_idx" ON "knowledge_gaps" ("category","language");--> statement-breakpoint
ALTER TABLE "knowledge_gaps" ADD CONSTRAINT "knowledge_gaps_draft_article_id_knowledge_articles_id_fkey" FOREIGN KEY ("draft_article_id") REFERENCES "knowledge_articles"("id") ON DELETE SET NULL;