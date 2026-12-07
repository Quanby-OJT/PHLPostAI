import { describe, expect, it, vi } from "vitest"

import { sendMail } from "./send-mail"

describe("sendMail response code", () => {
	it("returns the SMTP response code without logging the message body", async () => {
		const log = vi.spyOn(console, "log").mockImplementation(() => undefined)
		const transport = {
			sendMail: vi
				.fn()
				.mockResolvedValue({ response: "250 2.0.0 queued", message: "private body" }),
		}

		await expect(
			sendMail(transport as never, "from@example.com", {
				to: "to@example.com",
				subject: "Test",
				text: "private body",
				html: "<p>private body</p>",
			})
		).resolves.toEqual({ responseCode: 250 })
		expect(log).toHaveBeenCalledTimes(1)
		expect(log.mock.calls.flat().join(" ")).not.toContain("private body")
		log.mockRestore()
	})
})
