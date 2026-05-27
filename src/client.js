import { BASE, DEFAULT_MODEL_SLUG, MODELS } from "./constants.js";
import { StreamParser } from "./stream.js";
import { injectTools } from "./tools.js";

/**
 * @typedef {import("./tools.js").ToolDefinition} ToolDefinition
 * @typedef {import("./tools.js").ToolCall} ToolCall
 */

/**
 * @typedef {Object} Chat
 * @property {string} id - Chat ID
 * @property {string} title - Chat title
 * @property {string} user_id - Owner user ID
 * @property {string} [leaf_message_id] - Latest message ID in the thread
 * @property {string} created_at - ISO creation timestamp
 * @property {string} updated_at - ISO update timestamp
 * @property {Message[]} [messages] - Chat messages (included in listChats response)
 */

/**
 * @typedef {Object} Message
 * @property {string} id - Message ID
 * @property {string} role - "user" or "assistant"
 * @property {string} content - Text content
 * @property {string} chat_id - Parent chat ID
 * @property {string} created_at - ISO timestamp
 * @property {string} [parent_message_id] - Parent message ID for threading
 */

/**
 * @typedef {Object} AskOptions
 * @property {string} content - Prompt text
 * @property {string} [modelSlug] - Model identifier (default from constants)
 * @property {"completion"} [mode] - Generation mode
 * @property {string|null} [parentMessageId] - Parent message for threading
 * @property {string[]} [addons] - Additional components
 * @property {string[]} [imageUuids] - Attached image UUIDs
 * @property {string} [chatId] - Target chat ID (falls back to instance.chatId)
 * @property {(token: string) => void} [onToken] - Streaming token callback
 * @property {ToolDefinition[]} [tools] - Tool definitions for function calling
 * @property {string} [toolInstruction] - Custom instruction for how to use tools
 */

/**
 * @typedef {Object} AskResult
 * @property {string} content - Complete response text
 * @property {{ tokensPerSecond?: number, msToFirstToken?: number }} stats
 * @property {ToolCall[]} [toolCalls] - Parsed tool calls (if tools were provided)
 */

/**
 * @typedef {Object} SessionData
 * @property {{ id: string, name: string, email: string }} user
 * @property {string} expires - ISO expiry timestamp
 */

export class LiquidAI {
	/** @type {string | undefined} */
	sessionToken;

	/** @type {string | undefined} */
	csrfToken;

	/** @type {string} */
	callbackUrl;

	/** @type {string | null} */
	chatId = null;

	/**
	 * @param {Object} [opts]
	 * @param {string} [opts.sessionToken] - Falls back to LIQUID_SESSION_TOKEN env
	 * @param {string} [opts.csrfToken] - Falls back to LIQUID_CSRF_TOKEN env
	 * @param {string} [opts.callbackUrl]
	 */
	constructor({ sessionToken, csrfToken, callbackUrl } = {}) {
		this.sessionToken = sessionToken || process.env.LIQUID_SESSION_TOKEN;
		this.csrfToken = csrfToken || process.env.LIQUID_CSRF_TOKEN;
		this.callbackUrl = callbackUrl || "https://playground.liquid.ai/";
	}

	/**
	 * Obtain a fresh session token via anonymous sign-in.
	 * No Playwright/browser needed — uses the NextAuth.js REST endpoints directly.
	 * @returns {Promise<void>}
	 */
	async login() {
		if (this.sessionToken) return;

		// 1. Get CSRF token (the response sets __Host-authjs.csrf-token cookie
		//    with a compound value: plainToken%7CHMAC)
		const csrfRes = await fetch(`${BASE}/api/auth/csrf`, {
			headers: { Referer: BASE, Origin: BASE },
		});
		const { csrfToken } = await csrfRes.json();
		this.csrfToken = csrfToken;

		// Extract the full cookie value (includes the HMAC hash)
		const csrfSetCookie = csrfRes.headers.get("set-cookie") || "";
		const csrfCookieMatch = csrfSetCookie.match(
			/__Host-authjs\.csrf-token=([^;]+)/,
		);
		const csrfCookieValue = csrfCookieMatch ? csrfCookieMatch[1] : csrfToken;

		// 2. Sign in anonymously with isAnonymous=true
		const body = new URLSearchParams({
			email: "",
			password: "",
			isAnonymous: "true",
			csrfToken,
			callbackUrl: "/chat",
		});

		const res = await fetch(`${BASE}/api/auth/callback/credentials`, {
			method: "POST",
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"X-Auth-Return-Redirect": "1",
				Cookie: `__Host-authjs.csrf-token=${csrfCookieValue}`,
				Referer: BASE,
				Origin: BASE,
			},
			body,
		});

		// 3. Extract session token from Set-Cookie
		const setCookie = res.headers.get("set-cookie");
		if (!setCookie) throw new Error("No Set-Cookie header in login response");

		const match = setCookie.match(/__Secure-authjs\.session-token=([^;]+)/);
		if (!match) throw new Error("No session token in login response cookies");

		this.sessionToken = match[1];
	}

	/**
	 * Build the Cookie header string.
	 * @returns {string}
	 */
	_cookie() {
		const parts = [`__Secure-authjs.session-token=${this.sessionToken}`];
		if (this.csrfToken) {
			parts.push(`__Host-authjs.csrf-token=${this.csrfToken}`);
		}
		if (this.callbackUrl) {
			parts.push(
				`__Secure-authjs.callback-url=${encodeURIComponent(this.callbackUrl)}`,
			);
		}
		return parts.join("; ");
	}

	/**
	 * Build default request headers.
	 * @param {Record<string, string>} [extra]
	 * @returns {Record<string, string>}
	 */
	_headers(extra = {}) {
		return {
			"Content-Type": "application/json",
			Cookie: this._cookie(),
			Referer: "https://playground.liquid.ai/chat",
			Origin: BASE,
			"User-Agent": "liquidai-web/1.0",
			...extra,
		};
	}

	/**
	 * Internal fetch helper with error handling.
	 * @param {string} path - API path (e.g. "/api/auth/session")
	 * @param {RequestInit} [opts]
	 * @returns {Promise<Response>}
	 */
	async _fetch(path, opts = {}) {
		if (!this.sessionToken) throw new Error("LIQUID_SESSION_TOKEN required");
		const res = await fetch(`${BASE}${path}`, {
			headers: this._headers(opts.headers),
			...opts,
		});
		if (!res.ok) {
			const body = await res.text().catch(() => "");
			throw new Error(`Liquid AI API error ${res.status}: ${body}`);
		}
		return res;
	}

	/**
	 * List available models.
	 * @returns {import("./constants.js").Model[]}
	 */
	static listModels() {
		return MODELS;
	}

	/**
	 * Get current session data.
	 * @returns {Promise<SessionData>}
	 */
	async getSession() {
		const res = await this._fetch("/api/auth/session", {
			headers: {
				Cookie: `__Secure-authjs.session-token=${this.sessionToken}`,
			},
		});
		return res.json();
	}

	/**
	 * List all chats for the authenticated user.
	 * @returns {Promise<Chat[]>}
	 */
	async listChats() {
		const ses = await this.getSession();
		const res = await this._fetch(`/api/chats?userId=${ses.user.id}`);
		const data = await res.json();
		return data.chats || [];
	}

	/**
	 * Create a new empty chat.
	 * @returns {Promise<Chat>}
	 */
	async createChat() {
		const ses = await this.getSession();
		const res = await this._fetch("/api/chats", {
			method: "POST",
			body: JSON.stringify({ userId: ses.user.id, title: "" }),
		});
		const data = await res.json();
		return data.newChat;
	}

	/**
	 * Get messages for a specific chat.
	 * @param {string} chatId
	 * @returns {Promise<Message[]>}
	 */
	async getMessages(chatId) {
		const res = await this._fetch(`/api/chats/${chatId}/messages`);
		const data = await res.json();
		return data.chat?.messages || data.messages || [];
	}

	/**
	 * Send a prompt and stream the response.
	 * @param {AskOptions} opts
	 * @returns {Promise<AskResult>}
	 */
	async ask({
		content,
		modelSlug = DEFAULT_MODEL_SLUG,
		mode = "completion",
		parentMessageId,
		addons = [],
		imageUuids = [],
		chatId,
		onToken,
		tools,
		toolInstruction,
	} = {}) {
		const cid = chatId || this.chatId;
		if (!cid) {
			throw new Error(
				"chatId required — set instance.chatId or pass chatId option",
			);
		}

		// Auto-fetch last message ID if parentMessageId not specified
		if (parentMessageId === undefined) {
			try {
				const msgs = await this.getMessages(cid);
				const last = msgs[msgs.length - 1];
				parentMessageId = last ? last.id : null;
			} catch {
				parentMessageId = null;
			}
		}

		const finalContent = tools
			? injectTools(content, tools, toolInstruction)
			: content;

		const res = await this._fetch(`/api/chats/${cid}/messages/stream`, {
			method: "POST",
			body: JSON.stringify({
				content: finalContent,
				modelSlug,
				parentMessageId,
				addons,
				mode,
				imageUuids,
			}),
		});

		const parser = new StreamParser({ onToken, parseTools: !!tools });
		const reader = res.body.getReader();
		const decoder = new TextDecoder();

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			parser.append(decoder.decode(value, { stream: true }));
		}

		parser.close();
		return parser.result();
	}
}
