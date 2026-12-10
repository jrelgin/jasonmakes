import { kv } from "../kv";
import { type ReadCandidate, screenReads } from "./read-screen";

export interface ReadingArticle {
  title: string;
  url: string;
  date: number;
  source?: string;
  imageUrl?: string;
  excerpt?: string;
}

export interface ReadingData {
  articles: ReadingArticle[];
  lastUpdated: string;
  provider?: "readwise" | "feedly";
  tag?: string;
}

export interface ReadwiseDocument {
  id?: string | number;
  title?: string | null;
  url?: string | null;
  source_url?: string | null;
  author?: string | null;
  source?: string | null;
  site_name?: string | null;
  category?: string | null;
  location?: string | null;
  image_url?: string | null;
  summary?: string | null;
  notes?: string | null;
  published_date?: string | null;
  saved_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  last_opened_at?: string | null;
  reading_progress?: number | null;
  tags?: Record<string, unknown> | string[] | null;
}

interface ReadwiseListResponse {
  results?: ReadwiseDocument[];
  nextPageCursor?: string | null;
}

type ReadwisePublishCategory = "article" | "email";

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

type LegacyReadingProfile = {
  reading?: ReadingData;
  feedly?: ReadingData;
};

const READWISE_API_URL = "https://readwise.io/api/v3/list/";
const DEFAULT_POST_TAG = "jasonmakes";
const DEFAULT_PRIVATE_TAG = "private";
const DEFAULT_FETCH_LIMIT = 10;
const MAX_ARTICLES = 10;
const CACHE_DURATION_MS = 15 * 60 * 1000;
const PUBLISH_CATEGORIES: ReadwisePublishCategory[] = ["article", "email"];

// Auto-selected reads: Reader articles I've read at least this far into,
// opened in the last READ_WINDOW_DAYS. Emails, PDFs and the rest only show
// up when tagged with the post tag.
const MIN_READING_PROGRESS = 0.5;
const READ_WINDOW_DAYS = 30;
const READ_PAGE_SIZE = 100;
const READ_MAX_PAGES = 3;

// The AI screen's verdicts, keyed by Reader document id, so a read doesn't
// flicker in and out between hourly runs.
const SCREEN_VERDICTS_KEY = "readwise:screened";
const SCREEN_VERDICTS_TTL_SECONDS = 60 * 60 * 24 * 45;

const memoryCache: Record<string, CacheEntry<ReadingData>> = {};

function getPostTag(): string {
  return process.env.READWISE_POST_TAG?.trim() || DEFAULT_POST_TAG;
}

function getPrivateTag(): string {
  return process.env.READWISE_PRIVATE_TAG?.trim() || DEFAULT_PRIVATE_TAG;
}

function getReadwiseToken(): string {
  return process.env.READWISE_ACCESS_TOKEN?.trim() || "";
}

function cleanText(value?: string | null): string | undefined {
  if (!value) {
    return undefined;
  }

  const cleaned = value
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned || undefined;
}

function truncateText(value?: string, maxLength = 160): string | undefined {
  if (!value) {
    return undefined;
  }

  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength).trimEnd()}...`;
}

function firstText(
  ...values: Array<string | null | undefined>
): string | undefined {
  for (const value of values) {
    const cleaned = cleanText(value);
    if (cleaned) {
      return cleaned;
    }
  }

  return undefined;
}

function isHttpUrl(value?: string): boolean {
  if (!value) {
    return false;
  }

  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function firstUrl(
  ...values: Array<string | null | undefined>
): string | undefined {
  const cleanedValues = values
    .map((value) => firstText(value))
    .filter((value): value is string => Boolean(value));

  return cleanedValues.find(isHttpUrl) ?? cleanedValues[0];
}

function parseTimestamp(...values: Array<string | null | undefined>): number {
  for (const value of values) {
    if (!value) {
      continue;
    }

    const timestamp = Date.parse(value);
    if (Number.isFinite(timestamp)) {
      return timestamp;
    }
  }

  return Date.now();
}

function emptyReadingData(tag = getPostTag()): ReadingData {
  return {
    articles: [],
    lastUpdated: new Date().toISOString(),
    provider: "readwise",
    tag,
  };
}

function hasArticles(data?: ReadingData | null): data is ReadingData {
  return Array.isArray(data?.articles) && data.articles.length > 0;
}

function buildTaggedUrl(
  tag: string,
  category: ReadwisePublishCategory,
): string {
  const url = new URL(READWISE_API_URL);
  url.searchParams.set("tag", tag);
  url.searchParams.set("category", category);
  url.searchParams.set("limit", String(DEFAULT_FETCH_LIMIT));
  return url.toString();
}

function buildRecentReadsUrl(updatedAfter: string, pageCursor?: string) {
  const url = new URL(READWISE_API_URL);
  url.searchParams.set("category", "article");
  url.searchParams.set("updatedAfter", updatedAfter);
  url.searchParams.set("limit", String(READ_PAGE_SIZE));
  if (pageCursor) {
    url.searchParams.set("pageCursor", pageCursor);
  }
  return url.toString();
}

async function fetchReadwiseList(
  url: string,
  token: string,
  label: string,
): Promise<ReadwiseListResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: {
        Authorization: `Token ${token}`,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Readwise ${label} API error: ${response.status}`);
    }

    return (await response.json()) as ReadwiseListResponse;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchReadwiseCategory(
  tag: string,
  token: string,
  category: ReadwisePublishCategory,
): Promise<ReadwiseDocument[]> {
  const data = await fetchReadwiseList(
    buildTaggedUrl(tag, category),
    token,
    category,
  );
  return data.results ?? [];
}

/** Articles opened in the last READ_WINDOW_DAYS, at any reading progress. */
async function fetchRecentArticles(token: string): Promise<ReadwiseDocument[]> {
  const updatedAfter = new Date(
    Date.now() - READ_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  const documents: ReadwiseDocument[] = [];
  let pageCursor: string | undefined;

  for (let page = 0; page < READ_MAX_PAGES; page++) {
    const data = await fetchReadwiseList(
      buildRecentReadsUrl(updatedAfter, pageCursor),
      token,
      "recent reads",
    );
    documents.push(...(data.results ?? []));
    pageCursor = data.nextPageCursor ?? undefined;
    if (!pageCursor) {
      break;
    }
  }

  return documents;
}

export function hasTag(document: ReadwiseDocument, tag: string): boolean {
  const wanted = tag.toLowerCase();
  const tags = document.tags;
  if (!tags) {
    return false;
  }

  const names = Array.isArray(tags) ? tags : Object.keys(tags);
  return names.some((name) => name.toLowerCase() === wanted);
}

export function isSubstantiallyRead(document: ReadwiseDocument): boolean {
  return (document.reading_progress ?? 0) >= MIN_READING_PROGRESS;
}

function documentKey(document: ReadwiseDocument): string | undefined {
  if (document.id !== undefined && document.id !== null) {
    return String(document.id);
  }
  return firstUrl(document.source_url, document.url);
}

/**
 * Keep the auto-selected reads the AI screen approves. Verdicts are cached in
 * KV; if screening fails, unscreened reads are left out (fail closed).
 */
async function screenAutoReads(
  documents: ReadwiseDocument[],
): Promise<{ approved: ReadwiseDocument[]; rejected: ReadwiseDocument[] }> {
  let verdicts: Record<string, boolean> = {};
  try {
    verdicts =
      (await kv.get<Record<string, boolean>>(SCREEN_VERDICTS_KEY)) ?? {};
  } catch (error) {
    console.warn("Failed to read Readwise screen verdicts from KV:", error);
  }

  const unscreened: ReadCandidate[] = [];
  for (const document of documents) {
    const key = documentKey(document);
    const article = normalizeReadwiseDocument(document);
    if (key && article && verdicts[key] === undefined) {
      unscreened.push({
        id: key,
        title: article.title,
        source: article.source,
        excerpt: article.excerpt,
      });
    }
  }

  if (unscreened.length > 0) {
    try {
      const approvedIds = await screenReads(unscreened);
      for (const candidate of unscreened) {
        verdicts[candidate.id] = approvedIds.has(candidate.id);
      }

      // Only keep verdicts for reads still in the window.
      const current = new Set(
        documents.map(documentKey).filter((key): key is string => !!key),
      );
      const pruned = Object.fromEntries(
        Object.entries(verdicts).filter(([key]) => current.has(key)),
      );
      await kv.set(SCREEN_VERDICTS_KEY, pruned, {
        ex: SCREEN_VERDICTS_TTL_SECONDS,
      });
    } catch (error) {
      console.error(
        "Readwise read screening failed; leaving unscreened reads out:",
        error,
      );
    }
  }

  const approved: ReadwiseDocument[] = [];
  const rejected: ReadwiseDocument[] = [];
  for (const document of documents) {
    const key = documentKey(document);
    if (key && verdicts[key] === true) {
      approved.push(document);
    } else if (key && verdicts[key] === false) {
      rejected.push(document);
    }
  }

  return { approved, rejected };
}

function getDocumentSortTimestamp(document: ReadwiseDocument): number {
  return parseTimestamp(
    document.last_opened_at,
    document.saved_at,
    document.created_at,
    document.updated_at,
    document.published_date,
  );
}

function normalizeReadwiseDocuments(
  documents: ReadwiseDocument[],
): ReadingArticle[] {
  const articlesByUrl = new Map<
    string,
    { article: ReadingArticle; sortTimestamp: number }
  >();

  for (const document of documents) {
    const article = normalizeReadwiseDocument(document);
    if (!article) {
      continue;
    }

    const sortTimestamp = getDocumentSortTimestamp(document);
    const existing = articlesByUrl.get(article.url);
    if (!existing || sortTimestamp > existing.sortTimestamp) {
      articlesByUrl.set(article.url, { article, sortTimestamp });
    }
  }

  return Array.from(articlesByUrl.values())
    .sort((left, right) => right.sortTimestamp - left.sortTimestamp)
    .map(({ article }) => article);
}

async function getStoredReadingFallback(
  tag: string,
  excludedUrls: Set<string> = new Set(),
): Promise<ReadingData | null> {
  try {
    const profile = await kv.get<LegacyReadingProfile>("profile");

    if (hasArticles(profile?.reading)) {
      if (excludedUrls.size === 0) {
        return profile.reading;
      }
      const articles = profile.reading.articles.filter(
        (article) => !excludedUrls.has(article.url),
      );
      return articles.length > 0 ? { ...profile.reading, articles } : null;
    }

    if (hasArticles(profile?.feedly)) {
      return {
        ...profile.feedly,
        provider: profile.feedly.provider ?? "feedly",
        tag: profile.feedly.tag ?? tag,
      };
    }
  } catch (error) {
    console.error("Failed to fetch stored reading data from KV:", error);
  }

  return null;
}

export function normalizeReadwiseDocument(
  document: ReadwiseDocument,
): ReadingArticle | null {
  const title = firstText(document.title);
  const url = firstUrl(document.source_url, document.url);

  if (!title || !url) {
    return null;
  }

  const source = firstText(
    document.site_name,
    document.source,
    document.author,
  );
  const excerpt = truncateText(firstText(document.summary, document.notes));

  return {
    title,
    url,
    date: parseTimestamp(
      document.published_date,
      document.saved_at,
      document.created_at,
      document.updated_at,
    ),
    source,
    imageUrl: document.image_url || undefined,
    excerpt,
  };
}

export async function fetchReadwise(): Promise<ReadingData> {
  const tag = getPostTag();
  const cacheKey = `readwise-data:${tag}`;
  const isDev = process.env.NODE_ENV === "development";

  if (isDev && memoryCache[cacheKey]) {
    const { data, timestamp } = memoryCache[cacheKey];
    if (Date.now() - timestamp < CACHE_DURATION_MS) {
      return data;
    }
  }

  const token = getReadwiseToken();
  if (!token) {
    return (await getStoredReadingFallback(tag)) ?? emptyReadingData(tag);
  }

  try {
    const [recentResult, ...categoryResults] = await Promise.allSettled([
      fetchRecentArticles(token),
      ...PUBLISH_CATEGORIES.map((category) =>
        fetchReadwiseCategory(tag, token, category),
      ),
    ]);
    const taggedDocuments: ReadwiseDocument[] = [];
    const errors: unknown[] = [];

    for (const result of categoryResults) {
      if (result.status === "fulfilled") {
        taggedDocuments.push(...result.value);
      } else {
        errors.push(result.reason);
      }
    }

    const recentDocuments =
      recentResult.status === "fulfilled" ? recentResult.value : [];
    if (recentResult.status === "rejected") {
      errors.push(recentResult.reason);
    }

    if (errors.length === categoryResults.length + 1) {
      throw new AggregateError(errors, "All Readwise requests failed");
    }

    for (const error of errors) {
      console.warn("A Readwise request failed:", error);
    }

    // The private tag beats everything, including the post tag.
    const privateTag = getPrivateTag();
    const isPrivate = (document: ReadwiseDocument) =>
      hasTag(document, privateTag);

    const tagged = taggedDocuments.filter((document) => !isPrivate(document));
    const autoCandidates = recentDocuments.filter(
      (document) =>
        isSubstantiallyRead(document) &&
        !isPrivate(document) &&
        !hasTag(document, tag),
    );
    const { approved, rejected } = await screenAutoReads(autoCandidates);

    const articles = normalizeReadwiseDocuments([...tagged, ...approved]).slice(
      0,
      MAX_ARTICLES,
    );

    // Never let the stored fallback bring back something hidden this run.
    const excludedUrls = new Set(
      [...taggedDocuments, ...recentDocuments]
        .filter(isPrivate)
        .concat(rejected)
        .map((document) => normalizeReadwiseDocument(document)?.url)
        .filter((url): url is string => !!url),
    );

    const readingData: ReadingData = {
      articles,
      lastUpdated: new Date().toISOString(),
      provider: "readwise",
      tag,
    };

    if (articles.length === 0) {
      return (await getStoredReadingFallback(tag, excludedUrls)) ?? readingData;
    }

    if (isDev) {
      memoryCache[cacheKey] = {
        data: readingData,
        timestamp: Date.now(),
      };
    }

    return readingData;
  } catch (error) {
    console.error("Failed to fetch Readwise data:", error);

    const fallback = await getStoredReadingFallback(tag);
    if (fallback) {
      return fallback;
    }

    if (isDev && memoryCache[cacheKey]) {
      return memoryCache[cacheKey].data;
    }

    return emptyReadingData(tag);
  }
}
