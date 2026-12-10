#!/usr/bin/env node
// Get a new SPOTIFY_REFRESH_TOKEN for the daily profile and install it.
//
// Refresh tokens on the JasonMakes Profile app expire after 180 days
// (Spotify dashboard > Basic Information > Refresh token lifetime). When the
// cron logs "Spotify refresh token expired or revoked", run:
//
//   pnpm spotify:auth
//
// It opens Spotify's consent page, catches the redirect locally, then:
//   1. writes the new token to .env.local in the main checkout
//   2. sets it on Vercel Production with the Vercel CLI
//   3. offers to redeploy production (env changes only apply to new deploys)
//
// Flags:
//   --no-vercel          only update .env.local
//   --print              also print the token
//   --yes                unattended: no prompts, redeploy automatically, give
//                        up after 5 minutes, macOS notification on failure
//   --min-age-days N     do nothing if the current token is younger than N days
//                        (uses SPOTIFY_REFRESH_TOKEN_ISSUED_AT in .env.local)
//   --root DIR           project root holding .env.local and .vercel
//
// Unattended runs work when the default browser is signed in to Spotify and
// the app was approved before: Spotify then redirects back without a prompt.
//
// One-time setup: the app's Redirect URIs in the Spotify dashboard must include
// http://127.0.0.1:8888/callback (Spotify no longer accepts "localhost").

import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";

const PORT = 8888;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = "user-read-recently-played";
const ENV_NAME = "SPOTIFY_REFRESH_TOKEN";
const ISSUED_AT_NAME = "SPOTIFY_REFRESH_TOKEN_ISSUED_AT";
const PRODUCTION_DOMAIN = "jasonmakes.co";
const UNATTENDED_TIMEOUT_MS = 5 * 60 * 1000;

const argv = process.argv.slice(2);
const args = new Set(argv);
const optionValue = (name) => {
  const index = argv.indexOf(name);
  return index === -1 ? undefined : argv[index + 1];
};
const useVercel = !args.has("--no-vercel");
const printToken = args.has("--print");
const unattended = args.has("--yes");
const minAgeDays = Number(optionValue("--min-age-days") ?? 0);
const rootOverride = optionValue("--root");

function notify(message) {
  if (process.platform !== "darwin") return;
  spawnSync("osascript", [
    "-e",
    `display notification ${JSON.stringify(
      message,
    )} with title "jasonmakes Spotify token"`,
  ]);
}

function fail(message) {
  console.error(message);
  if (unattended) notify(message);
  process.exit(1);
}

// The main checkout holds .env.local and the .vercel link, even when this
// script runs from a worktree under .claude/worktrees/.
function findProjectRoot() {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  try {
    const commonDir = execFileSync(
      "git",
      ["rev-parse", "--path-format=absolute", "--git-common-dir"],
      { cwd: scriptDir, encoding: "utf8" },
    ).trim();
    return path.dirname(commonDir);
  } catch {
    return path.resolve(scriptDir, "..");
  }
}

const root = rootOverride ? path.resolve(rootOverride) : findProjectRoot();
const envPath = path.join(root, ".env.local");

function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const env = {};
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }
  return env;
}

function writeEnvValue(file, name, value) {
  const line = `${name}=${value}`;
  const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const pattern = new RegExp(`^${name}=.*$`, "m");
  const next = pattern.test(current)
    ? current.replace(pattern, () => line)
    : `${current}${current && !current.endsWith("\n") ? "\n" : ""}${line}\n`;
  fs.writeFileSync(file, next);
}

const fileEnv = readEnvFile(envPath);
const clientId = process.env.SPOTIFY_CLIENT_ID || fileEnv.SPOTIFY_CLIENT_ID;
const clientSecret =
  process.env.SPOTIFY_CLIENT_SECRET || fileEnv.SPOTIFY_CLIENT_SECRET;

if (!clientId || !clientSecret) {
  fail(
    `Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET (looked in the environment and ${envPath}).`,
  );
}

const issuedAt = Date.parse(fileEnv[ISSUED_AT_NAME] ?? "");
if (minAgeDays > 0 && !Number.isNaN(issuedAt)) {
  const ageDays = (Date.now() - issuedAt) / (24 * 60 * 60 * 1000);
  if (ageDays < minAgeDays) {
    console.log(
      `Token is ${Math.floor(
        ageDays,
      )} days old (refresh at ${minAgeDays}). Nothing to do.`,
    );
    process.exit(0);
  }
}

const state = crypto.randomBytes(16).toString("hex");
const authorizeUrl = `https://accounts.spotify.com/authorize?${new URLSearchParams(
  {
    response_type: "code",
    client_id: clientId,
    scope: SCOPES,
    redirect_uri: REDIRECT_URI,
    state,
  },
)}`;

// Wait for Spotify to redirect back with an authorization code.
function waitForCode() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", REDIRECT_URI);
      if (url.pathname !== "/callback") {
        res.writeHead(404).end();
        return;
      }

      const error = url.searchParams.get("error");
      const code = url.searchParams.get("code");
      const ok = !error && code && url.searchParams.get("state") === state;
      res
        .writeHead(ok ? 200 : 400, { "Content-Type": "text/plain" })
        .end(
          ok
            ? "Got it. You can close this tab and go back to the terminal."
            : `Authorization failed: ${
                error ?? "state mismatch or missing code"
              }`,
        );
      server.close();
      if (ok) resolve(code);
      else reject(new Error(error ?? "state mismatch or missing code"));
    });

    server.on("error", reject);
    if (unattended) {
      setTimeout(() => {
        server.close();
        reject(
          new Error(
            "Spotify didn't redirect back within 5 minutes. Sign in to Spotify in your browser, then run pnpm spotify:auth.",
          ),
        );
      }, UNATTENDED_TIMEOUT_MS).unref();
    }
    server.listen(PORT, "127.0.0.1", () => {
      console.log("Opening Spotify consent page.");
      console.log(`If it doesn't open, visit:\n${authorizeUrl}\n`);
      console.log(
        `If Spotify says "Invalid redirect URI", add ${REDIRECT_URI} to the app's Redirect URIs in the Spotify dashboard and run this again.\n`,
      );
      const opener = process.platform === "darwin" ? "open" : "xdg-open";
      spawnSync(opener, [authorizeUrl], { stdio: "ignore" });
    });
  });
}

async function exchangeCode(code) {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(
        `${clientId}:${clientSecret}`,
      ).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
    }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.refresh_token) {
    throw new Error(
      `Token exchange failed: ${response.status} ${body.error ?? ""} ${
        body.error_description ?? ""
      }`,
    );
  }
  return body;
}

function vercel(cliArgs, input) {
  return spawnSync("vercel", cliArgs, {
    cwd: root,
    input,
    encoding: "utf8",
    stdio: [input === undefined ? "inherit" : "pipe", "inherit", "inherit"],
  });
}

async function main() {
  const code = await waitForCode();
  const { refresh_token: token, scope } = await exchangeCode(code);
  console.log(`Spotify authorized (scopes: ${scope}).`);

  writeEnvValue(envPath, ENV_NAME, token);
  writeEnvValue(envPath, ISSUED_AT_NAME, new Date().toISOString());
  console.log(`Updated ${ENV_NAME} in ${envPath}`);

  if (!useVercel) {
    console.log("Skipped Vercel (--no-vercel).");
  } else if (spawnSync("vercel", ["--version"], { stdio: "ignore" }).error) {
    console.log(
      `Vercel CLI not found. Set ${ENV_NAME} on Vercel Production by hand.`,
    );
  } else {
    // Value goes over stdin so it never appears in the process list.
    const add = vercel(
      ["env", "add", ENV_NAME, "production", "--force", "--sensitive"],
      token,
    );
    if (add.status !== 0) {
      fail(
        `Vercel CLI failed. Set ${ENV_NAME} on Vercel Production by hand (run with --print to see the token).`,
      );
    } else {
      console.log(`Set ${ENV_NAME} on Vercel Production.`);

      let answer = "y";
      if (!unattended) {
        const rl = readline.createInterface({
          input: process.stdin,
          output: process.stdout,
        });
        answer = await rl.question(
          `Redeploy ${PRODUCTION_DOMAIN} now so the cron picks it up? [Y/n] `,
        );
        rl.close();
      }
      if (!/^n/i.test(answer.trim())) {
        const redeploy = vercel([
          "redeploy",
          PRODUCTION_DOMAIN,
          "--target",
          "production",
          ...(unattended ? ["--no-wait"] : []),
        ]);
        if (redeploy.status !== 0) {
          fail(
            "Token updated, but the redeploy failed. Redeploy production from the Vercel dashboard.",
          );
        }
      } else {
        console.log(
          "Not redeployed. The new token takes effect on the next production deploy.",
        );
      }
    }
  }

  if (printToken) console.log(`\n${ENV_NAME}=${token}`);
  console.log("\nDone. This token expires in about 180 days.");
}

main().catch((error) => fail(error.message));
