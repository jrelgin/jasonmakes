import { kv } from "#lib/kv";
import type { Profile } from "#lib/profile";

import BelowTheSurface from "./BelowTheSurface";
import HomeWindow from "./HomeWindow";

const BLURB_FALLBACK =
  "I'm somewhere near the surface today, making sense of what's moving around me.";

async function readBlurb(): Promise<string> {
  try {
    return (await kv.get<string>("blurb")) ?? BLURB_FALLBACK;
  } catch (error) {
    console.error("Failed to fetch blurb from KV:", error);
    return BLURB_FALLBACK;
  }
}

async function readProfile(): Promise<Profile | null> {
  try {
    return await kv.get<Profile>("profile");
  } catch (error) {
    console.error("Failed to fetch profile from KV:", error);
    return null;
  }
}

/**
 * The daily current: the hourly note as the window's caption, and the
 * readings behind it inside the window when it opens.
 */
export default async function DailyCurrent() {
  const [blurb, profile] = await Promise.all([readBlurb(), readProfile()]);

  return (
    <HomeWindow blurb={blurb}>
      <BelowTheSurface profile={profile} />
    </HomeWindow>
  );
}
