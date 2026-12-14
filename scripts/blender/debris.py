# Builds the loose debris in Blender and exports each piece as a .glb into
# public/models/debris/: broken concrete lumps, a slab piece with its
# reinforcing bars, a mortared clump of bricks, a corrugated roof sheet and a
# glass shard. The game scales every piece to its own size, so each one fills
# the unit box [-0.5, 0.5]³ exactly (the box the game's falling-piece physics
# and rubble heaps size it by), and its colours are light: the game tints them
# with the colour of the building it came from.
#
# usage (from the repo root):
#   blender --background --python scripts/blender/debris.py -- [--preview out.png] [--only rock_a,sheet] [--no-export]
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Vector, Matrix  # noqa: E402
from kit import ROOT, PALETTE, material, export as export_glb, preview  # noqa: E402

OUT = os.path.join(ROOT, 'public', 'models', 'debris')

# light shades: multiplied by the piece's tint in the game
PALETTE.update({
    'concrete': (0.92, 0.92, 0.9),  # a cast face
    'broken': (0.7, 0.69, 0.66),  # a fresh fracture
    'rebar': (0.32, 0.17, 0.09),
    'brick': (0.78, 0.4, 0.27),
    'mortar': (0.9, 0.88, 0.82),
    'sheet': (0.95, 0.95, 0.95),
    'shard': (1.0, 1.0, 1.0),
})
MATS = ['concrete', 'broken', 'rebar', 'brick', 'mortar', 'sheet', 'shard']


class Piece:
    """One bmesh whose faces carry their own material (index into MATS)."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()

    def merge(self, bm, mat=None):
        if mat is not None:
            for f in bm.faces:
                f.material_index = MATS.index(mat)
        tmp = bpy.data.meshes.new('tmp')
        bm.to_mesh(tmp)
        self.bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        bm.free()

    def fit(self):
        """Scale and centre it to fill the unit box."""
        vs = self.bm.verts
        lo = Vector((min(v.co[i] for v in vs) for i in range(3)))
        hi = Vector((max(v.co[i] for v in vs) for i in range(3)))
        for v in vs:
            v.co = Vector(((v.co[i] - lo[i]) / (hi[i] - lo[i]) - 0.5 for i in range(3)))

    def build(self, offset=(0, 0, 0), look=(1, 1, 1)):
        old = bpy.data.objects.get(self.name)
        if old:
            bpy.data.objects.remove(old, do_unlink=True)
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for m in MATS:
            mesh.materials.append(material(m))
        for p in mesh.polygons:
            p.use_smooth = False
        obj = bpy.data.objects.new(self.name, mesh)
        obj.location = offset
        obj.scale = look  # only for the preview: the export resets it
        bpy.context.scene.collection.objects.link(obj)
        return obj


def broken_block(rng, size, cuts, craggy=0.09):
    """A cast block (material 'concrete') with `cuts` fractures sliced off it ('broken'), each roughened."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    for f in bm.faces:
        f.material_index = MATS.index('concrete')
    for _ in range(cuts):
        a = rng.uniform(0, math.tau)
        e = rng.choice((-1, 1)) * rng.uniform(0.35, 1.1)  # never straight down the side: a lump, not a prism
        n = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))).normalized()
        reach = sum(abs(n[i]) * size[i] / 2 for i in range(3))
        co = n * reach * rng.uniform(0.3, 0.65)
        res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=n, clear_outer=True)
        edges = [g for g in res['geom_cut'] if isinstance(g, bmesh.types.BMEdge)]
        new = bmesh.ops.holes_fill(bm, edges=edges, sides=0)['faces']
        for f in new:
            f.material_index = MATS.index('broken')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # roughen the fractures: poke each and push its centre in or out, then again, finer
    for k in (1.0, 0.45):
        broken = [f for f in bm.faces if f.material_index == MATS.index('broken') and f.calc_area() > 0.004]
        poked = bmesh.ops.poke(bm, faces=broken)
        for v in poked['verts']:
            nrm = sum((f.normal for f in v.link_faces), Vector()).normalized()
            v.co += nrm * rng.uniform(-craggy, craggy * 1.4) * k
    # and knock the cast edges about a little
    for v in bm.verts:
        v.co += Vector((rng.uniform(-1, 1) for _ in range(3))) * craggy * 0.25
    return bm


def bar(pts, r=0.012):
    """A reinforcing bar along the polyline pts: one thin square tube per leg."""
    bm = bmesh.new()
    for a, b in zip(pts, pts[1:]):
        a, b = Vector(a), Vector(b)
        d = b - a
        leg = bmesh.new()
        bmesh.ops.create_cone(leg, cap_ends=True, segments=4, radius1=r, radius2=r, depth=d.length)
        rot = d.to_track_quat('Z', 'Y').to_matrix()
        bmesh.ops.rotate(leg, verts=leg.verts, cent=(0, 0, 0), matrix=rot)
        bmesh.ops.translate(leg, vec=(a + b) / 2, verts=leg.verts)
        tmp = bpy.data.meshes.new('tmp')
        leg.to_mesh(tmp)
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        leg.free()
    return bm


# ====================================================================== pieces
def rock(name, seed, size, cuts):
    def make():
        P = Piece(name)
        P.merge(broken_block(random.Random(seed), size, cuts))
        P.fit()
        return P
    return make


def slab():
    """A broken piece of floor slab: two cast faces, a jagged break, bars bent out of it."""
    rng = random.Random(7)
    P = Piece('db_slab')
    bm = broken_block(rng, (1.0, 0.8, 0.22), 0, craggy=0.0)
    # the break: slice the +x end off at a slant a few times, roughly
    for n, d in (((1, 0.25, 0.1), 0.3), ((1, -0.3, -0.05), 0.33), ((0.6, 1, 0), 0.4)):
        n = Vector(n).normalized()
        res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * d, plane_no=n, clear_outer=True)
        edges = [g for g in res['geom_cut'] if isinstance(g, bmesh.types.BMEdge)]
        for f in bmesh.ops.holes_fill(bm, edges=edges, sides=0)['faces']:
            f.material_index = MATS.index('broken')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    poked = bmesh.ops.poke(bm, faces=[f for f in bm.faces if f.material_index == MATS.index('broken')])
    for v in poked['verts']:
        v.co.x += rng.uniform(-0.03, 0.05)
    P.merge(bm)
    # the mesh of bars, cut at the break and bent out of it
    for q, y in enumerate((-0.28, -0.1, 0.08, 0.24)):
        x0 = 0.18 + y * -0.25
        tip = rng.uniform(0.18, 0.4)
        up = rng.uniform(-0.12, 0.22)
        P.merge(bar([(x0 - 0.15, y, 0.0), (x0 + 0.05, y, 0.0), (x0 + tip, y + rng.uniform(-0.06, 0.06), up)]), 'rebar')
    P.merge(bar([(0.1, -0.35, 0.03), (0.32, -0.38, 0.1), (0.42, -0.3, 0.2)]), 'rebar')
    P.fit()
    return P


def bricks():
    """Bricks still mortared together: two courses in stretcher bond, broken off unevenly."""
    rng = random.Random(3)
    P = Piece('db_bricks')
    L, W, H, j = 0.215, 0.1025, 0.065, 0.01
    courses = [[-0.5, 0.5, 1.5], [0.0, 1.0]]
    for c, row in enumerate(courses):
        z = c * (H + j)
        for k in row:
            bm = bmesh.new()
            bmesh.ops.create_cube(bm, size=1.0)
            s = rng.uniform(0.985, 1.0)
            bmesh.ops.scale(bm, vec=(L * s, W * s, H), verts=bm.verts)
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.006, segments=1, affect='EDGES', profile=0.5)
            bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(rng.uniform(-0.03, 0.03), 3, 'Z'))
            bmesh.ops.translate(bm, vec=(k * (L + j), rng.uniform(-0.006, 0.006), z), verts=bm.verts)
            P.merge(bm, 'brick')
        # the bed of mortar under the upper course
        if c == 0:
            bm = bmesh.new()
            bmesh.ops.create_cube(bm, size=1.0)
            bmesh.ops.scale(bm, vec=(2 * (L + j), W * 0.9, j + 0.004), verts=bm.verts)
            bmesh.ops.translate(bm, vec=(0.5 * (L + j), 0, (H + j) / 2), verts=bm.verts)
            P.merge(bm, 'mortar')
    # a half brick and a lump of mortar where it broke off
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(L * 0.45, W, H), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(-1.0 * (L + j) - L * 0.27, 0, 0), verts=bm.verts)
    P.merge(bm, 'brick')
    P.fit()
    return P


def sheet():
    """A corrugated roof sheet, the ridges along x, one corner torn off and the sheet bent."""
    P = Piece('db_sheet')
    bm = bmesh.new()
    n_ridge, seg = 7, 4
    t = 0.18  # thickness, in the unit box (the game makes the sheet a few mm thick)
    ys = [-0.5 + i / (n_ridge * seg) for i in range(n_ridge * seg + 1)]
    prof = [(y, 0.32 * math.cos(y * n_ridge * math.tau)) for y in ys]
    nx = 4
    grid_top, grid_bot = [], []
    for ix in range(nx + 1):
        x = -0.5 + ix / nx
        bend = 0.18 * (x + 0.5) ** 2  # the free end lifted where the wind caught it
        grid_top.append([bm.verts.new((x, y, z + bend + t / 2)) for y, z in prof])
        grid_bot.append([bm.verts.new((x, y, z + bend - t / 2)) for y, z in prof])
    for ix in range(nx):
        for k in range(len(prof) - 1):
            bm.faces.new((grid_top[ix][k], grid_top[ix + 1][k], grid_top[ix + 1][k + 1], grid_top[ix][k + 1]))
            bm.faces.new((grid_bot[ix][k + 1], grid_bot[ix + 1][k + 1], grid_bot[ix + 1][k], grid_bot[ix][k]))
    # close the edges
    for ix in range(nx):
        for k in (0, len(prof) - 1):
            bm.faces.new((grid_top[ix][k], grid_bot[ix][k], grid_bot[ix + 1][k], grid_top[ix + 1][k]))
    for ix in (0, nx):
        for k in range(len(prof) - 1):
            bm.faces.new((grid_top[ix][k], grid_top[ix][k + 1], grid_bot[ix][k + 1], grid_bot[ix][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # the torn corner
    n = Vector((1, 0.8, 0)).normalized()
    res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * 0.48, plane_no=n, clear_outer=True)
    edges = [g for g in res['geom_cut'] if isinstance(g, bmesh.types.BMEdge)]
    bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    P.merge(bm, 'sheet')
    P.fit()
    return P


def shard():
    """A shard of window glass: a thin, sharp-cornered plate."""
    P = Piece('db_shard')
    bm = bmesh.new()
    pts = [(-0.5, -0.32), (-0.05, -0.5), (0.5, -0.22), (0.18, 0.12), (0.3, 0.5), (-0.28, 0.2)]
    top = [bm.verts.new((x, y, 0.5)) for x, y in pts]
    bot = [bm.verts.new((x, y, -0.5)) for x, y in pts]
    bm.faces.new(top)
    bm.faces.new(list(reversed(bot)))
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new((top[j], top[i], bot[i], bot[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    P.merge(bm, 'shard')
    P.fit()
    return P


PIECES = {
    'rock_a': rock('db_rock_a', 11, (1.0, 0.9, 0.8), 6),
    'rock_b': rock('db_rock_b', 23, (1.0, 0.7, 0.9), 7),
    'rock_c': rock('db_rock_c', 41, (0.9, 1.0, 0.7), 5),
    'slab': slab,
    'bricks': bricks,
    'sheet': sheet,
    'shard': shard,
}
# how the game sizes each piece (for the preview): a lump is about as deep as it is wide, a sheet and a shard thin
LOOK = {'sheet': (1.8, 0.8, 0.06), 'shard': (0.6, 0.5, 0.012), 'slab': (1.2, 1.0, 0.3), 'bricks': (0.7, 0.12, 0.15)}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    prev = argv[argv.index('--preview') + 1] if '--preview' in argv else None
    only = argv[argv.index('--only') + 1].split(',') if '--only' in argv else list(PIECES)
    do_export = '--no-export' not in argv and bpy.app.background
    if bpy.app.background:
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    objs = []
    y = 0.0
    for name in only:
        look = LOOK.get(name, (1.0, 0.9, 0.7))
        obj = PIECES[name]().build(offset=(0, y, 0), look=(1, 1, 1))
        if do_export:
            export_glb(obj, name, OUT)
        # shown four times life size, so the pieces read in the studio shot
        obj.scale = [4 * v for v in look]
        obj.location.z = 2 * look[2]
        y += 5
        objs.append(obj)
    if prev:
        preview(objs, prev)


main()
