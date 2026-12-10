# Eyebrows

An eyebrow is a small label set above a heading. This site does not use them by
default. The burden of proof is on the eyebrow.

## The rules

1. **No eyebrow above an `h1`.** Page mastheads are title, optional lede, wave.
   Nothing sits above the title except a back link on detail pages.
2. **Never restate.** If the eyebrow repeats the title, the nav item, the back
   link, the section name, or anything else in the same block, delete it.
   ("Writing" over "Articles" fails. "Type" over a MetaGrid that also shows Type
   fails.)
3. **Never stack.** At most one line of small text above a heading. A back link
   counts as that line, so a heading under a back link gets no eyebrow.
4. **Metadata goes below the title.** Dates, clients, roles, types, and status
   are a meta line under the heading (or a MetaGrid row), not a label above it.
   Readers scan titles first; metadata answers the second question.
5. **The one allowed case: a category label over a data heading.** When the
   heading is a value rather than a description (a city, a track name, an
   article title in a feed) and sits in a set of peer cards, a short label may
   name the category ("Weather", "Music", "Reading"). The label must be a noun,
   one or two words, and identical in form across the set.
6. **One style per surface.** Inner pages use `u-label` for labels and `u-meta`
   for meta lines; the Daily Profile panel keeps its own mono label. Taglines,
   positioning statements, and marketing copy are never labels; if a phrase
   matters, it belongs in the lede.

**The test:** cover the eyebrow. If the reader loses nothing, it is deleted. If
the information matters, ask whether it reads better below the heading. It
usually does.

## Things that look like eyebrows but are not

These stay, but must not borrow eyebrow styling:

- **Back links** (`BackLink`) are navigation. They get their own link style.
- **Definition-list labels** (`MetaGrid` `dt`) are form labels for a value. They
  use `u-label`.
- **Footers, social links, timestamps** ("Updated 3:40 PM") are small print
  below content, not above it.

## Audit (Dec 2026)

| Where | Eyebrow | Verdict |
| --- | --- | --- |
| `/articles` masthead | "Writing" | Cut. Restates "Articles". |
| `/case-studies` masthead | "Selected Work" | Cut. Restates title; lede already positions it. |
| `/hobbies` masthead | "Side Projects" | Cut. Restates "Hobby Projects". |
| `/about` masthead | "Product builder" | Cut. Tagline over an `h1`; fold into the lede if wanted. |
| Article detail | Publish date | Move below title as a meta line. Currently stacks under the back link. |
| Case study detail | Client | Move into MetaGrid as "Client". Stacks under back link. |
| Hobby detail | Project type | Cut. Duplicates MetaGrid "Type". Stacks under back link. |
| `FeatureCard` (case studies, hobbies) | client · role / type / status | Move below title as a meta line. |
| `IndexRow` (all listings) | date / client · role / type / status | Move below title as a meta line, with the running number. |
| `MetaGrid` `dt` | Role, Scope, Type… | Keep as labels; switch class from `u-eyebrow` to `u-label`. |
| `BackLink` | "← Articles" | Keep; give it its own style instead of `u-eyebrow`. |
| Daily Profile cards | Weather / Music / Reading | Keep. The one allowed case (rule 5). |

**Applied.** `u-eyebrow` is gone. `PageHeader` has no eyebrow prop;
`DetailPageHeader`, `FeatureCard`, and `IndexRow` take a `meta` prop that
renders below the title. Back links use `u-backlink`, MetaGrid labels `u-label`.
