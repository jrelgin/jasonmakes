# Jason Makes - Architectural Overview

## Conventions (read first)
`docs/conventions.md` is the rulebook for writing, key points, typography, design and engineering patterns on this site. Read the relevant section before changing copy, components or styles. `pnpm check:conventions` enforces the mechanical rules; it runs as a Stop hook (`.claude/settings.json`) on the files you changed and in CI on every pull request and push to `main`. If the hook blocks you, fix the finding. If a rule seems wrong, say so to the user rather than working around it, and change the doc, the script and its tests together.

## Project Overview
Jason Makes is a dynamic personal portfolio website built with Next.js 15 that showcases articles and case studies while featuring a unique "Daily Profile" system. Content is edited through Keystatic and committed directly to the repo, while the daily profile aggregates data from external APIs.

## Technology Stack
- **Framework**: Next.js 15.3.2 with App Router
- **UI**: React 19.0.0 with Tailwind CSS 4
- **Content Management**: Keystatic (GitHub storage)
- **Database**: Upstash Redis (formerly Vercel KV) via `@upstash/redis`
- **Live config**: Vercel Edge Config via `@vercel/global-config`
- **Deployment**: Vercel with Edge Functions
- **Testing**: Vitest with React Testing Library
- **Code Quality**: Biome for linting/formatting

## Architecture Components

### 1. Content Management System (Keystatic)

#### Collections
Keystatic defines two Git-backed collections in `keystatic.config.ts`:
- **Articles** – Markdown/MDX files in `content/articles` with frontmatter (`title`, `slug`, `excerpt`, `publishDate`, `heroImage`, `tags`).
- **Case Studies** – Mirror the article schema but write to `content/case-studies`.

#### Editing Flow

1. **Admin UI** (`src/app/(admin)/keystatic/[[...params]]/page.tsx`): renders the Keystatic interface backed by the GitHub storage adapter.
2. **GitHub App**: `KEYSTATIC_GITHUB_CLIENT_ID/SECRET/SLUG` configure the App so production and local editing use the same credentials. Commits land directly on `main`.
3. **Data Access** (`lib/data/content.ts`): wraps Keystatic's reader for listing and fetching entries. Body content is resolved as Markdown and rendered with a small Markdown component.
4. **Assets**: Hero images are committed under `public/images/...` so Vercel serves them statically without additional storage services.

#### Static Generation
- Article and case-study pages are statically generated and read from the filesystem.
- Revalidation is optional (existing `/api/refresh-content` endpoint can be triggered if on-demand regeneration is needed).

### 2. Daily Profile System

#### Data Aggregation Pipeline
The Daily Profile system runs via an hourly cron job (`/api/cron/update-profile`) that:

1. **Weather Data** (`lib/providers/weather.ts`):
   - Fetches from Open-Meteo API for Boston coordinates
   - Includes temperature, conditions, humidity, wind speed
   - No API key required (open API)

2. **Readwise Reader Integration** (`lib/providers/readwise.ts`):
   - Requires a Readwise API access token
   - Auto-selects Reader articles opened in the last 30 days that I've read at least 50% of; an AI screen (`lib/providers/read-screen.ts`) leaves out anything sensitive, and its verdicts are cached in KV (`readwise:screened`) so reads don't flicker
   - Also includes articles and forwarded emails tagged with `READWISE_POST_TAG` (defaults to `jasonmakes`), unscreened
   - Anything tagged `READWISE_PRIVATE_TAG` (defaults to `private`) never shows, even if it also has the post tag
   - Extracts title, URL, source, image, summary/excerpt, and date
   - Preserves previous good reading data when the tag is empty or the API fails

3. **Spotify Integration** (`lib/providers/spotify.ts`):
   - Uses a user refresh token; on this app it expires after 180 days. When the cron logs "Spotify refresh token expired or revoked", run `pnpm spotify:auth`: it writes the new token to `.env.local` and Vercel Production and redeploys. A local scheduled task (`refresh-spotify-token`) runs it monthly with `--yes --min-age-days 120`
   - On failure the cron keeps the previous track from KV (with its original `lastUpdated`)
   - Fetches recently played tracks
   - Includes artist, album, and play time
   - Implements token refresh logic

4. **AI Summary** (`lib/providers/openai.ts`):
   - Generates contextual blurb based on aggregated data
   - Uses `gpt-6-luna` with reasoning off (`lib/providers/openai-model.ts`) for the blurb and the reads screen; override with `OPENAI_BLURB_MODEL` when OpenAI retires a model. Reasoning models reject `max_tokens` and only take `temperature` with reasoning off
   - Writes in the first person; leaves out music played more than 7 days ago
   - Reads like a casual note: picks two of weather, reading and music, rounds temperatures, rewords headlines, and never invents links between them. The code rotates what the note opens with and passes in the last blurb so wording varies. The live prompt is `prompt_blurb_v1` in the `daily-profile-config` Edge Config store (read with `@vercel/global-config`, which uses the `EDGE_CONFIG` connection string), with a fallback kept in step in `lib/providers/openai.ts`
   - On failure the cron writes a plain first-person blurb from the same data (`lib/blurb.ts`)

#### Data Storage Strategy
- All profile data stored in Upstash Redis (`lib/kv.ts`, using the `KV_REST_API_URL` and `KV_REST_API_TOKEN` variables from the old Vercel KV store)
- 48-hour TTL for automatic cleanup
- Key structure: `profile.weather`, `profile.reading`, etc.
- Atomic updates to prevent partial data states

### 3. Frontend Architecture

#### Server Components
The homepage sits on the inner pages' gradient; the animated sea is only seen through a round window:
- `DailyCurrent.tsx` (server): reads the blurb and aggregated profile from KV (Upstash Redis) and renders `HomeWindow` with `BelowTheSurface` (the weather, last track and latest reads) as its contents.
- `HomeWindow.tsx` (client): the window, the blurb as its caption, and "What is this daily current?", which opens the window into the readings. The sea is a `position: fixed`, viewport-sized `SeascapeCanvas` clipped by the window's `clip-path`, so nothing between the window and the page root may set `transform`, `filter`, `contain` or `will-change`.

#### Typography Rules
- **No eyebrows** (small labels above headings) by default. Read `docs/eyebrows.md` before adding any label above a heading; it lists the one allowed case.
- **Lists are not quotes.** An accent rule down the left edge is the blockquote style. Case-study outcomes and hobby highlights use `KeyPointsList` (a short accent tick per item), only as the last row of the detail page's `MetaGrid`, never on listing cards. Up to 3 points, 16 words each, results first. See `docs/conventions.md`.

#### Motion
- **Every page surfaces the same way.** Nav and logo are on the first frame; content rises in 90ms beats, top to bottom, settling within about a second. Read `docs/motion.md` before adding or changing any on-load animation; it has the tokens (`--motion-*` in `src/styles/pages.css`), the `.u-rise` / `.u-fade` classes and the beat map for each page.

#### Editorial Voice
- **Em dashes: never add, never remove.** New copy has no em dashes. Existing copy keeps the ones it has; don't edit them out. See `docs/conventions.md#writing`.
- **First person, always.** This is Jason's own site: site copy speaks as "I" ("I lead product at Standard Education"), never "Jason does…" or "he…". This covers headings, intros, metadata, UI copy, and generated text such as the daily blurb (its prompt lives in Edge Config as `prompt_blurb_v1`, with a fallback in `lib/providers/openai.ts`).

#### Routing Structure
```
/                    - Homepage with profile widgets
/articles           - Article listing page
/articles/[slug]    - Individual article page
/case-studies       - Case study listing
/case-studies/[slug] - Individual case study
```

### 4. API Routes

All API routes use Edge Runtime for optimal performance unless noted:

- `/api/cron/update-profile`: Main data aggregation endpoint
- `/api/keystatic/[[...params]]`: GitHub-backed Keystatic proxy (Node.js runtime)
- `/api/refresh-content`: Optional ISR helper for forcing page revalidation
- `/api/debug/*`: Development endpoints for testing providers

### 5. Error Handling & Resilience

#### Provider-Level Error Handling
Each data provider implements independent error handling:
- Returns fallback data on failure
- Logs errors for monitoring
- Prevents cascade failures
- Preserves previous data when APIs return empty results

#### Cron Job Resilience
- Validates cron authorization header
- Catches and logs all errors
- Returns success even if individual providers fail
- Ensures other providers continue updating

## Development Workflow

### Environment Variables
Required environment variables:
```
CRON_SECRET                       - Authorization for cron endpoints
KEYSTATIC_GITHUB_CLIENT_ID        - GitHub App client ID for Keystatic
KEYSTATIC_GITHUB_CLIENT_SECRET    - GitHub App client secret
KEYSTATIC_SECRET                  - Session secret for Keystatic auth
NEXT_PUBLIC_KEYSTATIC_GITHUB_APP_SLUG - GitHub App slug for Keystatic UI
READWISE_ACCESS_TOKEN             - Readwise API access token
READWISE_POST_TAG                 - Reader tag that always adds a read to latest reads (defaults to jasonmakes)
READWISE_PRIVATE_TAG              - Reader tag that hides a read from latest reads (defaults to private)
SPOTIFY_CLIENT_ID                 - Spotify app credentials
SPOTIFY_CLIENT_SECRET
SPOTIFY_REFRESH_TOKEN
OPENAI_API_KEY                    - OpenAI API key
OPENAI_BLURB_MODEL                - Optional; model override for the blurb and reads screen (defaults to gpt-6-luna)
```

### Local Development
1. **Package Manager**: Always use `pnpm` (not npm) - configured as packageManager in package.json
2. Use debug endpoints to test providers individually
3. In-memory caching prevents API rate limits
4. Environment-based configuration for dev/prod

### Testing Strategy
- Unit tests for providers and utilities
- Integration tests for API routes
- Mocked external API responses
- Test data fixtures for consistent testing

## Performance Optimizations

1. **Edge Runtime**: API routes run at edge for low latency
2. **Static Generation**: Content pages built at deploy time
3. **Prefetching**: Links prefetch on hover
4. **Image Optimization**: Next.js Image component with lazy loading
5. **Caching**: Multi-layer caching (CDN, KV, in-memory)

## Security Considerations

1. **API Keys**: All stored as environment variables
2. **Server-Side Only**: External APIs called only from server
3. **CORS**: Proper headers on API routes
4. **Authentication**: Cron routes protected by secret
5. **Rate Limiting**: Implemented via caching strategies

## Deployment

The site is deployed on Vercel with:
- Automatic deployments from main branch
- Preview deployments for PRs
- Edge Functions for API routes
- Integrated KV store
- Cron job scheduling

## Future Considerations

1. **Webhook Security**: Add signature verification for profile refresh webhook (if kept)
2. **Cache Warming**: Pre-generate popular content
3. **Analytics**: Add privacy-focused analytics
4. **A/B Testing**: Experiment with different layouts
5. **Internationalization**: Support multiple languages
