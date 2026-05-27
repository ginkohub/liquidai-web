/**
 * @typedef {Object} Model
 * @property {string} slug - Model identifier used in API requests
 * @property {string} name - Human-readable model name
 */

/** Base URL for the Liquid AI Playground API */
export const BASE = "https://playground.liquid.ai";

/** @type {Model[]} */
export const MODELS = [
	{ slug: "lfm-40b-20250106", name: "LFM-40B" },
	{ slug: "lfm-7b-20250106", name: "LFM-7B" },
	{ slug: "lfm-3b-20250106", name: "LFM-3B" },
	{ slug: "lfm2.5-1.2b-thinking-20260116", name: "LFM2.5-1.2B-Thinking" },
	{ slug: "lfm2-8b-20251006", name: "LFM2-8B-A1B" },
	{ slug: "lfm2-2.6b-20251218", name: "LFM2-2.6B-Exp" },
	{ slug: "lfm2.5-vl-450m-20260407", name: "LFM2.5-VL-450M" },
	{ slug: "lfm2-2.6b-20250923", name: "LFM2-2.6B" },
	{ slug: "lfm2-700m-20250828", name: "LFM2-700M" },
	{ slug: "lfm2-350m-20250828", name: "LFM2-350M" },
	{ slug: "lfm2.5-350m-20260324", name: "LFM2.5-350M" },
	{ slug: "lfm2-1.2b-20250828", name: "LFM2-1.2B" },
	{ slug: "lfm2.5-1.2b-20260105", name: "LFM2.5-1.2B-Instruct" },
	{ slug: "lfm2.5-vl-1.6b-20260104", name: "LFM2.5-VL-1.6B" },
	{ slug: "lfm2-24b-a2b-20260216", name: "LFM2-24B-A2B" },
];

export const DEFAULT_MODEL_SLUG = "lfm2.5-1.2b-20260105";

/** @type {Model} */
export const DEFAULT_MODEL =
	MODELS.find((m) => m.slug === DEFAULT_MODEL_SLUG) || MODELS[0];
