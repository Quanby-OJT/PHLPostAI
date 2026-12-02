import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { KnowledgeGapsController } from "./knowledge-gaps.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({
	implement: jest.fn(() => ({ handler: jest.fn() })),
	ORPCError: class ORPCError extends Error {},
}))
jest.mock("@/config/api-versions.config", () => ({
	v1: { knowledge: { gaps: { list: {}, rebuild: {}, draft: {} } } },
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/common/rbac/rbac.service", () => ({ RbacService: jest.fn() }))
jest.mock("./knowledge-gaps.service", () => ({
	KnowledgeGapsService: class KnowledgeGapsService {},
}))

function permissionsOf(method: "list" | "rebuild" | "draft") {
	return Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, KnowledgeGapsController.prototype[method])
}

describe("KnowledgeGapsController (KB-3)", () => {
	it.each(["list", "rebuild"] as const)(
		"AC4: %s requires knowledge.gaps.view, so the RbacGuard answers 403 and audits",
		method => {
			expect(permissionsOf(method)).toEqual(["knowledge.gaps.view"])
		}
	)

	it("AC2: drafting also requires knowledge.articles.manage", () => {
		expect(permissionsOf("draft")).toEqual(["knowledge.gaps.view", "knowledge.articles.manage"])
	})
})
