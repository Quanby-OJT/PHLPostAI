import { sql } from "drizzle-orm"

import type { ExportDataset } from "@repo/contracts"

import { db } from "@/common/database/database.client"

import { PROMPT_CATALOG } from "./prompt-catalog.generated"

/** Rows read per round trip. Each batch is written out before the next is read. */
export const EXPORT_BATCH_SIZE = 500

export interface ColumnInfo {
	name: string
	/** PostgreSQL type name from information_schema, for example `uuid` or `timestamp with time zone`. */
	dataType: string
	nullable: boolean
}

/** A table written as JSON Lines, one object per row, keys are the column names. */
export interface JsonlSource {
	/** Path inside the bundle. */
	path: string
	/** Public-schema table, named as DOMAIN-MODEL.md names it. */
	table: string
	/** Primary key used for paging. Defaults to `id`. */
	idColumn?: string
	/** Columns left out of the row. */
	omit?: readonly string[]
	/** A column that points at a companion file, added in place of the omitted content. */
	fileColumn?: { name: string; pathFor: (row: Record<string, unknown>) => string }
}

/** Pagination and JSON Lines, per data set. Settings and knowledge have their own writers. */
export const JSONL_SOURCES: Record<ExportDataset, readonly JsonlSource[]> = {
	knowledge: [
		{ path: "knowledge/articles.jsonl", table: "knowledge_articles" },
		{ path: "knowledge/knowledge-gaps.jsonl", table: "knowledge_gaps" },
		{
			path: "knowledge/article-versions.jsonl",
			table: "knowledge_article_versions",
			omit: ["body"],
			fileColumn: {
				name: "body_file",
				pathFor: row => versionMarkdownPath(String(row.article_id), Number(row.version)),
			},
		},
	],
	rates: [
		{ path: "rates/rate-batches.jsonl", table: "rate_batches" },
		{ path: "rates/rate-entries.jsonl", table: "rate_entries" },
	],
	settings: [
		{ path: "settings/status-explanations.jsonl", table: "status_explanations" },
		{ path: "settings/inquiry-categories.jsonl", table: "inquiry_categories", idColumn: "code" },
		{ path: "settings/kpi-definitions.jsonl", table: "kpi_definitions" },
	],
	conversations: [
		{ path: "conversations/conversations.jsonl", table: "conversations" },
		{ path: "conversations/messages.jsonl", table: "messages" },
		{
			// Encrypted contact details are not exported: the key is not part of the bundle.
			path: "conversations/escalations.jsonl",
			table: "escalations",
			omit: ["contact"],
		},
		{ path: "conversations/escalation-transfers.jsonl", table: "escalation_transfers" },
		{ path: "conversations/tracking-lookups.jsonl", table: "tracking_lookups" },
		// CHN-3: one row per conversation, keyed by conversation_id; the comment is stored masked.
		{ path: "conversations/feedback.jsonl", table: "feedback", idColumn: "conversation_id" },
	],
	events: [{ path: "events/interaction-events.jsonl", table: "interaction_events" }],
	scam: [
		{ path: "scam/scam-submissions.jsonl", table: "scam_submissions" },
		{ path: "scam/scam-assessments.jsonl", table: "scam_assessments" },
		{ path: "scam/scam-reports.jsonl", table: "scam_reports" },
		{ path: "scam/risk-indicators.jsonl", table: "risk_indicators" },
		{ path: "scam/scam-patterns.jsonl", table: "scam_patterns" },
		{ path: "scam/official-contacts.jsonl", table: "official_contacts" },
	],
	audit: [{ path: "audit/audit-log.jsonl", table: "audit_log" }],
}

/** Stored as one JSON document (an array of rows). */
export const SETTINGS_PATH = "settings/assistant-settings.json"
export const PROMPTS_PATH = "settings/prompts.json"

/** Raised when the database role cannot read a table the bundle needs. Never produces a partial bundle. */
export class ExportReadError extends Error {
	readonly code = "TABLE_NOT_READABLE"
	constructor(readonly table: string) {
		super(`Export cannot read ${table}: the database role is blocked by row-level security`)
		this.name = "ExportReadError"
	}
}

/**
 * Row-level security filters rows for a role that is not the owner (or that is forced
 * onto the policies), and then returns no error, just fewer rows. A table with RLS and
 * no policy would export as empty. The owner and BYPASSRLS roles are not filtered.
 */
export function rowSecurityBlocksRead(input: {
	rowSecurity: boolean
	forceRowSecurity: boolean
	isOwner: boolean
	bypassRls: boolean
}): boolean {
	if (!input.rowSecurity || input.bypassRls) return false
	return !input.isOwner || input.forceRowSecurity
}

/** Fails if the current role would read fewer rows than the table holds. */
export async function ensureTableReadable(table: string): Promise<void> {
	const result = await db.execute(sql`
		select c.relrowsecurity as row_security,
			c.relforcerowsecurity as force_row_security,
			pg_get_userbyid(c.relowner) = current_user as is_owner,
			coalesce((select rolbypassrls from pg_roles where rolname = current_user), false) as bypass_rls
		from pg_class c
		join pg_namespace n on n.oid = c.relnamespace
		where n.nspname = 'public' and c.relname = ${table}
	`)
	const row = result.rows[0] as
		| { row_security: boolean; force_row_security: boolean; is_owner: boolean; bypass_rls: boolean }
		| undefined
	if (row === undefined) throw new ExportReadError(table)
	if (
		rowSecurityBlocksRead({
			rowSecurity: row.row_security,
			forceRowSecurity: row.force_row_security,
			isOwner: row.is_owner,
			bypassRls: row.bypass_rls,
		})
	) {
		throw new ExportReadError(table)
	}
}

/** Tables a set of data sets reads from. Used to refuse a request before it is queued. */
export function tablesForDatasets(datasets: readonly ExportDataset[]): string[] {
	const tables = new Set<string>()
	for (const dataset of datasets) {
		for (const source of JSONL_SOURCES[dataset]) tables.add(source.table)
		if (dataset === "knowledge") {
			tables.add("knowledge_articles")
			tables.add("knowledge_article_versions")
		}
		if (dataset === "settings") tables.add("assistant_settings")
	}
	return [...tables]
}

export function versionMarkdownPath(articleId: string, version: number): string {
	return `knowledge/versions/${articleId}/v${version}.md`
}

export async function tableColumns(table: string): Promise<ColumnInfo[]> {
	const result = await db.execute(sql`
		select column_name, data_type, is_nullable
		from information_schema.columns
		where table_schema = 'public' and table_name = ${table}
		order by ordinal_position
	`)
	return (result.rows as { column_name: string; data_type: string; is_nullable: string }[]).map(
		row => ({
			name: row.column_name,
			dataType: row.data_type,
			nullable: row.is_nullable === "YES",
		})
	)
}

async function fetchPage(
	table: string,
	idColumn: string,
	cursor: string | number | null
): Promise<Record<string, unknown>[]> {
	const id = sql.identifier(idColumn)
	const source = sql.identifier(table)
	const result =
		cursor === null
			? await db.execute(sql`select * from ${source} order by ${id} asc limit ${EXPORT_BATCH_SIZE}`)
			: await db.execute(
					sql`select * from ${source} where ${id} > ${cursor} order by ${id} asc limit ${EXPORT_BATCH_SIZE}`
				)
	return result.rows as Record<string, unknown>[]
}

const INTEGER_TYPES = new Set(["integer", "bigint", "smallint"])

/**
 * PostgreSQL writes timestamps as `2026-12-02 06:54:59.33549+00` (the driver may return
 * that text, or a Date). Both become ISO 8601 UTC, the form the schema declares.
 * Anything that does not parse is kept as it was stored rather than guessed at.
 */
export function normalizeTimestamp(value: Date | string): string {
	if (value instanceof Date) return value.toISOString()
	const iso = new Date(value.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"))
	return Number.isNaN(iso.getTime()) ? value : iso.toISOString()
}

/** Turns a driver value into the JSON value the schema describes. */
export function toJsonValue(value: unknown, column: ColumnInfo): unknown {
	if (value === null || value === undefined) return null
	if (value instanceof Date) {
		if (column.dataType === "date") {
			// node-postgres parses `date` at local midnight; format the local calendar day.
			const pad = (n: number) => String(n).padStart(2, "0")
			return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
		}
		return normalizeTimestamp(value)
	}
	if (Buffer.isBuffer(value)) return value.toString("base64")
	if (typeof value === "string" && column.dataType.startsWith("timestamp")) {
		return normalizeTimestamp(value)
	}
	if (typeof value === "string" && INTEGER_TYPES.has(column.dataType)) {
		const parsed = Number(value)
		return Number.isSafeInteger(parsed) ? parsed : value
	}
	return value
}

/**
 * Reads every row of a table in primary-key order, one batch at a time. Each row is
 * shaped to its JSON Lines form: omitted columns dropped, the file column added.
 */
export async function* tableRows(
	source: JsonlSource,
	columns: readonly ColumnInfo[]
): AsyncGenerator<Record<string, unknown>> {
	const omit = new Set(source.omit ?? [])
	const idColumn = source.idColumn ?? "id"
	let cursor: string | number | null = null
	for (;;) {
		const page = await fetchPage(source.table, idColumn, cursor)
		for (const row of page) {
			const shaped: Record<string, unknown> = {}
			for (const column of columns) {
				if (omit.has(column.name)) continue
				shaped[column.name] = toJsonValue(row[column.name], column)
			}
			if (source.fileColumn) {
				shaped[source.fileColumn.name] = source.fileColumn.pathFor(row)
			}
			yield shaped
		}
		if (page.length < EXPORT_BATCH_SIZE) return
		const last = page[page.length - 1]?.[idColumn]
		cursor = typeof last === "number" || typeof last === "string" ? last : null
		if (cursor === null) throw new Error(`Table ${source.table} has no usable ${idColumn}`)
	}
}

/** The assistant settings rows, unchanged apart from column names and JSON values. */
export async function assistantSettingsRows(): Promise<{
	columns: ColumnInfo[]
	rows: Record<string, unknown>[]
}> {
	const columns = await tableColumns("assistant_settings")
	const result = await db.execute(
		sql`select * from ${sql.identifier("assistant_settings")} order by ${sql.identifier("key")} asc`
	)
	const rows = (result.rows as Record<string, unknown>[]).map(row => {
		const shaped: Record<string, unknown> = {}
		for (const column of columns) {
			shaped[column.name] = toJsonValue(row[column.name], column)
		}
		return shaped
	})
	return { columns, rows }
}

/** The knowledge version bodies with their article titles, one batch at a time. */
export async function* knowledgeVersionDocuments(): AsyncGenerator<{
	path: string
	content: string
}> {
	let cursor: string | null = null
	for (;;) {
		const result =
			cursor === null
				? await db.execute(sql`
					select v.id, v.article_id, v.version, v.language, v.status, v.approved_at, v.body, a.title
					from knowledge_article_versions v
					join knowledge_articles a on a.id = v.article_id
					order by v.id asc
					limit ${EXPORT_BATCH_SIZE}`)
				: await db.execute(sql`
					select v.id, v.article_id, v.version, v.language, v.status, v.approved_at, v.body, a.title
					from knowledge_article_versions v
					join knowledge_articles a on a.id = v.article_id
					where v.id > ${cursor}
					order by v.id asc
					limit ${EXPORT_BATCH_SIZE}`)
		const page = result.rows as Record<string, unknown>[]
		for (const row of page) {
			const articleId = String(row.article_id)
			const version = Number(row.version)
			yield {
				path: versionMarkdownPath(articleId, version),
				content: versionMarkdown({
					title: String(row.title),
					articleId,
					version,
					language: String(row.language),
					status: String(row.status),
					approvedAt:
						row.approved_at === null || row.approved_at === undefined
							? null
							: normalizeTimestamp(row.approved_at as Date | string),
					body: String(row.body),
				}),
			}
		}
		if (page.length < EXPORT_BATCH_SIZE) return
		cursor = String(page[page.length - 1]?.id)
	}
}

/** A Markdown file with a front-matter header (JSON-quoted values, valid YAML). */
export function versionMarkdown(input: {
	title: string
	articleId: string
	version: number
	language: string
	status: string
	approvedAt: string | null
	body: string
}): string {
	const header = [
		"---",
		`title: ${JSON.stringify(input.title)}`,
		`article_id: ${JSON.stringify(input.articleId)}`,
		`version: ${input.version}`,
		`language: ${JSON.stringify(input.language)}`,
		`status: ${JSON.stringify(input.status)}`,
		`approved_at: ${input.approvedAt === null ? "null" : JSON.stringify(input.approvedAt)}`,
		"---",
		"",
	]
	return `${header.join("\n")}${input.body}${input.body.endsWith("\n") ? "" : "\n"}`
}

/** The prompt catalog as JSON. Prompt text lives in code, so it is generated, not read from the database. */
export function promptsDocument(): string {
	return `${JSON.stringify(PROMPT_CATALOG, null, 2)}\n`
}

const JSON_SCHEMA_DRAFT = "https://json-schema.org/draft/2020-12/schema"

function schemaForColumn(column: ColumnInfo): Record<string, unknown> {
	const nullable = (type: string) => (column.nullable ? [type, "null"] : type)
	switch (column.dataType) {
		case "uuid":
			return { type: nullable("string"), format: "uuid" }
		case "text":
		case "character varying":
			return { type: nullable("string") }
		case "boolean":
			return { type: nullable("boolean") }
		case "integer":
		case "bigint":
		case "smallint":
			return { type: nullable("integer") }
		case "real":
		case "double precision":
		case "numeric":
			return { type: nullable("number") }
		case "timestamp with time zone":
			return { type: nullable("string"), format: "date-time" }
		case "date":
			return { type: nullable("string"), format: "date" }
		case "jsonb":
		case "json":
			// Any JSON value. Nullable JSON columns accept null too.
			return {}
		default:
			return { type: nullable("string") }
	}
}

/** JSON Schema for one row of a JSON Lines file. Built from the live column list. */
export function rowSchema(input: {
	table: string
	path: string
	columns: readonly ColumnInfo[]
	omit?: readonly string[]
	fileColumn?: { name: string }
}): Record<string, unknown> {
	const omit = new Set(input.omit ?? [])
	const properties: Record<string, unknown> = {}
	const required: string[] = []
	for (const column of input.columns) {
		if (omit.has(column.name)) continue
		properties[column.name] = schemaForColumn(column)
		if (!column.nullable) required.push(column.name)
	}
	if (input.fileColumn) {
		properties[input.fileColumn.name] = { type: "string" }
		required.push(input.fileColumn.name)
	}
	return {
		"$schema": JSON_SCHEMA_DRAFT,
		"title": input.table,
		"description": `One row of ${input.path}. Keys are the DOMAIN-MODEL.md column names.`,
		"type": "object",
		properties,
		required,
		"additionalProperties": false,
		"x-format": "jsonl",
		"x-file": input.path,
	}
}

/** JSON Schema for the settings document (an array of rows). */
export function settingsSchema(columns: readonly ColumnInfo[]): Record<string, unknown> {
	return {
		"$schema": JSON_SCHEMA_DRAFT,
		"title": "assistant_settings",
		"description": `Rows of ${SETTINGS_PATH}. Keys are the DOMAIN-MODEL.md column names.`,
		"type": "array",
		"items": rowSchema({ table: "assistant_settings", path: SETTINGS_PATH, columns }),
		"x-format": "json",
		"x-file": SETTINGS_PATH,
	}
}

/**
 * JSON Schema for the prompt catalog document. It holds every system prompt the RAG service
 * sends to a model (found by scanning apps/rag/app for system messages), plus the named prompt
 * constants and prompt versions. Text in braces is a placeholder for runtime data, and
 * `dynamic` is true when an entry has any.
 */
export function promptsSchema(): Record<string, unknown> {
	return {
		"$schema": JSON_SCHEMA_DRAFT,
		"title": "prompt-catalog",
		"description": `Every system prompt sent to a model by the RAG service, plus named prompt constants and versions, read from apps/rag/app (${PROMPTS_PATH}). Text in {braces} is filled in at runtime.`,
		"type": "array",
		"items": {
			type: "object",
			properties: {
				module: { type: "string" },
				name: {
					type: "string",
					description: "Constant name, or the function that sends the prompt.",
				},
				kind: { type: "string", enum: ["system_prompt", "prompt", "version"] },
				value: { type: "string" },
				dynamic: { type: "boolean" },
			},
			required: ["module", "name", "kind", "value", "dynamic"],
			additionalProperties: false,
		},
		"x-format": "json",
		"x-file": PROMPTS_PATH,
	}
}
