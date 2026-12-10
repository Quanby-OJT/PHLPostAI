import { defineRelations, sql } from "drizzle-orm"
import {
	check,
	customType,
	index,
	primaryKey,
	unique,
	uniqueIndex,
	type AnyPgColumn,
} from "drizzle-orm/pg-core"

import type {
	GoldenAnswerQuality,
	PrivacyRequestKind,
	PrivacyRequestResult,
	PrivacyRequestStatus,
} from "@repo/contracts"

import { createTable } from "./utils/table.js"

/**
 * pgvector column (Tech Plan §3, D5). Dimension is pinned to 1536 — the same
 * truth as the Python PINNED_EMBEDDING_DIMENSIONS constant; the RAG service
 * asserts the two match at boot (dimension guard, Tech Plan §4).
 * R-DDL spike (packages/db/README.md): drizzle-kit beta emits this DDL cleanly.
 */
const vector1536 = customType<{ data: number[]; driverData: string }>({
	dataType: () => "vector(1536)",
	toDriver: v => `[${v.join(",")}]`,
})

/** Nullable variant for the IN-8 shadow column. */
const vector1536Nullable = customType<{ data: number[] | null; driverData: string }>({
	dataType: () => "vector(1536)",
	toDriver: v => (v === null ? (null as unknown as string) : `[${v.join(",")}]`),
})

/** Full-text search vector — DB-maintained via GENERATED ALWAYS AS (§3). */
/** CE-7: raw image bytes (page renders) — bytea survives restarts as data. */
const bytea = customType<{ data: Buffer }>({
	dataType: () => "bytea",
})

const tsvector = customType<{ data: string }>({
	dataType: () => "tsvector",
})

// ============================================================================
// BETTER AUTH TABLES
// ============================================================================

export const users = createTable("users", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	email: t.text("email").notNull().unique(),
	emailVerified: t.boolean("email_verified").default(false).notNull(),
	image: t.text("image"),
	// F4: admin-disabled accounts cannot sign in (enforced by the Better Auth
	// session-create hook in packages/auth) and their sessions are revoked.
	disabled: t.boolean("disabled").default(false).notNull(),
	// ADM-2: set by the Better Auth two-factor plugin once an authenticator app is
	// confirmed. Staff accounts without it are held at enrolment by the API gate.
	twoFactorEnabled: t.boolean("two_factor_enabled").default(false).notNull(),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

/**
 * ADM-2: authenticator-app secret, encrypted recovery codes and the account-level
 * failed-verification counter used for the lockout. Table and column names follow
 * the Better Auth two-factor plugin's schema.
 */
export const twoFactor = createTable(
	"two_factor",
	t => ({
		id: t.text("id").primaryKey(),
		secret: t.text("secret").notNull(),
		backupCodes: t.text("backup_codes").notNull(),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		verified: t.boolean("verified").default(true).notNull(),
		failedVerificationCount: t.integer("failed_verification_count").default(0).notNull(),
		lockedUntil: t.timestamp("locked_until"),
	}),
	t => [index("two_factor_user_id_idx").on(t.userId)]
)

export const sessions = createTable("sessions", t => ({
	id: t.text("id").primaryKey(),
	token: t.text("token").notNull().unique(),
	userId: t
		.text("user_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" }),
	expiresAt: t.timestamp("expires_at").notNull(),
	ipAddress: t.text("ip_address"),
	userAgent: t.text("user_agent"),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

export const accounts = createTable(
	"accounts",
	t => ({
		id: t.text("id"),
		accountId: t.text("account_id").notNull(),
		providerId: t.text("provider_id").notNull(),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		accessToken: t.text("access_token"),
		refreshToken: t.text("refresh_token"),
		idToken: t.text("id_token"),
		accessTokenExpiresAt: t.timestamp("access_token_expires_at"),
		refreshTokenExpiresAt: t.timestamp("refresh_token_expires_at"),
		scope: t.text("scope"),
		password: t.text("password"), // For email/password auth
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		// Composite primary key on provider and account
		primaryKey({ columns: [t.providerId, t.accountId] }),
		index("account_user_id_idx").on(t.userId),
	]
)

export const verifications = createTable(
	"verifications",
	t => ({
		id: t.text("id"),
		identifier: t.text("identifier").notNull(),
		value: t.text("value").notNull(),
		expiresAt: t.timestamp("expires_at").notNull(),
		createdAt: t.timestamp("created_at").defaultNow(),
		updatedAt: t.timestamp("updated_at").defaultNow(),
	}),
	t => [
		// Composite primary key on identifier and value
		primaryKey({ columns: [t.identifier, t.value] }),
	]
)

// ============================================================================
// IDEMPOTENCY KEYS
// ============================================================================

export const idempotencyKeys = createTable("idempotency_keys", t => ({
	key: t.text("key").primaryKey(),
	authorId: t.text("author_id").notNull(),
	response: t.jsonb("response").notNull().$type<unknown>(),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
}))

// ============================================================================
// RBAC
// ============================================================================

export const roles = createTable("roles", t => ({
	id: t.serial("id").primaryKey(),
	name: t.text("name").notNull().unique(),
	description: t.text("description"),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

export const permissions = createTable("permissions", t => ({
	id: t.serial("id").primaryKey(),
	name: t.text("name").notNull().unique(),
	description: t.text("description"),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

export const userRoles = createTable(
	"user_roles",
	t => ({
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		roleId: t
			.integer("role_id")
			.notNull()
			.references(() => roles.id, { onDelete: "cascade" }),
	}),
	t => [
		primaryKey({ columns: [t.userId, t.roleId] }),
		index("user_roles_user_id_idx").on(t.userId),
	]
)

export const rolePermissions = createTable(
	"role_permissions",
	t => ({
		roleId: t
			.integer("role_id")
			.notNull()
			.references(() => roles.id, { onDelete: "cascade" }),
		permissionId: t
			.integer("permission_id")
			.notNull()
			.references(() => permissions.id, { onDelete: "cascade" }),
	}),
	t => [primaryKey({ columns: [t.roleId, t.permissionId] })]
)

// ============================================================================
// AUDIT LOG (append-only)
// ============================================================================

/**
 * Append-only audit spine (Tech Plan §6). INSERT-only for every writer
 * (NestJS now, Python later): a hand-augmented migration installs a
 * BEFORE UPDATE OR DELETE trigger that raises, enforcing immutability at the
 * DB. No `updatedAt`, no FKs — actors may be users, services, or the system.
 */
export const auditLog = createTable("audit_log", t => ({
	id: t.bigserial("id", { mode: "number" }).primaryKey(),
	actorId: t.text("actor_id"),
	actorType: t.text("actor_type").notNull().$type<"user" | "service" | "system">(),
	action: t.text("action").notNull(),
	resourceType: t.text("resource_type").notNull(),
	resourceId: t.text("resource_id"),
	before: t.jsonb("before").$type<unknown>(),
	after: t.jsonb("after").$type<unknown>(),
	createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}))

// ============================================================================
// API KEYS (security — SC-3)
// ============================================================================

/**
 * Integrator API keys (SC-3). Only a sha256 HASH of the secret is stored —
 * the plaintext is shown once at creation. `scopes` is the permission-key
 * subset granted to the key (validated to be within the creator's own
 * permissions). Revocation is a timestamp so the row remains for audit;
 * a revoked key 401s immediately (checked per request).
 */
export const apiKeys = createTable(
	"api_keys",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		name: t.text("name").notNull(),
		keyHash: t.text("key_hash").notNull().unique(),
		// First characters of the secret for display ("ragp_ab12…").
		keyPrefix: t.text("key_prefix").notNull(),
		ownerUserId: t
			.text("owner_user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		scopes: t.jsonb("scopes").$type<string[]>().notNull(),
		lastUsedAt: t.timestamp("last_used_at", { withTimezone: true }),
		revokedAt: t.timestamp("revoked_at", { withTimezone: true }),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [index("api_keys_owner_idx").on(t.ownerUserId)]
)

// ============================================================================
// DOCUMENTS (ingestion — Flow A)
// ============================================================================

/**
 * One ingested source file, normalized to {text, source, metadata} and
 * identified by its sha256 `contentHash` (idempotent upsert key, Flow A/A1).
 * Schema is OWNED by the ingestion epic (DOMAIN-MODEL cross-epic rule).
 * Written by the Python RAG service (no Python migrations — Drizzle owns DDL);
 * read by the NestJS gateway for the corpus list.
 *
 * Status follows the R1 document state machine:
 * registered -> processing -> indexed | failed (failed re-enters processing on
 * retry; identical content re-ingest is a no-op). IN-1 sets `processing` on a
 * successful normalize and `failed` (+ `error` reason) on parse failure;
 * `indexed` arrives with IN-2.
 */
export const documents = createTable("documents", t => ({
	// gen_random_uuid() — pgcrypto; the migration installs the extension defensively.
	id: t.uuid("id").primaryKey().defaultRandom(),
	sourceUri: t.text("source_uri").notNull(),
	docType: t.text("doc_type").notNull(),
	contentHash: t.text("content_hash").notNull().unique(),
	status: t
		.text("status")
		.notNull()
		.default("registered")
		.$type<"registered" | "processing" | "indexed" | "failed">(),
	// Normalization payload: page/section info, ingest timestamp, original filename.
	metadata: t.jsonb("metadata").$type<unknown>(),
	error: t.text("error"),
	ingestedAt: t.timestamp("ingested_at", { withTimezone: true }).notNull().defaultNow(),
}))

// ============================================================================
// CHUNKS (ingestion — Flow A, IN-2)
// ============================================================================

/**
 * One retrievable slice of a document (DOMAIN-MODEL `chunks`). Written by the
 * Python RAG service (chunk -> batch-embed -> upsert), read by retrieval
 * (RT-1/RT-2). The `ingestion` epic owns this schema; other epics extend it
 * additively only (RT-6 adds parent_chunk_id, deliberately absent here).
 *
 * Idempotency invariant: upsert ON CONFLICT (content_hash) — re-running
 * indexing on the same document never duplicates rows. `embedding_model`
 * stamps the pinned model per row so a future model change (IN-8) is
 * detectable. `tsv` is a DB-maintained generated column; the HNSW
 * (embedding) and GIN (tsv) indexes are hand-augmented in the migration
 * (drizzle can't emit them — Tech Plan §3 / Risk R-DDL).
 */
export const chunks = createTable("chunks", t => ({
	id: t.uuid("id").primaryKey().defaultRandom(),
	documentId: t
		.uuid("document_id")
		.notNull()
		.references(() => documents.id, { onDelete: "cascade" }),
	content: t.text("content").notNull(),
	embedding: vector1536("embedding").notNull(),
	// CE-1 contextual retrieval: the FTS vector indexes the LLM-generated
	// situating context TOGETHER with the raw chunk text (Flow G — both
	// retrieval arms see the enriched text); `content` stays the raw
	// citation/display surface. NULL context (baseline) yields a tsv
	// identical to plain to_tsvector(content).
	tsv: tsvector("tsv").generatedAlwaysAs(
		sql`to_tsvector('english', coalesce("context_text" || ' ', '') || "content")`
	),
	// Page/section carried over from the document normalization payload.
	metadata: t.jsonb("metadata").$type<unknown>(),
	contentHash: t.text("content_hash").notNull().unique(),
	chunkIndex: t.integer("chunk_index").notNull(),
	embeddingModel: t.text("embedding_model").notNull(),
	// RT-6 parent-document retrieval (additive per the cross-epic rule):
	// small child chunks link to their larger parent chunk; parents carry
	// metadata.role = 'parent' and are excluded from the search arms.
	parentChunkId: t.uuid("parent_chunk_id").references((): AnyPgColumn => chunks.id, {
		onDelete: "set null",
	}),
	// IN-8 (Flow D): shadow embeddings written by a re-embed migration while
	// the live query path stays on `embedding`; the active-column pointer in
	// Redis flips atomically at cutover. Nullable — populated only during a
	// migration window; abort NULLs it back.
	embeddingShadow: vector1536Nullable("embedding_shadow"),
	shadowEmbeddingModel: t.text("shadow_embedding_model"),
	// CE-1 (Flow G): LLM-generated situating context, prepended to the chunk
	// for BOTH retrieval indexes (embedding + tsv above). Nullable — baseline
	// deployments and enrichment fallbacks leave it NULL.
	contextText: t.text("context_text"),
}))

// ============================================================================
// INGESTION JOBS (ingestion — IN-7)
// ============================================================================

/**
 * One background ingestion/re-index run (DOMAIN-MODEL `ingestion_jobs`).
 * OWNED by the ingestion epic; written by the Python RAG service + arq worker
 * (no Python migrations — Drizzle owns DDL), read by the gateway for the jobs
 * console and by reporting (RP-5, read-only).
 *
 * Lifecycle: queued -> running -> completed | failed. Re-running a failed job
 * is always safe: the pipeline is upsert-idempotent end to end (Flow A).
 * `stats` accumulates the counts the console shows (documents, chunks, embed
 * batches, cache hits once IN-6 lands, failures).
 */
export const ingestionJobs = createTable("ingestion_jobs", t => ({
	id: t.uuid("id").primaryKey().defaultRandom(),
	kind: t.text("kind").notNull().default("ingest").$type<"ingest" | "reindex">(),
	status: t
		.text("status")
		.notNull()
		.default("queued")
		.$type<"queued" | "running" | "completed" | "failed">(),
	// Actor who triggered the job (audit joins on audit_log; this is display).
	triggeredBy: t.text("triggered_by"),
	stats: t.jsonb("stats").$type<unknown>(),
	error: t.text("error"),
	createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	startedAt: t.timestamp("started_at", { withTimezone: true }),
	finishedAt: t.timestamp("finished_at", { withTimezone: true }),
}))

/**
 * Per-document outcome inside a job (DOMAIN-MODEL `job_documents`): the jobs
 * console lists each document's status, chunk count, and failure reason.
 */
export const jobDocuments = createTable(
	"job_documents",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		jobId: t
			.uuid("job_id")
			.notNull()
			.references(() => ingestionJobs.id, { onDelete: "cascade" }),
		documentId: t
			.uuid("document_id")
			.notNull()
			.references(() => documents.id, { onDelete: "cascade" }),
		status: t
			.text("status")
			.notNull()
			.default("pending")
			.$type<"pending" | "indexed" | "failed">(),
		chunkCount: t.integer("chunk_count"),
		error: t.text("error"),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [index("job_documents_job_id_idx").on(t.jobId)]
)

// ============================================================================
// CONVERSATIONS + MESSAGES (generation — Flow B, GN-1)
// ============================================================================

/**
 * A place customers reach the assistant (DOMAIN-MODEL `channels`, CHN-1).
 * Seeded with `web-widget`. Disable, never delete, once a channel has been used.
 * `config` holds per-channel settings such as `allowedOrigins`; CHN-2 adds the
 * admin screen that edits them.
 */
export const channels = createTable("channels", t => ({
	id: t.uuid("id").primaryKey().defaultRandom(),
	code: t.text("code").notNull().unique(),
	name: t.text("name").notNull(),
	isEnabled: t.boolean("is_enabled").notNull().default(true),
	config: t.jsonb("config").notNull().default({}),
	createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}))

/**
 * Anonymous public chat session (DOMAIN-MODEL `customer_sessions`, CNV-1).
 *
 * Privacy invariant: this row CARRIES NO IDENTITY — no name, email, or phone.
 * The customer holds a random token and only its SHA-256 hash is stored, so a
 * database read cannot reconstruct a live token. `last_seen_at` is the idle
 * clock: the session lapses after CUSTOMER_SESSION_IDLE_MINUTES of silence
 * (DOMAIN-MODEL: "Expire after inactivity"), checked on every public call
 * rather than trusting the token's age alone.
 */
export const customerSessions = createTable("customer_sessions", t => ({
	id: t.uuid("id").primaryKey().defaultRandom(),
	tokenHash: t.text("token_hash").notNull().unique(),
	// ADM-7: SHA-256 of the session's support reference (the customer's "my data"
	// reference). Null until issued; cleared when a deletion removes the session's data.
	referenceHash: t.text("reference_hash").unique(),
	channelCode: t.text("channel_code").notNull().default("web"),
	language: t.text("language").notNull().default("en"),
	consentedAt: t.timestamp("consented_at", { withTimezone: true }),
	lastSeenAt: t.timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
	createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}))

/** Conversation state machine (DOMAIN-MODEL §5.1). CNV-1 only ever sets `ai_active`. */
export const CONVERSATION_STATUSES = [
	"ai_active",
	"resolved_by_ai",
	"escalation_requested",
	"agent_active",
	"resolved_by_agent",
	"contact_captured",
	"abandoned",
] as const

/**
 * One chat session (DOMAIN-MODEL `conversations`). Two kinds of owner share the
 * table and exactly one is set on any row: a staff `user_id` (the template's
 * authenticated /chat path, rows written by the Python RAG service) or a
 * `customer_session_id` (the public CNV-1 path, rows written by the backend's
 * `ConversationService`). `user_id` is therefore nullable and stays null for
 * customers, as DOMAIN-MODEL requires.
 *
 * `status` is the §5.1 state machine; only `ConversationService` writes it.
 */
export const conversations = createTable(
	"conversations",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		userId: t.text("user_id").references(() => users.id, { onDelete: "cascade" }),
		// CNV-1: set for public customer chats; null for staff conversations.
		customerSessionId: t
			.uuid("customer_session_id")
			.references(() => customerSessions.id, { onDelete: "cascade" }),
		// The channel the turn arrived on. CHN-1/CHN-2 add more codes.
		channelCode: t.text("channel_code"),
		status: t
			.text("status")
			.notNull()
			.default("ai_active")
			.$type<(typeof CONVERSATION_STATUSES)[number]>(),
		// ADM-5: a legal hold excludes the Conversation (and its scam submissions and
		// escalation contacts) from every retention run; held items are listed.
		legalHold: t.boolean("legal_hold").notNull().default(false),
		// ADM-5: set when the retention job removes this Conversation's free text.
		anonymizedAt: t.timestamp("anonymized_at", { withTimezone: true }),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("conversations_customer_session_id_idx").on(t.customerSessionId),
		index("conversations_created_at_idx").on(t.createdAt),
	]
)

/** Customer rating for a completed Conversation (CHN-3). One row per chat. */
export const feedback = createTable(
	"feedback",
	t => ({
		conversationId: t
			.uuid("conversation_id")
			.primaryKey()
			.references(() => conversations.id, { onDelete: "cascade" }),
		rating: t.text("rating").notNull().$type<"yes" | "no">(),
		commentMasked: t.text("comment_masked"),
		personRequestedAt: t.timestamp("person_requested_at", { withTimezone: true }),
	}),
	t => [check("feedback_rating_check", sql`${t.rating} in ('yes', 'no')`)]
)

/**
 * One turn in a conversation (DOMAIN-MODEL `messages`). The assistant row
 * carries the grounded-answer envelope: `citations` (resolved chunk ->
 * document source/section), `retrievedChunks` (the RT-1 retrieved record for
 * the turn — distinct from GN-2's "used in prompt"), `tokenUsage`, `traceId`,
 * and `modelUsed`. `turnIndex` is the stable ordering key within a
 * conversation (created_at alone can tie).
 */
export const messages = createTable(
	"messages",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		conversationId: t
			.uuid("conversation_id")
			.notNull()
			.references(() => conversations.id, { onDelete: "cascade" }),
		role: t.text("role").notNull().$type<"user" | "assistant">(),
		/**
		 * Who produced the turn (DOMAIN-MODEL `messages.sender`, CNV-1). Set on
		 * public customer turns; null on the template's staff rows, which carry
		 * the same information in `role`. ESC-2 adds `agent` with `agent_id`; ESC-5
		 * adds system-authored handoff notices to the preserved transcript.
		 */
		sender: t.text("sender").$type<"customer" | "assistant" | "agent" | "system">(),
		agentId: t.text("agent_id").references(() => users.id, { onDelete: "set null" }),
		/**
		 * What the assistant produced (DOMAIN-MODEL `messages.answer_kind`).
		 * CNV-1 writes `answer` for a grounded reply, `uncertain` for the grounded
		 * "I don't have that information", and `refusal` when screening blocked the
		 * question. `tool` arrives with TRK-1; CNV-3 refines `uncertain`.
		 */
		answerKind: t.text("answer_kind").$type<"answer" | "uncertain" | "refusal" | "tool">(),
		inquiryCategory: t.text("inquiry_category"),
		isEligible: t.boolean("is_eligible"),
		language: t.text("language"),
		content: t.text("content").notNull(),
		citations: t.jsonb("citations").$type<unknown>(),
		confidence: t.real("confidence"),
		retrievalScore: t.real("retrieval_score"),
		groundednessResult: t.jsonb("groundedness_result").$type<Record<string, unknown> | null>(),
		outputTokens: t.integer("output_tokens"),
		retrievedChunks: t.jsonb("retrieved_chunks").$type<unknown>(),
		// GN-2: the chunks actually USED in the prompt (rank-then-select under
		// the hard token budget) — recorded separately from retrievedChunks so
		// retrieval failures are diagnosable independent of generation.
		usedChunks: t.jsonb("used_chunks").$type<unknown>(),
		tokenUsage: t.jsonb("token_usage").$type<unknown>(),
		traceId: t.text("trace_id"),
		modelUsed: t.text("model_used"),
		provider: t.text("provider"),
		flaggedInaccurateAt: t.timestamp("flagged_inaccurate_at", { withTimezone: true }),
		flaggedBy: t.text("flagged_by").references(() => users.id, { onDelete: "set null" }),
		flagNote: t.text("flag_note"),
		turnIndex: t.integer("turn_index").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("messages_conversation_id_idx").on(t.conversationId),
		index("messages_flagged_inaccurate_at_idx").on(t.flaggedInaccurateAt),
	]
)

// ============================================================================
// ESCALATIONS (escalation epic — ESC-1, DOMAIN-MODEL §4 + §5.3)
// ============================================================================

/** Escalation states (DOMAIN-MODEL §5.3). ESC-1 only ever creates "queued". */
export const ESCALATION_STATUSES = [
	"queued",
	"claimed",
	"resolved",
	"pushed_external",
	"contact_captured",
] as const

/**
 * A request to move a Conversation to a human (DOMAIN-MODEL escalations).
 * Written only by EscalationService, the only writer of `status`.
 * `contact` is reserved for ESC-3 (offline path, stored encrypted).
 */
export const escalations = createTable(
	"escalations",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		conversationId: t
			.uuid("conversation_id")
			.notNull()
			.references(() => conversations.id, { onDelete: "cascade" }),
		reason: t.text("reason").notNull(),
		status: t
			.text("status")
			.notNull()
			.default("queued")
			.$type<(typeof ESCALATION_STATUSES)[number]>(),
		assignedAgentId: t
			.text("assigned_agent_id")
			.references(() => users.id, { onDelete: "set null" }),
		outcomeNote: t.text("outcome_note"),
		contact: t.text("contact"),
		claimedAt: t.timestamp("claimed_at", { withTimezone: true }),
		resolvedAt: t.timestamp("resolved_at", { withTimezone: true }),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("escalations_status_created_at_idx").on(t.status, t.createdAt),
		index("escalations_conversation_id_idx").on(t.conversationId),
	]
)

/** ESC-5 agent availability and concurrency capacity. */
export const agentPresence = createTable(
	"agent_presence",
	t => ({
		agentId: t
			.text("agent_id")
			.primaryKey()
			.references(() => users.id, { onDelete: "cascade" }),
		available: t.boolean("available").notNull().default(false),
		maxOpenChats: t.integer("max_open_chats").notNull().default(3),
		lastSeenAt: t.timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [check("agent_presence_max_open_chats_check", sql`${t.maxOpenChats} between 1 and 30`)]
)

/** ESC-5 append-only handoff record. A null `to_agent_id` means returned to queue. */
export const escalationTransfers = createTable(
	"escalation_transfers",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		escalationId: t
			.uuid("escalation_id")
			.notNull()
			.references(() => escalations.id, { onDelete: "cascade" }),
		fromAgentId: t.text("from_agent_id").references(() => users.id, { onDelete: "set null" }),
		toAgentId: t.text("to_agent_id").references(() => users.id, { onDelete: "set null" }),
		note: t.text("note").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("escalation_transfers_escalation_id_created_at_idx").on(t.escalationId, t.createdAt),
	]
)

/** ESC-4 destinations for signed webhooks and configured email handoffs. */
export const handoffConnectors = createTable(
	"handoff_connectors",
	t => ({
		code: t.text("code").primaryKey(),
		kind: t.text("kind").notNull().$type<"webhook" | "email">(),
		config: t.jsonb("config").notNull().$type<Record<string, string>>(),
		isEnabled: t.boolean("is_enabled").notNull().default(false),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		check("handoff_connectors_kind_check", sql`${t.kind} in ('webhook', 'email')`),
		check("handoff_connectors_config_object_check", sql`jsonb_typeof(${t.config}) = 'object'`),
	]
)

/** ESC-4 durable retry queue; payloads are assembled at delivery time, never stored here. */
export const handoffDeliveries = createTable(
	"handoff_deliveries",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		escalationId: t
			.uuid("escalation_id")
			.notNull()
			.references(() => escalations.id, { onDelete: "cascade" }),
		connectorCode: t
			.text("connector_code")
			.notNull()
			.references(() => handoffConnectors.code, { onDelete: "restrict" }),
		status: t
			.text("status")
			.notNull()
			.default("queued")
			.$type<"queued" | "delivering" | "delivered" | "failed">(),
		attempts: t.integer("attempts").notNull().default(0),
		externalRef: t.text("external_ref"),
		nextAttemptAt: t.timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
		lockedUntil: t.timestamp("locked_until", { withTimezone: true }),
		lastError: t.text("last_error"),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		unique("handoff_deliveries_escalation_connector_uq").on(t.escalationId, t.connectorCode),
		index("handoff_deliveries_due_idx").on(t.status, t.nextAttemptAt),
		index("handoff_deliveries_escalation_idx").on(t.escalationId, t.createdAt),
		check(
			"handoff_deliveries_status_check",
			sql`${t.status} in ('queued', 'delivering', 'delivered', 'failed')`
		),
		check("handoff_deliveries_attempts_check", sql`${t.attempts} >= 0`),
	]
)

/**
 * Append-only analytics fact (DOMAIN-MODEL `interaction_events`, ANL-1).
 * `payload` is reserved for validated structured metadata; ANL-1 records null
 * so no customer text can enter the analytics event stream.
 */
export const interactionEvents = createTable(
	"interaction_events",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		conversationId: t
			.uuid("conversation_id")
			.notNull()
			.references(() => conversations.id, { onDelete: "restrict" }),
		kind: t.text("kind").notNull(),
		category: t.text("category"),
		language: t.text("language").notNull(),
		channelCode: t.text("channel_code").notNull(),
		payload: t.jsonb("payload").$type<Record<string, unknown> | null>(),
		occurredAt: t.timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("interaction_events_occurred_at_idx").on(t.occurredAt),
		index("interaction_events_kind_occurred_at_idx").on(t.kind, t.occurredAt),
		index("interaction_events_scam_submission_idx")
			.on(sql`(${t.payload}->>'submissionId')`, t.occurredAt, t.id)
			.where(sql`${t.kind} = 'scam_assessed'`),
	]
)

/** Approved, immutable-by-version method for the deflection KPI (ANL-3). */
export const kpiDefinitions = createTable(
	"kpi_definitions",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		code: t.text("code").notNull(),
		version: t.integer("version").notNull(),
		method: t.jsonb("method").$type<Record<string, unknown>>().notNull(),
		baseline: t.jsonb("baseline").$type<{ eligible: number; resolved: number } | null>(),
		target: t.real("target").notNull().default(0.7),
		approvedBy: t
			.text("approved_by")
			.notNull()
			.references(() => users.id),
		effectiveFrom: t.timestamp("effective_from", { withTimezone: true }).notNull().defaultNow(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		unique("kpi_definitions_code_version_unique").on(t.code, t.version),
		index("kpi_definitions_effective_from_idx").on(t.code, t.effectiveFrom),
	]
)

/** Saved dashboard tiles. A null user_id row is the workspace default. */
export const dashboardLayouts = createTable(
	"dashboard_layouts",
	t => ({
		userId: t.text("user_id").references(() => users.id, { onDelete: "cascade" }),
		tiles: t.jsonb("tiles").$type<string[]>().notNull(),
	}),
	t => [uniqueIndex("dashboard_layouts_user_id_uq").on(t.userId)]
)

/** ANL-6: generated management summary with its exact source aggregates. */
export const managementSummaries = createTable(
	"management_summaries",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		period: t.jsonb("period").$type<{ startDate: string; endDate: string }>().notNull(),
		draft: t.text("draft").notNull(),
		figures: t.jsonb("figures").$type<Record<string, unknown>>().notNull(),
		status: t.text("status").notNull().default("draft"),
		approvedBy: t.text("approved_by").references(() => users.id),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		check(
			"management_summaries_status_check",
			sql`${t.status} in ('draft', 'approved', 'discarded')`
		),
		index("management_summaries_created_at_idx").on(t.createdAt),
	]
)

/**
 * Embedding cache (IN-6, Flow A cache branch — PRD decision: Postgres, not
 * Redis). Keyed on (content_hash, model): identical content is never
 * re-embedded, and IN-8's new-model pass is safe by construction (a new
 * model key is a clean namespace). Written/read by the Python RAG service.
 */
export const embeddingCache = createTable(
	"embedding_cache",
	t => ({
		contentHash: t.text("content_hash").notNull(),
		model: t.text("model").notNull(),
		embedding: vector1536("embedding").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [primaryKey({ columns: [t.contentHash, t.model] })]
)

/**
 * Chunk-context cache (CE-1, Flow G — mirrors `embedding_cache`). Keyed on
 * (chunk content_hash, context model, prompt version): identical content is
 * never re-described by the LLM, and a prompt/model change is a clean
 * namespace by construction. Written/read by the Python RAG service.
 */
export const contextCache = createTable(
	"context_cache",
	t => ({
		chunkHash: t.text("chunk_hash").notNull(),
		model: t.text("model").notNull(),
		promptVersion: t.text("prompt_version").notNull(),
		context: t.text("context").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [primaryKey({ columns: [t.chunkHash, t.model, t.promptVersion] })]
)

/**
 * Graph-extraction cache (CE-5, Flow I — same economics as `context_cache`).
 * Keyed on (chunk content_hash, model, prompt version); the value is the
 * extracted {entities, relations} JSON. Re-ingesting unchanged content never
 * re-extracts; a prompt/model change is a clean namespace. Written/read by
 * the Python RAG service. The Neo4j graph itself is DERIVED data —
 * rebuildable from Postgres + this cache via an ingestion re-run.
 */
export const graphExtractionCache = createTable(
	"graph_extraction_cache",
	t => ({
		chunkHash: t.text("chunk_hash").notNull(),
		model: t.text("model").notNull(),
		promptVersion: t.text("prompt_version").notNull(),
		extraction: t.jsonb("extraction").$type<unknown>().notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [primaryKey({ columns: [t.chunkHash, t.model, t.promptVersion] })]
)

/**
 * Vision-worthy PDF page images (CE-7 multimodal). Rendered at upload time
 * for pages whose meaning lives in charts/figures (low text density +
 * embedded graphics); the vision answer path (CE-8) reads them back. Stored
 * as bytea so they survive container restarts with zero volume plumbing;
 * cascade with the document. Keyed on (document_id, page); content_hash is
 * the image bytes' sha256 (caption-cache key + idempotent re-render check).
 */
export const pageImages = createTable(
	"page_images",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		documentId: t
			.uuid("document_id")
			.notNull()
			.references(() => documents.id, { onDelete: "cascade" }),
		page: t.integer("page").notNull(),
		contentHash: t.text("content_hash").notNull(),
		mimeType: t.text("mime_type").notNull().default("image/png"),
		image: bytea("image").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [unique("page_images_document_page_uq").on(t.documentId, t.page)]
)

/**
 * Vision-caption cache (CE-7 — same economics as `context_cache`). Keyed on
 * (image content_hash, model, prompt version): an unchanged page image is
 * never re-captioned.
 */
export const captionCache = createTable(
	"caption_cache",
	t => ({
		imageHash: t.text("image_hash").notNull(),
		model: t.text("model").notNull(),
		promptVersion: t.text("prompt_version").notNull(),
		caption: t.text("caption").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [primaryKey({ columns: [t.imageHash, t.model, t.promptVersion] })]
)

// ============================================================================
// GOLDEN EVALUATION SET (evaluation — EV-1)
// ============================================================================

/**
 * One golden evaluation item (DOMAIN-MODEL `golden_items`, §5.7): a curated
 * question, the chunk(s) that SHOULD be retrieved, and the ideal answer.
 * Everything downstream (EV-2/3 metrics, EV-4 gate, IN-8 verification) reads
 * this. OWNED by the evaluation epic.
 *
 * Expected chunks bind by chunk CONTENT HASH (chunks.content_hash), which is
 * stable across re-indexing of unchanged content. A re-chunking that orphans
 * a hash makes the item STALE (validated on read, never silently pass/fail).
 * Retirement is a status flip, not a delete — the row remains for audit.
 */
export const goldenItems = createTable(
	"golden_items",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		question: t.text("question").notNull(),
		idealAnswer: t.text("ideal_answer").notNull(),
		// chunks.content_hash values expected in retrieval results.
		expectedChunkHashes: t.jsonb("expected_chunk_hashes").$type<string[]>().notNull(),
		answerQuality: t.jsonb("answer_quality").$type<GoldenAnswerQuality>(),
		approvalReference: t.text("approval_reference"),
		externalApprover: t.text("external_approver"),
		approvedAt: t.timestamp("approved_at", { withTimezone: true }),
		tags: t.jsonb("tags").$type<string[]>().notNull().default([]),
		status: t
			.text("status", { enum: ["active", "retired"] })
			.notNull()
			.default("active"),
		createdBy: t
			.text("created_by")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [index("golden_items_status_idx").on(t.status)]
)

/**
 * One evaluation run (DOMAIN-MODEL `eval_runs`, EV-2). Written by the Python
 * RAG service (the runner executes against the REAL retrieval pipeline —
 * Flow B stages, not a reimplementation); read by the gateway for the runs
 * console, comparisons, the EV-4 gate, and RP-3 trending.
 *
 * `config` snapshots exactly what was evaluated (k, weights, toggles) and
 * `gitSha` pins the code version. `metrics` holds the aggregates; `perItem`
 * the per-golden-item scores (stale items are SKIPPED and counted, never
 * silently perfect).
 */
export const evalRuns = createTable(
	"eval_runs",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		kind: t.text("kind", { enum: ["retrieval", "generation"] }).notNull(),
		status: t.text("status", { enum: ["running", "completed", "failed"] }).notNull(),
		gitSha: t.text("git_sha").notNull(),
		config: t.jsonb("config").$type<Record<string, unknown>>().notNull(),
		metrics: t.jsonb("metrics").$type<Record<string, number>>(),
		perItem: t.jsonb("per_item").$type<unknown>(),
		error: t.text("error"),
		triggeredBy: t.text("triggered_by").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		finishedAt: t.timestamp("finished_at", { withTimezone: true }),
	}),
	t => [index("eval_runs_created_at_idx").on(t.createdAt)]
)

/**
 * Approved eval baselines (EV-4, Flow F). The CURRENT baseline is the newest
 * row; the gate compares candidate runs against it and the baseline ONLY
 * ever changes through an explicit, audited promotion by a holder of
 * `eval.gate.approve` — never implicitly.
 */
export const evalBaselines = createTable(
	"eval_baselines",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		runId: t
			.uuid("run_id")
			.notNull()
			.references(() => evalRuns.id, { onDelete: "restrict" }),
		promotedBy: t.text("promoted_by").notNull(),
		note: t.text("note"),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [index("eval_baselines_created_at_idx").on(t.createdAt)]
)

/**
 * Re-embed migration state machine (IN-8, Flow D). One non-terminal row at a
 * time; every transition is audited. Statuses: shadowing -> verifying ->
 * ready -> cutover | aborted | failed. The pinned-model invariant (index
 * model == query model) is preserved by the Redis active-column pointer.
 */
export const reembedMigrations = createTable(
	"reembed_migrations",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		targetModel: t.text("target_model").notNull(),
		status: t
			.text("status", {
				enum: ["shadowing", "verifying", "ready", "cutover", "aborted", "failed"],
			})
			.notNull()
			.default("shadowing"),
		/** EV-2 verification metrics on the shadow index. */
		metrics: t.jsonb("metrics").$type<Record<string, number>>(),
		// CE-2 (Flow G): the migration's index-config identity is (model,
		// enrichment on/off, prompt version) — captured at start so a
		// same-model enrichment rollout is a first-class migration.
		contextEnrichment: t.boolean("context_enrichment").notNull().default(false),
		contextPromptVersion: t.text("context_prompt_version"),
		error: t.text("error"),
		triggeredBy: t.text("triggered_by").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [index("reembed_migrations_created_at_idx").on(t.createdAt)]
)

// ============================================================================
// RELATIONS
// ============================================================================

/**
 * RP-6: scheduled report generation. Schedules are managed through the
 * backend console (reports.schedules.manage, audited); the arq worker polls
 * for due schedules every minute and generates the files.
 */
export const reportSchedules = createTable(
	"report_schedules",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		reportKey: t.text("report_key").notNull(),
		/** Standard 5-field cron expression. */
		cron: t.text("cron").notNull(),
		filters: t.jsonb("filters").$type<Record<string, string>>().notNull().default({}),
		/** Any of json | csv | xlsx | pdf. */
		formats: t.jsonb("formats").$type<string[]>().notNull(),
		/** Email recipients (delivery when SMTP is configured); files are
		 * always stored in report_files regardless. */
		recipients: t.jsonb("recipients").$type<string[]>().notNull().default([]),
		enabled: t.boolean("enabled").notNull().default(true),
		createdBy: t.text("created_by").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
		lastRunAt: t.timestamp("last_run_at", { withTimezone: true }),
	}),
	t => [index("report_schedules_enabled_idx").on(t.enabled)]
)

/** RP-6: generated report artifacts (scheduled or retained on-demand). */
export const reportFiles = createTable(
	"report_files",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		scheduleId: t.uuid("schedule_id").references(() => reportSchedules.id, {
			onDelete: "set null",
		}),
		reportKey: t.text("report_key").notNull(),
		format: t.text("format").notNull(),
		filename: t.text("filename").notNull(),
		contentType: t.text("content_type").notNull(),
		/** base64 for binary formats (xlsx/pdf), utf-8 passthrough for json/csv. */
		contentBase64: t.text("content_base64").notNull(),
		generatedBy: t.text("generated_by").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [index("report_files_created_at_idx").on(t.createdAt)]
)

// ============================================================================
// KNOWLEDGE BASE (knowledge epic — KB-1, DOMAIN-MODEL §4 + §5.2)
// ============================================================================

/** Version states (DOMAIN-MODEL §5.2). */
export type KnowledgeVersionState =
	| "draft"
	| "in_review"
	| "returned"
	| "approved"
	| "superseded"
	| "deactivated"

/**
 * One piece of PHLPost-approved content the assistant may answer from
 * (DOMAIN-MODEL `knowledge_articles`). `currentVersionId` points at the serving
 * `approved` version; `status` is `active` until the article is retired.
 * Written only by the knowledge module (KnowledgeService).
 */
export const knowledgeArticles = createTable(
	"knowledge_articles",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		title: t.text("title").notNull(),
		// Inquiry Category code (`tracking`, `rates`, `postal-id`, ...).
		category: t.text("category").notNull(),
		languages: t.jsonb("languages").$type<string[]>().notNull().default([]),
		currentVersionId: t
			.uuid("current_version_id")
			.references((): AnyPgColumn => knowledgeArticleVersions.id, { onDelete: "set null" }),
		status: t.text("status").notNull().default("active").$type<"active" | "deactivated">(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [index("knowledge_articles_status_idx").on(t.status)]
)

/**
 * One version of a Knowledge Article (DOMAIN-MODEL `knowledge_article_versions`,
 * state machine §5.2, Flow E). Only an `approved` version has a `documentId`
 * and is retrievable: the RAG service's retrieval filter joins this table, so a
 * status flip here is what puts content in or out of answers. `indexingJobId`
 * and `indexingRequestedBy` track the ingestion job started on approval;
 * `indexError` keeps the reason when it fails (the version stays `in_review`).
 */
export const knowledgeArticleVersions = createTable(
	"knowledge_article_versions",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		articleId: t
			.uuid("article_id")
			.notNull()
			.references(() => knowledgeArticles.id, { onDelete: "cascade" }),
		version: t.integer("version").notNull(),
		body: t.text("body").notNull(),
		language: t.text("language").notNull(),
		status: t.text("status").notNull().default("draft").$type<KnowledgeVersionState>(),
		submittedBy: t.text("submitted_by").references(() => users.id, { onDelete: "set null" }),
		approvedBy: t.text("approved_by").references(() => users.id, { onDelete: "set null" }),
		approvedAt: t.timestamp("approved_at", { withTimezone: true }),
		documentId: t.uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
		reviewNote: t.text("review_note"),
		indexingJobId: t
			.uuid("indexing_job_id")
			.references(() => ingestionJobs.id, { onDelete: "set null" }),
		indexingRequestedBy: t
			.text("indexing_requested_by")
			.references(() => users.id, { onDelete: "set null" }),
		indexError: t.text("index_error"),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		unique("knowledge_article_versions_article_version_unique").on(t.articleId, t.version),
		index("knowledge_article_versions_status_idx").on(t.status),
		index("knowledge_article_versions_document_idx").on(t.documentId),
	]
)

export type TrackingLookupOutcome = "found" | "not_found" | "unavailable"

/** One tracking connector call (TRK-1). The raw tracking number is never stored. */
export const trackingLookups = createTable(
	"tracking_lookups",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		messageId: t
			.uuid("message_id")
			.notNull()
			.references(() => messages.id, { onDelete: "cascade" }),
		connectorCode: t.text("connector_code").notNull(),
		trackingNumberHash: t.text("tracking_number_hash").notNull(),
		outcome: t.text("outcome").notNull().$type<TrackingLookupOutcome>(),
		statusCode: t.text("status_code"),
		latencyMs: t.integer("latency_ms").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("tracking_lookups_message_idx").on(t.messageId),
		index("tracking_lookups_number_hash_idx").on(t.trackingNumberHash),
	]
)

/** PHLPost-approved wording for one official status code in one language (TRK-2). */
export const statusExplanations = createTable(
	"status_explanations",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		statusCode: t.text("status_code").notNull(),
		language: t.text("language").notNull(),
		explanation: t.text("explanation").notNull(),
		nextSteps: t.text("next_steps"),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [unique("status_explanations_code_language_uq").on(t.statusCode, t.language)]
)

export type IntegrationDirection = "outbound" | "internal"
export type IntegrationOutcome =
	| "success"
	| "not_found"
	| "error"
	| "timeout"
	| "breaker_opened"
	| "breaker_recovered"

/** One call to, or breaker change of, an outside connector (TRK-3). Insert-only; no payload bodies. */
export const integrationLog = createTable(
	"integration_log",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		connectorCode: t.text("connector_code").notNull(),
		direction: t.text("direction").notNull().$type<IntegrationDirection>(),
		endpoint: t.text("endpoint").notNull(),
		outcome: t.text("outcome").notNull().$type<IntegrationOutcome>(),
		latencyMs: t.integer("latency_ms").notNull(),
		error: t.text("error"),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [index("integration_log_connector_created_idx").on(t.connectorCode, t.createdAt)]
)

export type RateBatchStatus = "pending" | "approved" | "rejected"

/** One CSV import of postal rates; its rows go live only when a second user approves it (KB-2). */
export const rateBatches = createTable(
	"rate_batches",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		fileName: t.text("file_name").notNull(),
		rowCount: t.integer("row_count").notNull(),
		status: t.text("status").notNull().default("pending").$type<RateBatchStatus>(),
		submittedBy: t.text("submitted_by").references(() => users.id, { onDelete: "set null" }),
		reviewedBy: t.text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
		reviewedAt: t.timestamp("reviewed_at", { withTimezone: true }),
		reviewNote: t.text("review_note"),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [index("rate_batches_status_idx").on(t.status)]
)

/** One structured postal rate. The only source of quoted prices (PRD D4). */
export const rateEntries = createTable(
	"rate_entries",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		batchId: t
			.uuid("batch_id")
			.notNull()
			.references(() => rateBatches.id, { onDelete: "cascade" }),
		serviceCode: t.text("service_code").notNull(),
		serviceName: t.text("service_name").notNull(),
		zone: t.text("zone").notNull(),
		weightMinG: t.integer("weight_min_g").notNull(),
		weightMaxG: t.integer("weight_max_g").notNull(),
		priceCentavos: t.integer("price_centavos").notNull(),
		effectiveFrom: t.date("effective_from", { mode: "string" }).notNull(),
		effectiveTo: t.date("effective_to", { mode: "string" }),
		status: t.text("status").notNull().default("pending").$type<RateBatchStatus>(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("rate_entries_lookup_idx").on(t.serviceCode, t.zone, t.status),
		index("rate_entries_batch_idx").on(t.batchId),
	]
)

export const relations = defineRelations(
	{
		users,
		sessions,
		accounts,
		idempotencyKeys,
		roles,
		permissions,
		userRoles,
		rolePermissions,
	},
	r => ({
		users: {
			sessions: r.many.sessions(),
			accounts: r.many.accounts(),
			userRoles: r.many.userRoles(),
		},
		sessions: {
			user: r.one.users({
				from: r.sessions.userId,
				to: r.users.id,
			}),
		},
		accounts: {
			user: r.one.users({
				from: r.accounts.userId,
				to: r.users.id,
			}),
		},
		roles: {
			userRoles: r.many.userRoles(),
			rolePermissions: r.many.rolePermissions(),
		},
		permissions: {
			rolePermissions: r.many.rolePermissions(),
		},
		userRoles: {
			user: r.one.users({
				from: r.userRoles.userId,
				to: r.users.id,
			}),
			role: r.one.roles({
				from: r.userRoles.roleId,
				to: r.roles.id,
			}),
		},
		rolePermissions: {
			role: r.one.roles({
				from: r.rolePermissions.roleId,
				to: r.roles.id,
			}),
			permission: r.one.permissions({
				from: r.rolePermissions.permissionId,
				to: r.permissions.id,
			}),
		},
	})
)

export const inquiryCategories = createTable("inquiry_categories", t => ({
	code: t.text("code").primaryKey(),
	name: t.text("name").notNull(),
	isEligible: t.boolean("is_eligible").notNull().default(false),
	isActive: t.boolean("is_active").notNull().default(true),
	createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}))

/** Admin-managed assistant controls (CNV-3). Values are JSON to keep settings extensible. */
export const assistantSettings = createTable("assistant_settings", t => ({
	key: t.text("key").primaryKey(),
	value: t.jsonb("value").notNull().$type<unknown>(),
	updatedBy: t.text("updated_by").notNull(),
}))

export type ScamPatternEvidence = { domains: string[]; sender: string | null }

type ScamPatternSignature = ScamPatternEvidence & {
	keyPhrases: string[]
	embeddingModel: string
	embedding: number[]
	semantic: boolean
}

export const scamSubmissionImages = createTable.withRLS("scam_submission_images", t => ({
	id: t.uuid("id").primaryKey().defaultRandom(),
	image: bytea("image").notNull(),
	createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}))

export const scamSubmissions = createTable(
	"scam_submissions",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		conversationId: t
			.uuid("conversation_id")
			.notNull()
			.references(() => conversations.id, { onDelete: "cascade" }),
		kind: t.text("kind", { enum: ["text", "link", "email", "image"] }).notNull(),
		contentMasked: t.text("content_masked").notNull(),
		extractedUrls: t.jsonb("extracted_urls").$type<string[]>().notNull(),
		imageRef: t
			.uuid("image_ref")
			.unique()
			.references(() => scamSubmissionImages.id),
		patternEvidence: t.jsonb("pattern_evidence").$type<ScamPatternEvidence>(),
		// ADM-5: set when the retention job removes this submission's text and URLs.
		anonymizedAt: t.timestamp("anonymized_at", { withTimezone: true }),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("scam_submissions_conversation_idx").on(t.conversationId),
		check("scam_submissions_kind_check", sql`${t.kind} in ('text', 'link', 'email', 'image')`),
		check("scam_submissions_urls_check", sql`jsonb_typeof(${t.extractedUrls}) = 'array'`),
		check(
			"scam_submissions_image_kind_check",
			sql`${t.imageRef} is null or ${t.kind} = 'image'`
		),
	]
)

export const scamAssessments = createTable(
	"scam_assessments",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		submissionId: t
			.uuid("submission_id")
			.notNull()
			.unique()
			.references(() => scamSubmissions.id, { onDelete: "cascade" }),
		riskLevel: t.text("risk_level", { enum: ["low", "medium", "high", "uncertain"] }).notNull(),
		indicators: t.jsonb("indicators").$type<string[]>().notNull(),
		matchedPatternId: t.uuid("matched_pattern_id").references(() => scamPatterns.id),
		confidence: t.real("confidence").notNull(),
		guidanceKey: t.text("guidance_key").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("scam_assessments_matched_pattern_idx").on(t.matchedPatternId),
		check(
			"scam_assessments_risk_check",
			sql`${t.riskLevel} in ('low', 'medium', 'high', 'uncertain')`
		),
		check("scam_assessments_indicators_check", sql`jsonb_typeof(${t.indicators}) = 'array'`),
		check("scam_assessments_confidence_check", sql`${t.confidence} between 0 and 1`),
	]
)

export const scamReports = createTable(
	"scam_reports",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		submissionId: t
			.uuid("submission_id")
			.notNull()
			.unique()
			.references(() => scamSubmissions.id, { onDelete: "cascade" }),
		status: t
			.text("status", {
				enum: [
					"reported",
					"under_review",
					"confirmed_scam",
					"legitimate",
					"inconclusive",
					"closed",
				],
			})
			.notNull()
			.default("reported"),
		reviewerId: t.text("reviewer_id").references(() => users.id, { onDelete: "set null" }),
		finding: t.text("finding", { enum: ["confirmed_scam", "legitimate", "inconclusive"] }),
		notes: t.text("notes"),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("scam_reports_queue_idx").on(t.createdAt, t.id),
		check(
			"scam_reports_state_check",
			sql`(
				(${t.status} in ('reported', 'under_review') and ${t.finding} is null and ${t.notes} is null)
				or
				(${t.finding} is not null and ${t.finding} in ('confirmed_scam', 'legitimate', 'inconclusive')
					and (${t.status} = ${t.finding} or ${t.status} = 'closed')
					and ${t.notes} is not null and length(trim(${t.notes})) > 0)
			)`
		),
	]
)

export const scamPatterns = createTable.withRLS("scam_patterns", t => ({
	id: t.uuid("id").primaryKey().defaultRandom(),
	title: t.text("title").notNull(),
	signature: t.jsonb("signature").$type<ScamPatternSignature>().notNull(),
	firstSeen: t.timestamp("first_seen", { withTimezone: true }).notNull(),
	isActive: t.boolean("is_active").notNull().default(true),
	sourceReportId: t
		.uuid("source_report_id")
		.unique()
		.references(() => scamReports.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}))

/** Domain-model knowledge gaps: grouped, masked inquiries awaiting article work. */
export const knowledgeGaps = createTable(
	"knowledge_gaps",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		label: t.text("label").notNull(),
		category: t.text("category").notNull(),
		language: t.text("language").notNull(),
		questionCount: t.integer("question_count").notNull().default(0),
		examplesMasked: t.jsonb("examples_masked").$type<string[]>().notNull().default([]),
		status: t
			.text("status", { enum: ["open", "in_progress", "resolved"] })
			.notNull()
			.default("open"),
		draftArticleId: t.uuid("draft_article_id").references(() => knowledgeArticles.id, {
			onDelete: "set null",
		}),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("knowledge_gaps_status_question_count_idx").on(t.status, t.questionCount),
		index("knowledge_gaps_category_language_idx").on(t.category, t.language),
		check(
			"knowledge_gaps_status_check",
			sql`${t.status} in ('open', 'in_progress', 'resolved')`
		),
		check("knowledge_gaps_question_count_check", sql`${t.questionCount} >= 0`),
		check(
			"knowledge_gaps_examples_masked_array_check",
			sql`jsonb_typeof(${t.examplesMasked}) = 'array'`
		),
	]
)

export const riskIndicators = createTable("risk_indicators", t => ({
	id: t.uuid("id").primaryKey().defaultRandom(),
	code: t.text("code").notNull().unique(),
	name: t.text("name").notNull(),
	weight: t.integer("weight").notNull(),
	isActive: t.boolean("is_active").notNull().default(true),
	createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}))

export const officialContacts = createTable(
	"official_contacts",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		kind: t.text("kind", { enum: ["domain", "sender", "payment-channel"] }).notNull(),
		value: t.text("value").notNull(),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		unique("official_contacts_kind_value_uq").on(t.kind, t.value),
		check(
			"official_contacts_kind_check",
			sql`${t.kind} in ('domain', 'sender', 'payment-channel')`
		),
	]
)

// ============================================================================
// PRIVACY EXPORTS (ADM-6 — DOMAIN-MODEL `export_bundles`)
// ============================================================================

/**
 * Export Bundle states (ADM-6). `expired` keeps the request row after the file is
 * removed; the request stays in the audit trail.
 */
export const EXPORT_BUNDLE_STATUSES = ["queued", "building", "ready", "failed", "expired"] as const
export type ExportBundleStatus = (typeof EXPORT_BUNDLE_STATUSES)[number]

/** The data sets one bundle was built from (stored as JSON). */
export interface ExportBundleScope {
	datasets: string[]
}

/**
 * One requested export of PHLPost-owned data (ADM-6). The archive itself lives in
 * object storage under `file_ref`; this row holds only the request and its outcome.
 */
export const exportBundles = createTable(
	"export_bundles",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		scope: t.jsonb("scope").notNull().$type<ExportBundleScope>(),
		status: t.text("status").notNull().default("queued").$type<ExportBundleStatus>(),
		// Storage key of the archive. Cleared when the file is removed on expiry.
		fileRef: t.text("file_ref"),
		// SHA-256 (hex) of the archive bytes. Kept after expiry.
		checksum: t.text("checksum"),
		byteSize: t.bigint("byte_size", { mode: "number" }),
		requestedBy: t.text("requested_by").references(() => users.id, { onDelete: "set null" }),
		// Failure code only. Never a stack trace or data.
		error: t.text("error"),
		completedAt: t.timestamp("completed_at", { withTimezone: true }),
		expiresAt: t.timestamp("expires_at", { withTimezone: true }),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("export_bundles_status_idx").on(t.status),
		index("export_bundles_created_at_idx").on(t.createdAt),
		check(
			"export_bundles_status_check",
			sql`${t.status} in ('queued', 'building', 'ready', 'failed', 'expired')`
		),
	]
)

/**
 * A data subject's access or deletion request (ADM-7, TS §4.4 and §4.21; DOMAIN-MODEL
 * `privacy_requests`). The request holds the Customer Session's token hash, the only
 * link to its data, and no name, email, or reference text. `result` holds counts only.
 */
export const privacyRequests = createTable(
	"privacy_requests",
	t => ({
		id: t.uuid("id").primaryKey().defaultRandom(),
		kind: t.text("kind").notNull().$type<PrivacyRequestKind>(),
		sessionTokenHash: t.text("session_token_hash").notNull(),
		status: t.text("status").notNull().default("received").$type<PrivacyRequestStatus>(),
		handledBy: t.text("handled_by").references(() => users.id, { onDelete: "set null" }),
		fulfilledAt: t.timestamp("fulfilled_at", { withTimezone: true }),
		// Counts only (anonymized, held, open). Never personal data.
		result: t.jsonb("result").$type<PrivacyRequestResult>(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [
		index("privacy_requests_status_idx").on(t.status),
		index("privacy_requests_created_at_idx").on(t.createdAt),
		check("privacy_requests_kind_check", sql`${t.kind} in ('access', 'delete')`),
		check(
			"privacy_requests_status_check",
			sql`${t.status} in ('received', 'fulfilled', 'rejected')`
		),
	]
)

export const schema = Object.assign(
	{
		users,
		sessions,
		accounts,
		verifications,
		idempotencyKeys,
		roles,
		permissions,
		userRoles,
		rolePermissions,
		auditLog,
		apiKeys,
		documents,
		chunks,
		ingestionJobs,
		jobDocuments,
		conversations,
		messages,
		escalations,
		agentPresence,
		escalationTransfers,
		handoffConnectors,
		handoffDeliveries,
		interactionEvents,
		dashboardLayouts,
		managementSummaries,
		goldenItems,
		evalRuns,
		evalBaselines,
		embeddingCache,
		contextCache,
		graphExtractionCache,
		pageImages,
		captionCache,
		reembedMigrations,
		reportSchedules,
		reportFiles,
		knowledgeArticles,
		knowledgeArticleVersions,
		trackingLookups,
		integrationLog,
		statusExplanations,
		inquiryCategories,
		scamSubmissions,
		scamSubmissionImages,
		scamAssessments,
		scamReports,
		scamPatterns,
		knowledgeGaps,
		riskIndicators,
		officialContacts,
		exportBundles,
		kpiDefinitions,
		assistantSettings,
		rateBatches,
		rateEntries,
	},
	relations
)
