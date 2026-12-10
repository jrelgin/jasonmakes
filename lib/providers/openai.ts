import { get } from "@vercel/edge-config";
import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { recentTrack } from "../blurb";
import type { Profile } from "../profile";
import { BLURB_MODEL, NO_REASONING } from "./openai-model";

// Initialize OpenAI with API key
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Default prompt if Edge Config isn't available. Keep in step with
// prompt_blurb_v1 in the daily-profile-config Edge Config store.
const DEFAULT_SYSTEM_PROMPT = `You write the short daily update at the top of Jason's homepage, in his own voice.

Voice:
- Always write in the first person, as Jason: "I", "me", "my". Never refer to Jason by name or as "he", "him" or "his".
- Plain, warm and a little dry, like a quick note to a friend. Clarity first.

What to write:
- One or two short sentences, 45 words at most.
- Say what is actually going on: the weather in the city given, what I've been reading, what I've been listening to. Skip anything the data marks as missing.
- Treat them as separate things. Putting them side by side is fine and usually best.

Don't stretch:
- Never invent a link between the weather, the reading and the music. No "made me think about", "reminded me of", "inspired", "the same way" or "like that track" comparisons across them.
- Only connect two items when the link is plain from the data itself, such as a song and an article about the same artist. If the link needs explaining, it isn't one.
- Don't make up thoughts, feelings, opinions or takeaways I never stated. I read an article; don't say what I concluded from it.
- No morals or wrap-up lines (nothing like "reminding me that creativity thrives in the cracks").
- Describe the weather plainly, without metaphors.

Never:
- Include timestamps, dates or exact times.
- Use lists or bullet points.
- Mention being an AI or receiving data.
- Lean on "currently" or "recently".
- Use the words "sticky" or "moist".`;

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
      content: `Write today's short first-person update, as Jason, from this data:
      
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

Mention what's here plainly. Don't link the weather, reading and music unless the link is obvious from the data itself.`,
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
        max_completion_tokens: 120,
        reasoning_effort: NO_REASONING,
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
