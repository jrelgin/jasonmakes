import { describe, expect, it } from "vitest";

import nextConfig from "../next.config";

describe("Next.js config", () => {
  it("traces Keystatic content into every route's serverless function", () => {
    expect(nextConfig.outputFileTracingIncludes).toMatchObject({
      "/**": ["./content/**/*"],
    });
  });
});
