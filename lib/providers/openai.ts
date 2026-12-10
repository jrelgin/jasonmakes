import { get } from "@vercel/edge-config";
import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { recentTrack } from "../blurb";
import type { Profile } from "../profile";

// Initialize OpenAI with API key
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// OpenAI retires models; override with OPENAI_BLURB_MODEL instead of redeploying.
// gpt-4-turbo started returning 404 model_not_found in 2026.
const BLURB_MODEL = process.env.OPENAI_BLURB_MODEL || "gpt-4.1-mini";

// Default prompt if Edge Config isn't available
const DEFAULT_SYSTEM_PROMPT = `You write a short, casual daily blurb for Jason's homepage, in his own voice.
Always write in the first person as Jason ("I", "me", "my"); never refer to him by name or as "he".
Use the provided weather, article reading, and music listening data to create a single sentence (60-80 tokens)
that feels natural and conversational. Don't use bullet points or lists.`;

/**
 * Generate the first-person daily blurb from the profile data.
 * Throws on failure so the caller logs it and picks the fallback.
 * @param profile The user profile containing weather, reading, and spotify data
 * @param timeoutMs Timeout in milliseconds (default: 12000ms)
 */
export async function generateBlurb(
  profile: Profile,
  timeoutMs = 12000,
): Promise<string> {
  // Create an AbortController for timeout handling
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // Try to get the system prompt from Edge Config
    let systemPrompt: string;
    try {
      const configPrompt = await get("prompt_blurb_v1");
      systemPrompt =
        typeof configPrompt === "string" ? configPrompt : DEFAULT_SYSTEM_PROMPT;
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (_error: unknown) {
      console.warn(
        "Failed to get prompt from Edge Config, using default prompt",
      );
      systemPrompt = DEFAULT_SYSTEM_PROMPT;
    }

    // Extract data for the prompt
    const weather = profile.weather;
    const latestArticle = profile.reading?.articles?.[0];
    const lastTrack = recentTrack(profile.spotify);

    // Prepare user message with profile data
    const userMessage: ChatCompletionMessageParam = {
      role: "user",
      content: `Write a short, casual one-sentence blurb in the first person, as Jason, based on this data:
      
Weather: ${weather?.city || "Unknown location"}, ${
        weather?.temperature || "unknown"
      }°F, ${weather?.condition || "unknown condition"}, Humidity: ${
        weather?.mean_humidity || "unknown"
      }%

${
  latestArticle
    ? `Latest article read: "${latestArticle.title}"
Excerpt: "${latestArticle.excerpt || "No excerpt available"}"`
    : "No recent articles"
}

${
  lastTrack
    ? `Last played music: "${lastTrack.title}" by ${lastTrack.artist}`
    : "No recent music"
}

Current date and time: ${new Date().toLocaleString("en-US", {
        timeZone: "America/New_York",
      })}

Create a natural-sounding, casual first-person sentence (max 80 tokens) that mentions these activities.`,
    };

    // Call OpenAI chat completions API with timeout
    const response = await openai.chat.completions.create(
      {
        model: BLURB_MODEL,
        messages: [
          {
            role: "system",
            content: systemPrompt,
          } as ChatCompletionMessageParam,
          userMessage,
        ],
        max_tokens: 100,
        temperature: 0.7, // Slightly creative but not too random
      },
      { signal: controller.signal },
    );

    // Extract and return the generated blurb
    const generatedBlurb = response.choices[0]?.message?.content?.trim();

    if (!generatedBlurb) {
      throw new Error("OpenAI returned empty response");
    }

    return generatedBlurb;
  } catch (error: unknown) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`OpenAI request timed out after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}
