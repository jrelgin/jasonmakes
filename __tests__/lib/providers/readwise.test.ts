import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../lib/kv", () => ({
  kv: {
    get: vi.fn(),
    set: vi.fn(),
  },
}));

vi.mock("../../../lib/providers/read-screen", () => ({
  screenReads: vi.fn(),
}));

import { kv } from "../../../lib/kv";
import { screenReads } from "../../../lib/providers/read-screen";
import {
  type ReadingData,
  fetchReadwise,
  normalizeReadwiseDocument,
} from "../../../lib/providers/readwise";

const originalEnv = { ...process.env };

describe("Readwise provider", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", vi.fn());
    process.env = { ...originalEnv, NODE_ENV: "test" };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = originalEnv;
  });

  it("normalizes Reader documents into Latest Reads articles", () => {
    const article = normalizeReadwiseDocument({
      title: "  Example Article  ",
      url: "https://reader.readwise.io/read/123",
      source_url: "https://example.com/article",
      site_name: "Example Site",
      source: "Fallback Source",
      image_url: "https://example.com/image.jpg",
      summary:
        "<p>This is a useful summary with enough text to become the excerpt.</p>",
      published_date: "2026-06-01T12:00:00.000Z",
      saved_at: "2026-06-02T12:00:00.000Z",
    });

    expect(article).toEqual({
      title: "Example Article",
      url: "https://example.com/article",
      date: Date.parse("2026-06-01T12:00:00.000Z"),
      source: "Example Site",
      imageUrl: "https://example.com/image.jpg",
      excerpt:
        "This is a useful summary with enough text to become the excerpt.",
    });
  });

  it("uses the Reader URL for forwarded email documents without a web source URL", () => {
    const article = normalizeReadwiseDocument({
      title: "Forwarded Newsletter",
      url: "https://read.readwise.io/read/email-123",
      source_url: "mailto:reader-forwarded-email/example",
      site_name: "Example Newsletter",
      category: "email",
      summary: "A useful forwarded newsletter.",
      saved_at: "2026-06-03T12:00:00.000Z",
    });

    expect(article).toMatchObject({
      title: "Forwarded Newsletter",
      url: "https://read.readwise.io/read/email-123",
      source: "Example Newsletter",
      excerpt: "A useful forwarded newsletter.",
    });
  });

  it("fetches tagged Reader articles and emails", async () => {
    process.env.READWISE_ACCESS_TOKEN = "test-token";
    vi.mocked(fetch).mockImplementation((input) => {
      const url = new URL(String(input));
      const category = url.searchParams.get("category");

      if (!url.searchParams.get("tag")) {
        return Promise.resolve(Response.json({ results: [] }));
      }

      if (category === "article") {
        return Promise.resolve(
          Response.json({
            results: [
              {
                title: "Older Article",
                source_url: "https://example.com/older",
                site_name: "Example",
                category: "article",
                published_date: "2026-05-30T12:00:00.000Z",
                saved_at: "2026-06-01T12:00:00.000Z",
              },
              {
                title: "Newest Article",
                source_url: "https://example.com/newest",
                site_name: "Example",
                category: "article",
                published_date: "2026-05-31T12:00:00.000Z",
                saved_at: "2026-06-03T12:00:00.000Z",
              },
            ],
          }),
        );
      }

      if (category === "email") {
        return Promise.resolve(
          Response.json({
            results: [
              {
                title: "Newsletter",
                url: "https://read.readwise.io/read/newsletter",
                source_url: "mailto:reader-forwarded-email/newsletter",
                site_name: "Newsletter Site",
                category: "email",
                published_date: "2026-05-29T12:00:00.000Z",
                saved_at: "2026-06-02T12:00:00.000Z",
              },
            ],
          }),
        );
      }

      return Promise.resolve(new Response(null, { status: 500 }));
    });
    vi.mocked(kv.get).mockResolvedValue(null);

    const result = await fetchReadwise();
    const requestUrls = vi
      .mocked(fetch)
      .mock.calls.map(([input]) => new URL(String(input)))
      .filter((url) => url.searchParams.has("tag"));

    expect(requestUrls).toHaveLength(2);
    expect(
      requestUrls.map((url) => url.searchParams.get("category")).sort(),
    ).toEqual(["article", "email"]);
    expect(
      requestUrls.every((url) => url.searchParams.get("tag") === "jasonmakes"),
    ).toBe(true);
    expect(result.articles.map((article) => article.title)).toEqual([
      "Newest Article",
      "Newsletter",
      "Older Article",
    ]);
    expect(result.articles[1].url).toBe(
      "https://read.readwise.io/read/newsletter",
    );
  });

  it("uses stored reading data when the Readwise token is missing", async () => {
    const previousReading: ReadingData = {
      articles: [
        {
          title: "Previous Read",
          url: "https://example.com/previous",
          date: Date.parse("2026-06-01T12:00:00.000Z"),
        },
      ],
      lastUpdated: "2026-06-01T12:00:00.000Z",
      provider: "readwise",
      tag: "jasonmakes",
    };
    vi.mocked(kv.get).mockResolvedValue({ reading: previousReading });

    const result = await fetchReadwise();

    expect(result).toBe(previousReading);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses stored legacy Feedly data when the Readwise API fails", async () => {
    process.env.READWISE_ACCESS_TOKEN = "test-token";
    const previousFeedly: ReadingData = {
      articles: [
        {
          title: "Legacy Read",
          url: "https://example.com/legacy",
          date: Date.parse("2026-05-31T12:00:00.000Z"),
        },
      ],
      lastUpdated: "2026-05-31T12:00:00.000Z",
    };
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 500 }));
    vi.mocked(kv.get).mockResolvedValue({ feedly: previousFeedly });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await fetchReadwise();

    expect(result.articles).toEqual(previousFeedly.articles);
    expect(result.provider).toBe("feedly");
    expect(result.tag).toBe("jasonmakes");
  });

  describe("auto-selected reads", () => {
    const recentDocuments = [
      {
        id: "read-half",
        title: "Half Read",
        source_url: "https://example.com/half",
        category: "article",
        reading_progress: 0.5,
        last_opened_at: "2026-06-04T12:00:00.000Z",
        tags: {},
      },
      {
        id: "read-skimmed",
        title: "Skimmed",
        source_url: "https://example.com/skimmed",
        category: "article",
        reading_progress: 0.2,
        last_opened_at: "2026-06-06T12:00:00.000Z",
        tags: {},
      },
      {
        id: "read-private",
        title: "Private Read",
        source_url: "https://example.com/private",
        category: "article",
        reading_progress: 1,
        last_opened_at: "2026-06-06T12:00:00.000Z",
        tags: { Private: { name: "Private" } },
      },
      {
        id: "read-sensitive",
        title: "Sensitive Read",
        source_url: "https://example.com/sensitive",
        category: "article",
        reading_progress: 0.9,
        last_opened_at: "2026-06-05T12:00:00.000Z",
        tags: {},
      },
      {
        id: "read-newest",
        title: "Newest Full Read",
        source_url: "https://example.com/newest-full",
        category: "article",
        reading_progress: 1,
        last_opened_at: "2026-06-07T12:00:00.000Z",
        tags: {},
      },
    ];

    const taggedDocuments = [
      {
        id: "tagged-email",
        title: "Tagged Newsletter",
        url: "https://read.readwise.io/read/tagged-email",
        category: "email",
        last_opened_at: "2026-06-01T12:00:00.000Z",
        tags: { jasonmakes: { name: "jasonmakes" } },
      },
      {
        id: "tagged-private",
        title: "Tagged But Private",
        source_url: "https://example.com/tagged-private",
        category: "article",
        tags: { jasonmakes: {}, private: {} },
      },
    ];

    function mockReader() {
      vi.mocked(fetch).mockImplementation((input) => {
        const url = new URL(String(input));
        if (!url.searchParams.get("tag")) {
          return Promise.resolve(Response.json({ results: recentDocuments }));
        }
        const category = url.searchParams.get("category");
        return Promise.resolve(
          Response.json({
            results: taggedDocuments.filter(
              (document) => document.category === category,
            ),
          }),
        );
      });
    }

    beforeEach(() => {
      process.env.READWISE_ACCESS_TOKEN = "test-token";
      mockReader();
    });

    it("shows read articles the screen approves, newest first, and honors the private tag", async () => {
      vi.mocked(kv.get).mockResolvedValue(null);
      vi.mocked(screenReads).mockResolvedValue(
        new Set(["read-half", "read-newest"]),
      );

      const result = await fetchReadwise();

      expect(result.articles.map((article) => article.title)).toEqual([
        "Newest Full Read",
        "Half Read",
        "Tagged Newsletter",
      ]);
      expect(
        vi.mocked(screenReads).mock.calls[0][0].map((read) => read.id),
      ).toEqual(["read-half", "read-sensitive", "read-newest"]);
      expect(kv.set).toHaveBeenCalledWith(
        "readwise:screened",
        { "read-half": true, "read-sensitive": false, "read-newest": true },
        expect.any(Object),
      );

      const recentUrl = vi
        .mocked(fetch)
        .mock.calls.map(([input]) => new URL(String(input)))
        .find((url) => !url.searchParams.has("tag"));
      expect(recentUrl?.searchParams.get("category")).toBe("article");
      expect(recentUrl?.searchParams.get("updatedAfter")).toBeTruthy();
    });

    it("reuses cached verdicts instead of screening again", async () => {
      vi.mocked(kv.get).mockImplementation(async (key) =>
        key === "readwise:screened"
          ? { "read-half": true, "read-sensitive": false, "read-newest": false }
          : null,
      );

      const result = await fetchReadwise();

      expect(screenReads).not.toHaveBeenCalled();
      expect(result.articles.map((article) => article.title)).toEqual([
        "Half Read",
        "Tagged Newsletter",
      ]);
    });

    it("leaves unscreened reads out when the screen fails", async () => {
      vi.mocked(kv.get).mockResolvedValue(null);
      vi.mocked(screenReads).mockRejectedValue(new Error("OpenAI down"));
      vi.spyOn(console, "error").mockImplementation(() => {});

      const result = await fetchReadwise();

      expect(result.articles.map((article) => article.title)).toEqual([
        "Tagged Newsletter",
      ]);
      expect(kv.set).not.toHaveBeenCalled();
    });
  });
});
