/**
 * Generate the site's favicon, app icons, and default share image.
 *
 * The mark is the logo's own plate: the space-grey slab the wordmark is pressed
 * into (see src/components/plate-logo.tsx and the `.nav-plate` tokens in
 * globals.css), cut down to the "J" and "M" of "jason | makes". The glyph
 * outlines are lifted straight from public/images/logo-black.svg, so the icon
 * stays in step with the logo rather than approximating it with a font.
 *
 * Outputs (committed; re-run only when the mark changes):
 *   src/app/icon.svg          scalable favicon for modern browsers
 *   src/app/favicon.ico       16/32/48 fallback for everything else
 *   src/app/apple-icon.png    180×180 home-screen icon (iOS rounds it itself)
 *   public/icons/icon-192.png, icon-512.png, icon-maskable-512.png  manifest
 *   public/images/site/share-default.png  1200×630 OG/social card
 *
 * Run with: pnpm run generate:site-icons  (Node 20+)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { GlobalFonts, Path2D, createCanvas } from "@napi-rs/canvas";

import {
  FEATURE_ART_HEIGHT,
  FEATURE_ART_WIDTH,
  renderFeatureArt,
  seedFromSlug,
} from "../src/engine/feature-art";
import { setOffscreenCanvasFactory } from "../src/engine/offscreen";

setOffscreenCanvasFactory(
  (w, h) => createCanvas(w, h) as unknown as HTMLCanvasElement,
);

const PLATE = "#17191e";
const INK = "#ece9e2";

// Glyph outlines from public/images/logo-black.svg (132×72 viewBox).
const J =
  "M4.616 33.84V25.92C6.536 25.92 7.496 25.296 7.496 23.232V0.719999H15.656V23.232C15.656 29.472 11.816 33.84 4.616 33.84Z";
const M =
  "M0 71.84V38.72H8.16C12.24 38.72 16.32 40.64 18.624 43.472C20.928 40.64 25.008 38.72 29.088 38.72H37.248V71.84H29.088V46.88H28.992C25.968 47.072 22.368 49.232 22.368 53.84V71.84H14.88V53.84C14.88 49.232 11.28 47.072 8.256 46.88H8.16V71.84H0Z";
const WORDMARK_PATHS = [
  J,
  "M16.856 33.84V23.568C16.856 7.776 26.696 0.719999 40.376 0.719999V33.84H32.216V29.04H25.016V33.84H16.856ZM25.112 21.12H32.216V10.272C27.8 12 25.592 15.792 25.112 21.12Z",
  "M41.7489 33.84V25.92H51.4929C53.5089 25.92 54.4209 24.96 54.4209 23.808C54.4209 22.512 53.3169 21.648 52.1649 21.264C47.8449 19.824 45.8769 19.2 44.2449 17.52C42.4689 15.696 41.6529 13.344 41.6529 10.656C41.6529 5.616 44.5329 1.92 48.9969 1.008C50.3889 0.719999 51.8289 0.719999 54.0369 0.719999H58.5009V8.64H52.3569C50.6289 8.64 49.8129 9.552 49.8129 10.704C49.8129 11.904 50.4849 12.816 51.9729 13.248C55.4769 14.256 57.8769 14.976 59.7009 16.56C61.6689 18.288 62.5809 20.88 62.5809 23.616C62.5809 29.76 58.0209 33.84 52.4529 33.84H41.7489Z",
  "M80.1605 34.56C70.5125 34.56 62.8805 26.88 62.8805 17.232C62.8805 7.632 70.5125 0 80.1605 0C89.8565 0 97.5365 7.632 97.5365 17.232C97.5365 26.88 89.8565 34.56 80.1605 34.56ZM80.2085 26.592C85.2005 26.592 89.3765 22.416 89.3765 17.328C89.3765 12.288 85.2005 7.968 80.2085 7.968C75.1205 7.968 71.0405 12.288 71.0405 17.328C71.0405 22.416 75.1205 26.592 80.2085 26.592Z",
  "M98.5625 33.84V0.719999C105.187 0.719999 110.418 2.832 114.162 6.432V0.719999H122.323V33.84H114.162V23.568C114.162 16.944 111.811 12.48 106.723 10.8V33.84H98.5625Z",
  M,
  "M38.5279 71.84V61.568C38.5279 45.776 48.3679 38.72 62.0479 38.72V71.84H53.8879V67.04H46.6879V71.84H38.5279ZM46.7839 59.12H53.8879V48.272C49.4719 50 47.2639 53.792 46.7839 59.12Z",
  "M63.4688 71.84V38.72H71.6288V52.064L78.5888 38.72H87.2288L79.2128 54.176L79.4528 54.272C84.6848 56.432 86.7487 61.904 86.7487 67.76V71.84H78.5888V67.76C78.5888 62.96 76.3807 59.84 71.7247 59.84H71.6288V71.84H63.4688Z",
  "M88.1719 71.84V38.72H109.1V46.64H96.3319V51.44H104.972V59.12H96.3319V63.92H109.1V71.84H88.1719Z",
  "M110.343 71.84V63.92H120.087C122.103 63.92 123.015 62.96 123.015 61.808C123.015 60.512 121.911 59.648 120.759 59.264C116.439 57.824 114.471 57.2 112.839 55.52C111.063 53.696 110.247 51.344 110.247 48.656C110.247 43.616 113.127 39.92 117.591 39.008C118.983 38.72 120.423 38.72 122.631 38.72H127.095V46.64H120.951C119.223 46.64 118.407 47.552 118.407 48.704C118.407 49.904 119.079 50.816 120.567 51.248C124.071 52.256 126.471 52.976 128.295 54.56C130.263 56.288 131.175 58.88 131.175 61.616C131.175 67.76 126.615 71.84 121.047 71.84H110.343Z",
];
const WORDMARK_W = 131.175;
const WORDMARK_H = 72;

// "JM" monogram layout in glyph units: J (x 4.616–15.656, y 0.72–33.84) moved
// to the origin, then M (x 0–37.248, y 38.72–71.84) beside it.
const J_DX = -4.616;
const J_DY = -0.72;
const GAP = 3.4;
const M_DX = 15.656 - 4.616 + GAP;
const M_DY = -38.72;
const MONO_W = M_DX + 37.248;
const MONO_H = 33.12;

/** The monogram as SVG markup inside a `size`×`size` plate. */
function iconSvg(size: number, radius: number, glyphWidth: number): string {
  const s = glyphWidth / MONO_W;
  const x = (size - MONO_W * s) / 2;
  const y = (size - MONO_H * s) / 2;
  const r = (n: number) => Number(n.toFixed(3));
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">`,
    `<rect width="${size}" height="${size}" rx="${radius}" fill="${PLATE}"/>`,
    `<g fill="${INK}" transform="translate(${r(x)} ${r(y)}) scale(${r(s)})">`,
    `<path transform="translate(${J_DX} ${J_DY})" d="${J}"/>`,
    `<path transform="translate(${r(M_DX)} ${M_DY})" d="${M}"/>`,
    "</g></svg>",
    "",
  ].join("\n");
}

type Ctx = CanvasRenderingContext2D;

function roundRect(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Raster icon. `radius` is a fraction of the size (0 = square, for platforms
 * that apply their own mask); `glyph` is the monogram width as a fraction.
 */
function iconPng(size: number, radius: number, glyph: number): Buffer {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d") as unknown as Ctx;
  ctx.fillStyle = PLATE;
  if (radius > 0) {
    roundRect(ctx, 0, 0, size, size, radius * size);
    ctx.fill();
  } else {
    ctx.fillRect(0, 0, size, size);
  }
  const s = (glyph * size) / MONO_W;
  // Snap the glyph baseline to whole pixels so small sizes stay crisp.
  const x = Math.round((size - MONO_W * s) / 2);
  const y = Math.round((size - MONO_H * s) / 2);
  ctx.fillStyle = INK;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.save();
  ctx.translate(J_DX, J_DY);
  ctx.fill(new Path2D(J) as unknown as globalThis.Path2D);
  ctx.restore();
  ctx.translate(M_DX, M_DY);
  ctx.fill(new Path2D(M) as unknown as globalThis.Path2D);
  ctx.restore();
  return canvas.encodeSync("png");
}

/** Pack PNG images into a .ico container (PNG-in-ICO, supported everywhere). */
function ico(images: Array<{ size: number; png: Buffer }>): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries: Buffer[] = [];
  let offset = 6 + 16 * images.length;
  for (const { size, png } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

/** Default share card: the site's own wave art with the plate logo on it. */
function shareImage(root: string): Buffer {
  GlobalFonts.registerFromPath(
    join(root, "public/fonts/InstrumentSerif-Italic.ttf"),
    "Instrument Serif Italic",
  );
  const W = FEATURE_ART_WIDTH;
  const H = FEATURE_ART_HEIGHT;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d") as unknown as Ctx;
  renderFeatureArt(ctx, {
    width: W,
    height: H,
    seed: seedFromSlug("jasonmakes-home-11"),
  });

  // The plate: the logo's slab, with the same short shadow it casts on-site.
  const markW = 420;
  const s = markW / WORDMARK_W;
  const padX = 54;
  const padY = 48;
  const plateW = markW + padX * 2;
  const plateH = WORDMARK_H * s + padY * 2;
  const px = (W - plateW) / 2;
  const py = (H - plateH) / 2 - 34;
  ctx.save();
  ctx.shadowColor = "rgba(10, 22, 48, 0.45)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = PLATE;
  roundRect(ctx, px, py, plateW, plateH, 10);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(px + padX, py + padY);
  ctx.scale(s, s);
  ctx.fillStyle = INK;
  for (const d of WORDMARK_PATHS) {
    ctx.fill(new Path2D(d) as unknown as globalThis.Path2D);
  }
  ctx.restore();

  // Caption on a plate strip under the logo.
  const caption = "I'm Jason Elgin. Product, design & the things I build.";
  ctx.font = "34px 'Instrument Serif Italic'";
  const tw = ctx.measureText(caption).width;
  const cw = tw + 56;
  const ch = 58;
  const cx = (W - cw) / 2;
  const cy = py + plateH + 28;
  ctx.fillStyle = "rgba(23, 25, 30, 0.86)";
  roundRect(ctx, cx, cy, cw, ch, 8);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.textBaseline = "middle";
  ctx.fillText(caption, cx + 28, cy + ch / 2 + 2);

  return canvas.encodeSync("png");
}

function write(path: string, data: Buffer | string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
  console.log(`wrote ${path}`);
}

function main() {
  const root = process.cwd();
  const app = join(root, "src/app");

  // Favicon sizes get a bigger glyph and tighter corners: at 16px every pixel
  // of letterform counts more than the plate's margin does.
  write(join(app, "icon.svg"), iconSvg(64, 12, 52));
  write(
    join(app, "favicon.ico"),
    ico([16, 32, 48].map((size) => ({ size, png: iconPng(size, 0.19, 0.84) }))),
  );
  write(join(app, "apple-icon.png"), iconPng(180, 0, 0.62));
  write(join(root, "public/icons/icon-192.png"), iconPng(192, 0.19, 0.7));
  write(join(root, "public/icons/icon-512.png"), iconPng(512, 0.19, 0.7));
  // Maskable: full-bleed, glyph inside the 80% safe zone.
  write(
    join(root, "public/icons/icon-maskable-512.png"),
    iconPng(512, 0, 0.56),
  );
  write(join(root, "public/images/site/share-default.png"), shareImage(root));
}

main();
