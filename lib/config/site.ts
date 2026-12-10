import type { Metadata } from "next";

/** Canonical production origin — used to resolve absolute OG/Twitter URLs. */
export const SITE_URL = "https://jasonmakes.co";

/** Default meta description, used until one is set in Keystatic. */
export const SITE_DESCRIPTION =
  "I'm Jason Elgin, a product leader who still designs and builds. Writing, case studies, and side projects about deciding what's worth making, then making it.";

/** Suffix for the homepage <title>, after the site title. */
export const SITE_TITLE_TAGLINE = "Product, design & the things I build";

/**
 * Default 1200×630 social card (scripts/generate-site-icons.ts). Used wherever a
 * page has no image of its own, so shared links never render as a bare card.
 */
export const DEFAULT_SHARE_IMAGE = {
  url: "/images/site/share-default.png",
  width: 1200,
  height: 630,
  alt: "Jason Makes: I'm Jason Elgin. Product, design & the things I build.",
};

export const siteMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: `Jason Makes | ${SITE_TITLE_TAGLINE}`,
  description: SITE_DESCRIPTION,
  applicationName: "Jason Makes",
  authors: [{ name: "Jason Elgin", url: SITE_URL }],
  creator: "Jason Elgin",
  publisher: "Jason Elgin",
  formatDetection: { email: false, address: false, telephone: false },
  appleWebApp: { title: "Jason Makes", statusBarStyle: "black-translucent" },
};

export const NAVIGATION_TITLE = "jason | makes";

/**
 * Build per-page metadata (title, description, canonical, OpenGraph, Twitter) for
 * a content detail page. `metadataBase` (set above) resolves the relative `path`
 * and `image` to absolute URLs, so social scrapers (LinkedIn, X, etc.) get a
 * fully-qualified card.
 *
 * Pass `imageDimensions` only when the image's size is known (e.g. the generated
 * 1200×630 master); omit it for arbitrary author-supplied hero images.
 */
export function buildContentMetadata(input: {
  title: string;
  description: string;
  path: string;
  image?: string;
  imageDimensions?: { width: number; height: number };
}): Metadata {
  const { title, description, path, image, imageDimensions } = input;

  const ogImages = image
    ? [
        imageDimensions
          ? { url: image, ...imageDimensions, alt: title }
          : { url: image, alt: title },
      ]
    : [DEFAULT_SHARE_IMAGE];

  return {
    title: `${title} | Jason Makes`,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "article",
      title,
      description,
      url: path,
      images: ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image ?? DEFAULT_SHARE_IMAGE.url],
    },
  };
}

/**
 * Lighter metadata builder for listing/index pages (Articles, Case Studies,
 * Hobby Projects, About). Adds a canonical URL and `website`-type OpenGraph/Twitter
 * cards, falling back to the default share card when no image is given. `title` is the full page title (already suffixed with the site name).
 */
export function buildListingMetadata(input: {
  title: string;
  description: string;
  path: string;
  image?: string;
}): Metadata {
  const { title, description, path, image } = input;
  const images = image ? [{ url: image }] : [DEFAULT_SHARE_IMAGE];

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      title,
      description,
      url: path,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image ?? DEFAULT_SHARE_IMAGE.url],
    },
  };
}
