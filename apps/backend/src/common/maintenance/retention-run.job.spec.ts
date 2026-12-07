import { ScheduleModule, SchedulerRegistry } from "@nestjs/schedule"
import { Test } from "@nestjs/testing"

import { RetentionService } from "@/modules/v1/retention/retention.service"

import { RetentionRunJob } from "./retention-run.job"

jest.mock("@/modules/v1/retention/retention.service", () => ({
	RetentionService: class RetentionService {},
}))

jest.mock("@/common/database/retention-database.client", () => ({
	retentionDb: {},
	retentionUsesOwnRole: true,
}))

// The lock is covered by its own spec; here the job only needs to reach the run.
jest.mock("@/modules/v1/retention/retention-lock", () => ({
	runExclusively: jest.fn(async (_handle: unknown, run: () => Promise<unknown>) => ({
		ran: true,
		value: await run(),
	})),
}))

describe("RetentionRunJob schedule", () => {
	afterEach(() => {
		jest.useRealTimers()
	})

	it("is registered as 03:00 every day in Asia/Manila", async () => {
		const moduleRef = await Test.createTestingModule({
			imports: [ScheduleModule.forRoot()],
			providers: [RetentionRunJob, { provide: RetentionService, useValue: { runOnce: jest.fn() } }],
		}).compile()
		const app = moduleRef.createNestApplication()
		await app.init()
		try {
			const job = app.get(SchedulerRegistry).getCronJob("retention-run")
			expect(job.nextDate().toISO()).toMatch(/^\d{4}-\d{2}-\d{2}T03:00:00\.000\+08:00$/)
		} finally {
			await app.close()
		}
	})

	it("fires at 03:00 Manila and not earlier", async () => {
		jest.useFakeTimers({
			now: new Date("2026-12-01T18:59:50Z"),
			doNotFake: ["nextTick", "setImmediate"],
		})
		const runOnce = jest.fn().mockResolvedValue({ ranAt: new Date(), classes: [] })
		const moduleRef = await Test.createTestingModule({
			imports: [ScheduleModule.forRoot()],
			providers: [RetentionRunJob, { provide: RetentionService, useValue: { runOnce } }],
		}).compile()
		const app = moduleRef.createNestApplication()
		await app.init()
		try {
			// 18:59:50 UTC is 02:59:50 in Manila: ten seconds early.
			await jest.advanceTimersByTimeAsync(9_000)
			expect(runOnce).not.toHaveBeenCalled()

			// 19:00:00 UTC is 03:00 in Manila: the run starts.
			await jest.advanceTimersByTimeAsync(2_000)
			expect(runOnce).toHaveBeenCalledTimes(1)
		} finally {
			await app.close()
		}
	})
})
