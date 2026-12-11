import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Profile } from "../../lib/profile";
import BelowTheSurface from "../../src/app/components/BelowTheSurface";

const profile: Profile = {
  weather: {
    temperature: 48.4,
    condition: "Mainly Clear",
    city: "Atlanta",
    lastUpdated: "2026-12-11T02:00:00.000Z",
    temperature_high: 57.6,
    temperature_low: 43.2,
    mean_humidity: 71,
    precipitation_prob: 10,
    humidity_classification: "humid",
  },
  spotify: {
    track: {
      title: "Nemo Egg (Main Title)",
      artist: "Thomas Newman",
      album: "Finding Nemo",
      coverUrl: "https://i.scdn.co/image/nemo",
      trackUrl: "https://open.spotify.com/track/nemo",
      playedAt: "2026-12-11T01:00:00.000Z",
    },
    lastUpdated: "2026-12-11T02:00:00.000Z",
  },
  reading: {
    articles: [
      {
        title: "A web app for live transcription",
        url: "https://simonwillison.net/a",
        date: 1,
        source: "simonwillison.net",
      },
      {
        title: "The software map is collapsing",
        url: "https://lukesophinos.com/b",
        date: 2,
        source: "lukesophinos.com",
        imageUrl: "https://lukesophinos.com/b.jpg",
      },
    ],
    lastUpdated: "2026-12-11T02:00:00.000Z",
  },
} as Profile;

describe("BelowTheSurface", () => {
  afterEach(cleanup);

  it("lists the weather, the last track and the latest reads", () => {
    render(<BelowTheSurface profile={profile} />);

    expect(screen.getByRole("heading", { name: "Weather" })).toBeTruthy();
    expect(screen.getByText("48°, mainly clear")).toBeTruthy();
    expect(screen.getByText(/Atlanta · 43–58° today/)).toBeTruthy();
    expect(screen.getByText("Nemo Egg (Main Title)")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Listen on Spotify →" })
        .getAttribute("href"),
    ).toBe("https://open.spotify.com/track/nemo");
    const reads = screen
      .getAllByRole("link")
      .filter((link) => link.className === "home-window__read");
    expect(reads.map((link) => link.getAttribute("href"))).toEqual([
      "https://simonwillison.net/a",
      "https://lukesophinos.com/b",
    ]);
    expect(screen.getByText(/^Updated hourly · last reading/)).toBeTruthy();
  });

  it("drops a signal that's missing", () => {
    render(
      <BelowTheSurface
        profile={{
          ...profile,
          spotify: { track: null, lastUpdated: "" },
          reading: { articles: [], lastUpdated: "" },
        }}
      />,
    );

    expect(screen.getByRole("heading", { name: "Weather" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Playing" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Reading" })).toBeNull();
  });

  it("shows only the intro without a profile", () => {
    const { container } = render(<BelowTheSurface profile={null} />);

    expect(
      screen.getByText(/The note under this window writes itself/),
    ).toBeTruthy();
    expect(container.querySelectorAll("section")).toHaveLength(0);
    expect(screen.queryByText(/Updated hourly/)).toBeNull();
  });
});
