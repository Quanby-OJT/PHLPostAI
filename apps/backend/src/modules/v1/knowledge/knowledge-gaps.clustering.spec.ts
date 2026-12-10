import { closestMatch, clusterQuestions, cosine, meanVector } from "./knowledge-gaps.clustering"

const RENEW = [1, 0, 0]
const RENEW_CLOSE = [0.95, 0.1, 0]
const OFFICE = [0, 1, 0]

function question(text: string, vector: number[], category = "postal-id", language = "en") {
	return { text, vector, category, language }
}

describe("knowledge gap clustering (KB-3)", () => {
	it("measures cosine similarity", () => {
		expect(cosine([1, 0], [1, 0])).toBe(1)
		expect(cosine([1, 0], [0, 1])).toBe(0)
		expect(cosine([], [])).toBe(0)
		expect(
			meanVector([
				[1, 0],
				[0, 1],
			])
		).toEqual([0.5, 0.5])
	})

	it("groups similar wording and keeps different topics apart", () => {
		const clusters = clusterQuestions([
			question("How do I renew my Postal ID?", RENEW),
			question("Postal ID renewal steps?", RENEW_CLOSE),
			question("Where is the nearest post office?", OFFICE),
		])

		expect(clusters).toHaveLength(2)
		expect(clusters[0]).toEqual(
			expect.objectContaining({
				category: "postal-id",
				language: "en",
				questionCount: 2,
				examples: expect.arrayContaining([
					"How do I renew my Postal ID?",
					"Postal ID renewal steps?",
				]),
			})
		)
		expect(clusters[1]?.questionCount).toBe(1)
	})

	it("never mixes languages in one group", () => {
		const clusters = clusterQuestions([
			question("How do I renew?", RENEW, "postal-id", "en"),
			question("Paano mag-renew?", RENEW, "postal-id", "fil"),
		])

		expect(clusters).toHaveLength(2)
	})

	it("groups one topic even when questions were classified differently, using the most common category", () => {
		const clusters = clusterQuestions([
			question("How do I rent a PO Box?", OFFICE, "service-info"),
			question("PO Box requirements?", OFFICE, "other"),
			question("Can I get a PO Box here?", OFFICE, "service-info"),
		])

		expect(clusters).toHaveLength(1)
		expect(clusters[0]).toEqual(
			expect.objectContaining({ category: "service-info", questionCount: 3 })
		)
	})

	it("lists each example once, at most five, and labels the group with its most typical question", () => {
		const clusters = clusterQuestions(
			Array.from({ length: 8 }, (_, index) =>
				question(index < 3 ? "How do I renew?" : `Renew question ${index}`, RENEW)
			)
		)

		expect(clusters[0]?.questionCount).toBe(8)
		expect(clusters[0]?.examples).toHaveLength(5)
		expect(new Set(clusters[0]?.examples).size).toBe(5)
		expect(clusters[0]?.label).toBe("How do I renew?")
	})

	it("matches a group to the closest candidate that meets the threshold", () => {
		const candidates = [
			{ id: "office", centroid: OFFICE },
			{ id: "renew", centroid: RENEW_CLOSE },
		]

		expect(closestMatch(RENEW, candidates)?.id).toBe("renew")
		expect(closestMatch([0, 0, 1], candidates)).toBeNull()
	})
})
