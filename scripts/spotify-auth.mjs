#!/usr/bin/env node
// Get a new SPOTIFY_REFRESH_TOKEN for the daily profile.
//
// Refresh tokens on the JasonMakes Profile app expire after 180 days
// (Spotify dashboard > Basic Information > Refresh token lifetime). When the
// cron logs "Spotify refresh token expired or revoked", run:
//
//   pnpm spotify:auth
//
// It reads SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET from the environment or
// .env.local, opens Spotify's consent page, catches the redirect locally, and
// prints the new refresh token. Put it in Vercel (Production) and .env.local.
//
// One-time setup: the app's Redirect URIs in the Spotify dashboard must include
// http://127.0.0.1:8888/callback (Spotify no longer accepts "localhost").

import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";

const PORT = 8888;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = "user-read-recently-played";

function readEnvFile(path) {
  if (!fs.existsSync(path)) return {};
  const env = {};
  for (const line of fs.readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }
  return env;
}

const fileEnv = readEnvFile(".env.local");
const clientId = process.env.SPOTIFY_CLIENT_ID || fileEnv.SPOTIFY_CLIENT_ID;
const clientSecret =
  process.env.SPOTIFY_CLIENT_SECRET || fileEnv.SPOTIFY_CLIENT_SECRET;

if (!clientId || !clientSecret) {
  console.error(
    "Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET (env or .env.local).",
  );
  process.exit(1);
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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", REDIRECT_URI);
  if (url.pathname !== "/callback") {
    res.writeHead(404).end();
    return;
  }

  const finish = (status, message) => {
    res.writeHead(status, { "Content-Type": "text/plain" }).end(message);
    server.close();
  };

  if (url.searchParams.get("state") !== state) {
    finish(400, "State mismatch. Run the script again.");
    console.error("State mismatch; ignoring this callback.");
    process.exitCode = 1;
    return;
  }

  const error = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  if (error || !code) {
    finish(400, `Spotify returned: ${error ?? "no code"}`);
    console.error(`Authorization failed: ${error ?? "no code"}`);
    process.exitCode = 1;
    return;
  }

  const tokenResponse = await fetch("https://accounts.spotify.com/api/token", {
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
  const body = await tokenResponse.json().catch(() => ({}));

  if (!tokenResponse.ok || !body.refresh_token) {
    finish(500, "Token exchange failed. See the terminal.");
    console.error("Token exchange failed:", tokenResponse.status, body);
    process.exitCode = 1;
    return;
  }

  finish(200, "Done. You can close this tab and go back to the terminal.");
  console.log(`\nScopes granted: ${body.scope}`);
  console.log("\nNew SPOTIFY_REFRESH_TOKEN:\n");
  console.log(body.refresh_token);
  console.log(
    "\nSet it in Vercel (Production) and .env.local. It expires in about 180 days.",
  );
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Opening Spotify consent page (redirect: ${REDIRECT_URI})`);
  console.log(`If it doesn't open, visit:\n${authorizeUrl}\n`);
  const opener = process.platform === "darwin" ? "open" : "xdg-open";
  execFile(opener, [authorizeUrl], () => {});
});
