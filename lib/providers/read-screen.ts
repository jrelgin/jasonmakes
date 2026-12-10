import OpenAI from "openai";
import { BLURB_MODEL, NO_REASONING } from "./openai-model";

export interface ReadCandidate {
  id: string;
  title: string;
  source?: string;
  excerpt?: string;
}

// Reuses the blurb model so one env var retires both.
const SCREEN_MODEL = BLURB_MODEL;

const SCREEN_PROMPT = `You pick which of Jason's recent reads are fine to list publicly under "Latest reads" on his personal homepage.

Keep ordinary reading: technology, AI, product, design, business, science, culture, games, books, film, music, sports, news, history, philosophy and religion as subjects of interest.

Leave out anything that could embarrass Jason or reveal something private about him, such as:
- his own health, medical or mental-health situation (self-help aimed at a condition, symptoms, treatment)
- personal finances, debt, or money trouble
- dating, relationships, sex, or explicit content
- job hunting, leaving his job, or workplace conflict
- legal trouble
- tabloid gossip or rage-bait

Judge from the title, source and excerpt. When an item is plainly ordinary, keep it; leave it out only when it reasonably looks sensitive.`;

/**
 * Ask the model which reads are safe to show publicly.
 * Returns the ids it approved. Throws on failure so the caller can fail closed.
 */
export async function screenReads(
  candidates: ReadCandidate[],
  timeoutMs = 8000,
): Promise<Set<string>> {
  if (candidates.length === 0) {
    return new Set();
  }

  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await openai.chat.completions.create(
      {
        model: SCREEN_MODEL,
        reasoning_effort: NO_REASONING,
        temperature: 0,
        messages: [
          { role: "system", content: SCREEN_PROMPT },
          {
            role: "user",
            content: `Return the ids of the reads that are fine to show.\n\n${JSON.stringify(
              candidates,
            )}`,
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "public_reads",
            strict: true,
            schema: {
              type: "object",
              properties: {
                public_ids: { type: "array", items: { type: "string" } },
              },
              required: ["public_ids"],
              additionalProperties: false,
            },
          },
        },
      },
      { signal: controller.signal },
    );

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error("Read screening returned an empty response");
    }

    const parsed = JSON.parse(content) as { public_ids?: unknown };
    if (!Array.isArray(parsed.public_ids)) {
      throw new Error("Read screening returned no public_ids");
    }

    const known = new Set(candidates.map((candidate) => candidate.id));
    return new Set(
      parsed.public_ids.filter(
        (id): id is string => typeof id === "string" && known.has(id),
      ),
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
