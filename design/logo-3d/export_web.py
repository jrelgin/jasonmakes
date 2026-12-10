"""Export a lightweight GLB of the foam logo for the website.

Run:  Blender --background jason-makes-foam.blend --python export_web.py

Rebuilds each letter from its source outline curve at a web-friendly
resolution, then writes public/models/jason-makes-foam.glb. The .blend itself
is not modified. Cycles' procedural foam shader can't travel in glTF, so the
web version carries two plain PBR materials (ivory skin with baked nicks,
orange core); lighting and sheen are done in three.js.
"""

import math
import os
import tempfile

import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from foam_geometry import letter_mesh  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(REPO, "public", "models", "jason-makes-foam.glb")
os.makedirs(os.path.dirname(OUT), exist_ok=True)

CURVE_RES = 7
RIM_STEPS = 5
TILE = 2.0  # scene units covered by one texture repeat
TEX = 1024

scene = bpy.context.scene
src = bpy.data.collections["Outlines (source curves)"]
src.hide_viewport = False
outlines = sorted(src.objects, key=lambda o: o.name)

for o in outlines:
    o.data.resolution_u = CURVE_RES
    o.data.extrude = 0.0
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()


# ------------------------------------------------------------- textures ----
def srgb_to_lin(c):
    c = np.asarray(c, dtype=np.float32) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


rng = np.random.default_rng(7)
yy, xx = np.mgrid[0:TEX, 0:TEX].astype(np.float32) / TEX
pit = np.zeros((TEX, TEX), dtype=np.float32)
# A handful of nicks (and some pin-pricks) where the skin has torn.
n_big, n_small = 13, 26
radii = np.concatenate([rng.uniform(0.008, 0.02, n_big), rng.uniform(0.003, 0.006, n_small)]) / TILE
for (cx, cy), r in zip(rng.random((n_big + n_small, 2)), radii):
    dx = np.minimum(abs(xx - cx), 1 - abs(xx - cx))  # wrap so the tile repeats
    dy = np.minimum(abs(yy - cy), 1 - abs(yy - cy))
    d = np.sqrt(dx * dx + dy * dy)
    wobble = 1 + 0.07 * np.sin(np.arctan2(yy - cy, xx - cx) * 5 + cx * 40)
    pit = np.maximum(pit, np.clip((r * wobble - d) / (1.2 / TEX) + 0.5, 0, 1))

# Image.save() writes the float buffer to the PNG as-is, so these are sRGB.
ivory = np.array((236, 224, 202), dtype=np.float32) / 255
orange = np.array((214, 82, 26), dtype=np.float32) / 255
col = ivory[None, None, :] * (1 - pit[..., None]) + orange[None, None, :] * pit[..., None]
rough = 0.4 + 0.55 * pit


TMP = tempfile.mkdtemp(prefix="foam-logo-")


def make_image(name, rgb, colorspace):
    # Written to disk and loaded back: a generated image packed straight from
    # memory exports as solid black.
    img = bpy.data.images.new(name, TEX, TEX, alpha=False)
    px = np.ones((TEX, TEX, 4), dtype=np.float32)
    px[..., :3] = rgb if rgb.ndim == 3 else rgb[..., None]
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(px.ravel())
    img.update()
    path = os.path.join(TMP, name + ".png")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    loaded = bpy.data.images.load(path)
    loaded.name = name
    loaded.colorspace_settings.name = colorspace
    return loaded


img_col = make_image("foam_skin_color", col, "sRGB")
img_rough = make_image("foam_skin_rough", rough, "Non-Color")


def pbr(name, color=None, roughness=0.45, color_img=None, rough_img=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Metallic"].default_value = 0.0
    b.inputs["Roughness"].default_value = roughness
    if color is not None:
        b.inputs["Base Color"].default_value = (*color, 1.0)
    if color_img:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = color_img
        m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    if rough_img:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = rough_img
        m.node_tree.links.new(t.outputs["Color"], b.inputs["Roughness"])
    return m


skin = pbr("FoamSkin", color_img=img_col, rough_img=img_rough)
core = pbr("FoamCore", color=tuple(srgb_to_lin((228, 92, 30))), roughness=0.5)

# --------------------------------------------------------------- meshes ----
# Same construction as the Blender model (foam_geometry.py), just lighter.
web_root = bpy.data.objects.new("JasonMakes", None)
scene.collection.objects.link(web_root)
web_root.rotation_euler = (math.pi / 2, 0, 0)  # stand upright: glTF +Y up, +Z front

web, tris = [], 0
for o in outlines:
    name = o.name.replace(".outline", "")
    me = letter_mesh(name, o, dg, rim_steps=RIM_STEPS, split_skin=True)
    uv = me.uv_layers.new(name="UVMap")
    for lp in me.loops:
        co = me.vertices[lp.vertex_index].co
        uv.data[lp.index].uv = ((o.location.x + co.x) / TILE, (o.location.y + co.y) / TILE)
    me.materials.append(skin)
    me.materials.append(core)
    m = bpy.data.objects.new(name, me)
    scene.collection.objects.link(m)
    m.location = o.location
    m.parent = web_root
    web.append(m)
    tris += sum(len(p.vertices) - 2 for p in me.polygons)

bpy.ops.object.select_all(action="DESELECT")
for m in web + [web_root]:
    m.select_set(True)
bpy.context.view_layer.objects.active = web_root
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_cameras=False,
    export_lights=False,
    export_animations=False,
)
print(f"WEB EXPORT {OUT} tris={tris} size={os.path.getsize(OUT) / 1024:.0f}KB")
