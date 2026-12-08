import { createHash } from "node:crypto"
import { createReadStream, createWriteStream } from "node:fs"
import { mkdir, rm, stat, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { Readable } from "node:stream"
import { finished, pipeline } from "node:stream/promises"
import { createGzip } from "node:zlib"

import { EXPORT_DATASETS, type ExportDataset } from "@repo/contracts"

import { DigestTap, tarStream, type ArchiveFile } from "./export-archive"
import {
	assistantSettingsRows,
	ensureTableReadable,
	JSONL_SOURCES,
	knowledgeVersionDocuments,
	PROMPTS_PATH,
	promptsDocument,
	promptsSchema,
	rowSchema,
	SETTINGS_PATH,
	settingsSchema,
	tableColumns,
	tableRows,
	tablesForDatasets,
	type JsonlSource,
} from "./export-datasets"
import { exportStorageKey, type ExportStorage } from "./export-storage"

/** Folder every bundle unpacks into. */
export const BUNDLE_ROOT = "phlpost-export"
export const MANIFEST_FORMAT = "phlpost-export-bundle"
export const MANIFEST_FORMAT_VERSION = 1

export interface BuildBundleInput {
	bundleId: string
	datasets: readonly ExportDataset[]
	storage: ExportStorage
	/** Scratch space for staged files. Removed when the build ends, success or not. */
	workDir: string
	now: Date
}

export interface BuildBundleResult {
	fileRef: string
	checksum: string
	byteSize: number
	rowCounts: Record<string, number>
}

interface ManifestFile {
	path: string
	bytes: number
	sha256: string
}

/** Stages one bundle's files on disk, then streams them into storage as a gzip-compressed tar. */
class BundleStage {
	private readonly files: ManifestFile[] = []
	readonly rowCounts: Record<string, number> = {}

	constructor(readonly root: string) {}

	/** Absolute path for a relative bundle path, creating folders as needed. */
	async pathFor(relative: string): Promise<string> {
		const absolute = join(this.root, relative)
		await mkdir(dirname(absolute), { recursive: true })
		return absolute
	}

	async writeText(relative: string, content: string): Promise<void> {
		await writeFile(await this.pathFor(relative), content, "utf8")
		await this.register(relative)
	}

	async writeJsonl(
		source: JsonlSource,
		columns: Awaited<ReturnType<typeof tableColumns>>
	): Promise<number> {
		const absolute = await this.pathFor(source.path)
		const out = createWriteStream(absolute, { flags: "wx" })
		let count = 0
		try {
			for await (const row of tableRows(source, columns)) {
				if (!out.write(`${JSON.stringify(row)}\n`)) {
					await new Promise<void>((resolve, reject) => {
						out.once("drain", resolve)
						out.once("error", reject)
					})
				}
				count += 1
			}
		} catch (error) {
			out.destroy()
			throw error
		}
		out.end()
		await finished(out)
		await this.register(source.path)
		return count
	}

	/** Every staged file in archive order (manifest and README added by the caller). */
	stagedFiles(): ManifestFile[] {
		return [...this.files]
	}

	private async register(relative: string): Promise<void> {
		const absolute = join(this.root, relative)
		const { size } = await stat(absolute)
		this.files.push({ path: relative, bytes: size, sha256: await sha256File(absolute) })
	}
}

async function sha256File(path: string): Promise<string> {
	const hash = createHash("sha256")
	for await (const chunk of createReadStream(path)) {
		hash.update(chunk as Buffer)
	}
	return hash.digest("hex")
}

const README = `PHLPost data export bundle

This archive holds the data sets selected when it was requested. manifest.json lists
every file with its SHA-256 and size, and the row counts. schema/ holds one JSON Schema
per table; each JSON Lines row matches its schema. knowledge/versions/ holds the
approved and historical knowledge texts as Markdown with front matter.

The full format, including the scope rules and the list of what is not exported, is in
docs/EXPORT-FORMAT.md in the PHLPost source repository.
`

/**
 * Builds one Export Bundle (ADM-6, Flow: background export). Rows are streamed table by
 * table in batches, so memory stays bounded. Nothing is read from the database after the
 * stage is complete except the archive is then written in one pass.
 */
export async function buildExportBundle(input: BuildBundleInput): Promise<BuildBundleResult> {
	const stage = new BundleStage(join(input.workDir, BUNDLE_ROOT))
	const selected = new Set<ExportDataset>(input.datasets)
	const schemas = new Map<string, Record<string, unknown>>()
	try {
		await mkdir(stage.root, { recursive: true })

		for (const table of tablesForDatasets(input.datasets)) {
			await ensureTableReadable(table)
		}

		for (const dataset of EXPORT_DATASETS) {
			if (!selected.has(dataset)) continue

			for (const source of JSONL_SOURCES[dataset]) {
				const columns = await tableColumns(source.table)
				stage.rowCounts[source.table] = await stage.writeJsonl(source, columns)
				schemas.set(
					source.table,
					rowSchema({
						table: source.table,
						path: source.path,
						columns,
						omit: source.omit,
						fileColumn: source.fileColumn,
					})
				)
			}

			if (dataset === "knowledge") {
				let versions = 0
				for await (const document of knowledgeVersionDocuments()) {
					await stage.writeText(document.path, document.content)
					versions += 1
				}
				stage.rowCounts["knowledge_article_versions.markdown"] = versions
			}

			if (dataset === "settings") {
				const { columns, rows } = await assistantSettingsRows()
				await stage.writeText(SETTINGS_PATH, `${JSON.stringify(rows, null, 2)}\n`)
				stage.rowCounts.assistant_settings = rows.length
				schemas.set("assistant_settings", settingsSchema(columns))
				const prompts = promptsDocument()
				const promptCount = (JSON.parse(prompts) as unknown[]).length
				await stage.writeText(PROMPTS_PATH, prompts)
				stage.rowCounts.prompt_catalog = promptCount
				schemas.set("prompt-catalog", promptsSchema())
			}
		}

		for (const [table, schema] of schemas) {
			await stage.writeText(`schema/${table}.schema.json`, `${JSON.stringify(schema, null, 2)}\n`)
		}
		await stage.writeText("README.md", README)

		const manifest = {
			format: MANIFEST_FORMAT,
			formatVersion: MANIFEST_FORMAT_VERSION,
			bundleId: input.bundleId,
			generatedAt: input.now.toISOString(),
			scope: { datasets: [...input.datasets] },
			// Conversation text is written exactly as stored, already masked before storage.
			conversationContent: selected.has("conversations") ? "stored-masked" : null,
			rowCounts: stage.rowCounts,
			files: stage.stagedFiles(),
		}
		await stage.writeText("manifest.json", `${JSON.stringify(manifest, null, 2)}\n`)

		// Everything staged goes into the archive, the manifest included (it is staged last).
		const archiveFiles: ArchiveFile[] = stage.stagedFiles().map(file => ({
			name: `${BUNDLE_ROOT}/${file.path}`,
			path: join(stage.root, file.path),
			size: file.bytes,
		}))

		const fileRef = exportStorageKey(input.bundleId)
		const writer = await input.storage.create(fileRef)
		const tap = new DigestTap()
		try {
			await pipeline(
				Readable.from(tarStream(archiveFiles, Math.floor(input.now.getTime() / 1000))),
				createGzip({ level: 6 }),
				tap,
				writer.stream
			)
			await writer.commit()
		} catch (error) {
			await writer.abort()
			throw error
		}
		const { sha256, bytes } = tap.digest()
		return { fileRef, checksum: sha256, byteSize: bytes, rowCounts: stage.rowCounts }
	} finally {
		await rm(input.workDir, { recursive: true, force: true })
	}
}
