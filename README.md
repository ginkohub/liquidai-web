# @ginkohub/liquidai

Unofficial [Liquid AI Playground](https://playground.liquid.ai) API client.  
Supports chat, streaming, tool/function calling, and TypeScript.

## Install

```sh
npm install @ginkohub/liquidai
```

## Setup

Get your session token from [playground.liquid.ai](https://playground.liquid.ai):

**Chrome/Edge:** DevTools → Application → Cookies → `playground.liquid.ai` → copy `__Secure-authjs.session-token`

**Firefox:** DevTools → Storage → Cookies → copy `__Secure-authjs.session-token`

Then set it as an env var or pass it directly:

```sh
export LIQUID_SESSION_TOKEN="eyJhbGciOiJkaXIi...truncated...5bAo"
```

The token is a long encrypted JWT (~350 chars). It lives in your browser's cookies — **never share it** or commit it to git.

## Usage

```js
import { LiquidAI } from "@ginkohub/liquidai";

const api = new LiquidAI({ sessionToken: process.env.LIQUID_SESSION_TOKEN });

// List chats
const chats = await api.listChats();
api.chatId = chats[0].id;

// Stream a response
const result = await api.ask({
  content: "What is Liquid AI?",
  onToken: (t) => process.stdout.write(t),
});
```

### Tool / Function Calling

Liquid AI models (LFM2 / LFM2.5) support tool calling via special tokens.  
Pass a `tools` array to `ask()` to enable it:

```js
const result = await api.ask({
  content: "What is the weather in Jakarta?",
  tools: [
    {
      name: "get_weather",
      description: "Get current weather for a city",
      parameters: [
        { name: "city", type: "string", description: "City name" },
        { name: "unit", type: "string", optional: true },
      ],
    },
  ],
  onToken: (t) => process.stdout.write(t),
});

if (result.toolCalls) {
  for (const call of result.toolCalls) {
    console.log(call.name, call.arguments);
    // → get_weather { city: "Jakarta", unit: "celsius" }
  }
}
```

Tool definitions are injected into the prompt using LFM's native `<|tool_list_start|>` / `<|tool_list_end|>` tokens. The response is parsed for `<|tool_call_start|>func(args)<|tool_call_end|>` blocks.

### API

```js
// Session / Chats
const session = await api.getSession();
const chats   = await api.listChats();
const messages = await api.getMessages(chatId);

// Streaming generation
const result = await api.ask({
  content,          // Prompt text
  modelSlug,        // e.g. "lfm2.5-vl-1.6b-20260104"
  parentMessageId,  // For threading (null = new thread)
  chatId,           // Falls back to api.chatId
  onToken,          // Callback for each text delta
  tools,            // ToolDefinition[] for function calling
});
// → { content, stats: { tokensPerSecond, msToFirstToken }, toolCalls? }

// Tool helpers (also exported standalone)
import { injectTools, parseToolCalls, buildToolResponse, buildToolDefinitions } from "@ginkohub/liquidai";
```

### Models

```js
import { MODELS, DEFAULT_MODEL } from "@ginkohub/liquidai";
console.log(MODELS); // [{ slug, name }, ...]
```

## CLI

```sh
export LIQUID_SESSION_TOKEN="your-session-token"

npx liquidai models          # List available models
npx liquidai chats           # List your chats
npx liquidai chatId          # Print first chat ID
npx liquidai messages <id>   # Show messages in a chat
npx liquidai "your prompt"   # Send a prompt

# Tool calling example
npx liquidai tools                                   # Default weather example
npx liquidai tools "Search for latest AI news"       # Custom prompt with tools
```

## License

MPL-2.0
