import { parseToolCalls } from "./tools.js";

/**
 * @typedef {import("./tools.js").ToolCall} ToolCall
 */

/**
 * @typedef {Object} StreamResult
 * @property {string} content - The complete accumulated text content
 * @property {StreamStats} stats - Generation statistics
 * @property {ToolCall[]} [toolCalls] - Parsed tool calls (if any)
 */

/**
 * @typedef {Object} StreamStats
 * @property {number} [tokensPerSecond] - Generation speed
 * @property {number} [msToFirstToken] - Time to first token in ms
 */

/**
 * @typedef {Object} StreamParserOptions
 * @property {(token: string) => void} [onToken] - Callback for each text delta
 * @property {boolean} [parseTools] - Whether to parse tool calls from output
 */

export class StreamParser {
	/** @type {string} */
	buf = "";

	/** @type {string} */
	content = "";

	/** @type {StreamStats} */
	stats = {};

	/** @type {((token: string) => void) | undefined} */
	onToken;

	/** @type {boolean} */
	parseTools;

	/** @param {StreamParserOptions} [opts] */
	constructor(opts = {}) {
		this.onToken = opts.onToken;
		this.parseTools = opts.parseTools ?? false;
	}

	/**
	 * Append a raw chunk from the stream and parse complete lines.
	 * @param {string} chunk
	 */
	append(chunk) {
		this.buf += chunk;
		const lines = this.buf.split("\n");
		this.buf = lines.pop() || "";
		for (const line of lines) {
			this._parseLine(line);
		}
	}

	/**
	 * Parse a single Vercel AI SDK data stream line.
	 * @param {string} line
	 */
	_parseLine(line) {
		if (!line.trim()) return;
		const ci = line.indexOf(":");
		if (ci === -1) return;
		const type = line.slice(0, ci);
		const raw = line.slice(ci + 1).trim();

		if (type === "0") {
			try {
				const token = JSON.parse(raw);
				this.content += token;
				this.onToken?.(token);
			} catch {
				// malformed JSON delta — skip
			}
		} else if (type === "8") {
			try {
				const [data] = JSON.parse(raw);
				if (data?.finalContent) this.content = data.finalContent;
				this.stats = {
					tokensPerSecond: data?.tokensPerSecond,
					msToFirstToken: data?.msToFirstToken,
				};
			} catch {
				// malformed JSON final — skip
			}
		}
	}

	/** Flush any remaining buffered data. */
	close() {
		if (this.buf.trim()) this._parseLine(this.buf);
		this.buf = "";
	}

	/**
	 * Return the accumulated result, optionally parsing tool calls.
	 * @returns {StreamResult}
	 */
	result() {
		if (this.parseTools) {
			const { text, toolCalls } = parseToolCalls(this.content);
			return { content: text, stats: this.stats, toolCalls };
		}
		return { content: this.content, stats: this.stats };
	}
}
