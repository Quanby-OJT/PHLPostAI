import type { WriteStream } from "node:fs"
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
	CreateBucketCommand,
	CreateMultipartUploadCommand,
	ListMultipartUploadsCommand,
	S3Client,
} from "@aws-sdk/client-s3"

import {
	createExportStorage,
	exportStorageKey,
	LocalExportStorage,
	S3ExportStorage,
} from "./export-storage"

const BUNDLE_ID = "3f2c1b8a-9d4e-4f6a-8b7c-1234567890ab"

describe("LocalExportStorage", () => {
	let root: string
	let storage: LocalExportStorage

	beforeEach(async () => {
		root = await mkdtemp(join(tmpdir(), "export-storage-spec-"))
		storage = new LocalExportStorage(join(root, "exports"))
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	it("makes an object visible only on commit", async () => {
		const key = exportStorageKey(BUNDLE_ID)
		const writer = await storage.create(key)
		writer.stream.end("archive-bytes")
		await new Promise(resolve => writer.stream.on("finish", resolve))

		expect(await storage.exists(key)).toBe(false)
		await writer.commit()
		expect(await storage.exists(key)).toBe(true)
		expect(await readFile(join(root, "exports", key), "utf8")).toBe("archive-bytes")
	})

	it("builds successfully when a partial file was left by an interrupted build", async () => {
		const key = exportStorageKey(BUNDLE_ID)
		// The leftover from a crashed build: a partial file under the same key.
		await mkdir(join(root, "exports"), { recursive: true })
		await writeFile(join(root, "exports", `${key}.partial`), "stale bytes from a crashed build")

		const writer = await storage.create(key)
		writer.stream.end("fresh archive")
		await new Promise(resolve => writer.stream.on("finish", resolve))
		await writer.commit()

		expect(await readFile(join(root, "exports", key), "utf8")).toBe("fresh archive")
		await expect(stat(join(root, "exports", `${key}.partial`))).rejects.toThrow()
	})

	it("removes a leftover partial file when the object is removed", async () => {
		const key = exportStorageKey(BUNDLE_ID)
		await mkdir(join(root, "exports"), { recursive: true })
		await writeFile(join(root, "exports", `${key}.partial`), "stale")
		await storage.remove(key)
		await expect(stat(join(root, "exports", `${key}.partial`))).rejects.toThrow()
	})

	it("leaves no partial file when aborted while the file is still opening or after writes", async () => {
		for (let i = 0; i < 20; i++) {
			const key = exportStorageKey(`${BUNDLE_ID.slice(0, -2)}${String(i).padStart(2, "0")}`)
			const writer = await storage.create(key)
			if (i % 2) writer.stream.write("some bytes")
			await writer.abort()
			// The handle must be closed before the file is removed (Windows cannot delete an open file).
			expect((writer.stream as WriteStream).closed).toBe(true)
			await writer.abort() // aborting twice is harmless
			await new Promise(resolve => setTimeout(resolve, 5))
			await expect(stat(join(root, "exports", `${key}.partial`))).rejects.toThrow()
		}
	})

	it("removes a partial write on abort", async () => {
		const key = exportStorageKey(BUNDLE_ID)
		const writer = await storage.create(key)
		await writer.abort()
		await expect(stat(join(root, "exports", `${key}.partial`))).rejects.toThrow()
		expect(await storage.exists(key)).toBe(false)
	})

	it("removes an object, and removing it again is not an error", async () => {
		const key = exportStorageKey(BUNDLE_ID)
		const writer = await storage.create(key)
		writer.stream.end("x")
		await new Promise(resolve => writer.stream.on("finish", resolve))
		await writer.commit()
		await storage.remove(key)
		await expect(storage.remove(key)).resolves.toBeUndefined()
		expect(await storage.exists(key)).toBe(false)
	})

	it("refuses keys that are not generated bundle keys, so no path can escape the root", async () => {
		await expect(storage.exists("../../etc/passwd")).resolves.toBe(false)
		await expect(storage.remove("../secret.tar.gz")).rejects.toThrow("Invalid export storage key")
		await expect(storage.read("nested/evil.tar.gz")).rejects.toThrow("Invalid export storage key")
	})
})

describe("S3ExportStorage.abortStaleUploads (unit)", () => {
	const CUTOFF = new Date("2026-12-03T00:00:00Z")
	const OLD = new Date("2026-12-01T00:00:00Z")
	const RECENT = new Date("2026-12-03T06:00:00Z")
	const OWN_OLD = "exports/3f2c1b8a-9d4e-4f6a-8b7c-1234567890ab.tar.gz"
	const OWN_OLD_2 = "exports/4a3d2c1b-8e5f-4a7b-9c8d-2345678901bc.tar.gz"
	const OWN_RECENT = "exports/5b4e3d2c-9f6a-4b8c-8d9e-3456789012cd.tar.gz"

	it("aborts own uploads older than the cutoff, across pages, and nothing else", async () => {
		const listed: Record<string, unknown>[] = []
		const aborted: string[] = []
		const client = {
			send: async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
				if (command.constructor.name === "ListMultipartUploadsCommand") {
					listed.push(command.input)
					if (command.input.KeyMarker === undefined) {
						return {
							IsTruncated: true,
							NextKeyMarker: OWN_OLD,
							NextUploadIdMarker: "u1",
							Uploads: [
								{ Key: OWN_OLD, UploadId: "u1", Initiated: OLD },
								{ Key: OWN_RECENT, UploadId: "u2", Initiated: RECENT },
								{ Key: "exports/notes.txt", UploadId: "u3", Initiated: OLD },
							],
						}
					}
					return {
						IsTruncated: false,
						Uploads: [
							{ Key: OWN_OLD_2, UploadId: "u4", Initiated: OLD },
							{ Key: "other/elsewhere.tar.gz", UploadId: "u5", Initiated: OLD },
						],
					}
				}
				if (command.constructor.name === "AbortMultipartUploadCommand") {
					aborted.push(command.input.Key as string)
					if (command.input.Key === OWN_OLD_2) {
						throw Object.assign(new Error("gone"), { name: "NoSuchUpload" })
					}
					return {}
				}
				throw new Error(`unexpected command ${command.constructor.name}`)
			},
		}
		const storage = new S3ExportStorage({
			bucket: "b",
			prefix: "exports/",
			region: "r",
			forcePathStyle: true,
			client,
		})

		const count = await storage.abortStaleUploads(CUTOFF)

		expect(aborted).toEqual([OWN_OLD, OWN_OLD_2])
		expect(count).toBe(1) // OWN_OLD_2 was already gone: tolerated, not counted
		expect(listed[1]?.KeyMarker).toBe(OWN_OLD)
		expect(listed[1]?.UploadIdMarker).toBe("u1")
	})
})

describe("S3ExportStorage (unit, injected client)", () => {
	const BUNDLE_ID = "3f2c1b8a-9d4e-4f6a-8b7c-1234567890ab"

	function fakeClient(
		handler: (command: { input: Record<string, unknown>; constructor: { name: string } }) => unknown
	) {
		const calls: { name: string; input: Record<string, unknown> }[] = []
		return {
			calls,
			client: {
				send: async (command: {
					input: Record<string, unknown>
					constructor: { name: string }
				}) => {
					calls.push({ name: command.constructor.name, input: command.input })
					return handler(command)
				},
			},
		}
	}

	it("prefixes object keys and normalises the prefix", () => {
		const { client } = fakeClient(() => ({}))
		const withSlash = new S3ExportStorage({
			bucket: "b",
			prefix: "exports/",
			region: "r",
			forcePathStyle: false,
			client,
		})
		const withoutSlash = new S3ExportStorage({
			bucket: "b",
			prefix: "exports",
			region: "r",
			forcePathStyle: false,
			client,
		})
		expect(withSlash.objectKey(exportStorageKey(BUNDLE_ID))).toBe(`exports/${BUNDLE_ID}.tar.gz`)
		expect(withoutSlash.objectKey(exportStorageKey(BUNDLE_ID))).toBe(`exports/${BUNDLE_ID}.tar.gz`)
	})

	it("reports a missing object as absent, and rethrows other failures", async () => {
		const missing = fakeClient(() => {
			throw Object.assign(new Error("not found"), {
				name: "NotFound",
				$metadata: { httpStatusCode: 404 },
			})
		})
		const storage = new S3ExportStorage({
			bucket: "b",
			prefix: "",
			region: "r",
			forcePathStyle: false,
			client: missing.client,
		})
		await expect(storage.exists(exportStorageKey(BUNDLE_ID))).resolves.toBe(false)

		const denied = fakeClient(() => {
			throw Object.assign(new Error("denied"), {
				name: "AccessDenied",
				$metadata: { httpStatusCode: 403 },
			})
		})
		const strict = new S3ExportStorage({
			bucket: "b",
			prefix: "",
			region: "r",
			forcePathStyle: false,
			client: denied.client,
		})
		await expect(strict.exists(exportStorageKey(BUNDLE_ID))).rejects.toThrow("denied")
	})

	it("removes an object by key, with the bucket and prefixed key", async () => {
		const { client, calls } = fakeClient(() => ({}))
		const storage = new S3ExportStorage({
			bucket: "exports-bucket",
			prefix: "x/",
			region: "r",
			forcePathStyle: true,
			client,
		})
		await storage.remove(exportStorageKey(BUNDLE_ID))
		expect(calls).toEqual([
			{
				name: "DeleteObjectCommand",
				input: { Bucket: "exports-bucket", Key: `x/${BUNDLE_ID}.tar.gz` },
			},
		])
	})

	it("refuses an object key that is not a generated bundle key", async () => {
		const { client } = fakeClient(() => ({}))
		const storage = new S3ExportStorage({
			bucket: "b",
			prefix: "",
			region: "r",
			forcePathStyle: false,
			client,
		})
		await expect(storage.remove("../other.tar.gz")).rejects.toThrow("Invalid export storage key")
	})

	it("fails at startup when the S3 driver has no bucket", () => {
		expect(() =>
			createExportStorage({
				EXPORT_STORAGE_DRIVER: "s3",
				EXPORT_STORAGE_DIR: "./var/exports",
				EXPORT_S3_REGION: "us-east-1",
				EXPORT_S3_FORCE_PATH_STYLE: false,
				EXPORT_S3_PREFIX: "exports/",
			})
		).toThrow("requires EXPORT_S3_BUCKET")
	})

	it("selects the local adapter by default", () => {
		const storage = createExportStorage({
			EXPORT_STORAGE_DRIVER: "local",
			EXPORT_STORAGE_DIR: "/tmp/somewhere",
			EXPORT_S3_REGION: "us-east-1",
			EXPORT_S3_FORCE_PATH_STYLE: false,
			EXPORT_S3_PREFIX: "exports/",
		})
		expect(storage).toBeInstanceOf(LocalExportStorage)
	})
})

/**
 * Runs against a real S3-compatible server when EXPORT_S3_TEST_ENDPOINT is set (for example a
 * local moto or MinIO server). Skipped otherwise, so the default test run needs no server.
 */
const S3_TEST_ENDPOINT = process.env.EXPORT_S3_TEST_ENDPOINT
const describeS3 = S3_TEST_ENDPOINT ? describe : describe.skip

describeS3("S3ExportStorage (integration)", () => {
	const BUCKET = process.env.EXPORT_S3_TEST_BUCKET ?? "phlpost-export-test"
	const BUNDLE_ID = "3f2c1b8a-9d4e-4f6a-8b7c-1234567890ab"

	beforeAll(async () => {
		const client = new S3Client({
			region: "us-east-1",
			endpoint: S3_TEST_ENDPOINT,
			forcePathStyle: true,
		})
		try {
			await client.send(new CreateBucketCommand({ Bucket: BUCKET }))
		} catch (error) {
			// The bucket already exists on a re-run; any other failure should surface.
			const name = (error as { name?: string }).name
			if (name !== "BucketAlreadyOwnedByYou" && name !== "BucketAlreadyExists") throw error
		}
	})

	async function readAll(stream: NodeJS.ReadableStream): Promise<Buffer> {
		const chunks: Buffer[] = []
		for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer))
		return Buffer.concat(chunks)
	}

	function storage(prefix = "exports/") {
		return new S3ExportStorage({
			bucket: BUCKET,
			prefix,
			region: "us-east-1",
			endpoint: S3_TEST_ENDPOINT,
			forcePathStyle: true,
		})
	}

	it("writes a multipart object, commits it, reads it back, then removes it", async () => {
		const s3 = storage()
		const key = exportStorageKey(BUNDLE_ID)
		const payload = Buffer.alloc(12 * 1024 * 1024, 7) // larger than one part, so multipart is used
		const writer = await s3.create(key)
		await new Promise<void>((resolve, reject) => {
			writer.stream.on("error", reject)
			writer.stream.end(payload, () => resolve())
		})
		expect(await s3.exists(key)).toBe(false)
		await writer.commit()
		expect(await s3.exists(key)).toBe(true)
		const body = await readAll(await s3.read(key))
		expect(body.length).toBe(payload.length)
		expect(body.equals(payload)).toBe(true)
		await s3.remove(key)
		expect(await s3.exists(key)).toBe(false)
		await expect(s3.remove(key)).resolves.toBeUndefined()
	})

	it("aborts an incomplete multipart upload left behind by a crash", async () => {
		const s3 = storage("sweep/")
		const client = new S3Client({
			region: "us-east-1",
			endpoint: S3_TEST_ENDPOINT,
			forcePathStyle: true,
		})
		const key = `sweep/${exportStorageKey(BUNDLE_ID)}`
		await client.send(new CreateMultipartUploadCommand({ Bucket: BUCKET, Key: key }))

		const aborted = await s3.abortStaleUploads(new Date(Date.now() + 60_000))

		expect(aborted).toBeGreaterThanOrEqual(1)
		const left = await client.send(
			new ListMultipartUploadsCommand({ Bucket: BUCKET, Prefix: "sweep/" })
		)
		expect((left.Uploads ?? []).map(u => u.Key)).not.toContain(key)
	})

	it("leaves no object behind when a write is aborted", async () => {
		const s3 = storage("aborted/")
		const key = exportStorageKey(BUNDLE_ID)
		const writer = await s3.create(key)
		writer.stream.write(Buffer.alloc(1024, 1))
		await writer.abort()
		expect(await s3.exists(key)).toBe(false)
	})
})
