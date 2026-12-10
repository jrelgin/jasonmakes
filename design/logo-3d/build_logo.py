"""Build the Jason Makes logo as a 3D foam-keychain model.

Run:  Blender --background --python build_logo.py -- [--samples N] [--no-render]

The letterforms come straight from public/images/logo-black.svg (outlined
paths), so the typography is never re-typeset. Bevels are offset inward so the
front silhouette stays identical to the logo.
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from foam_geometry import BEVEL, DEPTH, FACE_LAYER, LOGO_WIDTH, letter_mesh  # noqa: E402
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
SVG = os.path.join(REPO, "public", "images", "logo-black.svg")

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SAMPLES = int(argv[argv.index("--samples") + 1]) if "--samples" in argv else 192
DO_RENDER = "--no-render" not in argv
REF_PNG = argv[argv.index("--ref") + 1] if "--ref" in argv else None

NAMES = ["J", "A", "S", "O", "N", "M", "A2", "K", "E", "S2"]


def srgb(r, g, b):
    def f(c):
        c /= 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (f(r), f(g), f(b), 1.0)


IVORY = srgb(236, 224, 202)
ORANGE = srgb(232, 96, 34)
ORANGE_DEEP = srgb(196, 66, 18)
NAVY = srgb(11, 20, 45)

# ---------------------------------------------------------------- scene ----
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ------------------------------------------------------------ import svg ----
before = set(bpy.data.objects)
bpy.ops.import_curve.svg(filepath=SVG)
letters = [o for o in bpy.data.objects if o not in before and o.type == "CURVE"]
assert len(letters) == 10, f"expected 10 letter paths, got {len(letters)}"


def world_bbox(objs):
    # Bounds from the bezier control points themselves (anchors + handles);
    # obj.bound_box is not reliably evaluated in background mode.
    pts = []
    for o in objs:
        for sp in o.data.splines:
            for bp in sp.bezier_points:
                pts += [o.matrix_world @ v for v in (bp.co, bp.handle_left, bp.handle_right)]
            pts += [o.matrix_world @ p.co.to_3d() for p in sp.points]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


bpy.context.view_layer.update()
lo, hi = world_bbox(letters)
scale = LOGO_WIDTH / (hi.x - lo.x)
center = (lo + hi) / 2
norm = Matrix.Scale(scale, 4) @ Matrix.Translation(-center)

for o in letters:
    # Bake the import transform + normalisation into the curve data itself.
    o.data.transform(norm @ o.matrix_world)
    o.matrix_world = Matrix.Identity(4)
bpy.context.view_layer.update()

# Order: top row left-to-right, then bottom row left-to-right.
def key(o):
    l, h = world_bbox([o])
    return (0 if (l.y + h.y) / 2 > 0 else 1, l.x)


letters.sort(key=key)

root = bpy.data.objects.new("JasonMakes", None)
scene.collection.objects.link(root)

lo, hi = world_bbox(letters)
print("LOGO BOUNDS", tuple(round(v, 3) for v in lo), tuple(round(v, 3) for v in hi))
for o, name in zip(letters, NAMES):
    o.name = o.data.name = name
    # Give each letter its own origin at its centre so it can be moved/animated.
    l, h = world_bbox([o])
    c = Vector(((l.x + h.x) / 2, (l.y + h.y) / 2, 0))
    o.data.transform(Matrix.Translation(-c))
    o.location = c
    o.parent = root

    cu = o.data
    # Curve.transform() scales per-point radius too, which would multiply the
    # extrusion and bevel; reset it.
    for sp in cu.splines:
        for bp in sp.bezier_points:
            bp.radius = 1.0
        for pt in sp.points:
            pt.radius = 1.0
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.resolution_u = 20
    cu.extrude = DEPTH / 2
    cu.bevel_depth = 0.0
    cu.materials.clear()

# Curves -> meshes: see foam_geometry.py for how the puffy edge is built.
src = bpy.data.collections.new("Outlines (source curves)")
scene.collection.children.link(src)
src.hide_render = src.hide_viewport = True

for o in letters:
    o.data.extrude = 0.0
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
meshes = []
for o in letters:
    me = letter_mesh(o.name, o, dg)
    m = bpy.data.objects.new(o.name, me)
    scene.collection.objects.link(m)
    m.location = o.location
    m.parent = root
    meshes.append(m)

    for c in list(o.users_collection):
        c.objects.unlink(o)
    src.objects.link(o)
    o.name = o.name + ".outline"
    o.parent = None
letters = meshes

# -------------------------------------------------------------- material ----
mat = bpy.data.materials.new("FloatFoam")
mat.use_nodes = True
nt = mat.node_tree
nt.nodes.clear()
N, L = nt.nodes.new, nt.links.new

out = N("ShaderNodeOutputMaterial")
bsdf = N("ShaderNodeBsdfPrincipled")
L(bsdf.outputs["BSDF"], out.inputs["Surface"])
tc = N("ShaderNodeTexCoord")
geo = N("ShaderNodeNewGeometry")

# World-ish coords for texture so grain is continuous & same scale on all letters.
pos = geo.outputs["Position"]

# Laminate mask: ivory skin on the front, orange core below it.
sep = N("ShaderNodeSeparateXYZ")
L(tc.outputs["Object"], sep.inputs[0])
face = N("ShaderNodeMath")
face.operation = "GREATER_THAN"
L(sep.outputs["Z"], face.inputs[0])
face.inputs[1].default_value = DEPTH / 2 - FACE_LAYER

# Fine closed-cell grain.
grain = N("ShaderNodeTexNoise")
grain.inputs["Scale"].default_value = 240
grain.inputs["Detail"].default_value = 3
grain.inputs["Roughness"].default_value = 0.6
L(pos, grain.inputs["Vector"])

cells = N("ShaderNodeTexVoronoi")
cells.feature = "F1"
cells.inputs["Scale"].default_value = 130
L(pos, cells.inputs["Vector"])

# Mottling: larger soft blotches like pressed EVA foam.
mottle = N("ShaderNodeTexNoise")
mottle.inputs["Scale"].default_value = 38
mottle.inputs["Detail"].default_value = 2
L(pos, mottle.inputs["Vector"])

# Sparse pits where the skin is nicked and the orange core shows through.
pitv = N("ShaderNodeTexVoronoi")
pitv.feature = "F1"
pitv.inputs["Scale"].default_value = 11
pitv.inputs["Randomness"].default_value = 1.0
L(pos, pitv.inputs["Vector"])
pit_size = N("ShaderNodeTexNoise")  # varies pit radius; most cells get none
pit_size.inputs["Scale"].default_value = 3.1
L(pos, pit_size.inputs["Vector"])
pit_r = N("ShaderNodeMapRange")
L(pit_size.outputs["Fac"], pit_r.inputs["Value"])
pit_r.inputs["From Min"].default_value = 0.54
pit_r.inputs["From Max"].default_value = 0.75
pit_r.inputs["To Min"].default_value = 0.0
pit_r.inputs["To Max"].default_value = 0.16
pit = N("ShaderNodeMath")
pit.operation = "LESS_THAN"
L(pitv.outputs["Distance"], pit.inputs[0])
L(pit_r.outputs["Result"], pit.inputs[1])
pit_soft = N("ShaderNodeMapRange")  # 1 at pit centre -> 0 at rim (for the dent)
L(pitv.outputs["Distance"], pit_soft.inputs["Value"])
pit_soft.inputs["From Min"].default_value = 0.0
L(pit_r.outputs["Result"], pit_soft.inputs["From Max"])
pit_soft.inputs["To Min"].default_value = 1.0
pit_soft.inputs["To Max"].default_value = 0.0

# Colour: ivory with faint mottling; orange core; pits reveal the core.
ivory_mix = N("ShaderNodeMix")
ivory_mix.data_type = "RGBA"
ivory_mix.inputs["A"].default_value = IVORY
ivory_mix.inputs["B"].default_value = srgb(231, 218, 195)
mfac = N("ShaderNodeMapRange")
L(mottle.outputs["Fac"], mfac.inputs["Value"])
mfac.inputs["From Min"].default_value = 0.55
mfac.inputs["From Max"].default_value = 1.0
L(mfac.outputs["Result"], ivory_mix.inputs["Factor"])

orange_mix = N("ShaderNodeMix")
orange_mix.data_type = "RGBA"
orange_mix.inputs["A"].default_value = ORANGE
orange_mix.inputs["B"].default_value = ORANGE_DEEP
L(mfac.outputs["Result"], orange_mix.inputs["Factor"])

skin = N("ShaderNodeMath")  # face AND NOT pit
skin.operation = "SUBTRACT"
skin.use_clamp = True
L(face.outputs[0], skin.inputs[0])
L(pit.outputs[0], skin.inputs[1])

col = N("ShaderNodeMix")
col.data_type = "RGBA"
L(skin.outputs[0], col.inputs["Factor"])
L(orange_mix.outputs["Result"], col.inputs["A"])
L(ivory_mix.outputs["Result"], col.inputs["B"])
L(col.outputs["Result"], bsdf.inputs["Base Color"])

# Height. The vinyl skin is smooth apart from a faint orange-peel waviness;
# the open-cell grain only shows inside the nicks, which are also dented in.
peel = N("ShaderNodeTexNoise")
peel.inputs["Scale"].default_value = 26
peel.inputs["Detail"].default_value = 1
L(pos, peel.inputs["Vector"])

h1 = N("ShaderNodeMath")
h1.operation = "MULTIPLY_ADD"  # grain*0.6 + cells*1.2
L(grain.outputs["Fac"], h1.inputs[0])
h1.inputs[1].default_value = 0.6
cterm = N("ShaderNodeMath")
cterm.operation = "MULTIPLY"
L(cells.outputs["Distance"], cterm.inputs[0])
cterm.inputs[1].default_value = 1.2
L(cterm.outputs[0], h1.inputs[2])
torn = N("ShaderNodeMath")  # rough grain only where torn
torn.operation = "MULTIPLY"
L(h1.outputs[0], torn.inputs[0])
L(pit.outputs[0], torn.inputs[1])

dent = N("ShaderNodeMath")
dent.operation = "MULTIPLY"
L(pit_soft.outputs["Result"], dent.inputs[0])
L(pit.outputs[0], dent.inputs[1])
h2 = N("ShaderNodeMath")
h2.operation = "MULTIPLY_ADD"  # dent * -5 + torn
L(dent.outputs[0], h2.inputs[0])
h2.inputs[1].default_value = -5.0
L(torn.outputs[0], h2.inputs[2])
h3 = N("ShaderNodeMath")
h3.operation = "MULTIPLY_ADD"  # peel * 0.9 + h2
L(peel.outputs["Fac"], h3.inputs[0])
h3.inputs[1].default_value = 0.9
L(h2.outputs[0], h3.inputs[2])

bump = N("ShaderNodeBump")
bump.inputs["Strength"].default_value = 0.35
bump.inputs["Distance"].default_value = 0.004
L(h3.outputs[0], bump.inputs["Height"])
L(bump.outputs["Normal"], bsdf.inputs["Normal"])

# Satin vinyl skin (smooth, a little shiny) vs. matte torn foam.
rough = N("ShaderNodeMapRange")
L(pit.outputs[0], rough.inputs["Value"])
rough.inputs["To Min"].default_value = 0.36
rough.inputs["To Max"].default_value = 0.95
L(rough.outputs["Result"], bsdf.inputs["Roughness"])
coat = N("ShaderNodeMapRange")
L(pit.outputs[0], coat.inputs["Value"])
coat.inputs["To Min"].default_value = 0.35
coat.inputs["To Max"].default_value = 0.0
if "Coat Weight" in bsdf.inputs:
    L(coat.outputs["Result"], bsdf.inputs["Coat Weight"])
    bsdf.inputs["Coat Roughness"].default_value = 0.22

for k, v in {
    "Subsurface Weight": 0.25,
    "Subsurface Scale": 0.03,
    "Specular IOR Level": 0.5,
}.items():
    if k in bsdf.inputs:
        bsdf.inputs[k].default_value = v
if "Subsurface Radius" in bsdf.inputs:
    bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.5, 0.25)

for o in letters:
    o.data.materials.append(mat)

# ------------------------------------------------------- stage and lights ----
wall_mat = bpy.data.materials.new("Backdrop")
wall_mat.use_nodes = True
wb = wall_mat.node_tree.nodes["Principled BSDF"]
wb.inputs["Base Color"].default_value = NAVY
wb.inputs["Roughness"].default_value = 0.95

bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -DEPTH / 2 - 0.9))
wall = bpy.context.active_object
wall.name = "Backdrop"
wall.data.materials.append(wall_mat)

world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = NAVY
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6


def area(name, loc, energy, size, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy, ld.size, ld.color = energy, size, color
    ob = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return ob


area("Key", (-3.5, 3.0, 6.0), 620, 8.0, (1.0, 0.97, 0.93))
area("Fill", (4.5, -2.0, 5.0), 260, 7.0, (0.92, 0.95, 1.0))
area("Rim", (4.0, 3.5, 1.2), 220, 3.0, (1.0, 0.9, 0.8))

cam_d = bpy.data.cameras.new("Camera")
cam_d.lens = 58  # close enough that the near end of the logo reads larger
cam = bpy.data.objects.new("Camera", cam_d)
scene.collection.objects.link(cam)
cam.location = (-3.9, -0.55, 8.7)  # well round to the left: J and M come forward
look_at = Vector((-0.15, 0.0, 0.0))
# Build the orientation by hand so world +Y stays "up" (no roll).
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
# Viewport preview: on a Retina display Blender renders the Cycles viewport at
# half resolution by default, which looks soft and blocky. Force 1:1 pixels.
scene.render.preview_pixel_size = "1"
scene.cycles.preview_samples = 128
scene.cycles.use_preview_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1800, 1125
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format = "PNG"

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "jason-makes-foam.blend"))

if DO_RENDER:
    scene.render.filepath = os.path.join(HERE, "render.png")
    bpy.ops.render.render(write_still=True)

# ------------------------------------------- silhouette integrity check ----
if REF_PNG:
    sil_path = os.path.join(HERE, "silhouette.png")
    ocam_d = bpy.data.cameras.new("Ortho")
    ocam_d.type = "ORTHO"
    ocam_d.ortho_scale = LOGO_WIDTH * 1.1
    ocam = bpy.data.objects.new("Ortho", ocam_d)
    scene.collection.objects.link(ocam)
    ocam.location = (0, 0, 10)

    flat = bpy.data.materials.new("Flat")
    flat.use_nodes = True
    flat.node_tree.nodes.clear()
    e = flat.node_tree.nodes.new("ShaderNodeEmission")
    o_ = flat.node_tree.nodes.new("ShaderNodeOutputMaterial")
    flat.node_tree.links.new(e.outputs[0], o_.inputs[0])

    wall.hide_render = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0, 0, 0, 1)
    bpy.context.view_layer.material_override = flat
    scene.camera = ocam
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 3300, 1800
    scene.render.filepath = sil_path
    bpy.ops.render.render(write_still=True)

    def ink(path, dark):
        im = bpy.data.images.load(path)
        w, h = im.size
        a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
        lum = a[..., :3].mean(axis=2)
        m = (lum < 0.5) if dark else (lum > 0.5)
        if dark:
            m &= a[..., 3] > 0.5
        ys, xs = np.where(m)
        return m[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]

    def resize(m, w, h):
        yi = (np.arange(h) + 0.5) * m.shape[0] / h
        xi = (np.arange(w) + 0.5) * m.shape[1] / w
        return m[yi.astype(int)][:, xi.astype(int)]

    ref, sil = ink(REF_PNG, True), ink(sil_path, False)
    W = 2400
    H = round(W * ref.shape[0] / ref.shape[1])
    a, b = resize(ref, W, H), resize(sil, W, H)
    iou = (a & b).sum() / (a | b).sum()
    print(f"SILHOUETTE ref aspect {ref.shape[1] / ref.shape[0]:.4f} "
          f"model aspect {sil.shape[1] / sil.shape[0]:.4f} "
          f"IoU {iou:.4f} mismatch {100 * (a ^ b).mean():.3f}%")
