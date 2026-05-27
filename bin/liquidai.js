#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { DEFAULT_MODEL, LiquidAI, MODELS } from "../src/index.js";

const args = process.argv.slice(2);

// Parse --interactive / -i
let interactive = false;
for (let i = args.length - 1; i >= 0; i--) {
	if (args[i] === "--interactive" || args[i] === "-i") {
		interactive = true;
		args.splice(i, 1);
	}
}

// Parse --login [path] before the command
let loginPath = null;
const loginIdx = args.indexOf("--login");
if (loginIdx >= 0) {
	const next = args[loginIdx + 1];
	if (next && !next.startsWith("-")) {
		loginPath = next;
		args.splice(loginIdx, 2);
	} else {
		loginPath = "";
		args.splice(loginIdx, 1);
	}
}

// Parse --cookies <path> before the command
let cookiesPath;
const cmdIdx = args.findIndex((a) => a !== "--cookies");
if (cmdIdx > 0 && args[cmdIdx - 1] === "--cookies") {
	cookiesPath = args[cmdIdx];
	args.splice(cmdIdx - 1, 2);
}

let sessionToken = process.env.LIQUID_SESSION_TOKEN;
let csrfToken;
let callbackUrl;

if (cookiesPath) {
	if (!existsSync(cookiesPath)) {
		console.error(`Cookies file not found: ${cookiesPath}`);
		process.exit(1);
	}
	const cookies = JSON.parse(readFileSync(cookiesPath, "utf-8"));
	for (const c of cookies) {
		if (c.name === "__Secure-authjs.session-token") {
			sessionToken = c.value;
		} else if (c.name === "__Host-authjs.csrf-token") {
			csrfToken = c.value;
		} else if (c.name === "__Secure-authjs.callback-url") {
			callbackUrl = decodeURIComponent(c.value);
		}
	}
	if (!sessionToken) {
		console.error("No __Secure-authjs.session-token found in cookies file");
		process.exit(1);
	}
}

const api = new LiquidAI({ sessionToken, csrfToken, callbackUrl });
let currentModelSlug = DEFAULT_MODEL.slug;

// Perform anonymous login if --login was passed
if (loginPath !== null) {
	await api.login();
	const token = api.sessionToken;
	if (loginPath) {
		writeFileSync(loginPath, token, "utf-8");
		console.error(`Session token saved to ${loginPath}`);
	} else {
		console.log(token);
	}
	process.exit(0);
}

async function cmdModel(slug) {
	if (slug) {
		const found = MODELS.find((m) => m.slug === slug);
		if (!found) {
			console.error(
				`Unknown model: ${slug}. Use 'models' to list available models.`,
			);
			return;
		}
		currentModelSlug = slug;
		console.error(`Model set to ${slug} (${found.name})`);
	} else {
		const m = MODELS.find((m) => m.slug === currentModelSlug);
		console.log(`${currentModelSlug}  ${m?.name || ""}`);
	}
}

async function cmdModels() {
	for (const m of MODELS) {
		const def = m.slug === "lfm2.5-1.2b-20260105";
		console.log(`${m.slug}  ${m.name}${def ? " (default)" : ""}`);
	}
}

async function ensureChat() {
	let list = await api.listChats();
	if (list.length === 0) {
		const chat = await api.createChat();
		list = [chat];
	}
	return list[0].id;
}

async function cmdChats() {
	const list = await api.listChats();
	for (const c of list) {
		console.log(`${c.id}  "${c.title}"  ${c.updated_at}`);
	}
}

async function cmdMessages(chatId) {
	if (!chatId) {
		console.error("usage: messages <chatId>");
		return;
	}
	const msgs = await api.getMessages(chatId);
	for (const m of msgs) {
		const role = m.role === "user" ? ">" : "=";
		console.log(`${role} ${m.content?.slice(0, 120)}`);
	}
}

async function cmdChatId() {
	const chatId = await ensureChat();
	console.log(chatId);
}

async function cmdAsk(prompt) {
	if (!prompt) {
		console.error("usage: ask <prompt>");
		return;
	}
	api.chatId = await ensureChat();
	const result = await api.ask({
		content: prompt,
		modelSlug: currentModelSlug,
		onToken: (t) => process.stdout.write(t),
	});
	console.log();
	if (result.stats.tokensPerSecond) {
		console.error(
			`tok/s: ${result.stats.tokensPerSecond.toFixed(1)}, TTFT: ${result.stats.msToFirstToken}ms`,
		);
	}
}

async function cmdTools(prompt) {
	if (!prompt) {
		console.error("usage: tools <prompt>");
		return;
	}
	api.chatId = await ensureChat();
	const result = await api.ask({
		content: prompt,
		modelSlug: currentModelSlug,
		tools: [
			{
				name: "get_weather",
				description: "Get current weather for a city",
				parameters: [
					{ name: "city", type: "string", description: "City name" },
					{
						name: "unit",
						type: "string",
						description: "Temperature unit (celsius/fahrenheit)",
						optional: true,
					},
				],
			},
			{
				name: "search_web",
				description: "Search the web for information",
				parameters: [
					{ name: "query", type: "string", description: "Search query" },
				],
			},
		],
		onToken: (t) => process.stdout.write(t),
	});
	console.log();
	if (result.toolCalls) {
		for (const tc of result.toolCalls) {
			console.error(
				`\n-> Tool call: ${tc.name}(${JSON.stringify(tc.arguments)})`,
			);
		}
	}
	if (result.stats.tokensPerSecond) {
		console.error(
			`tok/s: ${result.stats.tokensPerSecond.toFixed(1)}, TTFT: ${result.stats.msToFirstToken}ms`,
		);
	}
}

function cmdHelp() {
	console.log(`Commands:
  chats              List chats
  messages <id>      Show chat messages
  chatId             Show first chat ID
  model [slug]       Show or set the active model
  models             List available models
  ask <prompt>       Ask a question (streaming)
  tools <prompt>     Ask with tool calling demo
  login              Obtain fresh anonymous session token
  help               Show this help
  exit               Exit interactive mode`);
}

async function cmdLogin() {
	if (api.sessionToken) {
		console.log(api.sessionToken);
		return;
	}
	await api.login();
	console.log(api.sessionToken);
}

// Interactive REPL
if (interactive) {
	console.error(
		"Liquid AI Playground — interactive mode. Type 'help' for commands.\n",
	);
	if (!api.sessionToken) {
		console.error(
			"No session token set. Use 'login' to sign in anonymously.\n",
		);
	}
	const commands = [
		"help",
		"model",
		"models",
		"chats",
		"messages",
		"chatId",
		"ask",
		"tools",
		"login",
		"exit",
	];
	const modelSlugs = MODELS.map((m) => m.slug);

	const rl = createInterface({
		input: process.stdin,
		output: process.stdout,
		prompt: "liquidai> ",
		completion(line, callback) {
			const hits = [];
			const parts = line.split(/\s+/).filter(Boolean);
			const trailing = /\s$/.test(line);
			const input = trailing ? "" : parts.at(-1) || "";
			if (parts.length === 0 || (parts.length === 1 && !trailing)) {
				for (const c of commands) {
					if (c.startsWith(input)) hits.push(c);
				}
			} else {
				const words = parts[0] === "model" ? modelSlugs : [];
				for (const w of words) {
					if (w.startsWith(input)) hits.push(w);
				}
			}
			callback(null, [hits, input]);
		},
	});
	rl.prompt();
	rl.on("line", async (line) => {
		const parts = line.trim().split(/\s+/);
		const cmd = parts[0];
		const restArgs = parts.slice(1);
		if (!cmd || cmd.startsWith("#")) {
			rl.prompt();
			return;
		}
		try {
			if (cmd === "exit" || cmd === ".exit") {
				rl.close();
				return;
			}
			if (cmd === "help") cmdHelp();
			else if (cmd === "model") await cmdModel(restArgs[0]);
			else if (cmd === "models") await cmdModels();
			else if (cmd === "chats") await cmdChats();
			else if (cmd === "messages") await cmdMessages(restArgs[0]);
			else if (cmd === "chatId") await cmdChatId();
			else if (cmd === "ask") await cmdAsk(restArgs.join(" "));
			else if (cmd === "tools") await cmdTools(restArgs.join(" "));
			else if (cmd === "login") await cmdLogin();
			else console.error(`Unknown command: ${cmd}. Type 'help'`);
		} catch (e) {
			console.error(e.message);
		}
		rl.prompt();
	});
	rl.on("close", () => {
		console.log();
		process.exit(0);
	});
	process.stdin.on("keypress", (_str, key) => {
		if (key.ctrl && key.name === "c") {
			console.log();
			process.exit(0);
		}
	});
} else {
	const [cmd, ...rest] = args;

	if (cmd === "models") {
		await cmdModels();
	} else if (cmd === "chats") {
		await cmdChats();
	} else if (cmd === "messages") {
		await cmdMessages(rest[0]);
	} else if (cmd === "chatId") {
		await cmdChatId();
	} else if (cmd === "tools") {
		await cmdTools(rest.join(" ") || "What is the weather in Jakarta?");
	} else {
		const prompt = [cmd, ...rest].join(" ") || "Hello!";
		api.chatId = await ensureChat();
		const result = await api.ask({
			content: prompt,
			modelSlug: currentModelSlug,
		});
		console.log(result.content);
		if (result.stats.tokensPerSecond) {
			console.error(
				`tok/s: ${result.stats.tokensPerSecond.toFixed(1)}, TTFT: ${result.stats.msToFirstToken}ms`,
			);
		}
	}
}
