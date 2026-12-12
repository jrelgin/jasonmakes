# Site conventions

The editorial, typographic and design rules this site has settled on, in one
place. Rules marked **[checked]** are enforced by `pnpm check:conventions`
(`scripts/check-conventions.mjs`), which runs:

- as a Claude Code **Stop hook** (`.claude/settings.json`) on the files a
  session changed, so Claude can't finish with a violation;
- in **CI** (`.github/workflows/checks.yml`) on every pull request and every
  push to `main`, including Keystatic commits, on the files that change.

Run `pnpm check:conventions` for the whole repo. The rest need judgment: read
the relevant section before changing copy, components or styles.

To change a rule, change this doc, the script and its tests together, in the
same commit.

## Writing

- **First person, always.** Site copy speaks as "I", never "Jason does…" or
  "he…". Covers headings, intros, metadata, UI copy and generated text such as
  the daily blurb. **[checked]** for "Jason" plus a verb.
- **Em dashes: don't add new ones, never remove old ones.** New copy (content
  files and UI strings) is written without em dashes: use a full stop, a comma
  or parentheses, and don't just swap in a colon. Copy Jason has already
  written keeps its em dashes; never edit them out, even when touching the
  sentence for another reason. Code comments are exempt. **[checked]** on the
  diff: a change may not add an em dash to copy or remove an existing one.
  Pushes to `main` (Jason's own Keystatic edits) only check for new ones.
- **Plain and specific.** Say what happened and what changed. Round numbers
  the way a person would say them. No marketing taglines; if a phrase matters,
  it belongs in the lede.

## Key points

Case-study **outcomes** and hobby-project **highlights** are a short list of
proof, not a second summary.

- **Up to 3 points, 16 words max each.** **[checked]**
- **Results first.** Lead with the change or the number ("District funding
  from the count rose while enrollment fell"), not the activity ("Designed
  support for…"). Activities and backstory go in the body copy.
- **Detail pages only.** They render as the last, full-width row of the
  MetaGrid ("Outcomes" or "Highlights"). Listing cards (FeatureCard, IndexRow)
  show title, meta line, excerpt and link only. **[checked]**: `KeyPointsList`
  may only be used by `MetaGrid`.
- **A list, not quotes.** One list with a short accent tick per item and
  wrapped lines hanging under the text. An accent rule down the left edge is
  the blockquote style and is reserved for quotes and callouts. **[checked]**

## Typography

- **No eyebrows.** Nothing small sits above a heading; metadata goes below the
  title. The one allowed case and the audit are in `docs/eyebrows.md`.
  **[checked]** for the `u-eyebrow` class and `eyebrow` props.
- **One role per typeface:** Gloock for titles (`u-title`), Instrument Serif
  italic for labels, ledes and back links (`u-label`, `u-lede`,
  `u-backlink`), Geist Mono for meta lines (`u-meta`). Don't introduce new
  type styles on inner pages; reuse these classes.

## Design

- **Theme tokens only.** Colours come from the `--u-*` and `--home-*` tokens,
  and every token has a day (`hokusai`) and a night (`twilight`) value.
  **[checked]**: no hex colours in Tailwind classes; token parity in CSS.
- **Night is quiet.** Chrome must never outshine the content. At night the nav
  is a dark ink plate with a silver hairline rim; silver is kept for the logo,
  the rim and the current-page marker.
- **Flat chrome.** No gradients, grain or bevels on the nav or panels. The 3D
  plate logo is the one physical object; faking metal in CSS next to it reads
  as dated.
- **Panels:** hairline border, 6px radius, frosted ground, no shadow. The
  inner-page sheet (`.read-veil`) stops being a card below 640px: no border,
  glass or inset, so content sits at the nav's 1rem margin. Don't nest frames
  inside frames on phones.
- **Motion:** one quiet animated flourish per masthead (the drifting wave).
  Every animation has a `prefers-reduced-motion` fallback in the same file.
  **[checked]**
- **Homepage window:** nothing between `HomeWindow` and the page root may set
  `transform`, `filter`, `contain` or `will-change`, or the sea stops being
  clipped by the window.

## Engineering

- **pnpm only.** No `package-lock.json`, `yarn.lock` or `bun.lockb`.
  **[checked]**
- **Content images** are committed under `public/images/...`, and every
  `heroImage` and inline image path must exist. **[checked]**
- **Tests move with components.** Change a component's behaviour, update its
  test in `__tests__/`.
- API routes default to the Edge runtime; Keystatic and the profile cron use
  Node.js. OpenAI model ids live in `lib/providers/openai-model.ts`. The blurb
  prompt lives in Edge Config with a fallback in `lib/providers/openai.ts`;
  keep the two in step.
- Analytics: follow `.cursor/rules/posthog-integration.mdc`.
