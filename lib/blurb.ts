import type { Profile } from "./profile";
import type { SpotifyTrack } from "./providers/spotify";

// A track older than this is no longer "what I'm listening to", so the blurb
// leaves music out rather than describing an old play as current.
const RECENT_TRACK_MS = 7 * 24 * 60 * 60 * 1000;

export function recentTrack(
  spotify: Profile["spotify"] | null | undefined,
  now: number = Date.now(),
): SpotifyTrack | null {
  const track = spotify?.track;
  if (!track) return null;

  const playedAt = Date.parse(track.playedAt);
  if (Number.isNaN(playedAt) || now - playedAt > RECENT_TRACK_MS) return null;

  return track;
}

/**
 * Plain first-person blurb built from the profile data, used when the
 * AI blurb can't be generated.
 */
export function buildFallbackBlurb(profile: Profile): string {
  const w = profile.weather;
  if (!w) return "I'm out here somewhere, making things.";

  const temp =
    w.temperature !== null && w.temperature !== undefined
      ? ` where it's ${Math.round(w.temperature)}°F`
      : "";
  const condition =
    w.condition && w.condition.toLowerCase() !== "unknown"
      ? ` and ${w.condition.toLowerCase()}`
      : "";
  let blurb = `I'm in ${w.city}${temp}${condition}`;

  const latestArticle = profile.reading?.articles?.[0];
  if (latestArticle) {
    blurb += `, reading "${latestArticle.title}"`;
  }

  const track = recentTrack(profile.spotify);
  if (track) {
    blurb += `${latestArticle ? "," : ""} with "${track.title}" by ${
      track.artist
    } playing`;
  }

  return `${blurb}.`;
}
