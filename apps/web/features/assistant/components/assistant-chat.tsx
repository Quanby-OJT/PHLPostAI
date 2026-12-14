"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import {
	CUSTOMER_LANGUAGES,
	SCAM_SCREENSHOT_MAX_BYTES,
	SCAM_SCREENSHOT_MIME_TYPES,
	type CustomerAnswer,
	type CustomerAnswerSource,
	type CustomerLanguage,
	type ScamReportReceipt,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"

import {
	assessScamScreenshot,
	endConversation,
	getChannelStatus,
	RateLimitedError,
	requestHumanHandoff,
	requestPersonAfterFeedback,
	SESSION_STORAGE_KEY,
	setSessionLanguage,
	startSession,
	streamQuestion,
	submitCustomerFeedback,
	submitOfflineContact,
	watchAgentConversation,
	type AssistantStreamHandlers,
	type StoredSession,
} from "../api/assistant.client"
import {
	ASSISTANT_COPY,
	HANDOFF_REASONS,
	LANGUAGE_LABELS,
	type HandoffReason,
} from "../lib/assistant-copy"
import { MyDataPanel, type IssuedReference } from "./my-data-panel"
import { ScamReportAction } from "./scam-report-action"

/** TODO(CHN-1): replace with PHLPost's real privacy notice URL. */
const PRIVACY_NOTICE_URL = "/privacy"
const trustedLinkClass =
	"text-primary font-medium underline decoration-current/40 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2"

/** Per-tab chat state (CHN-1: the Conversation continues across page loads in one tab). */
const CHAT_STORAGE_KEY = "phlpost.assistant.chat"

function isCustomerLanguage(value: unknown): value is CustomerLanguage {
	return typeof value === "string" && (CUSTOMER_LANGUAGES as readonly string[]).includes(value)
}

interface Turn {
	id?: string
	sender: "customer" | "assistant" | "agent" | "system"
	content: string
	sources?: CustomerAnswerSource[]
	/** Set once the final frame lands; `uncertain` and `refusal` are not failures. */
	answerKind?: CustomerAnswer["answerKind"]
	streaming?: boolean
	scamSubmissionId?: string
	matchedScamPatternId?: string
	scamConversationId?: string
	scamReportReceipt?: ScamReportReceipt
}

interface StoredChat {
	accepted: boolean
	conversationId?: string
	turns: Turn[]
	handoffDone?: boolean
	agentJoined?: boolean
	agentResolved?: boolean
	contactCaptured?: boolean
	contactSubmitted?: boolean
	language?: CustomerLanguage
	feedbackConversationId?: string
	feedbackSubmitted?: boolean
	feedbackRating?: "yes" | "no"
	feedbackComment?: string
	personOfferUsed?: boolean
}

function readStoredSession(): StoredSession | null {
	try {
		const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY)
		if (!raw) return null
		const stored = JSON.parse(raw) as StoredSession
		return stored
	} catch {
		return null
	}
}

function storeSession(session: StoredSession): void {
	try {
		window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session))
	} catch {
		// Storage can be unavailable; the chat still works, it just won't survive a reload.
	}
}

function clearStoredSession(): void {
	try {
		window.sessionStorage.removeItem(SESSION_STORAGE_KEY)
	} catch {
		// See storeSession.
	}
}

function readStoredChat(): StoredChat | null {
	try {
		const raw = window.sessionStorage.getItem(CHAT_STORAGE_KEY)
		return raw ? (JSON.parse(raw) as StoredChat) : null
	} catch {
		return null
	}
}

function storeChat(chat: StoredChat): void {
	try {
		window.sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chat))
	} catch {
		// See storeSession.
	}
}

/**
 * The public customer chat widget (CHN-1).
 *
 * Acceptance criteria handled here: the AI notice and privacy link come before
 * the first message can be sent; the answer renders as it streams; the
 * conversation survives a reload in the same tab; a 429 becomes a "please
 * wait" notice with a countdown. A grounded "I don't have that information"
 * and a screening refusal are shown as ordinary assistant replies.
 */
export function AssistantChat() {
	const [ready, setReady] = useState(false)
	const [accepted, setAccepted] = useState(false)
	const [turns, setTurns] = useState<Turn[]>([])
	const [question, setQuestion] = useState("")
	const [scamMode, setScamMode] = useState(false)
	const [screenshot, setScreenshot] = useState<File | null>(null)
	const [conversationId, setConversationId] = useState<string | undefined>()
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [waitSeconds, setWaitSeconds] = useState(0)
	const [handoffDone, setHandoffDone] = useState(false)
	const [agentJoined, setAgentJoined] = useState(false)
	const [agentResolved, setAgentResolved] = useState(false)
	const [contactCaptured, setContactCaptured] = useState(false)
	const [contactSubmitted, setContactSubmitted] = useState(false)
	const [offlineContact, setOfflineContact] = useState("")
	const [handoffReason, setHandoffReason] = useState<HandoffReason>(HANDOFF_REASONS[0])
	const [handoffBusy, setHandoffBusy] = useState(false)
	const [ending, setEnding] = useState(false)
	const [endNotice, setEndNotice] = useState<string | null>(null)
	const [feedbackConversationId, setFeedbackConversationId] = useState<string | undefined>()
	const [feedbackSubmitted, setFeedbackSubmitted] = useState(false)
	const [feedbackNoticeVisible, setFeedbackNoticeVisible] = useState(false)
	const [feedbackRating, setFeedbackRating] = useState<"yes" | "no" | undefined>()
	const [feedbackComment, setFeedbackComment] = useState("")
	const [feedbackBusy, setFeedbackBusy] = useState(false)
	const [personOfferUsed, setPersonOfferUsed] = useState(false)
	const [channelEnabled, setChannelEnabled] = useState(true)
	const [welcomeText, setWelcomeText] = useState("")
	const [language, setLanguage] = useState<CustomerLanguage>("en")
	const [myDataOpen, setMyDataOpen] = useState(false)
	const [myDataReference, setMyDataReference] = useState<IssuedReference | null>(null)
	const endRef = useRef<HTMLDivElement>(null)
	const inputRef = useRef<HTMLInputElement>(null)
	const scamInputRef = useRef<HTMLTextAreaElement>(null)
	const screenshotPreviewRef = useRef<HTMLImageElement>(null)

	useEffect(() => {
		const preview = screenshotPreviewRef.current
		if (!screenshot || !preview || typeof URL.createObjectURL !== "function") return
		const url = URL.createObjectURL(screenshot)
		preview.src = url
		return () => {
			preview.removeAttribute("src")
			URL.revokeObjectURL(url)
		}
	}, [screenshot])

	// Restore this tab's chat after mount (not during render, to avoid a hydration mismatch).
	useEffect(() => {
		const stored = readStoredChat()
		const storedSession = readStoredSession()
		if (storedSession?.welcomeText) setWelcomeText(storedSession.welcomeText)
		if (stored) {
			setAccepted(stored.accepted)
			setConversationId(stored.conversationId)
			setTurns(stored.turns.filter(turn => !turn.streaming))
			setHandoffDone(stored.handoffDone ?? false)
			setAgentJoined(stored.agentJoined ?? false)
			setAgentResolved(stored.agentResolved ?? false)
			setContactCaptured(stored.contactCaptured ?? false)
			setContactSubmitted(stored.contactSubmitted ?? false)
			setFeedbackConversationId(stored.feedbackConversationId)
			setFeedbackSubmitted(stored.feedbackSubmitted ?? false)
			setFeedbackRating(stored.feedbackRating)
			setFeedbackComment(stored.feedbackComment ?? "")
			setPersonOfferUsed(stored.personOfferUsed ?? false)
			if (isCustomerLanguage(stored.language)) setLanguage(stored.language)
		}
		setReady(true)
	}, [])

	useEffect(() => {
		let alive = true
		const refresh = async () => {
			try {
				const status = await getChannelStatus()
				if (alive) {
					setChannelEnabled(status.enabled)
					setWelcomeText(status.welcomeText)
				}
			} catch (cause) {
				if (alive && cause instanceof ApiError && cause.status === 503) setChannelEnabled(false)
			}
		}
		void refresh()
		const timer = window.setInterval(() => void refresh(), 30_000)
		return () => {
			alive = false
			window.clearInterval(timer)
		}
	}, [])

	// Save the chat whenever a turn settles.
	useEffect(() => {
		if (!ready || busy) return
		storeChat({
			accepted,
			conversationId,
			turns,
			handoffDone,
			agentJoined,
			agentResolved,
			contactCaptured,
			contactSubmitted,
			feedbackConversationId,
			feedbackSubmitted,
			feedbackRating,
			feedbackComment,
			personOfferUsed,
			language,
		})
	}, [
		accepted,
		agentJoined,
		agentResolved,
		contactCaptured,
		contactSubmitted,
		feedbackConversationId,
		feedbackSubmitted,
		feedbackRating,
		feedbackComment,
		personOfferUsed,
		busy,
		conversationId,
		handoffDone,
		language,
		ready,
		turns,
	])

	useEffect(() => {
		if (!ready || !handoffDone || !conversationId) return
		const session = readStoredSession()
		if (!session) return
		const abort = new AbortController()
		let resolved = false
		void (async () => {
			while (!abort.signal.aborted && !resolved) {
				try {
					await watchAgentConversation(
						conversationId,
						session.sessionToken,
						{
							onMessage: message => {
								setTurns(previous =>
									previous.some(turn => turn.id === message.id)
										? previous
										: [
												...previous,
												{ id: message.id, sender: message.sender, content: message.content },
											]
								)
							},
							onStatus: status => {
								if (status === "agent_active") setAgentJoined(true)
								if (status === "contact_captured") {
									resolved = true
									setContactCaptured(true)
								}
								if (status === "resolved_by_agent") {
									resolved = true
									setAgentJoined(true)
									setAgentResolved(true)
								}
							},
						},
						abort.signal
					)
				} catch {
					if (abort.signal.aborted) break
				}
				if (!resolved && !abort.signal.aborted) {
					await new Promise(resolve => window.setTimeout(resolve, 1000))
				}
			}
		})()
		return () => abort.abort()
	}, [conversationId, handoffDone, ready])

	useEffect(() => {
		endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
	}, [turns])

	// "Please wait" countdown.
	useEffect(() => {
		if (waitSeconds <= 0) return
		const timer = window.setInterval(() => {
			setWaitSeconds(seconds => Math.max(0, seconds - 1))
		}, 1000)
		return () => window.clearInterval(timer)
	}, [waitSeconds > 0]) // eslint-disable-line react-hooks/exhaustive-deps

	useEffect(() => {
		if (!feedbackNoticeVisible) return
		const timer = window.setTimeout(() => setFeedbackNoticeVisible(false), 4000)
		return () => window.clearTimeout(timer)
	}, [feedbackNoticeVisible])

	// Keep keyboard focus in the box: after accepting, and after each answer.
	useEffect(() => {
		if (accepted && !busy && waitSeconds === 0 && !agentResolved && channelEnabled) {
			const composer = scamMode ? scamInputRef : inputRef
			composer.current?.focus()
		}
	}, [accepted, agentResolved, busy, channelEnabled, scamMode, waitSeconds])

	/** The stored session, or a freshly opened one in the chosen language. */
	const ensureSession = useCallback(
		async (forceNew = false): Promise<string> => {
			if (!forceNew) {
				const stored = readStoredSession()
				if (stored) return stored.sessionToken
			}
			const session = await startSession(language)
			storeSession({
				sessionToken: session.sessionToken,
				idleExpiresAt: session.idleExpiresAt,
				welcomeText: session.welcomeText,
			})
			if (session.welcomeText) setWelcomeText(session.welcomeText)
			return session.sessionToken
		},
		[language]
	)

	/** CNV-4: switch the fixed text now, and store the choice on the session for later replies. */
	const changeLanguage = useCallback(async (next: CustomerLanguage) => {
		setLanguage(next)
		setError(null)
		const stored = readStoredSession()
		if (!stored) return
		try {
			await setSessionLanguage(next, stored.sessionToken)
		} catch (caught) {
			if (caught instanceof ApiError && caught.status === 401) {
				clearStoredSession()
				return
			}
			setError(ASSISTANT_COPY[next].languageFailed)
		}
	}, [])

	const appendFinal = useCallback(
		(final: CustomerAnswer) => {
			setConversationId(final.conversationId)
			setTurns(previous => {
				const next = [...previous]
				const questionIndex = next.length - 2
				if (final.scamAssessment && next[questionIndex]?.sender === "customer") {
					next[questionIndex] = {
						sender: "customer",
						content: ASSISTANT_COPY[language].scamSubmitted,
					}
				}
				next[next.length - 1] = {
					sender: "assistant",
					content: final.answer,
					sources: final.sources,
					answerKind: final.answerKind,
					streaming: false,
					scamSubmissionId: final.scamSubmissionId,
					matchedScamPatternId: final.matchedScamPatternId,
					scamConversationId: final.scamSubmissionId ? final.conversationId : undefined,
				}
				return next
			})
		},
		[language]
	)

	function rememberScamReport(turn: Turn, receipt: ScamReportReceipt) {
		setTurns(previous =>
			previous.map(item =>
				item.scamSubmissionId === turn.scamSubmissionId
					? { ...item, scamReportReceipt: receipt }
					: item
			)
		)
		if (receipt.handoff && turn.scamConversationId === conversationId) {
			if (scamMode) {
				setQuestion("")
				setScreenshot(null)
				setScamMode(false)
			}
			setHandoffDone(true)
			if (receipt.handoff === "claimed") setAgentJoined(true)
			if (receipt.handoff === "contact_captured") setContactCaptured(true)
		}
	}

	const ask = useCallback(
		async (event: React.FormEvent) => {
			event.preventDefault()
			const asked = question.trim()
			const image = scamMode ? screenshot : null
			if (
				!accepted ||
				(!asked && !image) ||
				busy ||
				handoffBusy ||
				waitSeconds > 0 ||
				agentResolved ||
				contactCaptured ||
				!channelEnabled
			)
				return

			setQuestion("")
			setScreenshot(null)
			setError(null)
			setEndNotice(null)
			setBusy(true)
			setTurns(previous => [
				...previous,
				{ sender: "customer", content: scamMode ? ASSISTANT_COPY[language].scamSubmitted : asked },
				{ sender: "assistant", content: "", streaming: true },
			])
			const input = { query: asked, ...(scamMode && { intent: "scam" as const }) }

			const handlers: AssistantStreamHandlers = {
				onToken: (delta: string) =>
					setTurns(previous => {
						const next = [...previous]
						const last = next[next.length - 1]
						if (last) next[next.length - 1] = { ...last, content: last.content + delta }
						return next
					}),
				onFinal: appendFinal,
				onAgentMode: result => {
					setConversationId(result.conversationId)
					setHandoffDone(true)
					setContactCaptured(result.status === "contact_captured")
					setAgentJoined(result.status === "claimed")
					setTurns(previous => previous.filter(turn => !turn.streaming))
				},
			}
			const send = async (token: string, activeConversation?: string) => {
				if (!image) {
					await streamQuestion({ ...input, conversationId: activeConversation }, token, handlers)
					return
				}
				const result = await assessScamScreenshot(image, token, activeConversation)
				if ("unreadable" in result) {
					setTurns(previous => [
						...previous.slice(0, -1),
						{ sender: "assistant", content: ASSISTANT_COPY[language].scamScreenshotUnreadable },
					])
				} else if ("agentMode" in result) {
					handlers.onAgentMode?.(result)
				} else {
					handlers.onFinal(result)
				}
			}

			try {
				const hadSession = readStoredSession() !== null
				const token = await ensureSession()
				if (!hadSession) setConversationId(undefined)
				try {
					await send(token, hadSession ? conversationId : undefined)
				} catch (streamError) {
					// An idle-expired or unknown session is recoverable exactly once:
					// open a new session and ask again. A second 401 is a real error.
					if (streamError instanceof ApiError && streamError.status === 401) {
						const freshToken = await ensureSession(true)
						setConversationId(undefined)
						await send(freshToken)
					} else {
						throw streamError
					}
				}
			} catch (caught) {
				if (caught instanceof RateLimitedError) {
					// Drop both bubbles and give the question back so nothing is lost.
					setTurns(previous => previous.slice(0, -2))
					setQuestion(asked)
					setScreenshot(image)
					setWaitSeconds(caught.retryAfterSeconds)
				} else {
					setTurns(previous => previous.slice(0, image ? -2 : -1))
					setError(
						caught instanceof ApiError ? caught.message : ASSISTANT_COPY[language].unavailable
					)
				}
			} finally {
				setBusy(false)
			}
		},
		[
			accepted,
			agentResolved,
			contactCaptured,
			appendFinal,
			busy,
			channelEnabled,
			conversationId,
			ensureSession,
			handoffBusy,
			language,
			question,
			scamMode,
			screenshot,
			waitSeconds,
		]
	)

	const requestAgent = useCallback(
		async (event: React.FormEvent) => {
			event.preventDefault()
			if (!conversationId || busy || handoffBusy || handoffDone) return
			setHandoffBusy(true)
			setError(null)
			try {
				const sessionToken = await ensureSession()
				const result = await requestHumanHandoff({
					conversationId,
					reason: handoffReason,
					sessionToken,
				})
				if (scamMode) {
					setQuestion("")
					setScreenshot(null)
					setScamMode(false)
				}
				setHandoffDone(true)
				setContactCaptured(result.status === "contact_captured")
				setAgentJoined(result.status === "claimed")
			} catch (caught) {
				setError(
					caught instanceof ApiError ? caught.message : ASSISTANT_COPY[language].handoffFailed
				)
			} finally {
				setHandoffBusy(false)
			}
		},
		[
			busy,
			conversationId,
			ensureSession,
			handoffBusy,
			handoffDone,
			handoffReason,
			language,
			scamMode,
		]
	)

	const saveOfflineContact = useCallback(
		async (event: React.FormEvent<HTMLFormElement>) => {
			event.preventDefault()
			if (!conversationId || contactSubmitted || handoffBusy) return
			const submitter = (event.nativeEvent as SubmitEvent).submitter
			const skipContact =
				submitter instanceof HTMLButtonElement && submitter.name === "skip-contact"
			setHandoffBusy(true)
			setError(null)
			try {
				const sessionToken = await ensureSession()
				await submitOfflineContact({
					conversationId,
					contact: skipContact ? undefined : offlineContact.trim() || undefined,
					sessionToken,
				})
				setContactSubmitted(true)
			} catch (caught) {
				setError(
					caught instanceof ApiError ? caught.message : ASSISTANT_COPY[language].contactFailed
				)
			} finally {
				setHandoffBusy(false)
			}
		},
		[contactSubmitted, conversationId, ensureSession, handoffBusy, language, offlineContact]
	)

	const endChat = useCallback(async () => {
		if (!conversationId || busy || ending) return

		// A captured-contact or agent-resolved handoff is already terminal on the
		// server. Let the customer close its transcript in this widget without
		// attempting to change the handoff state or discard the recorded request.
		if (handoffDone) {
			const handoffIsClosed = agentResolved || (contactCaptured && contactSubmitted)
			if (!handoffIsClosed) return
			setConversationId(undefined)
			setTurns([])
			setHandoffDone(false)
			setAgentJoined(false)
			setAgentResolved(false)
			setContactCaptured(false)
			setContactSubmitted(false)
			setOfflineContact("")
			setFeedbackConversationId(undefined)
			setFeedbackSubmitted(false)
			setFeedbackNoticeVisible(false)
			setFeedbackRating(undefined)
			setFeedbackComment("")
			setPersonOfferUsed(false)
			setEndNotice(null)
			return
		}

		if (contactCaptured) return
		setEnding(true)
		setError(null)
		try {
			const sessionToken = await ensureSession()
			await endConversation({ conversationId, sessionToken })
			setFeedbackConversationId(conversationId)
			setFeedbackSubmitted(false)
			setFeedbackNoticeVisible(false)
			setFeedbackRating(undefined)
			setFeedbackComment("")
			setPersonOfferUsed(false)
			setConversationId(undefined)
			setEndNotice(null)
		} catch (caught) {
			setError(
				caught instanceof ApiError ? caught.message : "We couldn't end this chat. Please try again."
			)
		} finally {
			setEnding(false)
		}
	}, [
		agentResolved,
		busy,
		contactCaptured,
		contactSubmitted,
		conversationId,
		ending,
		ensureSession,
		handoffDone,
	])

	const sendFeedback = useCallback(async () => {
		if (!feedbackConversationId || !feedbackRating || feedbackBusy) return
		setFeedbackBusy(true)
		setError(null)
		try {
			const sessionToken = await ensureSession()
			await submitCustomerFeedback({
				conversationId: feedbackConversationId,
				rating: feedbackRating,
				comment: feedbackComment.trim() || undefined,
				sessionToken,
			})
			setFeedbackSubmitted(true)
			setFeedbackNoticeVisible(true)
		} catch (caught) {
			setError(
				caught instanceof ApiError
					? caught.message
					: "We couldn't save your rating. Please try again."
			)
		} finally {
			setFeedbackBusy(false)
		}
	}, [ensureSession, feedbackBusy, feedbackComment, feedbackConversationId, feedbackRating])

	const requestPersonFromFeedback = useCallback(async () => {
		if (!feedbackConversationId || personOfferUsed || feedbackBusy) return
		setFeedbackBusy(true)
		setError(null)
		try {
			const sessionToken = await ensureSession()
			const result = await requestPersonAfterFeedback({
				conversationId: feedbackConversationId,
				sessionToken,
			})
			setPersonOfferUsed(true)
			setFeedbackConversationId(undefined)
			setConversationId(result.conversationId)
			setHandoffDone(true)
			setAgentJoined(result.status === "claimed")
			setContactCaptured(result.status === "contact_captured")
			setEndNotice("A person has been requested. You can add a message while you wait.")
		} catch (caught) {
			setError(
				caught instanceof ApiError
					? caught.message
					: "We couldn't request a person. Please try again."
			)
		} finally {
			setFeedbackBusy(false)
		}
	}, [ensureSession, feedbackBusy, feedbackConversationId, personOfferUsed])

	// Embedded in the widget iframe: Esc is delivered here, not to the host page, so ask the parent to close.
	useEffect(() => {
		const onWidgetMessage = (event: MessageEvent) => {
			if (event.source !== window.parent) return
			if (event.data?.type === "phlpost-widget-end-chat") void endChat()
		}
		window.addEventListener("message", onWidgetMessage)
		if (window.parent === window) {
			return () => window.removeEventListener("message", onWidgetMessage)
		}
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") window.parent.postMessage({ type: "phlpost-widget-close" }, "*")
		}
		document.addEventListener("keydown", onKeyDown)
		return () => {
			window.removeEventListener("message", onWidgetMessage)
			document.removeEventListener("keydown", onKeyDown)
		}
	}, [endChat])

	if (!ready) return null

	const copy = ASSISTANT_COPY[language]

	return (
		<div
			lang={language}
			className="fixed inset-0 mx-auto flex max-w-3xl flex-col gap-3 overflow-hidden p-3 sm:p-4"
		>
			<header className="flex items-start justify-between gap-3 border-b pb-3">
				<div>
					<h1 className="text-xl font-semibold">PHLPost Assistant</h1>
					<p className="text-sm">
						{copy.aiNotice}{" "}
						<a
							href={PRIVACY_NOTICE_URL}
							target="_blank"
							rel="noopener noreferrer"
							className={trustedLinkClass}
						>
							{copy.privacyNotice}
						</a>
					</p>
				</div>
				<div className="flex shrink-0 flex-col items-end gap-1">
					<label htmlFor="assistant-language" className="text-muted-foreground text-xs font-medium">
						{copy.language}
					</label>
					<select
						id="assistant-language"
						value={language}
						onChange={event => {
							if (isCustomerLanguage(event.target.value)) void changeLanguage(event.target.value)
						}}
						disabled={busy}
						className="bg-background min-h-9 rounded-md border px-2.5 text-xs font-medium"
					>
						{CUSTOMER_LANGUAGES.map(code => (
							<option key={code} value={code} lang={code}>
								{LANGUAGE_LABELS[code]}
							</option>
						))}
					</select>
					{accepted ? (
						<button
							type="button"
							onClick={() => setMyDataOpen(open => !open)}
							aria-expanded={myDataOpen}
							className="text-primary text-xs underline underline-offset-2"
						>
							My data
						</button>
					) : null}
				</div>
			</header>

			{accepted && myDataOpen ? (
				<MyDataPanel
					getSessionToken={ensureSession}
					refreshSessionToken={async () => {
						const token = await ensureSession(true)
						setConversationId(undefined)
						return token
					}}
					onClose={() => setMyDataOpen(false)}
					cachedReference={myDataReference}
					onReferenceIssued={setMyDataReference}
				/>
			) : null}

			{!accepted ? (
				<section
					aria-labelledby="ai-notice-title"
					className="bg-muted space-y-4 overflow-y-auto rounded-lg border p-4 text-sm"
				>
					<h2 id="ai-notice-title" className="text-base font-semibold">
						{copy.beforeStartTitle}
					</h2>
					<p>{copy.beforeStartBody}</p>
					<p>
						{copy.privacyPrefix}
						<a
							href={PRIVACY_NOTICE_URL}
							target="_blank"
							rel="noopener noreferrer"
							className={trustedLinkClass}
						>
							{copy.privacyLink}
						</a>
						.
					</p>
					<button
						type="button"
						onClick={() => setAccepted(true)}
						className="bg-primary text-primary-foreground focus-visible:ring-ring min-h-11 rounded-lg px-5 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
					>
						{copy.accept}
					</button>
				</section>
			) : (
				<>
					<div
						role="log"
						aria-label={copy.conversation}
						aria-live="polite"
						aria-relevant="additions text"
						className="flex-1 space-y-4 overflow-y-auto"
					>
						{turns.length === 0 ? (
							<p className="mt-16 text-center text-sm">{welcomeText || copy.emptyPrompt}</p>
						) : (
							turns.map((turn, index) => (
								<div
									key={index}
									className={`flex ${turn.sender === "customer" ? "justify-end" : "justify-start"}`}
								>
									<div
										className={`max-w-[90%] rounded-lg px-4 py-2 text-sm sm:max-w-prose ${
											turn.sender === "customer"
												? "bg-primary text-primary-foreground"
												: turn.sender === "system"
													? "bg-muted/60 border border-dashed"
													: "bg-muted border"
										}`}
									>
										<span
											className={
												turn.sender === "agent" || turn.sender === "system"
													? "text-muted-foreground text-xs font-medium"
													: "sr-only"
											}
										>
											{turn.sender === "customer"
												? copy.youSaid
												: turn.sender === "agent"
													? copy.agentLabel
													: turn.sender === "system"
														? "Support update"
														: copy.assistantSaid}
										</span>
										<p className="wrap-anywhere whitespace-pre-wrap">
											{turn.content}
											{turn.streaming && turn.content === "" ? "…" : null}
										</p>

										{turn.sources && turn.sources.length > 0 ? (
											<div className="mt-3 border-t pt-2">
												<p className="text-xs font-medium">{copy.sources}</p>
												<ul className="mt-1 list-inside list-disc text-xs">
													{turn.sources.map(source => (
														<li key={source.articleId}>{source.title}</li>
													))}
												</ul>
											</div>
										) : null}
										{turn.scamSubmissionId && turn.matchedScamPatternId && (
											<div className="mt-2 text-sm">
												<a
													className={trustedLinkClass}
													href={`#scam-pattern-${turn.scamSubmissionId}`}
												>
													{copy.viewScamPattern}
												</a>
												<p
													id={`scam-pattern-${turn.scamSubmissionId}`}
													tabIndex={-1}
													className="mt-1 hidden break-all target:block"
												>
													{copy.scamPatternReference} <strong>{turn.matchedScamPatternId}</strong>
												</p>
											</div>
										)}
										{turn.scamSubmissionId && (
											<ScamReportAction
												key={turn.scamSubmissionId}
												submissionId={turn.scamSubmissionId}
												language={language}
												receipt={turn.scamReportReceipt}
												canRequestAgent={
													!!conversationId &&
													turn.scamConversationId === conversationId &&
													!handoffDone &&
													!agentResolved
												}
												onReported={receipt => rememberScamReport(turn, receipt)}
												getToken={() => readStoredSession()?.sessionToken}
											/>
										)}
									</div>
								</div>
							))
						)}
						<div ref={endRef} />
					</div>

					{handoffDone ? (
						contactCaptured ? (
							<section role="status" className="rounded-lg border p-3 text-sm">
								<p>{contactSubmitted ? copy.contactSaved : copy.handoffOffline}</p>
								{!contactSubmitted && (
									<form
										onSubmit={saveOfflineContact}
										className="mt-3 flex flex-wrap items-end gap-2"
									>
										<label className="min-w-0 flex-1">
											<span className="mb-1 block">{copy.contactLabel}</span>
											<input
												value={offlineContact}
												onChange={event => setOfflineContact(event.target.value)}
												type="text"
												maxLength={254}
												autoComplete="email"
												className="bg-background min-h-10 w-full rounded-lg border px-3"
											/>
										</label>
										<button
											type="submit"
											disabled={handoffBusy}
											className="bg-primary text-primary-foreground min-h-10 rounded-lg px-3 disabled:opacity-50"
										>
											{handoffBusy ? copy.requestingHandoff : copy.saveContact}
										</button>
										<button
											type="submit"
											name="skip-contact"
											disabled={handoffBusy}
											className="min-h-10 px-2 underline disabled:opacity-50"
										>
											{copy.skipContact}
										</button>
									</form>
								)}
							</section>
						) : (
							<p role="status" className="rounded-lg border p-3 text-sm">
								{agentResolved
									? copy.handoffResolved
									: agentJoined
										? copy.handoffJoined
										: copy.handoffQueued}
							</p>
						)
					) : conversationId && turns.length > 0 ? (
						<form onSubmit={requestAgent} className="flex flex-wrap items-end gap-2 border-t pt-3">
							<label className="min-w-0 flex-1 text-sm">
								<span className="mb-1 block">{copy.needPerson}</span>
								<select
									value={handoffReason}
									onChange={event => setHandoffReason(event.target.value as HandoffReason)}
									className="bg-background min-h-11 w-full rounded-lg border px-3"
								>
									{HANDOFF_REASONS.map(reason => (
										<option key={reason} value={reason}>
											{copy.handoffReasons[reason]}
										</option>
									))}
								</select>
							</label>
							<button
								type="submit"
								className="bg-secondary text-secondary-foreground min-h-11 rounded-lg px-4 text-sm font-medium disabled:opacity-50"
								disabled={handoffBusy || busy}
							>
								{handoffBusy ? copy.requestingHandoff : copy.confirmHandoff}
							</button>
						</form>
					) : null}

					{conversationId &&
					turns.length > 0 &&
					(!handoffDone || agentResolved || (contactCaptured && contactSubmitted)) ? (
						<div className="flex justify-end">
							<button
								type="button"
								onClick={endChat}
								className="text-muted-foreground min-h-9 px-3 text-sm underline underline-offset-2 disabled:opacity-50"
								disabled={ending || busy || handoffBusy}
							>
								{ending ? copy.endingChat : copy.endChat}
							</button>
						</div>
					) : null}

					{endNotice ? (
						<p role="status" className="rounded-lg border p-3 text-sm">
							{endNotice}
						</p>
					) : null}

					{feedbackConversationId ? (
						<section aria-label="Chat rating" className="space-y-3 rounded-lg border p-3">
							{feedbackSubmitted ? (
								<>
									{feedbackNoticeVisible ? (
										<p role="status" className="text-sm">
											Thanks for your feedback.
										</p>
									) : null}
									{feedbackRating === "no" && !personOfferUsed ? (
										<div className="space-y-2">
											<p className="text-sm">Would you like a person to help?</p>
											<button
												type="button"
												onClick={requestPersonFromFeedback}
												disabled={feedbackBusy}
												className="bg-secondary text-secondary-foreground min-h-11 rounded-lg px-4 text-sm font-medium disabled:opacity-50"
											>
												{feedbackBusy ? copy.requestingHandoff : "Request a person"}
											</button>
										</div>
									) : null}
									<button
										type="button"
										onClick={() => {
											setFeedbackSubmitted(false)
											setFeedbackNoticeVisible(false)
										}}
										className="text-muted-foreground min-h-9 px-2 text-sm underline underline-offset-2"
									>
										Change rating
									</button>
								</>
							) : (
								<>
									<p className="text-sm font-medium">Did this help?</p>
									<div className="flex gap-2">
										<button
											type="button"
											aria-pressed={feedbackRating === "yes"}
											onClick={() => setFeedbackRating("yes")}
											className="aria-pressed:bg-secondary min-h-11 rounded-lg border px-4 text-sm"
										>
											Yes
										</button>
										<button
											type="button"
											aria-pressed={feedbackRating === "no"}
											onClick={() => setFeedbackRating("no")}
											className="aria-pressed:bg-secondary min-h-11 rounded-lg border px-4 text-sm"
										>
											No
										</button>
									</div>
									<label className="block space-y-1 text-sm">
										<span>Comment (optional)</span>
										<textarea
											value={feedbackComment}
											onChange={event => setFeedbackComment(event.target.value)}
											maxLength={2000}
											rows={3}
											className="min-h-20 w-full rounded-lg border px-3 py-2"
										/>
									</label>
									<button
										type="button"
										onClick={sendFeedback}
										disabled={!feedbackRating || feedbackBusy}
										className="bg-primary text-primary-foreground min-h-11 rounded-lg px-4 text-sm font-medium disabled:opacity-50"
									>
										{feedbackBusy ? "Saving…" : "Send rating"}
									</button>
								</>
							)}
						</section>
					) : null}

					{waitSeconds > 0 ? (
						<p role="status" className="rounded-lg border p-3 text-sm">
							{copy.tooQuick(waitSeconds)}
						</p>
					) : null}

					{error ? (
						<p role="alert" className="text-destructive text-sm">
							{error}
						</p>
					) : null}
					{!channelEnabled ? (
						<p role="status" className="rounded-lg border p-3 text-sm">
							The assistant is unavailable right now. Please try again later.
						</p>
					) : null}

					<div className="space-y-2 border-t pt-2">
						<button
							type="button"
							aria-pressed={scamMode}
							onClick={() => {
								setQuestion("")
								setScreenshot(null)
								setError(null)
								setScamMode(mode => !mode)
							}}
							disabled={busy || handoffBusy || waitSeconds > 0 || handoffDone || !channelEnabled}
							className="focus-visible:ring-ring aria-pressed:bg-secondary min-h-11 rounded-lg border px-3 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
						>
							{copy.scamEntry}
						</button>
						{scamMode && (
							<div className="bg-muted/40 min-w-0 space-y-3 rounded-xl border p-3 sm:p-4">
								<input
									id="scam-screenshot"
									type="file"
									accept={SCAM_SCREENSHOT_MIME_TYPES.join(",")}
									className="peer sr-only"
									disabled={
										busy || handoffBusy || waitSeconds > 0 || agentResolved || !channelEnabled
									}
									onChange={event => {
										const file = event.currentTarget.files?.[0]
										if (!file) return
										event.currentTarget.value = ""
										setScreenshot(null)
										if (!(SCAM_SCREENSHOT_MIME_TYPES as readonly string[]).includes(file.type)) {
											setError(copy.scamScreenshotInvalidType)
											return
										}
										if (file.size > SCAM_SCREENSHOT_MAX_BYTES) {
											setError(copy.scamScreenshotTooLarge)
											return
										}
										setError(null)
										setQuestion("")
										setScreenshot(file)
									}}
								/>
								<label
									htmlFor="scam-screenshot"
									className="bg-background hover:bg-muted peer-focus-visible:ring-ring inline-flex min-h-11 cursor-pointer items-center rounded-md border px-3 py-2 text-sm font-medium peer-focus-visible:ring-2 peer-disabled:cursor-not-allowed peer-disabled:opacity-50"
								>
									{copy.scamScreenshot}
								</label>
								{screenshot && (
									<div className="bg-card flex min-w-0 flex-wrap items-center gap-3 rounded-lg border p-2 text-sm">
										{/* Render the local object URL without passing it to the image optimizer. */}
										{/* eslint-disable-next-line @next/next/no-img-element */}
										<img
											ref={screenshotPreviewRef}
											alt=""
											className="bg-muted h-20 w-24 shrink-0 rounded-md border object-contain"
										/>
										<div className="min-w-0 grow basis-32" role="status">
											<p className="font-medium">{copy.scamScreenshotSelected}</p>
											<p className="text-muted-foreground text-xs wrap-anywhere">
												{screenshot.name}
											</p>
										</div>
										<button
											type="button"
											className="text-primary min-h-11 rounded px-2 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
											disabled={busy}
											onClick={() => setScreenshot(null)}
										>
											{copy.scamScreenshotRemove}
										</button>
									</div>
								)}
							</div>
						)}
						<form onSubmit={ask} className="flex items-end gap-2">
							<label className="sr-only" htmlFor="assistant-question">
								{scamMode ? copy.scamPlaceholder : copy.questionLabel}
							</label>
							{scamMode ? (
								<textarea
									ref={scamInputRef}
									id="assistant-question"
									value={question}
									onChange={event => {
										setQuestion(event.target.value)
										setScreenshot(null)
									}}
									placeholder={copy.scamPlaceholder}
									maxLength={4000}
									rows={3}
									className="focus-visible:ring-ring min-h-11 min-w-0 flex-1 resize-none rounded-lg border px-4 py-2 text-base focus-visible:ring-2 focus-visible:outline-none sm:text-sm"
									disabled={
										busy ||
										handoffBusy ||
										waitSeconds > 0 ||
										agentResolved ||
										contactCaptured ||
										!channelEnabled
									}
								/>
							) : (
								<input
									ref={inputRef}
									id="assistant-question"
									value={question}
									onChange={event => setQuestion(event.target.value)}
									placeholder={copy.questionPlaceholder}
									autoComplete="off"
									maxLength={1000}
									className="focus-visible:ring-ring min-h-11 min-w-0 flex-1 rounded-lg border px-4 py-2 text-base focus-visible:ring-2 focus-visible:outline-none sm:text-sm"
									disabled={
										busy ||
										handoffBusy ||
										waitSeconds > 0 ||
										agentResolved ||
										contactCaptured ||
										!channelEnabled
									}
								/>
							)}
							<button
								type="submit"
								className="bg-primary text-primary-foreground focus-visible:ring-ring min-h-11 rounded-lg px-5 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50"
								disabled={
									busy ||
									handoffBusy ||
									waitSeconds > 0 ||
									agentResolved ||
									!channelEnabled ||
									(question.trim() === "" && !(scamMode && screenshot))
								}
							>
								{busy ? copy.asking : scamMode ? copy.scamAsk : copy.ask}
							</button>
						</form>
					</div>
				</>
			)}
		</div>
	)
}
