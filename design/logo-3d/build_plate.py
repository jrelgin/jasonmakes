"""Build the Jason Makes logo as a thin anodised-aluminium plate with the
letters cut out of it (the boxed logo from the site nav, made physical).

Run:  Blender --background --python build_plate.py -- [--samples N] [--no-render] [--export-web] [--ref <svg raster png>]

Source of truth for the letterforms is public/images/logo-black.svg. The plate
is the logo's 132x72 box plus the nav box's padding. The letters are cut out
of it and backed by a solid floor in the opposite colour, so they read as
pressed into the plate; the counters (inside the A's and the O) stand on it.

Pass --no-counters for the variant without those islands, or --bridges to
tie them to the plate with thin stencil bridges.

Writes jason-makes-plate.blend and, unless --no-render, plate-day.png (dark
plate) and plate-night.png (silver plate).
"""

import os
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from foam_geometry import boundary_loops, letter_mesh  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
SVG = os.path.join(REPO, "public", "images", "logo-black.svg")

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SAMPLES = int(argv[argv.index("--samples") + 1]) if "--samples" in argv else 192
DO_RENDER = "--no-render" not in argv
REF_PNG = argv[argv.index("--ref") + 1] if "--ref" in argv else None
# --no-counters: drop the loose islands inside the A's and the O, so those
# letters are cut out as solid shapes. Writes separate "-open" files.
NO_COUNTERS = "--no-counters" in argv
# --bridges: keep the islands but tie each one to the plate with thin stencil
# bridges, the way a real cut-out would have to. Writes "-bridged" files.
BRIDGES = "--bridges" in argv
SUFFIX = "-open" if NO_COUNTERS else "-bridged" if BRIDGES else ""

# ---- design parameters (scene units; the lettering is 4.0 wide) ----
LOGO_WIDTH = 4.0
VIEWBOX = (132.0, 72.0)
PAD = 0.3 * 72.0  # nav box padding (12px around a 40px-tall logo), in SVG units
THICKNESS = 0.06  # very thin: about 1.1% of the plate's width
EDGE = 0.012  # machined edge break
CURVE_RES = 12
BRIDGE_W = 0.05  # width of a stencil bridge


def srgb(r, g, b):
    def f(c):
        c /= 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (f(r), f(g), f(b), 1.0)


VARIANTS = {
    # name: (plate colour, backdrop colour)
    "day": (srgb(34, 36, 40), srgb(126, 176, 208)),  # dark plate, as on the day site
    "night": (srgb(196, 198, 202), srgb(11, 20, 45)),  # silver plate for the night site
}

# ---------------------------------------------------------------- scene ----
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# Import the letters together with a marker rectangle for the SVG's viewBox,
# so the plate can be placed exactly where the site's box sits round the logo.
with open(SVG) as fh:
    svg_text = fh.read()
marker = f'<path d="M0 0H{VIEWBOX[0]}V{VIEWBOX[1]}H0Z" fill="black"/>'
tmp_svg = os.path.join(tempfile.mkdtemp(prefix="plate-"), "logo.svg")
with open(tmp_svg, "w") as fh:
    fh.write(svg_text.replace("</svg>", marker + "</svg>"))

before = set(bpy.data.objects)
bpy.ops.import_curve.svg(filepath=tmp_svg)
curves = [o for o in bpy.data.objects if o not in before and o.type == "CURVE"]
assert len(curves) == 11, f"expected 10 letters + marker, got {len(curves)}"
bpy.context.view_layer.update()


def bbox(objs):
    pts = []
    for o in objs:
        for sp in o.data.splines:
            for bp in sp.bezier_points:
                pts += [o.matrix_world @ v for v in (bp.co, bp.handle_left, bp.handle_right)]
            pts += [o.matrix_world @ p.co.to_3d() for p in sp.points]
    return (
        Vector((min(p.x for p in pts), min(p.y for p in pts), 0)),
        Vector((max(p.x for p in pts), max(p.y for p in pts), 0)),
    )


marker_obj = max(curves, key=lambda o: (bbox([o])[1] - bbox([o])[0]).length)
letters = [o for o in curves if o is not marker_obj]
vlo, vhi = bbox([marker_obj])
llo, lhi = bbox(letters)
unit = (vhi.x - vlo.x) / VIEWBOX[0]  # imported size of one SVG unit
scale = LOGO_WIDTH / (lhi.x - llo.x)
norm = Matrix.Scale(scale, 4) @ Matrix.Translation(-(vlo + vhi) / 2)

# One curve object: plate outline + every letter outline. Filled even-odd, so
# letters become holes and their counters become islands.
if NO_COUNTERS:
    for o in letters:
        sps = list(o.data.splines)
        if len(sps) < 2:
            continue

        def extent(sp):
            xs = [bp.co.x for bp in sp.bezier_points]
            ys = [bp.co.y for bp in sp.bezier_points]
            return (max(xs) - min(xs)) * (max(ys) - min(ys))

        outer = max(sps, key=extent)
        for sp in sps:
            if sp != outer:
                o.data.splines.remove(sp)

islands = []  # bounding box of each enclosed counter, in final coordinates
bpy.ops.object.select_all(action="DESELECT")
for o in letters:
    o.data.transform(norm @ o.matrix_world)
    o.matrix_world = Matrix.Identity(4)
    sps = list(o.data.splines)
    if len(sps) > 1:
        def extent(sp):
            xs = [bp.co.x for bp in sp.bezier_points]
            ys = [bp.co.y for bp in sp.bezier_points]
            return (max(xs) - min(xs)) * (max(ys) - min(ys))

        pts = [bp.co for bp in min(sps, key=extent).bezier_points]
        islands.append((min(p.x for p in pts), max(p.x for p in pts), min(p.y for p in pts), max(p.y for p in pts)))
    o.select_set(True)
bpy.context.view_layer.objects.active = letters[0]
bpy.ops.object.join()
outline = bpy.context.view_layer.objects.active
outline.name = outline.data.name = "Plate.outline"
bpy.data.objects.remove(marker_obj)

half_w = (VIEWBOX[0] / 2 + PAD) * unit * scale
half_h = (VIEWBOX[1] / 2 + PAD) * unit * scale
cu = outline.data
rect = cu.splines.new("POLY")
rect.points.add(3)
for pt, (x, y) in zip(rect.points, [(-half_w, -half_h), (half_w, -half_h), (half_w, half_h), (-half_w, half_h)]):
    pt.co = (x, y, 0, 1)
rect.use_cyclic_u = True
for sp in cu.splines:
    for bp in sp.bezier_points:
        bp.radius = 1.0
cu.dimensions = "2D"
cu.fill_mode = "BOTH"
cu.resolution_u = CURVE_RES
cu.extrude = 0.0
cu.bevel_depth = 0.0
cu.materials.clear()
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()



def add_bridge(loops, xc, yc, direction):
    """Join the island at (xc, yc) to the plate with a vertical strip of metal
    BRIDGE_W wide, going up (+1) or down (-1) across the letter's stroke.

    Outlines run with metal on the left, so along each edge of the strip one
    boundary crosses into the strip and the other crosses out of it; re-linking
    the first to the second swaps the bit of cut-out under the strip for metal.
    """
    V = [p.copy() for lp in loops for p in lp]
    nxt, off = [], 0
    for lp in loops:
        nxt += [off + (i + 1) % len(lp) for i in range(len(lp))]
        off += len(lp)
    lines = (xc - BRIDGE_W / 2, xc + BRIDGE_W / 2)
    # First split the outlines where both strip edges cross them, and only
    # then re-link: one straight outline segment can span the whole strip.
    pairs = []
    for X in lines:
        hits = []
        for i in range(len(V)):
            a, b = V[i], V[nxt[i]]
            if (a.x - X) * (b.x - X) < 0:
                y = a.y + (b.y - a.y) * (X - a.x) / (b.x - a.x)
                if (y - yc) * direction > 0:
                    hits.append((abs(y - yc), i, y))
        hits.sort()
        assert len(hits) >= 2, "bridge does not cross the stroke"
        pair = []
        for _, i, y in hits[:2]:  # island edge, then the far side of the stroke
            V.append(Vector((X, y)))
            k = len(V) - 1
            nxt.append(nxt[i])
            nxt[i] = k
            pair.append(k)
        pairs.append((X, pair))
    for X, pair in pairs:
        into = [(V[nxt[k]].x - X) * (xc - X) > 0 for k in pair]
        assert into[0] != into[1], "bridge edges are not a clean in/out pair"
        src_, dst_ = (pair[0], pair[1]) if into[0] else (pair[1], pair[0])
        nxt[src_] = dst_
    out, seen = [], set()
    for start in range(len(V)):
        if start in seen:
            continue
        walk, v, local = [], start, set()
        while v not in local and v not in seen:
            local.add(v)
            walk.append(v)
            v = nxt[v]
        if v == start:  # a closed outline (cut-off scraps never return)
            seen |= local
            out.append([V[k] for k in walk])
    return out


loops = boundary_loops(outline, dg)
if BRIDGES:
    for bx0, bx1, by0, by1 in islands:
        # A point safely inside the island: the area centroid's x, and the
        # middle of the island's own span along that vertical line.
        e = 1e-4
        isl = next(
            lp for lp in loops
            if all(bx0 - e <= p.x <= bx1 + e and by0 - e <= p.y <= by1 + e for p in lp)
        )
        area = cx_ = 0.0
        for p, q in zip(isl, isl[1:] + isl[:1]):
            cr = p.x * q.y - q.x * p.y
            area += cr
            cx_ += (p.x + q.x) * cr
        xc = cx_ / (3 * area)
        ys = sorted(
            p.y + (q.y - p.y) * (xc - p.x) / (q.x - p.x)
            for p, q in zip(isl, isl[1:] + isl[:1])
            if (p.x - xc) * (q.x - xc) < 0
        )
        yc = (ys[0] + ys[1]) / 2
        print(f"BRIDGE island at x={xc:.3f} y={yc:.3f} span={ys[1] - ys[0]:.3f} width={bx1 - bx0:.3f}")
        for direction in (1, -1):
            loops = add_bridge(loops, xc, yc, direction)
me = letter_mesh("Plate", outline, dg, rim_steps=3, depth=THICKNESS, bevel=EDGE, corner=0.0, loops=loops)
plate = bpy.data.objects.new("Plate", me)
scene.collection.objects.link(plate)
print(f"PLATE {2 * half_w:.3f} x {2 * half_h:.3f} x {THICKNESS}  verts={len(me.vertices)} tris={sum(len(p.vertices) - 2 for p in me.polygons)}")

src = bpy.data.collections.new("Outline (source curve)")
scene.collection.children.link(src)
src.hide_render = src.hide_viewport = True
for c in list(outline.users_collection):
    c.objects.unlink(outline)
src.objects.link(outline)


# ------------------------------------------------------------- materials ----
def aluminium(name, color):
    """Bead-blasted, anodised aluminium: fully metallic, matte, with a very
    fine grain that breaks up the highlight the way a laptop lid does."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_fake_user = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color
    b.inputs["Metallic"].default_value = 1.0
    b.inputs["Roughness"].default_value = 0.46
    tc = nt.nodes.new("ShaderNodeTexCoord")
    grain = nt.nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 900.0
    grain.inputs["Detail"].default_value = 2.0
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.035
    bump.inputs["Distance"].default_value = 0.002
    rough = nt.nodes.new("ShaderNodeMapRange")
    rough.inputs["To Min"].default_value = 0.42
    rough.inputs["To Max"].default_value = 0.5
    nt.links.new(tc.outputs["Object"], grain.inputs["Vector"])
    nt.links.new(grain.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    nt.links.new(grain.outputs["Fac"], rough.inputs["Value"])
    nt.links.new(rough.outputs["Result"], b.inputs["Roughness"])
    return m


mats = {name: aluminium(f"Aluminium ({name})", col) for name, (col, _) in VARIANTS.items()}
plate.data.materials.append(mats["day"])

# The pressed look: a solid floor behind the cut-outs, so the letters are
# shallow pockets rather than holes, filled in the opposite colourway.
FLOOR = 0.03
floor_mats = {"day": aluminium("Inlay (day)", VARIANTS["night"][0]), "night": aluminium("Inlay (night)", VARIANTS["day"][0])}
z1 = -THICKNESS / 2 + 0.004  # just inside the plate, so nothing is coplanar
z0 = -THICKNESS / 2 - FLOOR
fw, fh = half_w - EDGE, half_h - EDGE
fv = [(x, y, z) for z in (z0, z1) for x, y in ((-fw, -fh), (fw, -fh), (fw, fh), (-fw, fh))]
ff = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
fme = bpy.data.meshes.new("Floor")
fme.from_pydata(fv, [], ff)
floor = bpy.data.objects.new("Floor", fme)
scene.collection.objects.link(floor)
fme.materials.append(floor_mats["day"])

# ------------------------------------------------------- stage and lights ----
wall_mat = bpy.data.materials.new("Backdrop")
wall_mat.use_nodes = True
wb = wall_mat.node_tree.nodes["Principled BSDF"]
wb.inputs["Roughness"].default_value = 0.95
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.55))
wall = bpy.context.active_object
wall.name = "Backdrop"
wall.data.materials.append(wall_mat)

world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.55, 0.57, 0.6, 1)
bg.inputs["Strength"].default_value = 0.5


def area(name, loc, energy, size, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy, ld.size, ld.color = energy, size, color
    ob = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return ob


# Big soft sources: brushed/blasted metal is all about broad reflections.
area("Key", (-4.0, 3.5, 6.5), 480, 9.0, (1.0, 0.98, 0.95))
area("Fill", (5.0, -2.5, 5.0), 200, 8.0, (0.93, 0.96, 1.0))
area("Top", (0.5, 6.0, 2.5), 160, 5.0)

cam_d = bpy.data.cameras.new("Camera")
cam_d.lens = 50
cam = bpy.data.objects.new("Camera", cam_d)
scene.collection.objects.link(cam)
cam.location = (-4.2, -2.2, 10.2)  # off to one side so the thin edge reads
look_at = Vector((-0.1, 0.0, 0.0))
zc = (cam.location - look_at).normalized()
xc = Vector((0, 1, 0)).cross(zc).normalized()
yc = zc.cross(xc)
cam.rotation_euler = Matrix((xc, yc, zc)).transposed().to_euler()
scene.camera = cam

# ----------------------------------------------------------------- render ----
scene.render.engine = "CYCLES"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as e:  # CPU fallback
    print("GPU unavailable:", e)
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.render.preview_pixel_size = "1"
scene.cycles.preview_samples = 128
scene.cycles.use_preview_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1800, 1125
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format = "PNG"


def use_variant(name):
    plate.data.materials[0] = mats[name]
    floor.data.materials[0] = floor_mats[name]
    wb.inputs["Base Color"].default_value = VARIANTS[name][1]


if "--export-web" in argv:
    # Plate + floor, a material each; the site sets finish and colours itself.
    out = os.path.join(REPO, "public", "models", "jason-makes-plate.glb")
    bpy.ops.object.select_all(action="DESELECT")
    plate.select_set(True)
    floor.select_set(True)
    bpy.context.view_layer.objects.active = plate
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=False,  # keep the face toward +Z, which is the web camera
        export_cameras=False,
        export_lights=False,
        export_animations=False,
    )
    print(f"WEB EXPORT {out} size={os.path.getsize(out) / 1024:.0f}KB")

use_variant("day")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, f"jason-makes-plate{SUFFIX}.blend"))

if DO_RENDER:
    for name in VARIANTS:
        use_variant(name)
        scene.render.filepath = os.path.join(HERE, f"plate-{name}{SUFFIX}.png")
        bpy.ops.render.render(write_still=True)
    use_variant("day")

# -------------------------------------------- letterform integrity check ----
# Seen square-on, the holes in the plate must be exactly the logo's letters.
if REF_PNG and not NO_COUNTERS and not BRIDGES:
    sil_path = os.path.join(tempfile.mkdtemp(prefix="plate-"), "silhouette.png")
    ocam_d = bpy.data.cameras.new("Ortho")
    ocam_d.type = "ORTHO"
    ocam_d.ortho_scale = 2 * half_w * 1.1
    ocam = bpy.data.objects.new("Ortho", ocam_d)
    scene.collection.objects.link(ocam)
    ocam.location = (0, 0, 10)
    flat = bpy.data.materials.new("Flat")
    flat.use_nodes = True
    flat.node_tree.nodes.clear()
    e = flat.node_tree.nodes.new("ShaderNodeEmission")
    o_ = flat.node_tree.nodes.new("ShaderNodeOutputMaterial")
    flat.node_tree.links.new(e.outputs[0], o_.inputs[0])
    wall.hide_render = floor.hide_render = True
    bg.inputs["Color"].default_value = (0, 0, 0, 1)
    bpy.context.view_layer.material_override = flat
    scene.camera = ocam
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 3600, 2400
    scene.render.filepath = sil_path
    bpy.ops.render.render(write_still=True)

    def crop(m):
        ys, xs = np.where(m)
        return m[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]

    def load(path):
        im = bpy.data.images.load(path)
        w, h = im.size
        return np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)

    def resize(m, w, h):
        yi = (np.arange(h) + 0.5) * m.shape[0] / h
        xi = (np.arange(w) + 0.5) * m.shape[1] / w
        return m[yi.astype(int)][:, xi.astype(int)]

    r = load(REF_PNG)
    ref = crop((r[..., :3].mean(axis=2) < 0.5) & (r[..., 3] > 0.5))
    s = load(sil_path)
    solid = crop(s[..., :3].mean(axis=2) > 0.5)  # the plate
    holes = crop(~solid)  # ...and what is cut out of it
    W = 2400
    H = round(W * ref.shape[0] / ref.shape[1])
    a, b = resize(ref, W, H), resize(holes, W, H)
    print(
        f"LETTERFORMS ref aspect {ref.shape[1] / ref.shape[0]:.4f} cut-out aspect {holes.shape[1] / holes.shape[0]:.4f} "
        f"IoU {(a & b).sum() / (a | b).sum():.4f} mismatch {100 * (a ^ b).mean():.3f}%"
    )
