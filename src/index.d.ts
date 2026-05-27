/* eslint-disable */
/* TypeScript declarations for @ginkohub/liquidai */

export type Model = {
	slug: string;
	name: string;
};

export type StreamStats = {
	tokensPerSecond?: number;
	msToFirstToken?: number;
};

export type StreamResult = {
	content: string;
	stats: StreamStats;
	toolCalls?: ToolCall[];
};

export type Chat = {
	id: string;
	title: string;
	user_id: string;
	leaf_message_id?: string;
	created_at: string;
	updated_at: string;
	messages?: Message[];
};

export type Message = {
	id: string;
	role: "user" | "assistant";
	content: string;
	chat_id: string;
	created_at: string;
	parent_message_id?: string;
};

export type ToolParameter = {
	name: string;
	type: "string" | "number" | "integer" | "boolean" | "object" | "array";
	description?: string;
	optional?: boolean;
};

export type ToolDefinition = {
	name: string;
	description: string;
	parameters?: ToolParameter[];
};

export type ToolCall = {
	name: string;
	arguments: Record<string, unknown>;
	raw: string;
};

export type AskOptions = {
	content: string;
	modelSlug?: string;
	mode?: "completion";
	parentMessageId?: string | null;
	addons?: string[];
	imageUuids?: string[];
	chatId?: string;
	onToken?: (token: string) => void;
	tools?: ToolDefinition[];
	toolInstruction?: string;
};

export type AskResult = {
	content: string;
	stats: StreamStats;
	toolCalls?: ToolCall[];
};

export type SessionData = {
	user: { id: string; name: string; email: string };
	expires: string;
};

export type LiquidAIOptions = {
	sessionToken?: string;
	csrfToken?: string;
	callbackUrl?: string;
};

export declare class LiquidAI {
	static listModels(): Model[];

	constructor(opts?: LiquidAIOptions);

	chatId: string | null;
	sessionToken: string | undefined;
	csrfToken: string | undefined;
	callbackUrl: string;

	login(): Promise<void>;
	getSession(): Promise<SessionData>;
	listChats(): Promise<Chat[]>;
	createChat(): Promise<Chat>;
	getMessages(chatId: string): Promise<Message[]>;
	ask(opts: AskOptions): Promise<AskResult>;
}

export declare class StreamParser {
	constructor(opts?: {
		onToken?: (token: string) => void;
		parseTools?: boolean;
	});
	buf: string;
	content: string;
	stats: StreamStats;
	parseTools: boolean;
	append(chunk: string): void;
	close(): void;
	result(): StreamResult;
}

export const BASE: string;
export const MODELS: Model[];
export const DEFAULT_MODEL: Model;

export function injectTools(
	prompt: string,
	tools: ToolDefinition[],
	instruction?: string,
): string;

export function buildToolDefinitions(tools: ToolDefinition[]): string;

export function parseToolCalls(content: string): {
	text: string;
	toolCalls?: ToolCall[];
};

export function buildToolResponse(result: Record<string, unknown>): string;
