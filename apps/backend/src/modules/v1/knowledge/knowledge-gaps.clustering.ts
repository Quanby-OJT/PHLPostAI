/**
 * KB-3 grouping: simple threshold clustering over the template embeddings of masked
 * questions (no new model). Pure functions so the grouping is testable without a provider.
 */

/**
 * Cosine similarity at or above this puts two questions in the same group. Reworded
 * questions on one topic score about 0.6 to 0.9 with the template embedding model;
 * unrelated questions score well below.
 */
export const SIMILARITY_THRESHOLD = 0.6
/** Stricter match to a group in progress or resolved, so a new topic is not absorbed by an old one. */
export const KNOWN_GROUP_THRESHOLD = 0.75
export const MAX_EXAMPLES = 5
const MAX_LABEL_LENGTH = 120

export interface EmbeddedQuestion {
	text: string
	category: string
	language: string
	vector: readonly number[]
}

export interface QuestionCluster {
	category: string
	language: string
	label: string
	questionCount: number
	examples: string[]
	centroid: number[]
}

export function cosine(a: readonly number[], b: readonly number[]): number {
	if (a.length === 0 || a.length !== b.length) return 0
	let dot = 0
	let normA = 0
	let normB = 0
	for (let index = 0; index < a.length; index += 1) {
		const x = a[index] ?? 0
		const y = b[index] ?? 0
		dot += x * y
		normA += x * x
		normB += y * y
	}
	return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB)
}

export function meanVector(vectors: readonly (readonly number[])[]): number[] {
	const first = vectors[0]
	if (!first) return []
	const sum = new Array<number>(first.length).fill(0)
	for (const vector of vectors) {
		for (let index = 0; index < sum.length; index += 1) sum[index]! += vector[index] ?? 0
	}
	return sum.map(value => value / vectors.length)
}

/** The most frequent value; ties go to the one seen first. */
function mostCommon(values: readonly string[]): string {
	const counts = new Map<string, number>()
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
	let best = values[0] ?? "other"
	for (const [value, count] of counts) if (count > (counts.get(best) ?? 0)) best = value
	return best
}

function normalized(text: string): string {
	return text.trim().replace(/\s+/g, " ").toLocaleLowerCase()
}

function shorten(text: string): string {
	const clean = text.trim().replace(/\s+/g, " ")
	return clean.length > MAX_LABEL_LENGTH ? `${clean.slice(0, MAX_LABEL_LENGTH - 1)}…` : clean
}

/**
 * Groups questions within one language, joining each question to the most similar
 * group whose centroid meets the threshold, or starting a new group. Category is not
 * a boundary, since the same topic can be classified differently; a group takes its
 * most common category. Largest groups first; the label is the question closest to
 * the group's centroid.
 */
export function clusterQuestions(
	questions: readonly EmbeddedQuestion[],
	threshold = SIMILARITY_THRESHOLD
): QuestionCluster[] {
	const groups: { language: string; members: EmbeddedQuestion[] }[] = []
	// Running sums: cosine ignores scale, so a sum compares like the mean without recomputing it.
	const sums: number[][] = []

	for (const question of questions) {
		let best = -1
		let bestScore = threshold
		groups.forEach((group, index) => {
			if (group.language !== question.language) return
			const score = cosine(sums[index] ?? [], question.vector)
			if (score >= bestScore) {
				best = index
				bestScore = score
			}
		})
		if (best === -1) {
			groups.push({ language: question.language, members: [question] })
			sums.push([...question.vector])
		} else {
			groups[best]!.members.push(question)
			const sum = sums[best]!
			question.vector.forEach((value, position) => {
				sum[position] = (sum[position] ?? 0) + value
			})
		}
	}

	return groups
		.map((group, index) => {
			const centroid = (sums[index] ?? []).map(value => value / group.members.length)
			const ranked = [...group.members].sort(
				(a, b) => cosine(centroid, b.vector) - cosine(centroid, a.vector)
			)
			const examples: string[] = []
			const seen = new Set<string>()
			for (const member of ranked) {
				const key = normalized(member.text)
				if (seen.has(key)) continue
				seen.add(key)
				examples.push(member.text.trim())
				if (examples.length === MAX_EXAMPLES) break
			}
			return {
				category: mostCommon(group.members.map(member => member.category)),
				language: group.language,
				label: shorten(ranked[0]?.text ?? ""),
				questionCount: group.members.length,
				examples,
				centroid,
			}
		})
		.sort((a, b) => b.questionCount - a.questionCount)
}

/** The candidate most similar to the centroid, if any meets the threshold. */
export function closestMatch<T extends { centroid: readonly number[] }>(
	centroid: readonly number[],
	candidates: readonly T[],
	threshold = SIMILARITY_THRESHOLD
): T | null {
	let best: T | null = null
	let bestScore = threshold
	for (const candidate of candidates) {
		const score = cosine(centroid, candidate.centroid)
		if (score >= bestScore) {
			best = candidate
			bestScore = score
		}
	}
	return best
}
