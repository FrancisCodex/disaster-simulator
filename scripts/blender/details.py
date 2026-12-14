# Builds the building details in Blender and exports each as a .glb into
# public/models/details/: a balcony, a rooftop air-conditioning unit, a timber
# water tank on its stand, a chimney with pots, a rooftop plant room, a
# classical column and an aerial mast.
#
# The buildings draw details in one colour each (the archetype's tint), so the
# colours here are shades: white keeps the tint, darker greys darken it (a
# railing, a grille, a door). Each detail fills the unit box the game sizes
# parts by: x and Blender y across [-0.5, 0.5], from z = 0 up to 1. The front
# of a balcony (Blender −y) is the game's +z, out from the facade.
#
# usage (from the repo root):
#   blender --background --python scripts/blender/details.py -- [--preview out.png] [--only balcony,hvac] [--no-export]
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from kit import ROOT, PALETTE, Model, export as export_glb, preview  # noqa: E402

OUT = os.path.join(ROOT, 'public', 'models', 'details')

PALETTE.update({
    's_full': (1.0, 1.0, 1.0),
    's_light': (0.85, 0.85, 0.85),
    's_mid': (0.62, 0.62, 0.62),
    's_dark': (0.36, 0.36, 0.36),
    's_black': (0.16, 0.16, 0.17),
    's_glass': (0.55, 0.66, 0.72),
    's_pot': (0.95, 0.62, 0.48),
})


def vcyl(M, r, h, x, y, z, mat, seg=12, r2=None):
    return M.cyl(r, h, (x, y, z + h / 2), mat, axis='Z', seg=seg, r2=r2)


def balcony():
    """A balcony 2.8 m wide, 1.4 m deep: a slab, glass panels in a frame, a handrail. Its front is −y."""
    M = Model('dt_balcony')
    w, d, h = 2.8, 1.4, 1.05
    M.box((w, d, 0.18), (0, 0, 0.09), 's_light')
    M.box((w, 0.04, 0.05), (0, -d / 2 + 0.03, 0.2), 's_dark')  # drip edge
    # handrail round the open sides
    M.box((w, 0.07, 0.06), (0, -d / 2 + 0.04, h - 0.03), 's_dark')
    for s in (-1, 1):
        M.box((0.07, d, 0.06), (s * (w / 2 - 0.04), 0, h - 0.03), 's_dark')
    # posts
    for x in (-w / 2 + 0.04, -w / 6, w / 6, w / 2 - 0.04):
        M.box((0.05, 0.05, h - 0.18), (x, -d / 2 + 0.04, 0.18 + (h - 0.18) / 2), 's_dark')
    for s in (-1, 1):
        M.box((0.05, 0.05, h - 0.18), (s * (w / 2 - 0.04), d / 2 - 0.06, 0.18 + (h - 0.18) / 2), 's_dark')
    # glass
    M.box((w - 0.1, 0.02, 0.72), (0, -d / 2 + 0.05, 0.6), 's_glass')
    for s in (-1, 1):
        M.box((0.02, d - 0.12, 0.72), (s * (w / 2 - 0.05), 0, 0.6), 's_glass')
    return M


def hvac():
    """A packaged air-conditioning unit, 1.4 × 1.9 × 1.1 m: louvred casing, two fans on top."""
    M = Model('dt_hvac')
    w, d, h = 1.4, 1.9, 1.1
    M.box((w, d, 0.1), (0, 0, 0.05), 's_dark')  # base rail
    M.box((w - 0.04, d - 0.04, h - 0.14), (0, 0, 0.1 + (h - 0.14) / 2), 's_full', bevel=0.02)
    for q in range(5):  # louvres down the long sides
        z = 0.25 + q * 0.13
        for s in (-1, 1):
            M.box((0.03, d * 0.7, 0.04), (s * (w / 2 - 0.01), 0.1, z), 's_mid')
    M.box((w * 0.5, 0.03, 0.4), (0, -d / 2 + 0.005, 0.45), 's_mid')  # service panel
    M.box((w, d, 0.04), (0, 0, h - 0.02), 's_light')
    for y in (-0.45, 0.45):
        vcyl(M, 0.5, 0.06, 0, y, h - 0.04, 's_black', seg=16)
        vcyl(M, 0.53, 0.05, 0, y, h - 0.04, 's_mid', seg=16)
        M.box((0.95, 0.03, 0.02), (0, y, h + 0.02), 's_dark')
        M.box((0.03, 0.95, 0.02), (0, y, h + 0.02), 's_dark')
    return M


def watertank():
    """A timber water tank on a steel stand: legs and braces, a staved tub with hoops, a conical roof."""
    M = Model('dt_watertank')
    for sx in (-1, 1):
        for sy in (-1, 1):
            M.box((0.18, 0.18, 1.4), (sx * 1.15, sy * 1.15, 0.7), 's_black')
        # cross braces
        M.box((2.6, 0.06, 0.06), (0, sx * 1.15, 0.7), 's_black', rot=Matrix.Rotation(sx * 0.48, 3, 'Y'))
        M.box((0.06, 2.6, 0.06), (sx * 1.15, 0, 0.7), 's_black', rot=Matrix.Rotation(sx * 0.48, 3, 'X'))
    M.box((2.9, 2.9, 0.15), (0, 0, 1.4), 's_dark')  # platform
    vcyl(M, 1.4, 2.8, 0, 0, 1.47, 's_full', seg=20, r2=1.32)
    for z in (1.8, 2.6, 3.5):
        vcyl(M, 1.43 - (z - 1.47) * 0.03, 0.07, 0, 0, z, 's_dark', seg=20)
    vcyl(M, 1.5, 0.9, 0, 0, 4.27, 's_mid', seg=20, r2=0.08)
    vcyl(M, 0.05, 0.35, 0, 0, 5.1, 's_black', seg=6)
    # the ladder
    for s in (-1, 1):
        M.box((0.04, 0.04, 2.8), (1.42, s * 0.2, 2.9), 's_black')
    for q in range(8):
        M.box((0.03, 0.4, 0.03), (1.42, 0, 1.7 + q * 0.34), 's_black')
    return M


def chimney():
    """A chimney stack 0.9 m square: a corbelled band near the top, a cap and two pots."""
    M = Model('dt_chimney')
    h = 3.0
    M.box((0.82, 0.82, h - 0.35), (0, 0, (h - 0.35) / 2), 's_full')
    M.box((0.9, 0.9, 0.12), (0, 0, h - 0.5), 's_light')  # corbel band
    M.box((0.86, 0.86, 0.22), (0, 0, h - 0.24), 's_full')
    M.box((0.9, 0.9, 0.06), (0, 0, h - 0.1), 's_mid')  # flaunching
    for x in (-0.2, 0.2):
        vcyl(M, 0.11, 0.3, x, 0, h - 0.1, 's_pot', seg=10, r2=0.09)
        vcyl(M, 0.07, 0.31, x, 0, h - 0.1, 's_black', seg=8)
    return M


def plant():
    """A rooftop plant room or lift overrun, 4 × 3.5 × 3 m: louvre bands, a door, a capped parapet."""
    M = Model('dt_plant')
    w, d, h = 4.0, 3.5, 3.0
    M.box((w - 0.1, d - 0.1, h - 0.2), (0, 0, (h - 0.2) / 2), 's_full')
    M.box((w, d, 0.2), (0, 0, h - 0.1), 's_light')  # coping
    for q in range(4):  # louvres high on the long sides
        for s in (-1, 1):
            M.box((w * 0.6, 0.06, 0.08), (0, s * (d / 2 - 0.05), 1.9 + q * 0.17), 's_mid')
    M.box((0.9, 0.06, 2.1), (w * 0.25, -d / 2 + 0.03, 1.05), 's_dark')  # door
    M.box((0.06, d * 0.5, 0.6), (w / 2 - 0.03, 0, 2.0), 's_mid')  # vent on the end
    return M


def column():
    """A classical column: a square plinth, a moulded base, a fluted shaft and a capital."""
    M = Model('dt_column')
    H = 8.0
    M.box((1.1, 1.1, 0.3), (0, 0, 0.15), 's_light')
    vcyl(M, 0.5, 0.18, 0, 0, 0.3, 's_full', seg=20)
    vcyl(M, 0.44, 0.12, 0, 0, 0.48, 's_full', seg=20)
    # the fluted shaft: twenty flutes, tapering a little
    shaft = M.cyl(0.4, H - 1.3, (0, 0, 0.6 + (H - 1.3) / 2), 's_full', axis='Z', seg=40, r2=0.35)
    for v in shaft.verts:
        a = math.atan2(v.co.y, v.co.x)
        k = round(a / (math.tau / 40)) % 2
        if k:
            r = math.hypot(v.co.x, v.co.y)
            if r > 0.01:
                v.co.x *= 0.9
                v.co.y *= 0.9
    vcyl(M, 0.36, 0.1, 0, 0, H - 0.7, 's_light', seg=20)  # necking
    vcyl(M, 0.38, 0.28, 0, 0, H - 0.6, 's_full', seg=20, r2=0.55)  # echinus
    M.box((1.15, 1.15, 0.32), (0, 0, H - 0.16), 's_light')  # abacus
    return M


def antenna():
    """An aerial mast: a three-legged lattice with a dish and two panel antennas."""
    M = Model('dt_antenna')
    H, r = 10.0, 0.18
    legs = [(r * math.cos(a), r * math.sin(a)) for a in (0, math.tau / 3, 2 * math.tau / 3)]
    for x, y in legs:
        M.box((0.04, 0.04, H), (x, y, H / 2), 's_mid')
    n = 8
    for q in range(n):
        z0, z1 = q * H / n, (q + 1) * H / n
        for i in range(3):
            (xa, ya), (xb, yb) = legs[i], legs[(i + 1) % 3]
            a = Vector((xa, ya, z0 if i % 2 == q % 2 else z1))
            b = Vector((xb, yb, z1 if i % 2 == q % 2 else z0))
            dlt = b - a
            rot = dlt.to_track_quat('Z', 'Y').to_matrix()
            M.box((0.025, 0.025, dlt.length), tuple((a + b) / 2), 's_mid', rot=rot)
    # a dish and two panels near the top
    M.cyl(0.42, 0.12, (0.3, 0, H * 0.72), 's_full', axis='X', seg=14, r2=0.3)
    for a in (math.tau / 3, 2 * math.tau / 3):
        M.box((0.08, 0.22, 1.0), (0.3 * math.cos(a), 0.3 * math.sin(a), H * 0.88), 's_light')
    vcyl(M, 0.06, 0.6, 0, 0, H, 's_dark', seg=6)  # lightning rod / beacon
    return M


DETAILS = {
    'balcony': balcony,
    'hvac': hvac,
    'watertank': watertank,
    'chimney': chimney,
    'plant': plant,
    'column': column,
    'antenna': antenna,
}


def fit(obj):
    """Scale and move the mesh so it fills x, y in [-0.5, 0.5] and z in [0, 1]; returns its real size."""
    vs = obj.data.vertices
    lo = Vector((min(v.co[i] for v in vs) for i in range(3)))
    hi = Vector((max(v.co[i] for v in vs) for i in range(3)))
    size = hi - lo
    for v in vs:
        v.co = Vector(((v.co.x - lo.x) / size.x - 0.5, (v.co.y - lo.y) / size.y - 0.5, (v.co.z - lo.z) / size.z))
    return size


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    prev = argv[argv.index('--preview') + 1] if '--preview' in argv else None
    only = argv[argv.index('--only') + 1].split(',') if '--only' in argv else list(DETAILS)
    do_export = '--no-export' not in argv and bpy.app.background
    if bpy.app.background:
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    objs = []
    y = 0.0
    for name in only:
        obj = DETAILS[name]().build(offset=(0, y, 0))
        size = fit(obj)
        if do_export:
            export_glb(obj, name, OUT)
        obj.scale = size  # back to its real size for the preview
        y += max(size.y, 2.5) + 1.5
        objs.append(obj)
    if prev:
        preview(objs, prev)


main()
