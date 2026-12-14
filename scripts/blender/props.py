# Builds the street furniture in Blender and exports each piece as a .glb into
# public/models/props/: street lamps, traffic signals, cones and road-closed
# barriers along the streets, and the benches, lamps, fountain, gazebo,
# playground, goals and hoops of the parks and school grounds.
# Each matches the size and pivot the game already uses (cityLife.js, props.js),
# so it drops in without changing the game's logic: the pivot is where the piece
# stands on the ground. Blender x and z become the game's x and y; Blender +y is
# the game's −z.
#
# usage (from the repo root):
#   blender --background --python scripts/blender/props.py -- [--preview out.png] [--only bench,cone] [--no-export]
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Matrix  # noqa: E402
from kit import ROOT, PALETTE, Model, export as export_glb, preview  # noqa: E402

OUT = os.path.join(ROOT, 'public', 'models', 'props')

PALETTE.update({
    'pole': (0.16, 0.17, 0.19),
    'galv': (0.42, 0.44, 0.46),
    'lamp': (0.9, 0.86, 0.72),  # a street lamp's lens: the game lights it (kept as its own part)
    'wood': (0.36, 0.22, 0.12),
    'stone': (0.62, 0.59, 0.53),
    'water': (0.2, 0.42, 0.56),
    'roof_green': (0.22, 0.36, 0.33),
    'cream': (0.86, 0.8, 0.62),
    'cone': (0.92, 0.3, 0.06),
    'band': (0.95, 0.95, 0.92),
    'barrier_red': (0.68, 0.06, 0.04),
    'play_red': (0.7, 0.14, 0.1),
    'play_blue': (0.08, 0.3, 0.55),
    'play_yellow': (0.85, 0.58, 0.08),
    'play_green': (0.18, 0.48, 0.22),
    'net': (0.85, 0.85, 0.82),
    'board': (0.95, 0.95, 0.93),
    'rim': (0.85, 0.3, 0.05),
})


def vcyl(M, r, h, x, y, z, mat, seg=10, r2=None):
    """An upright cylinder (or cone, with r2) standing on z."""
    return M.cyl(r, h, (x, y, z + h / 2), mat, axis='Z', seg=seg, r2=r2)


# ====================================================================== streets
def street_lamp():
    """A 7.5 m street light: tapered steel pole on a base, an arm out over the road (+x), a flat LED head."""
    M = Model('pr_streetlamp')
    vcyl(M, 0.2, 0.5, 0, 0, 0, 'pole', seg=8, r2=0.17)
    vcyl(M, 0.13, 7.3, 0, 0, 0.3, 'pole', seg=8, r2=0.085)
    M.box((0.24, 0.24, 0.05), (0, 0, 0.9), 'galv')  # access door collar
    # the arm: up a little, then out
    M.box((1.65, 0.08, 0.08), (0.85, 0, 7.42), 'pole', rot=Matrix.Rotation(-0.06, 3, 'Y'))
    M.box((0.5, 0.06, 0.06), (0.3, 0, 7.18), 'pole', rot=Matrix.Rotation(-0.7, 3, 'Y'))  # brace
    M.box((0.8, 0.4, 0.1), (1.75, 0, 7.4), 'pole', bevel=0.02)  # head housing
    M.box((0.7, 0.32, 0.05), (1.75, 0, 7.33), 'lamp')  # the lens (lit by the game)
    return M


def traffic_signal():
    """A 4.2 m signal post. The head faces +x (oncoming traffic); the game draws the three lamps on its face."""
    M = Model('pr_signal')
    vcyl(M, 0.14, 0.25, 0, 0, 0, 'pole', seg=8)
    vcyl(M, 0.09, 4.4, 0, 0, 0.2, 'pole', seg=8, r2=0.07)
    M.box((0.3, 0.36, 1.04), (-0.02, 0, 3.86), 'pole', bevel=0.02)  # housing, its face at x = 0.13
    M.box((0.03, 0.52, 1.2), (-0.18, 0, 3.86), 'black')  # backplate
    for z in (4.17, 3.86, 3.55):
        M.box((0.2, 0.3, 0.03), (0.23, 0, z + 0.14), 'pole')  # visor
        for s in (-1, 1):
            M.box((0.2, 0.03, 0.18), (0.23, s * 0.14, z + 0.05), 'pole')
    M.box((0.1, 0.12, 0.16), (0.08, -0.09, 1.1), 'amber', bevel=0.01)  # pedestrian push button
    return M


def cone():
    """A 0.72 m traffic cone with a reflective collar."""
    M = Model('pr_cone')
    M.box((0.42, 0.42, 0.04), (0, 0, 0.02), 'cone', bevel=0.01)
    vcyl(M, 0.17, 0.3, 0, 0, 0.04, 'cone', seg=12, r2=0.11)
    vcyl(M, 0.11, 0.14, 0, 0, 0.34, 'band', seg=12, r2=0.085)
    vcyl(M, 0.085, 0.24, 0, 0, 0.48, 'cone', seg=12, r2=0.02)
    return M


def barrier():
    """A road-closed sawhorse, 2.4 m along x: two red-and-white boards on A-frame legs, a warning lamp."""
    M = Model('pr_barrier')
    for z in (0.95, 0.6):
        for q in range(4):
            M.box((0.6, 0.06, 0.2), (-0.9 + q * 0.6, 0, z), 'band' if q % 2 else 'barrier_red')
        M.box((2.42, 0.07, 0.03), (0, 0, z + 0.11), 'galv')
        M.box((2.42, 0.07, 0.03), (0, 0, z - 0.11), 'galv')
    for x in (-1.05, 1.05):
        for s in (-1, 1):
            M.box((0.06, 0.06, 1.1), (x, s * 0.16, 0.52), 'galv', rot=Matrix.Rotation(s * 0.28, 3, 'X'))
        M.box((0.08, 0.55, 0.05), (x, 0, 0.03), 'grey')
    vcyl(M, 0.07, 0.14, -1.05, 0, 1.07, 'amber', seg=10)
    return M


# ====================================================================== parks
def bench():
    """A park bench, 1.8 m along x, the seat facing −y in Blender (the game's +z): slats on cast-iron ends."""
    M = Model('pr_bench')
    for q in range(4):
        M.box((1.8, 0.1, 0.035), (0, -0.2 + q * 0.12, 0.44), 'wood', bevel=0.008)
    for q in range(3):
        M.box((1.8, 0.035, 0.1), (0, 0.24, 0.58 + q * 0.13), 'wood', bevel=0.008)
    for x in (-0.75, 0.75):
        M.box((0.06, 0.5, 0.06), (x, -0.02, 0.41), 'pole')
        M.box((0.06, 0.06, 0.42), (x, -0.2, 0.21), 'pole')
        M.box((0.06, 0.06, 0.86), (x, 0.24, 0.43), 'pole', rot=Matrix.Rotation(-0.12, 3, 'X'))
        M.box((0.06, 0.42, 0.05), (x, 0.0, 0.66), 'pole')  # armrest
    return M


def park_lamp():
    """A 4.2 m park lantern: a fluted post and a four-sided lantern under a little roof."""
    M = Model('pr_parklamp')
    vcyl(M, 0.18, 0.35, 0, 0, 0, 'pole', seg=8, r2=0.12)
    vcyl(M, 0.07, 3.85, 0, 0, 0.3, 'pole', seg=8, r2=0.06)
    vcyl(M, 0.12, 0.1, 0, 0, 4.12, 'pole', seg=8)
    M.box((0.36, 0.36, 0.38), (0, 0, 4.42), 'lamp')
    for sx in (-1, 1):
        for sy in (-1, 1):
            M.box((0.03, 0.03, 0.4), (sx * 0.18, sy * 0.18, 4.42), 'pole')
    vcyl(M, 0.32, 0.22, 0, 0, 4.6, 'pole', seg=4, r2=0.04)
    return M


def fountain():
    """A fountain 8 m across (the game scales it): a stone basin, water, a column and an upper bowl."""
    M = Model('pr_fountain')
    vcyl(M, 4.0, 0.6, 0, 0, 0, 'stone', seg=24)
    vcyl(M, 3.65, 0.04, 0, 0, 0.6, 'water', seg=24)  # the pool, inside the stone rim
    vcyl(M, 0.45, 2.2, 0, 0, 0.3, 'stone', seg=10)
    vcyl(M, 1.6, 0.3, 0, 0, 2.2, 'stone', seg=16, r2=1.0)
    vcyl(M, 1.4, 0.05, 0, 0, 2.47, 'water', seg=16)
    vcyl(M, 0.22, 0.9, 0, 0, 2.45, 'stone', seg=8, r2=0.12)
    vcyl(M, 0.12, 0.7, 0, 0, 3.3, 'water', seg=8, r2=0.03)  # the jet
    return M


def gazebo():
    """A hexagonal bandstand, 2.6 m radius: a raised floor, posts, rails and a two-tier roof."""
    M = Model('pr_gazebo')
    r = 2.6
    vcyl(M, r + 0.35, 0.3, 0, 0, 0, 'stone', seg=6)
    post = [(math.cos(q / 6 * math.pi * 2) * r, math.sin(q / 6 * math.pi * 2) * r) for q in range(6)]
    for q, (x, y) in enumerate(post):
        vcyl(M, 0.12, 2.6, x, y, 0.3, 'cream', seg=6)
        if q == 0:
            continue  # the entrance: no rail on this side
        (x0, y0), (x1, y1) = post[q - 1], post[q]
        ang = math.atan2(y1 - y0, x1 - x0)
        for z in (0.75, 1.25):
            M.box((math.hypot(x1 - x0, y1 - y0), 0.08, 0.08), ((x0 + x1) / 2, (y0 + y1) / 2, z), 'cream', rot=Matrix.Rotation(ang, 3, 'Z'))
    vcyl(M, r + 0.45, 0.2, 0, 0, 2.85, 'cream', seg=6)
    vcyl(M, r + 0.7, 1.2, 0, 0, 3.0, 'roof_green', seg=6, r2=0.9)
    vcyl(M, 0.95, 0.5, 0, 0, 4.15, 'roof_green', seg=6, r2=0.05)
    vcyl(M, 0.05, 0.5, 0, 0, 4.5, 'pole', seg=6)
    return M


def playground():
    """A swing set and a slide tower, laid out as the game's old one (swings along x, the tower 3 m to −y)."""
    M = Model('pr_playground')
    # swings: A-frames at x = −2 and +1, a top bar, two seats on chains
    for x in (-2.0, 1.0):
        for s in (-1, 1):
            M.box((0.1, 0.1, 2.5), (x, s * 0.45, 1.2), 'play_red', rot=Matrix.Rotation(s * 0.18, 3, 'X'))
    M.box((3.2, 0.1, 0.1), (-0.5, 0, 2.4), 'play_red')
    for x in (-1.25, 0.25):
        for dx in (-0.2, 0.2):
            M.box((0.02, 0.02, 1.85), (x + dx, 0, 1.45), 'galv')
        M.box((0.48, 0.2, 0.04), (x, 0, 0.5), 'black')
    # the tower: a deck on four posts, a pitched roof, a slide and a ladder
    ty = -3.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            M.box((0.12, 0.12, 2.6), (sx * 0.9, ty + sy * 0.9, 1.3), 'play_blue')
    M.box((2.0, 2.0, 0.1), (0, ty, 1.45), 'play_yellow')
    M.prism([(-1.1, 2.6), (1.1, 2.6), (0, 3.4)], 2.2, 'play_yellow', y=ty)
    for s in (-1, 1):
        M.box((2.0, 0.05, 0.5), (0, ty + s * 0.95, 1.8), 'play_blue')
    # slide down to +x, a ladder on −x
    M.box((2.6, 0.6, 0.06), (2.1, ty, 0.78), 'play_green', rot=Matrix.Rotation(0.55, 3, 'Y'))
    for s in (-1, 1):
        M.box((2.6, 0.05, 0.18), (2.1, ty + s * 0.3, 0.86), 'play_green', rot=Matrix.Rotation(0.55, 3, 'Y'))
    for s in (-1, 1):
        M.box((0.06, 0.06, 1.6), (-1.2, ty + s * 0.3, 0.75), 'galv', rot=Matrix.Rotation(-0.3, 3, 'Y'))
    for q in range(5):
        M.box((0.05, 0.6, 0.05), (-1.43 + q * 0.07, ty, 0.25 + q * 0.28), 'galv')
    return M


def goal():
    """A football goal, 7.32 m between the posts (along Blender y), the net behind it (−x)."""
    M = Model('pr_goal')
    hw = 3.66
    for s in (-1, 1):
        M.box((0.12, 0.12, 2.44), (0, s * hw, 1.22), 'board')
        M.box((0.05, 0.05, 2.0), (-1.0, s * hw, 1.0), 'galv', rot=Matrix.Rotation(-0.45, 3, 'Y'))  # stay
        M.box((1.6, 0.04, 0.04), (-0.8, s * hw, 0.02), 'galv')
    M.box((0.12, 2 * hw + 0.12, 0.12), (0, 0, 2.44), 'board')
    M.box((0.04, 2 * hw, 0.04), (-1.6, 0, 0.02), 'galv')
    # the net: a short roof, the back sloping to the ground, the two sides, as thin sheets
    M.box((0.4, 2 * hw, 0.02), (-0.2, 0, 2.43), 'net')
    run, rise = 1.2, 2.42
    M.box((math.hypot(run, rise), 2 * hw, 0.02), (-0.4 - run / 2, 0, rise / 2), 'net', rot=Matrix.Rotation(-math.atan2(rise, run), 3, 'Y'))
    for s in (-1, 1):
        M.prism([(0, 0.02), (-1.6, 0.02), (-0.4, 2.42), (0, 2.42)], 0.02, 'net', y=s * hw)
    return M


def hoop():
    """A basketball post: a padded pole behind, an arm, the backboard facing +x, the rim at 3.05 m."""
    M = Model('pr_hoop')
    vcyl(M, 0.1, 3.5, -1.1, 0, 0, 'pole', seg=8)
    M.box((0.24, 0.24, 1.6), (-1.1, 0, 0.8), 'barrier_red')  # padding
    M.box((1.1, 0.1, 0.1), (-0.55, 0, 3.45), 'pole')
    M.box((0.06, 1.8, 1.05), (0, 0, 3.55), 'board')
    M.box((0.07, 0.6, 0.45), (0.005, 0, 3.4), 'barrier_red')  # the target square (an outline would be finer)
    M.box((0.08, 0.5, 0.35), (0.01, 0, 3.4), 'board')
    M.cyl(0.24, 0.03, (0.3, 0, 3.08), 'rim', axis='Z', seg=14)
    vcyl(M, 0.22, 0.4, 0.3, 0, 2.68, 'net', seg=10, r2=0.15)
    return M


PROPS = {
    'streetlamp': street_lamp,
    'signal': traffic_signal,
    'cone': cone,
    'barrier': barrier,
    'bench': bench,
    'parklamp': park_lamp,
    'fountain': fountain,
    'gazebo': gazebo,
    'playground': playground,
    'goal': goal,
    'hoop': hoop,
}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    prev = argv[argv.index('--preview') + 1] if '--preview' in argv else None
    only = argv[argv.index('--only') + 1].split(',') if '--only' in argv else list(PROPS)
    do_export = '--no-export' not in argv and bpy.app.background
    if bpy.app.background:
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    objs = []
    y = 0.0
    for name in only:
        obj = PROPS[name]().build(offset=(0, y, 0))
        span = {'fountain': 10, 'gazebo': 7.5, 'playground': 8, 'goal': 9, 'barrier': 3.2}.get(name, 3)
        obj.location.y = y + span / 2
        y += span
        objs.append(obj)
        if do_export:
            export_glb(obj, name, OUT)
    if prev:
        preview(objs, prev, rear='--rear' in argv)


main()
