import { oc } from "@orpc/contract"

import {
	CustomerChannelStatusSchema,
	CustomerChatRequestSchema,
	CustomerChatResultSchema,
	CustomerSessionLanguageSchema,
	CustomerSessionSchema,
	EndCustomerConversationRequestSchema,
	EndCustomerConversationResponseSchema,
	RequestPersonAfterFeedbackRequestSchema,
	RequestPersonAfterFeedbackResponseSchema,
	SetCustomerLanguageRequestSchema,
	StartCustomerSessionRequestSchema,
	SubmitCustomerFeedbackRequestSchema,
	SubmitCustomerFeedbackResponseSchema,
} from "./customer.schema.js"

/**
 * Public customer chat contract (conversation epic, CNV-1, Flow A).
 *
 * These are the only PUBLIC routes in v1: they carry no permission key and
 * authenticate with a Customer Session token in `x-customer-session`, not a
 * staff session. A missing, unknown, or idle-expired token is a 401 (AC5).
 *
 * The streaming sibling (`POST /v1/customer/chat/stream`, SSE) is a plain Nest
 * route rather than a contract route, for the same reason as the staff stream
 * and the corpus upload: oRPC is JSON-only (Tech Plan §5, D3).
 */
export const customerContract = {
	channelStatus: oc
		.route({
			method: "GET",
			path: "/customer/channel-status",
			summary: "Check widget availability",
			tags: ["Customer"],
		})
		.output(CustomerChannelStatusSchema),
	session: {
		start: oc
			.route({
				method: "POST",
				path: "/customer/session",
				summary: "Start an anonymous chat session",
				description:
					"Opens a Customer Session and returns its token once. The session carries no name, email, or phone, and lapses after a period of inactivity.",
				tags: ["Customer"],
			})
			.input(StartCustomerSessionRequestSchema)
			.output(CustomerSessionSchema),
		setLanguage: oc
			.route({
				method: "POST",
				path: "/customer/session/language",
				summary: "Change the chat language",
				description:
					"Stores the language the customer picked from the widget menu on their Customer Session. Later replies are written in it; a message clearly written in another supported language is still answered in that language.",
				tags: ["Customer"],
			})
			.input(SetCustomerLanguageRequestSchema)
			.output(CustomerSessionLanguageSchema),
	},
	chat: {
		send: oc
			.route({
				method: "POST",
				path: "/customer/chat/message",
				summary: "Ask a question (non-streamed)",
				description:
					'Answers from APPROVED knowledge articles only, naming the articles used. A question no approved content covers returns the grounded "I don\'t have that information" and invents nothing. Personal data in the question is masked before it is stored or traced.',
				tags: ["Customer"],
			})
			.input(CustomerChatRequestSchema)
			.output(CustomerChatResultSchema),
	},
	conversation: {
		end: oc
			.route({
				method: "POST",
				path: "/customer/conversations/end",
				summary: "End a customer conversation",
				description:
					"Closes a conversation owned by the Customer Session. Only a final grounded answer can be counted as resolved by AI.",
				tags: ["Customer"],
			})
			.input(EndCustomerConversationRequestSchema)
			.output(EndCustomerConversationResponseSchema),
		feedback: oc
			.route({
				method: "POST",
				path: "/customer/conversations/feedback",
				summary: "Rate a completed customer conversation",
				description:
					"Stores or replaces the customer's helpfulness rating. Optional comments are screened before storage.",
				tags: ["Customer"],
			})
			.input(SubmitCustomerFeedbackRequestSchema)
			.output(SubmitCustomerFeedbackResponseSchema),
		requestPersonAfterFeedback: oc
			.route({
				method: "POST",
				path: "/customer/conversations/feedback/person",
				summary: "Request a person after a negative rating",
				tags: ["Customer"],
			})
			.input(RequestPersonAfterFeedbackRequestSchema)
			.output(RequestPersonAfterFeedbackResponseSchema),
	},
}
