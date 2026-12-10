#!/usr/bin/env node
/**
 * Export the night seascape (sea creature included) as a seamless video loop.
 *
 * The scene is a canvas animation, so there is nothing to "download": this
 * script receives exact frames from the dev page and hands them to ffmpeg.
 *
 *   1. pnpm dev, open http://localhost:3000 in the night theme, and size the
 *      window to the frame you want (the canvas fills the viewport).
 *   2. node scripts/export-seascape-loop.mjs            (needs ffmpeg on PATH)
 *   3. Paste the snippet this prints into the page's devtools console.
 *
 * Frames come from window.__seascape.renderFrame(time, loopSeconds), a
 * dev-only hook in seascape-canvas.tsx that locks every motion to the loop
 * length, so the last frame flows straight back into the first.
 *
 * Options (env): LOOP_SECONDS=12 FPS=30 OUT_DIR=exports/seascape-loop PORT=4517
 * LOOP_SECONDS must be a multiple of 12 so the stepped glitch counters wrap.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const LOOP_SECONDS = Number(process.env.LOOP_SECONDS ?? 12);
const FPS = Number(process.env.FPS ?? 30);
const PORT = Number(process.env.PORT ?? 4517);
const OUT_DIR = resolve(process.env.OUT_DIR ?? "exports/seascape-loop");
const FRAME_DIR =
  process.env.FRAME_DIR ?? mkdtempSync(join(tmpdir(), "seascape-frames-"));
const FRAMES = LOOP_SECONDS * FPS;

if (LOOP_SECONDS % 12 !== 0) {
  console.error("LOOP_SECONDS must be a multiple of 12.");
  process.exit(1);
}

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(FRAME_DIR, { recursive: true });

const snippet = `
(async () => {
  const s = window.__seascape;
  for (let i = 0; i < ${FRAMES}; i++) {
    const canvas = s.renderFrame(i / ${FPS}, ${LOOP_SECONDS});
    const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    await fetch("http://localhost:${PORT}/frame/" + i, { method: "POST", body: blob });
  }
  await fetch("http://localhost:${PORT}/done", { method: "POST" });
  s.resume();
})();`;

function ffmpeg(args) {
  const result = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...args], {
    stdio: "inherit",
  });
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${args.join(" ")}`);
}

function encode() {
  const input = ["-framerate", String(FPS), "-i", join(FRAME_DIR, "%05d.png")];
  // Even dimensions are required by H.264 / 4:2:0 chroma.
  const even = "scale=trunc(iw/2)*2:trunc(ih/2)*2";
  // No B-frames and no audio track: both are common causes of a visible
  // hitch when a <video loop> wraps.
  ffmpeg([
    ...input,
    "-vf",
    even,
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "23",
    "-bf",
    "0",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-an",
    join(OUT_DIR, "seascape-loop.mp4"),
  ]);
  ffmpeg([
    ...input,
    "-vf",
    even,
    "-c:v",
    "libvpx-vp9",
    "-crf",
    "36",
    "-b:v",
    "0",
    "-row-mt",
    "1",
    "-pix_fmt",
    "yuv420p",
    "-an",
    join(OUT_DIR, "seascape-loop.webm"),
  ]);
  ffmpeg([
    "-i",
    join(FRAME_DIR, "00000.png"),
    "-q:v",
    "3",
    join(OUT_DIR, "seascape-loop-poster.jpg"),
  ]);
}

let received = 0;
const server = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  const frame = req.url?.match(/^\/frame\/(\d+)$/);
  if (req.method === "POST" && frame) {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const name = `${frame[1].padStart(5, "0")}.png`;
      writeFileSync(join(FRAME_DIR, name), Buffer.concat(chunks));
      received++;
      if (received % 30 === 0) console.log(`${received}/${FRAMES} frames`);
      res.writeHead(200).end("ok");
    });
    return;
  }
  if (req.method === "POST" && req.url === "/done") {
    res.writeHead(200).end("ok");
    console.log(`Got ${received} frames, encoding...`);
    try {
      encode();
      console.log(`Wrote ${OUT_DIR}`);
    } finally {
      if (!process.env.FRAME_DIR) {
        rmSync(FRAME_DIR, { recursive: true, force: true });
      }
      server.close();
    }
    return;
  }
  res.writeHead(404).end();
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Waiting for ${FRAMES} frames on :${PORT}.`);
  console.log("Paste this into the dev page's console:\n", snippet);
});
