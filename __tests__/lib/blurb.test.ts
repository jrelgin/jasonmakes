import { describe, expect, it } from "vitest";

import { buildFallbackBlurb, recentTrack } from "../../lib/blurb";
import type { Profile } from "../../lib/profile";

const NOW = Date.parse("2026-12-10T16:00:00.000Z");

function makeProfile(playedAt: string): Profile {
  return {
    weather: {
      temperature: 41.6,
      condition: "Clear",
      city: "Atlanta",
      lastUpdated: "2026-12-10T16:00:00.000Z",
      temperature_high: 50,
      temperature_low: 35,
      mean_humidity: 40,
      precipitation_prob: 0,
      humidity_classification: "Comfortable",
    },
    reading: {
      articles: [],
      lastUpdated: "2026-12-10T16:00:00.000Z",
      provider: "readwise",
      tag: "jasonmakes",
    },
    spotify: {
      track: {
        title: "Boy From School",
        artist: "Hot Chip",
        album: "The Warning",
        coverUrl: "",
        trackUrl: "",
        playedAt,
      },
      lastUpdated: "2026-12-10T16:00:00.000Z",
    },
  };
}

describe("recentTrack", () => {
  it("returns a track played within the last week", () => {
    const profile = makeProfile("2026-12-09T20:00:00.000Z");
    expect(recentTrack(profile.spotify, NOW)?.title).toBe("Boy From School");
  });

  it("drops a track played months ago", () => {
    const profile = makeProfile("2026-07-19T14:16:53.244Z");
    expect(recentTrack(profile.spotify, NOW)).toBeNull();
  });
});

describe("buildFallbackBlurb", () => {
  it("writes in the first person and never names Jason", () => {
    const blurb = buildFallbackBlurb(makeProfile(new Date().toISOString()));
    expect(blurb).toBe(
      `I'm in Atlanta where it's 42°F and clear with "Boy From School" by Hot Chip playing.`,
    );
    expect(blurb).not.toMatch(/Jason|\bhe\b/);
  });
});
