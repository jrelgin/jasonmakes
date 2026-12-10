"""Shared letter geometry for the foam logo (used by build_logo.py and
export_web.py, so the Blender model and the web model are the same shape).

Per letter:
  1. take the flat filled outline and walk its boundary loops,
  2. fillet the sharp corners a little (CORNER),
  3. roll the edge over with a quarter-ellipse (BEVEL), front and back. The
     roll is as wide as BEVEL where the stroke has room and automatically
     tighter where it is thin, so nothing ever overlaps.
Blender's own bevel tools tear on these outlines once the rounding gets large.
"""

import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

# ---- design parameters (scene units; logo is 4.0 wide, cap height ~1.0) ----
LOGO_WIDTH = 4.0
DEPTH = 0.38  # total thickness of the foam
BEVEL = 0.095  # puffy edge rounding, rolled inward so the silhouette is unchanged
CORNER = 0.03  # softens the letters' sharp corners seen from the front
FACE_LAYER = 0.115  # ivory skin wraps over the whole rounded edge


def boundary_loops(o, dg):
    flat = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bm = bmesh.new()
    bm.from_mesh(flat)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    P = [Vector((v.co.x, v.co.y)) for v in bm.verts]
    directed = set()
    for f in bm.faces:
        i = [v.index for v in f.verts]
        if (P[i[1]] - P[i[0]]).cross(P[i[2]] - P[i[0]]) < 0:
            i.reverse()
        for k in range(3):
            directed.add((i[k], i[(k + 1) % 3]))
    bm.free()
    bpy.data.meshes.remove(flat)
    nxt = {a: b for (a, b) in directed if (b, a) not in directed}  # interior on the left
    loops, seen = [], set()
    for start in nxt:
        if start in seen:
            continue
        loop, v = [], start
        while v not in seen:
            seen.add(v)
            loop.append(P[v])
            v = nxt[v]
        loops.append(loop)
    return loops


def fillet(loop, r):
    n, out = len(loop), []
    for i in range(n):
        p, a, b = loop[i], loop[i - 1], loop[(i + 1) % n]
        d0, d1 = (p - a), (b - p)
        l0, l1 = d0.length, d1.length
        d0, d1 = d0 / l0, d1 / l1
        turn = math.atan2(d0.cross(d1), d0.dot(d1))
        if r <= 0 or abs(turn) < math.radians(28):
            out.append(p)
            continue
        t = min(r * math.tan(abs(turn) / 2), 0.45 * l0, 0.45 * l1)
        rr = t / math.tan(abs(turn) / 2)
        side = 1.0 if turn > 0 else -1.0
        c = (p - d0 * t) + Vector((-d0.y, d0.x)) * rr * side
        start = (p - d0 * t) - c
        steps = max(3, int(abs(turn) / math.radians(12)))
        for k in range(steps + 1):
            ang = turn * k / steps
            cs, sn = math.cos(ang), math.sin(ang)
            out.append(c + Vector((start.x * cs - start.y * sn, start.x * sn + start.y * cs)))
    return out


def letter_geometry(
    o, dg, rim_steps=12, split_skin=False, depth=None, bevel=None, corner=None, loops=None
):
    """Returns (verts, faces, vertex_normals, face_materials) for one outline
    curve object `o` (flat, filled). With split_skin, an extra edge loop is
    put where the ivory skin ends and faces get material 0 (skin) / 1 (core).
    """
    DEPTH_ = DEPTH if depth is None else depth
    BEVEL_ = BEVEL if bevel is None else bevel
    CORNER_ = CORNER if corner is None else corner
    H = DEPTH_ / 2
    PHI = [math.radians(90) * j / rim_steps for j in range(rim_steps + 1)]
    # `loops` lets a caller edit the outline first (e.g. add stencil bridges).
    loops = [fillet(lp, CORNER_) for lp in (loops if loops is not None else boundary_loops(o, dg))]
    P = np.array([(p.x, p.y) for lp in loops for p in lp])
    n = len(P)
    nxt_i, off = np.zeros(n, dtype=int), 0
    for lp in loops:
        k = len(lp)
        nxt_i[off : off + k] = off + (np.arange(k) + 1) % k
        off += k
    prv_i = np.zeros(n, dtype=int)
    prv_i[nxt_i] = np.arange(n)
    d = P[nxt_i] - P
    d /= np.linalg.norm(d, axis=1)[:, None]
    e_in = np.stack([-d[:, 1], d[:, 0]], axis=1)  # left of travel = into the letter
    N = e_in + e_in[prv_i]
    N /= np.linalg.norm(N, axis=1)[:, None]

    # How far can each point roll inward before it meets the far side?
    A, B = P, P[nxt_i]
    AB = B - A
    ab2 = (AB * AB).sum(1)

    def clearance(T):
        AT = T[:, None, :] - A[None, :, :]
        u = np.clip((AT * AB[None]).sum(2) / ab2[None], 0, 1)
        C = A[None] + u[..., None] * AB[None]
        return np.sqrt(((T[:, None, :] - C) ** 2).sum(2)).min(1)

    lo_, hi_ = np.zeros(n), np.full(n, BEVEL_)
    for _ in range(14):
        mid = (lo_ + hi_) / 2
        ok = clearance(P + N * mid[:, None]) >= 0.97 * mid
        lo_, hi_ = np.where(ok, mid, lo_), np.where(ok, hi_, mid)
    # Stop short of the stroke's centre line so opposite sides never touch.
    m = np.maximum(np.where(lo_ < BEVEL_ * 0.999, lo_ * 0.82, lo_), 0.004)
    # Ease the roll width along the outline (by distance, so it does not
    # depend on how finely the curve is sampled).
    seg = np.linalg.norm(P[nxt_i] - P, axis=1)
    for _ in range(60):
        m = np.minimum(m, np.minimum(m[nxt_i] + 0.6 * seg, m[prv_i] + 0.6 * seg[prv_i]))

    verts, normals_v, ring = [], [], {}

    def add_ring(key, xy, z, nx, nz):
        ln = np.sqrt((nx * nx).sum(1) + nz * nz)
        ring[key] = len(verts)
        for i in range(n):
            verts.append((xy[i, 0], xy[i, 1], z))
            normals_v.append((nx[i, 0] / ln[i], nx[i, 1] / ln[i], nz[i] / ln[i]))

    for sign in (1, -1):
        for j, phi in enumerate(PHI):
            s_, c_ = math.sin(phi), math.cos(phi)
            add_ring(
                (sign, j),
                P + N * (m * (1 - s_))[:, None],
                sign * (H - BEVEL_ * (1 - c_)),
                -N * (s_ / m)[:, None],
                np.full(n, sign * c_ / BEVEL_),
            )
    if split_skin:
        add_ring("cut", P, H - FACE_LAYER, -N, np.zeros(n))

    faces, mats = [], []
    # Fill the cap inside the *rolled-in* outline, not the original one.
    top, bot = ring[(1, 0)], ring[(-1, 0)]
    C0 = [Vector((verts[top + i][0], verts[top + i][1], 0)) for i in range(n)]
    inner, off = [], 0
    for lp in loops:
        inner.append(C0[off : off + len(lp)])
        off += len(lp)
    want = abs(sum(sum(a.x * b.y - b.x * a.y for a, b in zip(lp, lp[1:] + lp[:1])) for lp in inner)) / 2
    got = 0.0
    for t in tessellate_polygon(inner):
        a_, b_, c_ = (C0[k] for k in t)
        cr = (b_[0] - a_[0]) * (c_[1] - a_[1]) - (b_[1] - a_[1]) * (c_[0] - a_[0])
        got += abs(cr) / 2
        ccw = cr > 0
        t = list(t) if ccw else list(reversed(t))
        faces.append([top + k for k in t])
        mats.append(0)
        faces.append([bot + k for k in reversed(t)])
        mats.append(1 if split_skin else 0)
    print(f"CAP {o.name}: filled {got / want:.4f} of the face")
    assert abs(got / want - 1) < 0.01, f"cap fill failed for {o.name}"
    # Travel has the interior on the left, so (a, a_lower, b_lower, b) faces out.
    order = [(ring[(1, j)], 0) for j in range(rim_steps + 1)]
    if split_skin:
        order.append((ring["cut"], 1))
    order += [(ring[(-1, j)], 1) for j in range(rim_steps, -1, -1)]
    for (up_, _), (lw_, mat) in zip(order, order[1:]):
        # a band belongs to the skin if its lower ring is still skin or the cut
        band_mat = 0 if (not split_skin or lw_ == ring.get("cut") or mat == 0) else 1
        for i in range(n):
            k = int(nxt_i[i])
            faces.append([up_ + i, lw_ + i, lw_ + k, up_ + k])
            mats.append(band_mat)
    return verts, faces, normals_v, mats


def letter_mesh(name, o, dg, **kw):
    verts, faces, normals_v, mats = letter_geometry(o, dg, **kw)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.polygons.foreach_set("material_index", mats)
    me.normals_split_custom_set_from_vertices(normals_v)
    return me
