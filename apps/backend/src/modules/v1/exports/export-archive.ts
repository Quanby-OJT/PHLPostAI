import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { Transform, type TransformCallback } from "node:stream"

/** ustar: 512-byte blocks. Entries are regular files only. */
export const TAR_BLOCK_SIZE = 512
const TAR_NAME_LIMIT = 100
/** The size field holds 11 octal digits. */
const TAR_SIZE_LIMIT = 8 ** 11 - 1

export interface ArchiveFile {
	/** Path inside the archive, `/`-separated, at most 100 bytes. */
	name: string
	/** Local file to copy in. */
	path: string
	size: number
}

function writeOctal(header: Buffer, offset: number, length: number, value: number): void {
	if (!Number.isSafeInteger(value) || value < 0) {
		throw new Error("Invalid tar header value")
	}
	const digits = value.toString(8)
	if (digits.length > length - 1) {
		throw new Error("Tar header value overflows its field")
	}
	header.write(`${digits.padStart(length - 1, "0")}\0`, offset, length, "ascii")
}

/** One ustar header block for a regular file (mode 0644, owner and group zero). */
export function tarHeader(name: string, size: number, mtimeSeconds: number): Buffer {
	const nameBytes = Buffer.byteLength(name, "utf8")
	if (nameBytes === 0 || nameBytes > TAR_NAME_LIMIT) {
		throw new Error("Archive path must be 1 to 100 bytes")
	}
	if (size > TAR_SIZE_LIMIT) {
		throw new Error("Archive entry is too large for ustar")
	}
	const header = Buffer.alloc(TAR_BLOCK_SIZE)
	header.write(name, 0, TAR_NAME_LIMIT, "utf8")
	writeOctal(header, 100, 8, 0o644)
	writeOctal(header, 108, 8, 0)
	writeOctal(header, 116, 8, 0)
	writeOctal(header, 124, 12, size)
	writeOctal(header, 136, 12, mtimeSeconds)
	// The checksum field counts as spaces while the checksum is computed.
	header.fill(0x20, 148, 156)
	header.write("0", 156, 1, "ascii")
	header.write("ustar\0", 257, 6, "ascii")
	header.write("00", 263, 2, "ascii")
	let checksum = 0
	for (const byte of header) {
		checksum += byte
	}
	header.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148, 8, "ascii")
	return header
}

/**
 * Yields the tar stream for the given files, reading each file in chunks. Memory
 * stays bounded by one chunk, whatever the bundle size.
 */
export async function* tarStream(
	files: readonly ArchiveFile[],
	mtimeSeconds: number
): AsyncGenerator<Buffer> {
	for (const file of files) {
		yield tarHeader(file.name, file.size, mtimeSeconds)
		let written = 0
		for await (const chunk of createReadStream(file.path)) {
			const buffer = chunk as Buffer
			written += buffer.length
			yield buffer
		}
		if (written !== file.size) {
			throw new Error(`Archive entry changed while it was being written: ${file.name}`)
		}
		const padding = (TAR_BLOCK_SIZE - (file.size % TAR_BLOCK_SIZE)) % TAR_BLOCK_SIZE
		if (padding > 0) {
			yield Buffer.alloc(padding)
		}
	}
	// End of archive: two zero blocks.
	yield Buffer.alloc(TAR_BLOCK_SIZE * 2)
}

export interface DigestResult {
	sha256: string
	bytes: number
}

/**
 * Pass-through stream that hashes and counts the archive bytes as they are
 * written, so the checksum is known without a second read.
 */
export class DigestTap extends Transform {
	private readonly hash = createHash("sha256")
	private bytes = 0
	private result: DigestResult | null = null

	override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
		this.hash.update(chunk)
		this.bytes += chunk.length
		callback(null, chunk)
	}

	/** Valid after the stream has finished. */
	digest(): DigestResult {
		if (this.result === null) {
			this.result = { sha256: this.hash.digest("hex"), bytes: this.bytes }
		}
		return this.result
	}
}
