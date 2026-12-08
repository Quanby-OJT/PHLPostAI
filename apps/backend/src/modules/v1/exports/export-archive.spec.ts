import { createHash } from "node:crypto"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Readable, Writable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { createGunzip, createGzip } from "node:zlib"

import { DigestTap, TAR_BLOCK_SIZE, tarHeader, tarStream, type ArchiveFile } from "./export-archive"

function readField(header: Buffer, offset: number, length: number): string {
	return header.toString("ascii", offset, offset + length).replace(/\0.*$/s, "")
}

/** Parses a ustar archive back into its entries. Independent of the writer under test. */
function parseTar(archive: Buffer): { name: string; body: Buffer }[] {
	const entries: { name: string; body: Buffer }[] = []
	let offset = 0
	while (offset + TAR_BLOCK_SIZE <= archive.length) {
		const header = archive.subarray(offset, offset + TAR_BLOCK_SIZE)
		if (header.every(byte => byte === 0)) break
		const size = parseInt(readField(header, 124, 12), 8)
		const name = readField(header, 0, 100)
		const body = archive.subarray(offset + TAR_BLOCK_SIZE, offset + TAR_BLOCK_SIZE + size)
		entries.push({ name, body: Buffer.from(body) })
		offset += TAR_BLOCK_SIZE + Math.ceil(size / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE
	}
	return entries
}

describe("tarHeader", () => {
	it("writes ustar fields and a checksum that verifies", () => {
		const header = tarHeader("phlpost-export/a.jsonl", 42, 1_700_000_000)
		expect(readField(header, 0, 100)).toBe("phlpost-export/a.jsonl")
		expect(readField(header, 124, 12)).toBe((42).toString(8).padStart(11, "0"))
		expect(header.toString("ascii", 257, 263)).toBe("ustar\0")

		const stored = parseInt(readField(header, 148, 8), 8)
		const copy = Buffer.from(header)
		copy.fill(0x20, 148, 156)
		let sum = 0
		for (const byte of copy) sum += byte
		expect(stored).toBe(sum)
	})

	it("refuses names longer than the 100-byte ustar field", () => {
		expect(() => tarHeader("x".repeat(101), 1, 0)).toThrow("1 to 100 bytes")
	})
})

describe("tarStream and DigestTap", () => {
	it("round-trips files through gzip and reports the archive checksum", async () => {
		const dir = await mkdtemp(join(tmpdir(), "archive-spec-"))
		try {
			const small = join(dir, "small.jsonl")
			const exact = join(dir, "exact.bin")
			const smallBody = Buffer.from('{"id":1}\n{"id":2}\n')
			const exactBody = Buffer.alloc(TAR_BLOCK_SIZE, 7)
			await writeFile(small, smallBody)
			await writeFile(exact, exactBody)
			const files: ArchiveFile[] = [
				{ name: "phlpost-export/small.jsonl", path: small, size: smallBody.length },
				{ name: "phlpost-export/exact.bin", path: exact, size: exactBody.length },
			]

			const chunks: Buffer[] = []
			const sink = new Writable({
				write(chunk: Buffer, _encoding, callback) {
					chunks.push(chunk)
					callback()
				},
			})
			const tap = new DigestTap()
			await pipeline(Readable.from(tarStream(files, 1_700_000_000)), createGzip(), tap, sink)

			const compressed = Buffer.concat(chunks)
			const digest = tap.digest()
			expect(digest.bytes).toBe(compressed.length)
			expect(digest.sha256).toBe(createHash("sha256").update(compressed).digest("hex"))

			const tarBytes: Buffer[] = []
			await pipeline(
				Readable.from([compressed]),
				createGunzip(),
				new Writable({
					write(chunk: Buffer, _e, cb) {
						tarBytes.push(chunk)
						cb()
					},
				})
			)
			const entries = parseTar(Buffer.concat(tarBytes))
			expect(entries.map(entry => entry.name)).toEqual([
				"phlpost-export/small.jsonl",
				"phlpost-export/exact.bin",
			])
			expect(entries[0]?.body.equals(smallBody)).toBe(true)
			expect(entries[1]?.body.equals(exactBody)).toBe(true)
		} finally {
			await rm(dir, { recursive: true, force: true })
		}
	})

	it("fails when a file changes size while it is archived", async () => {
		const dir = await mkdtemp(join(tmpdir(), "archive-spec-"))
		try {
			const path = join(dir, "changed.txt")
			await writeFile(path, "short")
			const files: ArchiveFile[] = [{ name: "phlpost-export/changed.txt", path, size: 999 }]
			const sink = new Writable({ write: (_c, _e, cb) => cb() })
			await expect(pipeline(Readable.from(tarStream(files, 0)), sink)).rejects.toThrow(
				"changed while"
			)
		} finally {
			await rm(dir, { recursive: true, force: true })
		}
	})
})
