import { createReadStream, createWriteStream, type WriteStream } from "node:fs"
import { mkdir, rename, rm, stat } from "node:fs/promises"
import { join } from "node:path"
import { PassThrough, Readable, type Writable } from "node:stream"
import {
	AbortMultipartUploadCommand,
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	ListMultipartUploadsCommand,
	S3Client,
} from "@aws-sdk/client-s3"
import { Upload } from "@aws-sdk/lib-storage"

/** Injection token for the storage adapter (bound in ExportsModule). */
export const EXPORT_STORAGE = Symbol("EXPORT_STORAGE")

/** A write in progress. The object becomes visible only on `commit`. */
export interface ExportObjectWriter {
	stream: Writable
	commit(): Promise<void>
	abort(): Promise<void>
}

/**
 * Where Export Bundle archives are kept (ADM-6). The export code talks only to this
 * interface. Adapters: local disk (development, single host) and S3-compatible object
 * storage (AWS S3, MinIO, and other servers that implement the S3 API).
 */
export interface ExportStorage {
	create(key: string): Promise<ExportObjectWriter>
	read(key: string): Promise<Readable>
	exists(key: string): Promise<boolean>
	remove(key: string): Promise<void>
	/** Aborts incomplete uploads started before `olderThan`. Returns how many were aborted. */
	abortStaleUploads(olderThan: Date): Promise<number>
}

/** Keys are generated from bundle ids; anything else is refused, so no path or object name can be forged. */
const STORAGE_KEY_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.tar\.gz$/

export function exportStorageKey(bundleId: string): string {
	return `${bundleId}.tar.gz`
}

export function assertStorageKey(key: string): void {
	if (!STORAGE_KEY_PATTERN.test(key)) {
		throw new Error("Invalid export storage key")
	}
}

/** Destroys a file stream and resolves once its file handle is closed (also if it was opened late). */
function closeStream(stream: WriteStream): Promise<void> {
	if (stream.closed) return Promise.resolve()
	return new Promise(resolve => {
		stream.once("close", () => resolve())
		stream.destroy()
	})
}

export class LocalExportStorage implements ExportStorage {
	constructor(private readonly root: string) {}

	async create(key: string): Promise<ExportObjectWriter> {
		const finalPath = this.pathFor(key)
		const partialPath = `${finalPath}.partial`
		await mkdir(this.root, { recursive: true, mode: 0o700 })
		// A partial file left by an interrupted build would make the exclusive open below fail
		// forever. Only one build runs per bundle (the claim), so a leftover is safe to discard.
		await rm(partialPath, { force: true })
		const stream = createWriteStream(partialPath, { flags: "wx", mode: 0o600 })
		return {
			stream,
			commit: async () => {
				await rename(partialPath, finalPath)
			},
			abort: async () => {
				// The file may still be opening: removing it before the handle is closed leaves it behind
				// (Windows refuses to delete an open file; elsewhere the pending open recreates it).
				await closeStream(stream)
				await rm(partialPath, { force: true, maxRetries: 5, retryDelay: 50 })
			},
		}
	}

	async read(key: string): Promise<Readable> {
		return createReadStream(this.pathFor(key))
	}

	async exists(key: string): Promise<boolean> {
		try {
			await stat(this.pathFor(key))
			return true
		} catch {
			return false
		}
	}

	/** Removing a missing object is not an error: expiry is safe to repeat. Also clears a leftover partial file. */
	async remove(key: string): Promise<void> {
		const finalPath = this.pathFor(key)
		await rm(finalPath, { force: true })
		await rm(`${finalPath}.partial`, { force: true })
	}

	/** A partial file is cleared when its bundle is built again, so there is nothing to sweep here. */
	async abortStaleUploads(): Promise<number> {
		return 0
	}

	private pathFor(key: string): string {
		assertStorageKey(key)
		return join(this.root, key)
	}
}

/**
 * Parts are this size (S3 requires at least 5 MiB for every part but the last). Upload
 * holds at most `QUEUE_SIZE` parts in memory, so memory use is bounded at about 16 MiB
 * whatever the bundle size.
 */
export const S3_PART_SIZE_BYTES = 8 * 1024 * 1024
const S3_QUEUE_SIZE = 2

export interface S3ExportStorageOptions {
	bucket: string
	/** Prefix for every object key, for example `exports/`. Normalised to end with `/`. */
	prefix: string
	region: string
	/** Custom endpoint for S3-compatible servers (MinIO, Ceph, and so on). Unset for AWS S3. */
	endpoint?: string
	forcePathStyle: boolean
	/**
	 * Injected for tests. Production leaves it unset; the SDK then reads credentials from
	 * the standard AWS environment variables or the instance role.
	 */
	client?: Pick<S3Client, "send">
}

function isNotFound(error: unknown): boolean {
	const err = error as { name?: string; $metadata?: { httpStatusCode?: number } }
	return (
		err.name === "NotFound" || err.name === "NoSuchKey" || err.$metadata?.httpStatusCode === 404
	)
}

export class S3ExportStorage implements ExportStorage {
	private readonly client: Pick<S3Client, "send">
	private readonly prefix: string

	constructor(private readonly options: S3ExportStorageOptions) {
		this.prefix =
			options.prefix === "" || options.prefix.endsWith("/") ? options.prefix : `${options.prefix}/`
		this.client =
			options.client ??
			new S3Client({
				region: options.region,
				endpoint: options.endpoint,
				forcePathStyle: options.forcePathStyle,
			})
	}

	async create(key: string): Promise<ExportObjectWriter> {
		assertStorageKey(key)
		const body = new PassThrough()
		const upload = new Upload({
			client: this.client as S3Client,
			params: {
				Bucket: this.options.bucket,
				Key: this.objectKey(key),
				Body: body,
				ContentType: "application/gzip",
			},
			partSize: S3_PART_SIZE_BYTES,
			queueSize: S3_QUEUE_SIZE,
			leavePartsOnError: false,
		})
		// A failed upload must also fail the writer, or the producer would block on a full buffer.
		const done = upload.done().catch(error => {
			body.destroy(error as Error)
			throw error
		})
		// Handled here so a failure before commit is not reported as unhandled; commit and abort still see it.
		done.catch(() => undefined)
		return {
			stream: body,
			commit: async () => {
				await done
			},
			abort: async () => {
				body.destroy()
				await upload.abort().catch(() => undefined)
				await done.catch(() => undefined)
			},
		}
	}

	async read(key: string): Promise<Readable> {
		assertStorageKey(key)
		const response = await this.client.send(
			new GetObjectCommand({ Bucket: this.options.bucket, Key: this.objectKey(key) })
		)
		if (!(response.Body instanceof Readable)) {
			throw new Error("Export object has no readable body")
		}
		return response.Body
	}

	async exists(key: string): Promise<boolean> {
		assertStorageKey(key)
		try {
			await this.client.send(
				new HeadObjectCommand({ Bucket: this.options.bucket, Key: this.objectKey(key) })
			)
			return true
		} catch (error) {
			if (isNotFound(error)) return false
			throw error
		}
	}

	/** S3 deletes are idempotent: removing a missing object succeeds. */
	async remove(key: string): Promise<void> {
		assertStorageKey(key)
		await this.client.send(
			new DeleteObjectCommand({ Bucket: this.options.bucket, Key: this.objectKey(key) })
		)
	}

	objectKey(key: string): string {
		assertStorageKey(key)
		return `${this.prefix}${key}`
	}

	/**
	 * Aborts incomplete multipart uploads of export archives started before `olderThan`. A
	 * crash between starting an upload and completing it leaves parts behind that S3 keeps
	 * (and bills for) until the upload is aborted. Only uploads whose key is one of ours
	 * (under the prefix, named as a bundle key) are touched.
	 */
	async abortStaleUploads(olderThan: Date): Promise<number> {
		let aborted = 0
		let keyMarker: string | undefined
		let uploadIdMarker: string | undefined
		for (;;) {
			const page = await this.client.send(
				new ListMultipartUploadsCommand({
					Bucket: this.options.bucket,
					Prefix: this.prefix,
					KeyMarker: keyMarker,
					UploadIdMarker: uploadIdMarker,
				})
			)
			for (const upload of page.Uploads ?? []) {
				if (!upload.Key || !upload.UploadId || !upload.Initiated) continue
				if (!this.isOwnKey(upload.Key)) continue
				if (upload.Initiated.getTime() >= olderThan.getTime()) continue
				try {
					await this.client.send(
						new AbortMultipartUploadCommand({
							Bucket: this.options.bucket,
							Key: upload.Key,
							UploadId: upload.UploadId,
						})
					)
					aborted += 1
				} catch (error) {
					// Already completed or aborted by someone else: nothing left to do.
					if ((error as { name?: string }).name !== "NoSuchUpload") throw error
				}
			}
			if (!page.IsTruncated) return aborted
			keyMarker = page.NextKeyMarker
			uploadIdMarker = page.NextUploadIdMarker
		}
	}

	private isOwnKey(key: string): boolean {
		if (!key.startsWith(this.prefix)) return false
		const name = key.slice(this.prefix.length)
		return STORAGE_KEY_PATTERN.test(name)
	}
}

export interface ExportStorageConfig {
	EXPORT_STORAGE_DRIVER: "local" | "s3"
	EXPORT_STORAGE_DIR: string
	EXPORT_S3_BUCKET?: string
	EXPORT_S3_REGION: string
	EXPORT_S3_ENDPOINT?: string
	EXPORT_S3_FORCE_PATH_STYLE: boolean
	EXPORT_S3_PREFIX: string
}

/**
 * Builds the adapter the configuration selects. Throws at startup when the S3 driver is
 * chosen without a bucket, so a misconfigured deployment fails at boot rather than on the
 * first export.
 */
export function createExportStorage(config: ExportStorageConfig): ExportStorage {
	if (config.EXPORT_STORAGE_DRIVER === "local") {
		return new LocalExportStorage(config.EXPORT_STORAGE_DIR)
	}
	if (!config.EXPORT_S3_BUCKET) {
		throw new Error("EXPORT_STORAGE_DRIVER=s3 requires EXPORT_S3_BUCKET")
	}
	return new S3ExportStorage({
		bucket: config.EXPORT_S3_BUCKET,
		prefix: config.EXPORT_S3_PREFIX,
		region: config.EXPORT_S3_REGION,
		endpoint: config.EXPORT_S3_ENDPOINT,
		forcePathStyle: config.EXPORT_S3_FORCE_PATH_STYLE,
	})
}
