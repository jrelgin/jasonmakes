"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { SiteTheme } from "@/lib/site-theme";

/**
 * The homepage logo as a thin plate of bead-blasted aluminium with the
 * wordmark pressed into it (modelled in Blender from the logo's own SVG outlines
 * — see design/logo-3d/build_plate.py). It rests at a slight angle, bobs
 * gently, links home, and can be nudged around with a mouse or a finger: it tilts a
 * limited amount toward the drag and wobbles back when released.
 *
 * Like the flat boxed logo it stands in for, the plate is dark by day and
 * silver by night, and it is lit from wherever the scene's sun or moon sits.
 *
 * three.js is imported lazily inside the effect so it never lands in the shared
 * bundle for the rest of the site.
 */

const MODEL_URL = "/models/jason-makes-plate.glb";

// How far the logo can be pushed (radians). tanh() eases into these limits, so
// it resists more the further it is dragged instead of hitting a hard stop.
const MAX_YAW = 0.6;
const MAX_PITCH = 0.42;
// Resting attitude: very nearly square-on, with the left edge a touch forward.
const REST_YAW = 0.1;
const REST_PITCH = 0;
const REST_ROLL = 0;
// Matte anodised finish. Not fully metallic: a pure metal shows only its
// reflections, and at this size there is too little around it to reflect.
const METALNESS = 0.82;
const ROUGHNESS = 0.44;

// Dev-only tuning panel state (see PlateLogoTuner). Kept on globalThis so the
// running render loop and a hot-reloaded panel always share one object.
type Tune = {
  yaw: number;
  pitch: number;
  roll: number;
  zoom: number;
  dirty: boolean;
};
const tuneHost = globalThis as typeof globalThis & { __plateLogoTune?: Tune };
if (!tuneHost.__plateLogoTune) {
  tuneHost.__plateLogoTune = {
    yaw: REST_YAW,
    pitch: REST_PITCH,
    roll: REST_ROLL,
    zoom: 1,
    dirty: false,
  };
}
const tune: Tune = tuneHost.__plateLogoTune;

// How far it leans toward a mouse that is merely hovering over it.
const HOVER_YAW = 0.24;
const HOVER_PITCH = 0.18;

// World-space framing. The plate is 5.34 × 3.51 units; the frame leaves room
// for it to swing without clipping.
const FRAME_W = 6.6;
const FRAME_H = 4.4;
const FOV = 26;
// The idle bob only needs the seascape's own cadence; full frame rate is kept
// for when the logo is actually being moved.
const IDLE_FRAME_INTERVAL = 1000 / 30;

interface LightRig {
  /** Where the sun/moon sits, as a fraction of the viewport. */
  body: { x: number; y: number };
  key: number;
  keyColor: number;
  sky: number;
  ground: number;
  hemi: number;
  env: number;
  shadow: string;
  /** Anodising colour of the plate. */
  plate: number;
  /** Colour of the pressed letters. */
  inlay: number;
}

// Body positions mirror the seascape engine (dot-sky.ts): the sun sits low and
// right, the crescent moon low and left; the horizon is at ~51% of the height.
const RIGS: Record<SiteTheme, LightRig> = {
  hokusai: {
    body: { x: 0.75, y: 0.45 },
    key: 2.6,
    keyColor: 0xfff0d2,
    sky: 0xdcebff,
    ground: 0xf0cfa4,
    hemi: 1.05,
    env: 0.8,
    shadow: "rgba(10, 22, 48, 0.3)",
    plate: 0x22242a, // space grey
    inlay: 0xece9e2,
  },
  twilight: {
    body: { x: 0.25, y: 0.37 },
    key: 1.7,
    keyColor: 0xfff0d4, // the scene's moon is gold; only a hint of it here
    sky: 0x33457a,
    ground: 0x5b6170, // bright enough that the plate reads as one even tone
    hemi: 0.5,
    env: 0.5,
    shadow: "rgba(0, 0, 0, 0.45)",
    plate: 0xaaacb0, // mid silver, matched to the nav bar's night colour
    inlay: 0x15171d,
  },
};

function currentTheme(): SiteTheme {
  return document.documentElement.dataset.theme === "twilight"
    ? "twilight"
    : "hokusai";
}

export default function PlateLogo() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    let disposed = false;
    let cleanup = () => {};

    (async () => {
      // Let the seascape get its first frames out before loading any of this.
      await new Promise<void>((resolve) => {
        if ("requestIdleCallback" in window) {
          window.requestIdleCallback(() => resolve(), { timeout: 1500 });
        } else {
          setTimeout(resolve, 200);
        }
      });
      if (disposed) return;
      const [THREE, { GLTFLoader }, { RoomEnvironment }] = await Promise.all([
        import("three"),
        import("three/examples/jsm/loaders/GLTFLoader.js"),
        import("three/examples/jsm/environments/RoomEnvironment.js"),
      ]);
      if (disposed) return;

      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
      renderer.toneMapping = THREE.NeutralToneMapping;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;

      const camera = new THREE.PerspectiveCamera(FOV, FRAME_W / FRAME_H, 1, 30);
      camera.position.z = FRAME_H / 2 / Math.tan((FOV * Math.PI) / 360);

      const hemi = new THREE.HemisphereLight();
      const key = new THREE.DirectionalLight();
      scene.add(hemi, key);

      const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
      if (disposed) {
        renderer.dispose();
        return;
      }
      const logo = new THREE.Group();
      logo.add(gltf.scene);

      type Std = import("three").MeshStandardMaterial;
      const plateMats: Std[] = [];
      const inlayMats: Std[] = [];
      gltf.scene.traverse((obj) => {
        const mesh = obj as import("three").Mesh;
        if (!mesh.isMesh) return;
        for (const m of Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material]) {
          const std = m as Std;
          // The floor of the pressed letters is less metallic than the plate,
          // so it holds its own colour instead of mirroring its surroundings.
          const inlay = std.name.startsWith("Inlay");
          std.metalness = inlay ? 0.25 : METALNESS;
          std.roughness = inlay ? 0.62 : ROUGHNESS;
          (inlay ? inlayMats : plateMats).push(std);
        }
      });
      scene.add(logo);

      // ---- lighting, eased between day and night ------------------------
      const rig = { ...RIGS[currentTheme()] };
      const keyColor = new THREE.Color(rig.keyColor);
      const sky = new THREE.Color(rig.sky);
      const ground = new THREE.Color(rig.ground);
      const plateColor = new THREE.Color(rig.plate);
      const inlayColor = new THREE.Color(rig.inlay);
      const lightDir = new THREE.Vector2(1, 0);
      let targetTheme = currentTheme();
      let lightSettled = false;

      const aimLight = () => {
        // Direction from the logo to the sun/moon, in screen space.
        const r = canvas.getBoundingClientRect();
        const body = RIGS[targetTheme].body;
        const dx = body.x * window.innerWidth - (r.left + r.width / 2);
        const dy = body.y * window.innerHeight - (r.top + r.height / 2);
        const len = Math.hypot(dx, dy) || 1;
        lightDir.set(dx / len, dy / len);
        lightSettled = false;
      };

      const applyLight = (blend: number) => {
        const to = RIGS[targetTheme];
        rig.key += (to.key - rig.key) * blend;
        rig.hemi += (to.hemi - rig.hemi) * blend;
        rig.env += (to.env - rig.env) * blend;
        keyColor.lerp(new THREE.Color(to.keyColor), blend);
        sky.lerp(new THREE.Color(to.sky), blend);
        ground.lerp(new THREE.Color(to.ground), blend);
        plateColor.lerp(new THREE.Color(to.plate), blend);
        for (const m of plateMats) m.color.copy(plateColor);
        inlayColor.lerp(new THREE.Color(to.inlay), blend);
        for (const m of inlayMats) m.color.copy(inlayColor);

        key.color.copy(keyColor);
        key.intensity = rig.key;
        hemi.color.copy(sky);
        hemi.groundColor.copy(ground);
        hemi.intensity = rig.hemi;
        scene.environmentIntensity = rig.env;

        // The body is "in the picture", so keep the light in front of the
        // logo: it rakes across the face from the body's side of the screen.
        const tx = lightDir.x * 4;
        const ty = -lightDir.y * 4;
        key.position.lerp(new THREE.Vector3(tx, ty, 3.4), blend);

        // A thin plate sits close to the page: a short, soft shadow straight
        // below it (the same one the nav bar casts), with only a hint of lean
        // away from the light.
        const sx = -lightDir.x * 1;
        canvas.style.filter = `drop-shadow(${sx.toFixed(1)}px 3px 4px ${
          to.shadow
        })`;

        lightSettled =
          Math.abs(to.key - rig.key) < 0.004 &&
          Math.abs(to.hemi - rig.hemi) < 0.004;
      };
      aimLight();
      applyLight(1);

      const themeObserver = new MutationObserver(() => {
        targetTheme = currentTheme();
        aimLight();
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });

      // ---- sizing --------------------------------------------------------
      const resize = () => {
        const { width, height } = wrap.getBoundingClientRect();
        if (!width || !height) return;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
        renderer.setSize(width, height, false);
        aimLight();
        dirty = true;
      };
      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(wrap);
      window.addEventListener("resize", resize);

      // ---- drag: a damped spring toward wherever the pointer pulls --------
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      );
      const pose = { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0 };
      const target = { yaw: 0, pitch: 0 };
      let dragging = false;
      let pointerId = -1;
      let startX = 0;
      let startY = 0;
      let dirty = true;
      // A drag that travels is play, not a click on the link home.
      let travelled = false;

      const onDown = (e: PointerEvent) => {
        if (dragging) return;
        dragging = true;
        pointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        travelled = false;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // Capture is a nicety (keeps the drag alive off-canvas), not required.
        }
        e.preventDefault();
      };
      const onMove = (e: PointerEvent) => {
        if (!dragging) {
          // Hovering mouse (no button): lean toward the cursor. Touch has no
          // hover, so a finger only moves it while dragging.
          if (e.pointerType === "touch") return;
          const r = canvas.getBoundingClientRect();
          const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
          const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
          target.yaw = HOVER_YAW * Math.max(-1, Math.min(1, nx));
          target.pitch = HOVER_PITCH * Math.max(-1, Math.min(1, ny));
          return;
        }
        if (e.pointerId !== pointerId) return;
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 8) {
          travelled = true;
          canvas.style.cursor = "grabbing";
        }
        const reach = Math.max(120, canvas.clientWidth * 0.7);
        target.yaw = MAX_YAW * Math.tanh((e.clientX - startX) / reach);
        target.pitch = MAX_PITCH * Math.tanh((e.clientY - startY) / reach);
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        dragging = false;
        pointerId = -1;
        target.yaw = 0;
        target.pitch = 0;
        // Back to the stylesheet's cursor: it is a link first, a toy second.
        canvas.style.cursor = "";
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch {
          // Already released.
        }
      };
      const onLeave = () => {
        if (dragging) return;
        target.yaw = 0;
        target.pitch = 0;
      };
      const onClick = (e: MouseEvent) => {
        if (travelled) e.preventDefault();
        travelled = false;
      };
      canvas.addEventListener("click", onClick);
      canvas.addEventListener("pointerleave", onLeave);
      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerup", onUp);
      canvas.addEventListener("pointercancel", onUp);

      // ---- frame loop ----------------------------------------------------
      let raf = 0;
      let last = performance.now();
      let lastDraw = 0;
      let active = false; // moved on the previous frame
      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        if (
          !active &&
          !dragging &&
          !dirty &&
          now - lastDraw < IDLE_FRAME_INTERVAL - 1
        ) {
          return;
        }
        const dt = Math.min((now - last) / 1000, 1 / 20);
        last = now;

        // Stiff and well damped while held; looser on release so it wobbles.
        const k = dragging ? 240 : 64;
        const c = dragging ? 26 : 6.2;
        pose.vYaw += (-k * (pose.yaw - target.yaw) - c * pose.vYaw) * dt;
        pose.vPitch +=
          (-k * (pose.pitch - target.pitch) - c * pose.vPitch) * dt;
        pose.yaw += pose.vYaw * dt;
        pose.pitch += pose.vPitch * dt;

        const moving =
          dragging ||
          Math.abs(pose.vYaw) + Math.abs(pose.vPitch) > 0.0005 ||
          Math.abs(pose.yaw - target.yaw) +
            Math.abs(pose.pitch - target.pitch) >
            0.0005;
        active = moving || !lightSettled;
        const bobbing = !reducedMotion.matches;
        if (!active && !bobbing && !dirty && !tune.dirty) return;
        tune.dirty = false;
        lastDraw = now;

        const t = now / 1000;
        const bobYaw = bobbing ? Math.sin(t * 0.62) * 0.035 : 0;
        const bobPitch = bobbing ? Math.sin(t * 0.47 + 1.3) * 0.025 : 0;
        const bobY = bobbing ? Math.sin(t * 0.8) * 0.035 : 0;

        logo.rotation.y = tune.yaw + pose.yaw + bobYaw;
        logo.rotation.x = tune.pitch + pose.pitch + bobPitch;
        logo.rotation.z = tune.roll - pose.yaw * pose.pitch * 0.5;
        logo.scale.setScalar(tune.zoom);
        // It gives a little under the finger, like something floating.
        logo.position.set(pose.yaw * 0.28, -pose.pitch * 0.24 + bobY, 0);

        if (!lightSettled) applyLight(Math.min(1, dt * 3.2));
        renderer.render(scene, camera);
        dirty = false;
      };

      const onVisibility = () => {
        cancelAnimationFrame(raf);
        if (!document.hidden) {
          last = performance.now();
          raf = requestAnimationFrame(frame);
        }
      };
      document.addEventListener("visibilitychange", onVisibility);

      resize();
      raf = requestAnimationFrame(frame);
      setStatus("ready");

      cleanup = () => {
        cancelAnimationFrame(raf);
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("resize", resize);
        resizeObserver.disconnect();
        themeObserver.disconnect();
        canvas.removeEventListener("click", onClick);
        canvas.removeEventListener("pointerleave", onLeave);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", onUp);
        canvas.removeEventListener("pointercancel", onUp);
        scene.traverse((obj) => {
          const mesh = obj as import("three").Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry.dispose();
          const mats = Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material];
          for (const m of mats) {
            const std = m as import("three").MeshStandardMaterial;
            std.map?.dispose();
            std.roughnessMap?.dispose();
            std.dispose();
          }
        });
        envTarget.dispose();
        pmrem.dispose();
        renderer.dispose();
      };
      if (disposed) cleanup();
    })().catch((error) => {
      console.error("Plate logo failed to start:", error);
      if (!disposed) setStatus("failed");
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  if (status === "failed") {
    // No WebGL (or the model failed to load): fall back to the flat wordmark.
    return (
      <Link
        href="/"
        aria-label="Jason Makes home"
        className="pointer-events-auto flex shrink-0 items-center border border-white/15 bg-slate-950/95 p-2 shadow-xl md:p-3"
      >
        <Image
          src="/images/logo-white.svg"
          alt="Jason Makes"
          width={132}
          height={72}
          priority
          className="h-10 w-auto"
        />
      </Link>
    );
  }

  return (
    <Link
      href="/"
      aria-label="Jason Makes home"
      draggable={false}
      className="pointer-events-auto block shrink-0"
    >
      <div ref={wrapRef} className="plate-logo" data-ready={status === "ready"}>
        <canvas ref={canvasRef} />
        {process.env.NODE_ENV === "development" && <PlateLogoTuner />}
      </div>
    </Link>
  );
}

// Development only: sliders for dialling in the resting pose. Values are not
// saved; copy them into REST_YAW / REST_PITCH / REST_ROLL above to keep them.
function PlateLogoTuner() {
  const [mounted, setMounted] = useState(false);
  const [v, setV] = useState({
    yaw: tune.yaw,
    pitch: tune.pitch,
    roll: tune.roll,
    zoom: tune.zoom,
  });
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const rows = [
    ["yaw", -1.2, 1.2],
    ["pitch", -0.8, 0.8],
    ["roll", -0.5, 0.5],
    ["zoom", 0.5, 1.4],
  ] as const;
  return createPortal(
    <div
      style={{
        position: "fixed",
        left: 12,
        bottom: 64,
        zIndex: 9999,
        padding: "10px 12px",
        borderRadius: 8,
        background: "rgba(10,14,28,0.92)",
        color: "#fff",
        font: "12px/1.4 ui-monospace, monospace",
        width: 270,
      }}
    >
      <div style={{ marginBottom: 6, opacity: 0.7 }}>logo rest pose (dev)</div>
      {rows.map(([key, min, max]) => (
        <label
          key={key}
          style={{ display: "flex", alignItems: "center", gap: 8 }}
        >
          <span style={{ width: 38 }}>{key}</span>
          <input
            type="range"
            min={min}
            max={max}
            step={0.01}
            value={v[key]}
            style={{ flex: 1 }}
            onChange={(e) => {
              const n = Number(e.target.value);
              tune[key] = n;
              tune.dirty = true;
              setV((prev) => ({ ...prev, [key]: n }));
            }}
          />
          <span style={{ width: 40, textAlign: "right" }}>
            {v[key].toFixed(2)}
          </span>
        </label>
      ))}
    </div>,
    document.body,
  );
}
