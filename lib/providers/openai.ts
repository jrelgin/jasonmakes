import { get } from "@vercel/global-config";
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
const DEFAULT_SYSTEM_PROMPT = `You write the short note at the top of Jason's personal homepage, in his own voice, like catching a friend up over coffee.

Voice:
- Always write in the first person, as Jason: "I", "me", "my". Never refer to Jason by name or as "he", "him" or "his".
- Plain everyday language, contractions and a little understatement. A casual note on a personal site, not a journal entry or a status report.
- One or two short sentences, 35 words at most.

Be selective:
- You don't have to use everything. Two of the three is usually plenty; leave the rest out.
- Weather: keep it loose. Round the temperature ("mid-50s", "a little over 70") and skip humidity unless it's unusual.
- Reading: say what it's about in everyday words instead of repeating the headline. Name the writer or site only when it adds something.
- Music: mention it casually, usually just the song or the main artist. Don't list featured artists.
- Don't always lead with the weather. Start with whatever's most interesting, and the weather can come last or not at all.
- Name the city only now and then; it's my site, people know where I live.
- If you're given the last note, don't reuse its shape, opening or wording.

Some notes in the right voice, to show the range of shapes (don't copy them):
- "Cold and gray out. I've been reading about how bees pick a spot for a new hive."
- "Mostly Bon Iver today, plus a long read on why old stone bridges hold up so well."
- "Finally got to that piece on how chess engines changed the way grandmasters prepare. Rainy here, so good timing."

Don't stretch:
- Never invent a link between the weather, the reading and the music. No "made me think about", "reminded me of", "inspired" or "the same way" comparisons across them.
- Only connect two things when the link is plain from the data itself, such as a song and an article about the same artist.
- Don't make up opinions, feelings or takeaways I never stated. I read an article; don't say what I thought of it.
- No poetic observations, morals, wrap-up lines or attempts to sound profound.

Never:
- Use em dashes.
- Include timestamps, dates or exact times.
- Use lists or bullet points.
- Mention being an AI or receiving data.
- Use the word "also".
- Use the words "sticky" or "moist".`;

/**
 * Generate the first-person daily blurb from the profile data.
 * Throws on failure so the caller logs it and picks the fallback.
 * @param profile The user profile containing weather, reading, and spotify data
 * @param timeoutMs Timeout in milliseconds (default: 12000ms)
 * @param previousBlurb The last blurb shown, so the wording varies run to run
 */
export async function generateBlurb(
  profile: Profile,
  timeoutMs = 12000,
  previousBlurb?: string | null,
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

    // Left alone, the model settles into one shape every run, so pick what
    // the note opens with here instead.
    const openers = [
      weather ? "the weather" : null,
      latestArticle ? "what I've been reading" : null,
      lastTrack ? "the music" : null,
    ].filter((opener): opener is string => opener !== null);
    const opener = openers[Math.floor(Math.random() * openers.length)];

    // Prepare user message with profile data
    const userMessage: ChatCompletionMessageParam = {
      role: "user",
      content: `Here's what I've got today. Use what's worth mentioning and leave the rest.
      
Weather: ${weather?.city || "Unknown location"}, ${
        weather?.temperature || "unknown"
      }°F, ${weather?.condition || "unknown condition"}, Humidity: ${
        weather?.mean_humidity || "unknown"
      }%

${
  latestArticle
    ? `Latest article read: "${latestArticle.title}"${
        latestArticle.source ? ` (${latestArticle.source})` : ""
      }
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
${opener ? `\nOpen with ${opener} this time.` : ""}${
  previousBlurb ? `\nThe last note, for variety only: "${previousBlurb}"` : ""
}`,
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
