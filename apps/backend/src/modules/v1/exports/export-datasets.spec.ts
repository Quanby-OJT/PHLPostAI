import {
	EXPORT_BATCH_SIZE,
	ExportReadError,
	JSONL_SOURCES,
	rowSchema,
	rowSecurityBlocksRead,
	tablesForDatasets,
	toJsonValue,
	versionMarkdown,
	versionMarkdownPath,
	type ColumnInfo,
} from "./export-datasets"
import { PROMPT_CATALOG } from "./prompt-catalog.generated"

jest.mock("@/common/database/database.client", () => ({ db: { execute: jest.fn() } }))

const column = (name: string, dataType: string, nullable = false): ColumnInfo => ({
	name,
	dataType,
	nullable,
})

describe("toJsonValue", () => {
	it("writes timestamps as ISO strings and dates as calendar days", () => {
		expect(
			toJsonValue(
				new Date("2026-12-02T03:00:00Z"),
				column("created_at", "timestamp with time zone")
			)
		).toBe("2026-12-02T03:00:00.000Z")
		const day = new Date(2026, 11, 2)
		expect(toJsonValue(day, column("effective_from", "date"))).toBe("2026-12-02")
	})

	it("turns bigint strings into numbers when they are safe integers", () => {
		expect(toJsonValue("42", column("id", "bigint"))).toBe(42)
		expect(toJsonValue("9007199254740993", column("id", "bigint"))).toBe("9007199254740993")
	})

	it("keeps nulls, booleans, and JSON values", () => {
		expect(toJsonValue(null, column("x", "text", true))).toBeNull()
		expect(toJsonValue(true, column("x", "boolean"))).toBe(true)
		expect(toJsonValue({ a: [1] }, column("x", "jsonb", true))).toEqual({ a: [1] })
	})
})

describe("rowSchema", () => {
	const columns = [
		column("id", "uuid"),
		column("body", "text"),
		column("status", "text"),
		column("approved_at", "timestamp with time zone", true),
	]

	it("describes exactly the columns written, with the file column added", () => {
		const schema = rowSchema({
			table: "knowledge_article_versions",
			path: "knowledge/article-versions.jsonl",
			columns,
			omit: ["body"],
			fileColumn: { name: "body_file" },
		}) as { properties: Record<string, unknown>; required: string[]; additionalProperties: boolean }

		expect(Object.keys(schema.properties).sort()).toEqual([
			"approved_at",
			"body_file",
			"id",
			"status",
		])
		expect(schema.required).toEqual(["id", "status", "body_file"])
		expect(schema.additionalProperties).toBe(false)
		expect(schema.properties.approved_at).toEqual({ type: ["string", "null"], format: "date-time" })
	})
})

describe("knowledge versions and prompts", () => {
	it("writes each version as Markdown with front matter and the original body", () => {
		const markdown = versionMarkdown({
			title: 'Parcel "tracking" help',
			articleId: "a1",
			version: 3,
			language: "en",
			status: "approved",
			approvedAt: null,
			body: "Line one\n\n## Heading\n",
		})
		expect(markdown.startsWith('---\ntitle: "Parcel \\"tracking\\" help"\n')).toBe(true)
		expect(markdown).toContain("version: 3\n")
		expect(markdown.endsWith("## Heading\n")).toBe(true)
	})

	it("points the JSON Lines file at the version Markdown path", () => {
		expect(versionMarkdownPath("a1", 2)).toBe("knowledge/versions/a1/v2.md")
		const source = JSONL_SOURCES.knowledge.find(item => item.table === "knowledge_article_versions")
		expect(source?.fileColumn?.pathFor({ article_id: "a1", version: 2 })).toBe(
			"knowledge/versions/a1/v2.md"
		)
	})

	it("exports the scam assessment and screenshot system prompts (review: prompt coverage)", () => {
		const assessment = PROMPT_CATALOG.find(
			e => e.module === "app/scam_assessment.py" && e.name === "assess_submission"
		)
		const screenshot = PROMPT_CATALOG.find(
			e => e.module === "app/scam_screenshot.py" && e.name === "_VISION_SYSTEM"
		)
		expect(assessment?.kind).toBe("system_prompt")
		expect(assessment?.value).toContain("Assess one suspicious PHLPost message")
		expect(screenshot?.kind).toBe("system_prompt")
		expect(screenshot?.value).toContain("Transcribe one screenshot")
	})

	it("exports the prompt catalog, every entry a plain string", () => {
		expect(PROMPT_CATALOG.length).toBeGreaterThan(0)
		for (const entry of PROMPT_CATALOG) {
			expect(typeof entry.value).toBe("string")
			expect(entry.module.startsWith("app/")).toBe(true)
		}
		expect(EXPORT_BATCH_SIZE).toBeGreaterThan(0)
	})
})

describe("row-level security guard (fail loudly)", () => {
	const base = { rowSecurity: false, forceRowSecurity: false, isOwner: false, bypassRls: false }

	it("does not block a table without row-level security", () => {
		expect(rowSecurityBlocksRead(base)).toBe(false)
	})

	it("blocks a non-owner on a table with row-level security", () => {
		expect(rowSecurityBlocksRead({ ...base, rowSecurity: true })).toBe(true)
	})

	it("lets the owner and a BYPASSRLS role through, unless the table forces policies", () => {
		expect(rowSecurityBlocksRead({ ...base, rowSecurity: true, isOwner: true })).toBe(false)
		expect(rowSecurityBlocksRead({ ...base, rowSecurity: true, bypassRls: true })).toBe(false)
		expect(
			rowSecurityBlocksRead({ ...base, rowSecurity: true, isOwner: true, forceRowSecurity: true })
		).toBe(true)
	})

	it("names the blocked table in the error, and carries a code", () => {
		const error = new ExportReadError("scam_patterns")
		expect(error.code).toBe("TABLE_NOT_READABLE")
		expect(error.message).toContain("scam_patterns")
	})

	it("includes conversation feedback (CHN-3), paged by its conversation key", () => {
		const source = JSONL_SOURCES.conversations.find(item => item.table === "feedback")
		expect(source?.path).toBe("conversations/feedback.jsonl")
		expect(source?.idColumn).toBe("conversation_id")
		expect(tablesForDatasets(["conversations"])).toContain("feedback")
	})

	it("maps data sets to every table they read, including the scam patterns", () => {
		expect(tablesForDatasets(["scam"])).toContain("scam_patterns")
		expect(tablesForDatasets(["knowledge"])).toEqual(
			expect.arrayContaining(["knowledge_articles", "knowledge_article_versions", "knowledge_gaps"])
		)
		expect(tablesForDatasets(["settings"])).toContain("assistant_settings")
	})
})
