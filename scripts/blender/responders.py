# Builds the emergency vehicles (fire engine, rescue truck, ambulance, rescue
# boat, road-clearing truck) in Blender and exports each as a .glb into public/models/responders/.
# Low-poly, flat colours from materials (the game bakes them into vertex
# colours), x forward, up up, the ground at 0, centred on the wheelbase.
#
# usage (from the repo root):
#   blender --background --python scripts/blender/responders.py -- [--preview out.png] [--only engine]
# Inside an open Blender (Scripting tab, or MCP for Blender) it builds the
# vehicles in the scene the same way, without exporting unless asked.
import bpy
import bmesh
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector, Matrix  # noqa: E402
from kit import ROOT, Model, export as export_glb, preview  # noqa: E402

OUT = os.path.join(ROOT, 'public', 'models', 'responders')


# ====================================================================== vehicles
def cab(M, front, back, half, roof, body='red', door_lines=True, seam='red_dark'):
    """A forward-control truck cab: flat front, big windscreen, doors, grille and bumper."""
    w = half * 2
    M.prism([(back, 0.55), (front, 0.55), (front + 0.02, 1.45), (front - 0.12, roof - 0.15), (front - 0.3, roof), (back, roof)], w, body, bevel=0.04)
    # windscreen and side windows
    # the windscreen on the upper front slope
    za = 1.62
    xa = front + 0.02 - 0.14 * (za - 1.45) / (roof - 0.15 - 1.45)
    M.pane((xa, za), (front - 0.115, roof - 0.2), w - 0.22)
    M.box((0.06, 0.06, roof - 1.62), (front - 0.04, 0, (roof + 1.62) / 2 - 0.08), body, rot=Matrix.Rotation(-0.1, 3, 'Y'))  # centre pillar
    for s in (-1, 1):
        M.box((0.95, 0.03, 0.62), (front - 0.75, s * (half + 0.005), roof - 0.5), 'glass')
        M.box((0.62, 0.03, 0.6), (back + 0.42, s * (half + 0.005), roof - 0.5), 'glass')
        if door_lines:
            M.box((0.03, 0.025, 1.2), (front - 1.3, s * (half + 0.01), 1.35), seam)
        M.box((0.22, 0.03, 0.05), (front - 0.9, s * (half + 0.015), 1.45), 'chrome')  # handle
        M.box((0.5, 0.2, 0.06), (front - 0.6, s * (half - 0.02), 0.45), 'steel')  # step
    # grille, bumper, lights
    M.box((0.04, w * 0.55, 0.55), (front + 0.03, 0, 0.95), 'chrome')
    for z in (0.78, 0.9, 1.02, 1.14):
        M.box((0.05, w * 0.5, 0.035), (front + 0.05, 0, z), 'black')
    M.box((0.22, w + 0.06, 0.28), (front + 0.08, 0, 0.5), 'chrome', bevel=0.03)
    for s in (-1, 1):
        M.box((0.06, 0.34, 0.2), (front + 0.04, s * (half - 0.32), 0.95), 'head', bevel=0.02)
        M.box((0.06, 0.14, 0.12), (front + 0.04, s * (half - 0.08), 1.2), 'amber')
    M.mirror(front - 0.05, roof - 0.6, half)


def fire_engine():
    M = Model('rv_engine')
    half = 1.24
    front, cab_back = 4.15, 2.15
    roof = 2.9
    cab(M, front, cab_back, half, roof)
    M.lightbar(front - 0.55, roof + 0.03, 1.9, ['lens_red', 'lens_white', 'lens_red', 'lens_white', 'lens_red'])
    # equipment body
    M.box((6.15, 2.48, 2.35), (-0.95, 0, 1.78), 'red', bevel=0.04)
    M.box((6.17, 2.5, 0.16), (-0.95, 0, 1.12), 'white')  # reflective stripe
    M.box((6.17, 2.5, 0.06), (-0.95, 0, 0.98), 'yellow')
    # roll-up lockers down each side, ribbed
    for s in (-1, 1):
        for x0, ln in ((-3.75, 1.2), (-2.35, 1.4), (-0.75, 1.4), (0.85, 1.2)):
            M.box((ln, 0.03, 1.55), (x0 + ln / 2 - 0.3, s * 1.255, 2.0), 'chrome')
            for q in range(6):
                M.box((ln, 0.035, 0.03), (x0 + ln / 2 - 0.3, s * 1.258, 1.35 + q * 0.26), 'steel')
        # pump panel behind the cab
        M.box((0.55, 0.04, 1.4), (1.7, s * 1.26, 1.85), 'steel')
        for z in (1.4, 1.75, 2.1):
            M.cyl(0.07, 0.12, (1.7, s * 1.32, z), 'chrome', axis='Y', seg=8)
    # hose bed rails and the ladder on its gantry
    for s in (-1, 1):
        M.box((6.0, 0.05, 0.12), (-0.95, s * 1.18, 3.02), 'chrome')
    for x in (-3.4, 1.4):
        M.box((0.12, 1.3, 0.35), (x, 0, 3.12), 'steel')
    for z, wd in ((3.35, 1.0),):
        for s in (-1, 1):
            M.box((7.4, 0.08, 0.14), (-0.6, s * wd / 2, z), 'offwhite')
        for q in range(15):
            M.box((0.05, wd, 0.05), (-4.1 + q * 0.5, 0, z), 'offwhite')
    # rear: step, tail lights
    M.box((0.5, 2.3, 0.12), (-4.25, 0, 0.62), 'steel')
    for s in (-1, 1):
        M.box((0.05, 0.25, 0.4), (-4.04, s * 1.0, 1.25), 'tail', bevel=0.02)
        M.box((0.05, 0.25, 0.15), (-4.04, s * 1.0, 1.55), 'amber')
    M.box((8.2, 1.0, 0.28), (0, 0, 0.62), 'black')  # chassis
    M.axle(3.15, 0.52, 0.34, 2.06)
    M.axle(-2.15, 0.52, 0.3, 2.06, dual=True)
    M.axle(-3.3, 0.52, 0.3, 2.06, dual=True)
    return M


def rescue_truck():
    M = Model('rv_squad')
    half = 1.2
    front, cab_back = 3.65, 1.75
    roof = 2.8
    cab(M, front, cab_back, half, roof)
    M.lightbar(front - 0.55, roof + 0.03, 1.8, ['lens_red', 'lens_white', 'lens_red', 'lens_white'])
    # walk-around rescue body: white with a red band, compartments both sides
    M.box((5.3, 2.42, 2.6), (-0.95, 0, 1.9), 'white', bevel=0.05)
    M.box((5.32, 2.44, 0.38), (-0.95, 0, 1.4), 'red')
    M.box((5.32, 2.44, 0.08), (-0.95, 0, 1.17), 'yellow')
    for s in (-1, 1):
        for x0, ln in ((-3.45, 1.45), (-1.85, 1.45), (-0.25, 1.35)):
            M.box((ln, 0.03, 1.1), (x0 + ln / 2, s * 1.222, 2.38), 'chrome')
            M.box((ln, 0.04, 0.04), (x0 + ln / 2, s * 1.226, 2.38), 'steel')
            M.box((0.18, 0.04, 0.04), (x0 + ln / 2, s * 1.235, 2.1), 'black')
        # scene lights on the body corners
        M.box((0.2, 0.08, 0.14), (1.3, s * 1.25, 3.05), 'lens_white')
        M.box((0.2, 0.08, 0.14), (-3.45, s * 1.25, 3.05), 'lens_white')
    # roof: rack with cribbing and a stokes basket
    for s in (-1, 1):
        M.box((4.8, 0.05, 0.06), (-0.95, s * 1.1, 3.4), 'chrome')
    for x in (-3.2, -1.6, 0.0, 1.2):
        M.box((0.05, 2.2, 0.05), (x, 0, 3.32), 'chrome')
    for q in range(4):
        M.box((0.9, 0.12, 0.12), (-2.6, -0.6 + q * 0.16, 3.38), 'yellow')
    M.box((2.0, 0.6, 0.18), (-0.4, 0.45, 3.4), 'orange', bevel=0.03)
    M.lightbar(-3.4, 3.22, 1.6, ['lens_red', 'lens_red', 'lens_red'])
    for s in (-1, 1):
        M.box((0.05, 0.25, 0.4), (-3.62, s * 0.95, 1.3), 'tail', bevel=0.02)
    M.box((0.4, 2.2, 0.12), (-3.8, 0, 0.6), 'steel')
    M.box((7.2, 1.0, 0.26), (0, 0, 0.6), 'black')
    M.axle(2.7, 0.5, 0.33, 2.0)
    M.axle(-2.3, 0.5, 0.3, 2.0, dual=True)
    return M


def ambulance():
    M = Model('rv_ambulance')
    half = 1.04
    front = 2.85
    # van cab (bonnet, sloped screen) + box module
    M.prism([(1.2, 0.42), (front, 0.42), (front + 0.03, 0.95), (front - 0.15, 1.18), (front - 0.85, 1.32), (1.4, 2.25), (1.2, 2.25)], half * 2, 'white', bevel=0.05)
    M.pane((front - 0.85, 1.32), (1.4, 2.25), half * 2 - 0.2, inset=0.08)
    for s in (-1, 1):
        M.box((0.7, 0.03, 0.55), (1.65, s * (half + 0.005), 1.72), 'glass')
        M.box((0.06, 0.3, 0.18), (front + 0.02, s * (half - 0.28), 0.92), 'head', bevel=0.02)
        M.box((0.06, 0.12, 0.1), (front + 0.02, s * (half - 0.06), 0.92), 'amber')
    M.box((0.05, 1.0, 0.3), (front + 0.03, 0, 0.75), 'black')
    M.box((0.18, half * 2 + 0.04, 0.22), (front + 0.06, 0, 0.5), 'grey', bevel=0.03)
    M.mirror(2.05, 1.55, half)
    M.box((4.1, 2.3, 2.45), (-0.85, 0, 1.6), 'white', bevel=0.06)  # patient module
    # livery: a red band and the cross on each side and the back
    M.box((5.6, 2.34, 0.22), (0.05, 0, 1.08), 'red')
    M.box((4.12, 2.32, 0.08), (-0.85, 0, 2.55), 'red')
    for s in (-1, 1):
        y = s * 1.162
        M.box((0.62, 0.02, 0.2), (-1.0, y, 1.85), 'red')
        M.box((0.2, 0.02, 0.62), (-1.0, y, 1.85), 'red')
        M.box((0.05, 0.03, 1.7), (0.6, s * 1.155, 1.55), 'offwhite')  # side door seam
        M.box((0.28, 0.06, 0.16), (1.12, s * 1.17, 2.62), 'lens_red')
        M.box((0.28, 0.06, 0.16), (-2.82, s * 1.17, 2.62), 'lens_red')
    M.box((0.02, 0.62, 0.2), (-2.91, 0, 1.85), 'red')
    M.box((0.02, 0.2, 0.62), (-2.91, 0, 1.85), 'red')
    M.box((0.03, 0.04, 1.8), (-2.91, 0, 1.55), 'offwhite')  # rear doors
    for s in (-1, 1):
        M.box((0.05, 0.2, 0.35), (-2.92, s * 0.95, 1.0), 'tail', bevel=0.02)
    M.lightbar(1.6, 2.28, 1.6, ['lens_red', 'lens_blue', 'lens_white', 'lens_blue', 'lens_red'])
    M.box((0.3, 2.0, 0.1), (-2.95, 0, 0.48), 'steel')
    M.axle(1.95, 0.4, 0.27, 1.78)
    M.axle(-1.85, 0.4, 0.27, 1.78)
    return M


def rescue_boat():
    M = Model('rv_boat')
    tube_r = 0.27
    beam = 1.7
    length = 4.2
    stern = -length / 2
    bow_c = length / 2 - beam / 2
    # the tube: two straight sides and a half-round bow
    for s in (-1, 1):
        M.cyl(tube_r, bow_c - stern, ((bow_c + stern) / 2, s * (beam / 2 - tube_r), 0.42), 'orange', axis='X', seg=12)
        M.cyl(tube_r * 0.98, 0.12, (stern - 0.04, s * (beam / 2 - tube_r), 0.42), 'black', axis='X', seg=12)  # end cones
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=False, radius=1, segments=24)
    R = beam / 2 - tube_r
    ring = bmesh.new()
    for q in range(13):
        a = -math.pi / 2 + math.pi * q / 12
        cx, cy = bow_c + R * math.cos(a), R * math.sin(a)
        for p in range(10):
            b = 2 * math.pi * p / 10
            rr = tube_r
            ring.verts.new((cx + rr * math.cos(b) * math.cos(a), cy + rr * math.cos(b) * math.sin(a), 0.42 + rr * math.sin(b)))
    ring.verts.ensure_lookup_table()
    for q in range(12):
        for p in range(10):
            a0 = q * 10 + p
            a1 = q * 10 + (p + 1) % 10
            ring.faces.new([ring.verts[a0], ring.verts[a1], ring.verts[a1 + 10], ring.verts[a0 + 10]])
    bmesh.ops.recalc_face_normals(ring, faces=ring.faces)
    bm.free()
    M.add(ring, 'orange')
    for s in (-1, 1):  # grab line along the tube
        M.box((bow_c - stern - 0.3, 0.03, 0.03), ((bow_c + stern) / 2, s * (beam / 2 - tube_r + 0.05), 0.71), 'black')
    # rigid hull and deck
    M.prism([(stern, 0.2), (bow_c, 0.14), (bow_c + 0.4, 0.3), (bow_c + 0.35, 0.45), (stern, 0.45)], beam - 2 * tube_r + 0.1, 'hull')
    M.box((length - 0.9, beam - 2 * tube_r - 0.06, 0.04), (-0.25, 0, 0.47), 'grey')
    # console, seat, A-frame with the beacon, outboard
    M.box((0.5, 0.55, 0.6), (0.25, 0, 0.78), 'white', bevel=0.04)
    M.box((0.05, 0.5, 0.25), (0.52, 0, 1.12), 'glass')
    M.box((0.45, 0.6, 0.3), (-0.45, 0, 0.62), 'black', bevel=0.04)
    for s in (-1, 1):
        M.box((0.05, 0.05, 1.0), (-1.45, s * 0.55, 0.95), 'chrome')
    M.box((0.05, 1.15, 0.05), (-1.45, 0, 1.45), 'chrome')
    M.box((0.18, 0.18, 0.12), (-1.45, 0, 1.53), 'lens_blue', bevel=0.02)
    M.box((0.42, 0.36, 0.55), (stern - 0.18, 0, 0.82), 'black', bevel=0.05)  # outboard head
    M.box((0.14, 0.1, 0.6), (stern - 0.2, 0, 0.35), 'grey')  # leg
    M.box((0.28, 0.06, 0.12), (stern - 0.22, 0, 0.08), 'grey')
    return M


def road_crew():
    """The public-works truck a road crew clears streets with: a yellow tipper with a dozer blade on the front, amber beacons."""
    M = Model('rv_crew')
    half = 1.18
    front, cab_back = 3.2, 1.45
    roof = 2.65
    cab(M, front, cab_back, half, roof, body='yellow', seam='yellow_dark')
    M.lightbar(front - 0.5, roof + 0.03, 1.6, ['amber', 'lens_white', 'amber'])
    # the blade on its push frame, angled forward, with a hazard stripe along the top
    for s in (-1, 1):
        M.box((0.75, 0.1, 0.12), (front + 0.42, s * 0.75, 0.6), 'grey')
    tilt = Matrix.Rotation(-0.22, 3, 'Y')  # the top leans back toward the cab
    bx, bz = front + 0.85, 0.62

    def on_blade(dx, dz):
        v = tilt @ Vector((dx, 0, dz))
        return (bx + v.x, 0, bz + v.z)

    M.box((0.14, 2.8, 0.85), (bx, 0, bz), 'steel', rot=tilt, bevel=0.02)
    M.box((0.04, 2.82, 0.14), on_blade(0.08, 0.33), 'yellow', rot=tilt)  # hazard stripe along the top
    M.box((0.1, 2.84, 0.06), on_blade(0.03, -0.43), 'black', rot=tilt)  # cutting edge
    # tipper body: sides with ribs, a headboard over the cab
    x0, x1 = -3.0, 1.3
    M.box((x1 - x0, 2.36, 0.12), ((x0 + x1) / 2, 0, 1.12), 'grey')  # floor
    for s in (-1, 1):
        M.box((x1 - x0, 0.08, 0.9), ((x0 + x1) / 2, s * 1.14, 1.6), 'yellow', bevel=0.02)
        for x in (-2.4, -1.4, -0.4, 0.6):
            M.box((0.08, 0.05, 0.9), (x, s * 1.2, 1.6), 'yellow_dark')
    M.box((0.1, 2.36, 0.9), (x0 + 0.05, 0, 1.6), 'yellow', bevel=0.02)  # tailgate
    M.box((0.12, 2.36, 1.55), (x1 + 0.03, 0, 1.92), 'yellow', bevel=0.02)  # headboard
    M.box((0.55, 2.3, 0.08), (x1 + 0.3, 0, 2.68), 'yellow_dark')  # its lip over the cab
    # a load of rubble in the bed, and the crew's chainsaw box
    M.prism([(x0 + 0.2, 1.2), (x1 - 0.2, 1.2), (x1 - 0.4, 1.75), (-0.6, 1.95), (x0 + 0.4, 1.7)], 2.1, 'grey')
    M.box((0.5, 0.35, 0.3), (0.95, -0.98, 1.45), 'orange', bevel=0.03)
    # rear: hazard chevrons, tail lights, mudguards
    for q in range(5):
        M.box((0.03, 0.22, 0.22), (x0 - 0.02, -0.9 + q * 0.45, 1.35), 'black' if q % 2 else 'yellow', rot=Matrix.Rotation(0.6, 3, 'X'))
    for s in (-1, 1):
        M.box((0.05, 0.22, 0.3), (x0 - 0.03, s * 0.95, 0.95), 'tail', bevel=0.02)
        M.box((1.1, 0.35, 0.06), (-2.1, s * 0.98, 1.1), 'black')
    M.box((6.6, 1.0, 0.26), (-0.1, 0, 0.62), 'black')  # chassis
    M.axle(2.4, 0.48, 0.32, 2.0)
    M.axle(-1.6, 0.48, 0.3, 2.0, dual=True)
    M.axle(-2.6, 0.48, 0.3, 2.0, dual=True)
    return M


VEHICLES = {'engine': fire_engine, 'squad': rescue_truck, 'ambulance': ambulance, 'boat': rescue_boat, 'crew': road_crew}



def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    prev = argv[argv.index('--preview') + 1] if '--preview' in argv else None
    only = argv[argv.index('--only') + 1].split(',') if '--only' in argv else list(VEHICLES)
    do_export = '--no-export' not in argv and bpy.app.background
    if bpy.app.background:
        # start from an empty scene
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    objs = []
    for q, name in enumerate(only):
        obj = VEHICLES[name]().build(offset=(0, q * 3.6, 0))
        objs.append(obj)
        if do_export:
            export_glb(obj, name, OUT)
    if prev:
        preview(objs, prev, rear='--rear' in argv)


main()
