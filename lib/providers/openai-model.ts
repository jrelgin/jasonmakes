// OpenAI retires models; override with OPENAI_BLURB_MODEL instead of redeploying.
// gpt-4-turbo started returning 404 model_not_found in 2026; gpt-4.1-mini
// shuts down on 2027-01-14. gpt-6-luna is a reasoning model: it only takes
// temperature with reasoning off, and needs max_completion_tokens.
export const BLURB_MODEL = process.env.OPENAI_BLURB_MODEL || "gpt-6-luna";

// The SDK's types predate "none"; the API accepts it for gpt-6-luna.
export const NO_REASONING = "none" as unknown as "low";
