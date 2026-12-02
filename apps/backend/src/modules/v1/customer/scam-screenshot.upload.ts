import { UnsupportedMediaTypeException } from "@nestjs/common"
import type { MulterOptions } from "@nestjs/platform-express/multer/interfaces/multer-options.interface"
import { memoryStorage } from "multer"

import { SCAM_SCREENSHOT_MAX_BYTES, SCAM_SCREENSHOT_MIME_TYPES } from "@repo/contracts"

const supportedTypes = new Set<string>(SCAM_SCREENSHOT_MIME_TYPES)

export const scamScreenshotUploadOptions: MulterOptions = {
	storage: memoryStorage(),
	// Leave one byte of headroom so an upload exactly at the limit can be accepted.
	limits: { fileSize: SCAM_SCREENSHOT_MAX_BYTES + 1, files: 1, fields: 1, fieldSize: 64 },
	fileFilter: (_request, file, callback) => {
		if (!supportedTypes.has(file.mimetype)) {
			callback(new UnsupportedMediaTypeException("Upload a PNG or JPEG screenshot."), false)
			return
		}
		callback(null, true)
	},
}
