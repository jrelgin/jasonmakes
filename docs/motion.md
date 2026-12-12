# Motion: the load sequence

Every page arrives the same way: it **surfaces**. The frame of the site is
already there, and the content rises into it from the top down in a few quick
beats, the way things come up out of water. Nothing arrives after the reader
has started reading.

Read this before adding or changing any on-load animation. The tokens and
classes live in `src/styles/pages.css` ("Motion: the load sequence").

## The rules

1. **Chrome never animates in.** The nav bar and the logo are on the first
   frame. They are the shore the page arrives at. The 3D plate logo shows a
   still poster of itself (`public/images/site/plate-logo-{day,night}.webp`)
   until WebGL is ready, then fades the live canvas in over it. Its bob eases
   in from rest, so the swap is invisible. If you change the plate's model,
   lighting, rest pose or size, regenerate the posters (see "Plate posters").
2. **One beat per block, top to bottom.** A beat is `--motion-step` (90ms).
   Blocks go in reading order: headline, lede, content, then smaller things.
   On a two-column layout, order by importance, not by column.
3. **A display headline set in deliberate lines may rise line by line.** Only
   the homepage intro does this. Inner-page mastheads rise as one block.
4. **One hero object per page, at most.** It gets the longer
   `--motion-surface` (1200ms) and a gesture of its own. On the homepage that
   is the window: it irises open as it fades up from beat 1, and its seigaiha
   arcs ripple out from it at beat 4. Everything else rises.
5. **Ornament fades, content rises.** Rings, rules and hints use `.u-fade` or
   opacity only. Text, images and rows use `.u-rise`.
6. **The whole page settles within about a second.** If the last beat starts
   after 700ms (beat 8), cut beats or group blocks.
7. **Use the tokens.** No new durations, eases or distances. If something
   needs a different feel, change the token or ask why it is special.
8. **Reduced motion means no entrance.** Everything is simply there.
   `.u-rise` and `.u-fade` already handle this; anything custom must add
   itself to a `prefers-reduced-motion: reduce` block with `animation: none`.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--motion-ease` | `cubic-bezier(0.19, 1, 0.22, 1)` | Every entrance. Expo out: moves early, settles long. The nav glide and image hovers use the same curve. |
| `--motion-rise` | 900ms | A block rising into place. |
| `--motion-fade` | 700ms | Ornament fading in. |
| `--motion-surface` | 1200ms | The page's hero object. |
| `--motion-lift` | 16px | How far a rise travels. |
| `--motion-step` | 90ms | The gap between beats. |

## Classes

- `.u-rise`: fade up from `--motion-lift` below. The beat comes from `--rise`
  (default 0): `u-rise-1`, `u-rise-2` and `u-rise-3` set it, or set it inline
  for later beats: `style={{ "--rise": 5 } as CSSProperties}`.
- `.u-fade`: opacity only, same beat logic.

Both use `animation-fill-mode: backwards`, so once a rise ends the element
holds no transform. Keep it that way: a leftover transform breaks hover
transforms, and on the homepage it would trap the fixed sea layer (see
`HomeWindow.tsx`).

## Beat maps

**Inner pages** (articles, case studies, hobbies, about):

| Beat | Block |
| --- | --- |
| chrome | Nav and logo, on the first frame |
| 0 | Masthead (`PageHeader` / `DetailPageHeader`): title, lede, wave together |
| 1 | First content block (listing, feature image, intro) |
| 2 | Second content block (body prose, second listing) |

**Homepage** (desktop and phone):

| Beat | Block |
| --- | --- |
| chrome | Nav and logo, on the first frame |
| 0, 1, 2 | Headline, one line each |
| 1 | The window starts surfacing (iris and fade, 1200ms) |
| 3 | Intro sub-line |
| 4 | Seigaiha arcs ripple out from the window |
| 4, 5, 6 | Latest rows |
| 7 | Window caption (the daily note and its button) |

## Interaction motion is separate

Opening the homepage window, the "Below the surface" rows, the theme switch
and the mobile menu have their own choreography (`--morph-ease`,
`--dive-ease`). This guide covers only what plays when a page loads.

## Plate posters

The posters are screenshots of the live canvas at rest. With the dev server
running, use Playwright with `reducedMotion: "reduce"` (which stops the bob),
`deviceScaleFactor: 3` and a 1440px-wide viewport, once per theme. Hide
everything but `.plate-logo` (including the existing posters), make the page
background transparent, screenshot the `.plate-logo` element with
`omitBackground: true`, and save it as WebP (quality about 88).

## Checking a change

Film the load: open the page with Playwright, then screenshot at about 60,
250, 450, 700 and 1000ms. At 60ms only the chrome and the first beat should
show. By 1000ms the page should be still. Then check once with reduced motion
on: the first frame should be the finished page.
