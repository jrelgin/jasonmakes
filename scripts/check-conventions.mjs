#!/usr/bin/env node
/**
 * Site conventions check: the editorial, typographic and design rules this
 * site has settled on, written down in docs/conventions.md. Plain Node with no
 * dependencies, so it runs before `pnpm install` too.
 *
 *   node scripts/check-conventions.mjs             every file in the repo
 *   node scripts/check-conventions.mjs --changed   files changed against
 *                                                  origin/main (committed,
 *                                                  staged, unstaged, untracked)
 *   node scripts/check-conventions.mjs --changed=<ref>
 *   node scripts/check-conventions.mjs --hook      Claude Code Stop hook: reads
 *                                                  the hook JSON on stdin and
 *                                                  checks changed files
 *   --allow-em-dash-removal                        with --changed: don't flag
 *                                                  removed em dashes (CI uses
 *                                                  it for Jason's own edits on
 *                                                  main)
 *
 * Em dashes are judged on the diff, so they are only checked in the changed
 * modes: new ones are flagged, existing ones are never touched.
 *
 * Exits 1 on any violation (2 in --hook mode, which tells Claude Code to keep
 * working and fix them). Each rule names the doc that explains it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EM_DASH = "—";

/** Key points (case-study outcomes, hobby highlights). docs/conventions.md */
export const KEY_POINTS = { maxItems: 3, maxWords: 16 };

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  ".vercel",
  "coverage",
]);

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (IGNORED_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(path.relative(ROOT, full).split(path.sep).join("/"));
  }
  return out;
}

function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
}

/** Files changed against `base`, plus anything staged, unstaged or untracked. */
/** The commit to compare against: the merge base with `base`, else HEAD. */
export function resolveBase(base = "origin/main") {
  try {
    return git(["merge-base", base, "HEAD"]);
  } catch {
    // No such base (a fresh clone without origin/main): fall back to HEAD.
    return "HEAD";
  }
}

/** Files changed since `fromCommit`, including uncommitted and untracked. */
export function changedFiles(fromCommit = resolveBase()) {
  const lines = new Set();
  const add = (out) => {
    for (const line of out.split("\n")) if (line) lines.add(line);
  };
  add(git(["diff", "--name-only", "--diff-filter=d", fromCommit]));
  add(git(["diff", "--name-only", "--diff-filter=d", "HEAD"]));
  add(git(["ls-files", "--others", "--exclude-standard"]));
  return [...lines].filter((f) => existsSync(path.join(ROOT, f)));
}

const isTracked = (file) => {
  try {
    git(["ls-files", "--error-unmatch", file]);
    return true;
  } catch {
    return false;
  }
};

/** Unified diff (no context) of `file`'s working copy against `fromCommit`. */
function fileDiff(file, fromCommit) {
  if (!isTracked(file)) {
    return read(file)
      .split("\n")
      .map((l) => `+${l}`)
      .join("\n")
      .replace(/^/, "@@ -0,0 +1 @@\n");
  }
  return git(["diff", "-U0", fromCommit, "--", file]);
}

const read = (file) => readFileSync(path.join(ROOT, file), "utf8");

const isContent = (f) => /^content\/.+\.(mdoc|md|ya?ml|json)$/.test(f);
const isUiSource = (f) =>
  /^src\/(app|components)\/.+\.tsx$/.test(f) && !f.includes("/__tests__/");
const isCss = (f) => /^src\/.+\.css$/.test(f);

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------

/** Line number (1-based) of a character offset. */
const lineOf = (text, index) => text.slice(0, index).split("\n").length;

/**
 * Removes comments from TS/TSX/CSS source, keeping line breaks so reported
 * line numbers still match. `//` only counts as a comment at the start of a
 * line or after whitespace, so URLs in strings survive.
 */
export function stripComments(source) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(
      /(^|[\s;{}(),])\/\/[^\n]*/g,
      (m, lead) => lead + blank(m.slice(lead.length)),
    );
}

/** The YAML frontmatter of a Markdoc file, or "" when there is none. */
export function frontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---/);
  return match ? match[1] : "";
}

/**
 * Reads a top-level list of strings from frontmatter. Handles the forms
 * Keystatic writes: `- "quoted"`, `- plain`, and folded `- >-` blocks.
 */
export function frontmatterList(yaml, key) {
  const lines = yaml.split("\n");
  const start = lines.findIndex((l) => l === `${key}:`);
  if (start === -1) return [];
  const items = [];
  let current = null;
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break; // next top-level key
    const item = line.match(/^ {2}- ?(.*)$/);
    if (item) {
      if (current !== null) items.push(current);
      const value = item[1].trim();
      current = /^[>|][-+]?$/.test(value) ? "" : unquote(value);
    } else if (current !== null && line.trim()) {
      current = `${current} ${line.trim()}`.trim();
    }
  }
  if (current !== null) items.push(current);
  return items;
}

/** A top-level scalar from frontmatter (single line), or null. */
export function frontmatterValue(yaml, key) {
  const match = yaml.match(new RegExp(`^${key}:[ \\t]*(.+)$`, "m"));
  return match ? unquote(match[1].trim()) : null;
}

function unquote(value) {
  if (/^".*"$/.test(value)) {
    return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
  if (/^'.*'$/.test(value)) return value.slice(1, -1).replace(/''/g, "'");
  return value;
}

const wordCount = (s) => s.split(/\s+/).filter(Boolean).length;

/** CSS rule blocks `{ selector, body, index }`, innermost first. */
function cssRules(css) {
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    rules.push({ selector: m[1].trim(), body: m[2], index: m.index });
  }
  return rules;
}

// ---------------------------------------------------------------------------
// Rules. Each returns a list of { file, line, message }.
// ---------------------------------------------------------------------------

const rules = [
  {
    id: "key-points-length",
    doc: "docs/conventions.md#key-points",
    scope: (f) => /^content\/(case-studies|hobby-projects)\/.+\.mdoc$/.test(f),
    check(file) {
      const key = file.includes("case-studies") ? "outcomes" : "highlights";
      const items = frontmatterList(frontmatter(read(file)), key);
      const out = [];
      if (items.length > KEY_POINTS.maxItems) {
        out.push({
          file,
          line: 1,
          message: `${items.length} ${key}; keep it to ${KEY_POINTS.maxItems}. Move the rest into the body copy.`,
        });
      }
      for (const item of items) {
        const words = wordCount(item);
        if (words > KEY_POINTS.maxWords) {
          out.push({
            file,
            line: 1,
            message: `${key} item is ${words} words (max ${
              KEY_POINTS.maxWords
            }): "${item.slice(0, 70)}…". Lead with the result.`,
          });
        }
      }
      return out;
    },
  },
  {
    id: "content-images-exist",
    doc: "CLAUDE.md#editing-flow",
    scope: (f) => /^content\/.+\.mdoc$/.test(f),
    check(file) {
      const text = read(file);
      const out = [];
      const paths = [];
      const hero = frontmatterValue(frontmatter(text), "heroImage");
      if (hero) paths.push({ src: hero, index: text.indexOf(hero) });
      const inline = /!\[[^\]]*\]\((\/[^)\s]+)\)/g;
      for (let m = inline.exec(text); m; m = inline.exec(text)) {
        paths.push({ src: m[1], index: m.index });
      }
      for (const { src, index } of paths) {
        if (!src.startsWith("/")) continue;
        if (!existsSync(path.join(ROOT, "public", src))) {
          out.push({
            file,
            line: lineOf(text, index),
            message: `Image ${src} is not in public/. Commit it under public/images/.`,
          });
        }
      }
      return out;
    },
  },
  {
    id: "first-person-voice",
    doc: "CLAUDE.md#editorial-voice",
    scope: (f) => isContent(f) || isUiSource(f),
    check(file) {
      const text = isUiSource(file) ? stripComments(read(file)) : read(file);
      const re =
        /\bJason(?:'s)? (?:is|was|leads|led|builds|built|works|worked|has|had|does|did|designs|designed|makes|made|writes|wrote|loves|lives|thinks)\b/g;
      const out = [];
      for (let m = re.exec(text); m; m = re.exec(text)) {
        out.push({
          file,
          line: lineOf(text, m.index),
          message: `Third person ("${m[0]}"). Site copy speaks as "I".`,
        });
      }
      return out;
    },
  },
  {
    id: "no-eyebrows",
    doc: "docs/eyebrows.md",
    scope: (f) => /^src\/.+\.(tsx|ts|css)$/.test(f),
    check(file) {
      const text = stripComments(read(file));
      const re = /\bu-eyebrow\b|\beyebrow\s*[=:?]/g;
      const out = [];
      for (let m = re.exec(text); m; m = re.exec(text)) {
        out.push({
          file,
          line: lineOf(text, m.index),
          message:
            "Eyebrow label. Metadata goes below the title as a u-meta line; read docs/eyebrows.md for the one allowed case.",
        });
      }
      return out;
    },
  },
  {
    id: "no-quote-style-lists",
    doc: "docs/conventions.md#key-points",
    scope: (f) => isUiSource(f) || isCss(f),
    check(file) {
      const text = stripComments(read(file));
      const out = [];
      if (isCss(file)) {
        for (const rule of cssRules(text)) {
          const quoteLike = /blockquote|callout/.test(rule.selector);
          if (
            !quoteLike &&
            /border-left\s*:[^;]*var\(--u-accent/.test(rule.body)
          ) {
            out.push({
              file,
              line: lineOf(text, rule.index),
              message: `"${rule.selector}" draws an accent left rule, the blockquote style. Use it only for quotes and callouts.`,
            });
          }
        }
      } else {
        const re = /className=(?:"[^"]*"|\{[^}]*\})/g;
        for (let m = re.exec(text); m; m = re.exec(text)) {
          if (
            /\bborder-l\b|\bborder-l-\d/.test(m[0]) &&
            /u-accent/.test(m[0])
          ) {
            out.push({
              file,
              line: lineOf(text, m.index),
              message:
                "Accent left rule on an element, the blockquote style. Lists use KeyPointsList; quotes use the prose blockquote.",
            });
          }
        }
      }
      return out;
    },
  },
  {
    id: "key-points-only-on-detail-pages",
    doc: "docs/conventions.md#key-points",
    scope: (f) => /^src\/.+\.tsx$/.test(f) && !f.endsWith("MetaGrid.tsx"),
    check(file) {
      const text = stripComments(read(file));
      const i = text.search(/import\s+KeyPointsList\b/);
      return i === -1
        ? []
        : [
            {
              file,
              line: lineOf(text, i),
              message:
                "KeyPointsList outside MetaGrid. Outcomes and highlights belong in the detail page's MetaGrid (points prop), never on cards.",
            },
          ];
    },
  },
  {
    id: "no-hardcoded-colors",
    doc: "docs/conventions.md#design",
    scope: (f) => isUiSource(f) && !f.startsWith("src/app/variations/"),
    check(file) {
      const text = stripComments(read(file));
      const re =
        /\b(?:text|bg|border|from|to|via|fill|stroke|ring|outline|decoration|shadow)-\[#[0-9a-fA-F]{3,8}\]/g;
      const out = [];
      for (let m = re.exec(text); m; m = re.exec(text)) {
        out.push({
          file,
          line: lineOf(text, m.index),
          message: `Hardcoded colour ${m[0]}. Use a theme token (var(--u-*) or var(--home-*)) so day and night both work.`,
        });
      }
      return out;
    },
  },
  {
    id: "theme-token-parity",
    doc: "docs/conventions.md#design",
    scope: isCss,
    check(file) {
      const text = stripComments(read(file));
      const tokens = { hokusai: new Set(), twilight: new Set() };
      for (const rule of cssRules(text)) {
        for (const theme of Object.keys(tokens)) {
          // Only the bare theme blocks (":root[data-theme=x]"), not component
          // overrides such as ':root[data-theme="twilight"] .nav-plate'.
          const bare = rule.selector
            .split(",")
            .some((s) => s.trim() === `:root[data-theme="${theme}"]`);
          if (!bare) continue;
          for (const m of rule.body.matchAll(/(--[\w-]+)\s*:/g)) {
            tokens[theme].add(m[1]);
          }
        }
      }
      const out = [];
      const pairs = [
        ["hokusai", "twilight"],
        ["twilight", "hokusai"],
      ];
      for (const [has, lacks] of pairs) {
        for (const token of tokens[has]) {
          if (!tokens[lacks].has(token)) {
            out.push({
              file,
              line: 1,
              message: `${token} is set for ${has} but not ${lacks}. Every theme token needs a day and a night value.`,
            });
          }
        }
      }
      return out;
    },
  },
  {
    id: "reduced-motion",
    doc: "docs/conventions.md#design",
    scope: (f) => isCss(f) || isUiSource(f),
    check(file) {
      const text = read(file);
      if (!/@keyframes\s/.test(text)) return [];
      return /prefers-reduced-motion/.test(text)
        ? []
        : [
            {
              file,
              line: lineOf(text, text.search(/@keyframes\s/)),
              message:
                "Animation without a prefers-reduced-motion fallback in the same file.",
            },
          ];
    },
  },
];

const repoRules = [
  {
    id: "pnpm-only",
    doc: "CLAUDE.md#local-development",
    check() {
      return ["package-lock.json", "yarn.lock", "bun.lockb"]
        .filter((f) => existsSync(path.join(ROOT, f)))
        .map((file) => ({
          file,
          line: 1,
          message:
            "This repo uses pnpm. Delete the lockfile and run pnpm install.",
        }));
    },
  },
];

/** Em dashes in a line of copy, ignoring code comments in source files. */
function emDashesInLine(line, isSource) {
  let text = line;
  if (isSource) {
    if (/^\s*\*/.test(text)) return 0; // inside a block comment
    text = stripComments(text).replace(/\/\*.*$/, "");
  }
  return text.split(EM_DASH).length - 1;
}

/**
 * Line numbers of em dashes added (new file) and removed (old file) in a
 * `git diff -U0`. An edited line that keeps its em dash counts as neither.
 */
export function emDashChanges(diff, { isSource = false } = {}) {
  const added = [];
  const removed = [];
  const text = {};
  let oldLine = 0;
  let newLine = 0;
  for (const line of diff.split("\n")) {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      continue;
    }
    if (line.startsWith("+++") || line.startsWith("---")) continue;
    if (line.startsWith("+")) {
      const n = emDashesInLine(line.slice(1), isSource);
      for (let i = 0; i < n; i++) added.push(newLine);
      if (n > 0) text[newLine] = line.slice(1).trim();
      newLine++;
    } else if (line.startsWith("-")) {
      const n = emDashesInLine(line.slice(1), isSource);
      for (let i = 0; i < n; i++) removed.push(oldLine);
      oldLine++;
    }
  }
  // Net them out so rewording a sentence that keeps its em dash is fine.
  const net = added.length - removed.length;
  return {
    added: net > 0 ? added.slice(-net) : [],
    removed: net < 0 ? removed.slice(net) : [],
    text,
  };
}

/**
 * Whether this exact line was ever in `file` before `fromCommit`. Putting
 * back an em dash Jason wrote earlier is a restore, not new writing.
 */
function wasWrittenBefore(file, line, fromCommit) {
  if (!line) return false;
  try {
    return (
      git(["log", "-1", "--format=%H", "-S", line, fromCommit, "--", file]) !==
      ""
    );
  } catch {
    return false;
  }
}

/** The em dash rules: never add one to copy, never remove an existing one. */
function emDashFindings(files, fromCommit, { allowRemoval }) {
  const doc = "docs/conventions.md#writing";
  const findings = [];
  for (const file of files.filter((f) => isContent(f) || isUiSource(f))) {
    const { added, removed, text } = emDashChanges(fileDiff(file, fromCommit), {
      isSource: isUiSource(file),
    });
    for (const line of added) {
      if (wasWrittenBefore(file, text[line], fromCommit)) continue;
      findings.push({
        file,
        line,
        rule: "no-new-em-dashes",
        doc,
        message:
          "New em dash in copy. Rewrite the sentence (a full stop, a comma, or parentheses); don't just swap in a colon.",
      });
    }
    if (!allowRemoval) {
      for (const line of removed) {
        findings.push({
          file,
          line,
          rule: "keep-existing-em-dashes",
          doc,
          message: `Removed an em dash that was already there (line ${line} before this change). Jason's existing writing keeps its em dashes; put it back.`,
        });
      }
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

export function runChecks(files) {
  const findings = [];
  for (const rule of rules) {
    for (const file of files.filter(rule.scope)) {
      for (const f of rule.check(file))
        findings.push({ ...f, rule: rule.id, doc: rule.doc });
    }
  }
  for (const rule of repoRules) {
    for (const f of rule.check())
      findings.push({ ...f, rule: rule.id, doc: rule.doc });
  }
  return findings;
}

function format(findings) {
  return findings
    .map((f) => `${f.file}:${f.line}  [${f.rule}] ${f.message}  (see ${f.doc})`)
    .join("\n");
}

function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function main() {
  const args = process.argv.slice(2);
  const hook = args.includes("--hook");
  const changedArg = args.find((a) => a.startsWith("--changed"));
  const base = changedArg?.includes("=")
    ? changedArg.split("=")[1]
    : "origin/main";
  const fromCommit = hook || changedArg ? resolveBase(base) : null;
  const files = fromCommit ? changedFiles(fromCommit) : walk(ROOT);
  const findings = runChecks(files);
  if (fromCommit) {
    findings.push(
      ...emDashFindings(files, fromCommit, {
        allowRemoval: args.includes("--allow-em-dash-removal"),
      }),
    );
  }

  if (hook) {
    let input = {};
    try {
      input = JSON.parse(readStdin() || "{}");
    } catch {
      // Not run by Claude Code; treat as a first stop.
    }
    if (findings.length === 0) process.exit(0);
    const report = `Site conventions check failed:\n${format(findings)}`;
    if (input.stop_hook_active) {
      // Already sent back once: surface it to the person instead of looping.
      process.stdout.write(JSON.stringify({ systemMessage: report }));
      process.exit(0);
    }
    process.stderr.write(
      `${report}\nFix these before finishing, or tell the user why a rule should change (and update docs/conventions.md and this script with it).\n`,
    );
    process.exit(2);
  }

  const scope = changedArg ? `${files.length} changed file(s)` : "the repo";
  if (findings.length === 0) {
    console.log(`Site conventions: ${scope} OK.`);
    return;
  }
  console.error(format(findings));
  console.error(
    `\nSite conventions: ${findings.length} problem(s) in ${scope}.`,
  );
  process.exit(1);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
