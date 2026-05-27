/**
 * @typedef {Object} ToolParameter
 * @property {string} name - Parameter name
 * @property {"string"|"number"|"integer"|"boolean"|"object"|"array"} type - JSON Schema type
 * @property {string} [description] - Description of the parameter
 * @property {boolean} [optional] - Whether the parameter is optional
 */

/**
 * @typedef {Object} ToolDefinition
 * @property {string} name - Function name
 * @property {string} description - Description of what the function does
 * @property {ToolParameter[]} [parameters] - Ordered list of parameters
 */

/**
 * @typedef {Object} ToolCall
 * @property {string} name - The function name
 * @property {Record<string, unknown>} arguments - Parsed arguments
 * @property {string} raw - Raw tool call text
 */

const TOOL_LIST_START = "<|tool_list_start|>";
const TOOL_LIST_END = "<|tool_list_end|>";
const TOOL_CALL_START = "<|tool_call_start|>";
const TOOL_CALL_END = "<|tool_call_end|>";
const TOOL_RESPONSE_START = "<|tool_response_start|>";
const TOOL_RESPONSE_END = "<|tool_response_end|>";

/**
 * Build a JSON Schema object from a ToolParameter array.
 * @param {ToolParameter[]} params
 * @returns {Record<string, unknown>}
 */
function paramsToJsonSchema(params) {
	const required = [];
	const properties = {};

	for (const p of params) {
		if (!p.optional) required.push(p.name);
		properties[p.name] = {
			type: p.type,
			description: p.description || "",
		};
	}

	return {
		type: "object",
		properties,
		required: required.length > 0 ? required : undefined,
	};
}

/**
 * Convert ToolDefinition[] to the JSON structure expected by LFM.
 * @param {ToolDefinition[]} tools
 * @returns {string}
 */
export function buildToolDefinitions(tools) {
	const schema = tools.map((t) => ({
		name: t.name,
		description: t.description,
		parameters: t.parameters
			? paramsToJsonSchema(t.parameters)
			: { type: "object", properties: {} },
	}));
	return JSON.stringify(schema);
}

/**
 * Inject tool definitions into a prompt string.
 * @param {string} prompt - Original user prompt
 * @param {ToolDefinition[]} tools - Tool definitions
 * @param {string} [instruction] - Optional instruction on how to use tools
 * @returns {string} Modified prompt with tool definitions
 */
export function injectTools(prompt, tools, instruction) {
	const defs = buildToolDefinitions(tools);
	const instr =
		instruction ||
		'You have access to the following tools. When you need to call a tool, output the function call in the format: [function_name(arg1="value1", arg2=value2)]. Choose the appropriate tool based on the user\'s request.';

	return `${TOOL_LIST_START}${defs}${TOOL_LIST_END}\n${instr}\n\n${prompt}`;
}

/**
 * Parse tool calls from model output.
 * Handles both Pythonic and JSON formats.
 * @param {string} content - Raw model output
 * @returns {{ text: string, toolCalls: ToolCall[] }}
 */
export function parseToolCalls(content) {
	const toolCalls = [];

	// Try to extract <|tool_call_start|>...<|tool_call_end|> blocks
	let remaining = content;
	const startTag = TOOL_CALL_START;
	const endTag = TOOL_CALL_END;

	while (true) {
		const si = remaining.indexOf(startTag);
		if (si === -1) break;

		const ei = remaining.indexOf(endTag, si + startTag.length);
		if (ei === -1) break;

		const rawCall = remaining.slice(si + startTag.length, ei).trim();
		const parsed = parseSingleCall(rawCall);
		if (parsed) {
			toolCalls.push({ ...parsed, raw: rawCall });
		}

		remaining = remaining.slice(0, si) + remaining.slice(ei + endTag.length);
	}

	// If no special tokens, try to find [func(args)] patterns
	if (toolCalls.length === 0) {
		const bracketRegex = /\[(\w+)\s*\(([^)]*)\)\]/g;
		let match = bracketRegex.exec(content);
		while (match !== null) {
			const parsed = parseSingleCall(`${match[1]}(${match[2]})`);
			if (parsed) {
				toolCalls.push({ ...parsed, raw: match[0] });
			}
			match = bracketRegex.exec(content);
		}
	}

	return {
		text: remaining.trim(),
		toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
	};
}

/**
 * Parse a single function call string like `func_name(arg1="val", arg2=123)`.
 * @param {string} callStr
 * @returns {{ name: string, arguments: Record<string, unknown> } | null}
 */
function parseSingleCall(callStr) {
	const match = callStr.match(/^(\w+)\s*\(([\s\S]*)\)$/);
	if (!match) return null;

	const name = match[1];
	const argsStr = match[2].trim();
	const args = {};

	if (argsStr) {
		// Split by comma, respecting quoted strings
		const argRegex =
			/(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\d+(?:\.\d+)?|true|false|null))/g;
		let m = argRegex.exec(argsStr);
		while (m !== null) {
			const val = m[2] ?? m[3] ?? m[4];
			// Convert types
			if (val === "true") args[m[1]] = true;
			else if (val === "false") args[m[1]] = false;
			else if (val === "null") args[m[1]] = null;
			else if (/^\d+$/.test(val)) args[m[1]] = Number.parseInt(val, 10);
			else if (/^\d+\.\d+$/.test(val)) args[m[1]] = Number.parseFloat(val);
			else args[m[1]] = val;
			m = argRegex.exec(argsStr);
		}
	}

	return { name, arguments: args };
}

/**
 * Build a tool response message content.
 * @param {Record<string, unknown>} result - The result from executing the tool
 * @returns {string}
 */
export function buildToolResponse(result) {
	return `${TOOL_RESPONSE_START}${JSON.stringify(result)}${TOOL_RESPONSE_END}`;
}
