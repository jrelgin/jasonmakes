import { Redis, type RedisConfigNodejs } from "@upstash/redis";

// Upstash Redis client for the KV_REST_API_* variables Vercel set up for the
// store (they kept their names when Vercel KV moved to Upstash). These options
// match what @vercel/kv's createClient used, so reads, writes and caching
// behave as before: values are JSON-serialized on write and parsed on read
// (Upstash's default), Next's fetch cache uses "default" rather than Upstash's
// "no-store", commands are auto-pipelined, and Upstash telemetry is off.
function createRedisClient(url: string, token: string): Redis {
  const config: RedisConfigNodejs = {
    url,
    token,
    cache: "default",
    enableAutoPipelining: true,
    enableTelemetry: false,
  };
  return new Redis(config);
}

// Edge compatible KV client, built when credentials are present at startup
const edgeKVClient =
  process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN
    ? createRedisClient(
        process.env.KV_REST_API_URL,
        process.env.KV_REST_API_TOKEN,
      )
    : null;

// Fallback when credentials are missing at startup, same as @vercel/kv's `kv`
// export: it reads the variables on first use and throws if they're still
// missing, so callers' existing error handling takes over.
let lazyClient: Redis | null = null;
const lazyKV = new Proxy({} as Redis, {
  get(_target, prop) {
    if (!lazyClient) {
      if (!process.env.KV_REST_API_URL || !process.env.KV_REST_API_TOKEN) {
        throw new Error(
          "lib/kv: Missing required environment variables KV_REST_API_URL and KV_REST_API_TOKEN",
        );
      }
      lazyClient = createRedisClient(
        process.env.KV_REST_API_URL,
        process.env.KV_REST_API_TOKEN,
      );
    }
    return Reflect.get(lazyClient, prop);
  },
});

/**
 * In-memory KV store implementation for local development
 */

// Type for stored values - can be refined as needed
type StoredValue = unknown;

// In-memory store for development
const mockStore = new Map<string, StoredValue>();
const mockExpirations = new Map<string, number>();

// Check if we should use real services
const useRealServices = process.env.DEV_REAL === "1";
const isDevelopment = process.env.NODE_ENV === "development";

// Seed data for local development
function seedMockData() {
  if (isDevelopment && !useRealServices) {
    // Only seed if store is empty
    if (mockStore.size === 0) {
      // Sample weather data
      const sampleWeather = {
        temperature: 75.5,
        condition: "Partly Cloudy",
        city: process.env.WEATHER_CITY || "Atlanta",
        lastUpdated: new Date().toISOString(),

        // Enhanced data fields
        temperature_high: 84.2,
        temperature_low: 62.8,
        mean_humidity: 68,
        precipitation_prob: 30,
        humidity_classification: "Somewhat Humid",
      };

      const sampleReading = {
        articles: [],
        lastUpdated: new Date().toISOString(),
        provider: "readwise",
        tag: process.env.READWISE_POST_TAG || "jasonmakes",
      };

      // Sample profile
      mockStore.set("profile", {
        weather: sampleWeather,
        reading: sampleReading,
      });

      // Sample blurb
      mockStore.set(
        "blurb",
        `I'm in Atlanta where it's 76°F and partly cloudy.`,
      );
    }
  }
}

// Initialize seed data
seedMockData();

// Mock KV implementation
const mockKV = {
  get: async <T>(key: string): Promise<T | null> => {
    // Check if key has expired
    const expiry = mockExpirations.get(key);
    if (expiry && Date.now() > expiry) {
      mockStore.delete(key);
      mockExpirations.delete(key);
      return null;
    }
    return (mockStore.get(key) as T) || null;
  },

  set: async <T>(
    key: string,
    value: T,
    options?: { ex?: number },
  ): Promise<string> => {
    mockStore.set(key, value);
    if (options?.ex) {
      mockExpirations.set(key, Date.now() + options.ex * 1000);
    } else {
    }
    return "OK";
  },

  // Add any other KV methods as needed
};

// Export the appropriate KV implementation based on environment
// Priority: 1. Edge client (credentials present), 2. lazy Upstash client (no credentials at startup, outside development), 3. Mock KV (for development)
export const kv =
  edgeKVClient || (!isDevelopment || useRealServices ? lazyKV : mockKV);

// For debugging purposes - only available in development
export const getMockStore = () => {
  if (!isDevelopment || useRealServices) return null;

  // Format expirations as readable dates
  const expirations = Object.fromEntries(
    Array.from(mockExpirations.entries()).map(([key, timestamp]) => [
      key,
      {
        timestamp,
        readableTime: new Date(timestamp).toISOString(),
        expires: timestamp > Date.now() ? "not yet" : "expired",
        ttlSeconds: Math.max(0, Math.floor((timestamp - Date.now()) / 1000)),
      },
    ]),
  );

  return {
    data: Object.fromEntries(mockStore.entries()),
    expirations,
    isMocked: true,
    lastUpdated: new Date().toISOString(),
  };
};
