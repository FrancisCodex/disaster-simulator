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
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'responders')

# ------------------------------------------------------------------ palette
PALETTE = {
    'red': (0.62, 0.035, 0.03),
    'red_dark': (0.36, 0.02, 0.02),
    'white': (1.0, 1.0, 1.0),
    'offwhite': (0.82, 0.83, 0.82),
    'chrome': (0.62, 0.64, 0.66),
    'steel': (0.36, 0.38, 0.4),
    'black': (0.025, 0.025, 0.028),
    'tyre': (0.03, 0.03, 0.032),
    'glass': (0.035, 0.05, 0.065),
    'head': (1.0, 0.96, 0.8),
    'tail': (0.8, 0.02, 0.01),
    'amber': (1.0, 0.45, 0.02),
    'lens_red': (0.9, 0.03, 0.02),
    'lens_blue': (0.03, 0.12, 0.9),
    'lens_white': (0.95, 0.95, 1.0),
    'yellow': (0.95, 0.72, 0.05),
    'yellow_dark': (0.55, 0.38, 0.02),
    'orange': (0.92, 0.25, 0.02),
    'hull': (0.12, 0.13, 0.15),
    'grey': (0.22, 0.23, 0.25),
}


def material(name):
    m = bpy.data.materials.get('rv_' + name)
    if m:
        return m
    m = bpy.data.materials.new('rv_' + name)
    rgb = PALETTE[name]
    m.diffuse_color = (*rgb, 1.0)
    if m.node_tree:
        bsdf = m.node_tree.nodes.get('Principled BSDF')
        if bsdf:
            bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
            bsdf.inputs['Roughness'].default_value = 0.5
    return m


class Model:
    """Collects parts (each a bmesh with one material) and joins them into one object."""

    def __init__(self, name):
        self.name = name
        self.parts = []

    def add(self, bm, mat):
        self.parts.append((bm, mat))
        return bm

    # ---------------------------------------------------------- primitives
    def box(self, size, loc, mat, bevel=0.0, rot=None):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
        if bevel > 0:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES', profile=0.5)
        if rot:
            bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rot)
        bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
        return self.add(bm, mat)

    def cyl(self, r, depth, loc, mat, axis='Y', seg=14, r2=None):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
        if axis == 'Y':
            bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
        elif axis == 'X':
            bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
        bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
        return self.add(bm, mat)

    def prism(self, pts, width, mat, y=0.0, bevel=0.0):
        """A side profile (x forward, z up) extruded across the vehicle, centred on y."""
        bm = bmesh.new()
        vs = [bm.verts.new((x, y - width / 2, z)) for x, z in pts]
        f = bm.faces.new(vs)
        ext = bmesh.ops.extrude_face_region(bm, geom=[f])
        moved = [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, vec=(0, width, 0), verts=moved)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bevel > 0:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES', profile=0.5)
        return self.add(bm, mat)

    def pane(self, a, b, width, mat='glass', inset=0.0):
        """A thin sheet of glass laid just proud of the slope from a=(x,z) to b=(x,z)."""
        (xa, za), (xb, zb) = a, b
        dx, dz = xb - xa, zb - za
        n = math.hypot(dx, dz)
        nx, nz = dz / n, -dx / n  # outward normal (towards +x for a front face)
        if nx < 0:
            nx, nz = -nx, -nz
        ux, uz = dx / n * inset, dz / n * inset
        o, i = 0.025, -0.02
        pts = [(xa + ux + nx * o, za + uz + nz * o), (xb - ux + nx * o, zb - uz + nz * o), (xb - ux + nx * i, zb - uz + nz * i), (xa + ux + nx * i, za + uz + nz * i)]
        return self.prism(pts, width, mat)

    def wheel(self, x, y_side, r, w, track):
        y = y_side * track / 2
        self.cyl(r, w, (x, y, r), 'tyre', seg=18)
        self.cyl(r * 0.62, w + 0.03, (x, y, r), 'chrome', seg=12)
        self.cyl(r * 0.22, w + 0.07, (x, y, r), 'steel', seg=8)

    def axle(self, x, r, w, track, dual=False):
        for s in (-1, 1):
            self.wheel(x, s, r, w, track)
            if dual:
                self.wheel(x, s, r, w, track - 2 * w - 0.06)

    def lightbar(self, x, z, width, colours):
        """A roof light bar: a dark base and a row of coloured lenses."""
        self.box((0.32, width, 0.06), (x, 0, z), 'black')
        n = len(colours)
        seg = (width - 0.06) / n
        for q, c in enumerate(colours):
            self.box((0.28, seg - 0.03, 0.13), (x, -width / 2 + 0.03 + seg * (q + 0.5), z + 0.09), c, bevel=0.02)

    def mirror(self, x, z, half):
        for s in (-1, 1):
            self.box((0.05, 0.05, 0.35), (x, s * (half + 0.12), z), 'black')
            self.box((0.06, 0.16, 0.32), (x, s * (half + 0.2), z), 'black', bevel=0.015)

    # ---------------------------------------------------------- output
    def build(self, offset=(0, 0, 0)):
        old = bpy.data.objects.get(self.name)
        if old:
            bpy.data.objects.remove(old, do_unlink=True)
        mats = []
        for _, m in self.parts:
            if m not in mats:
                mats.append(m)
        bm = bmesh.new()
        for part, m in self.parts:
            mi = mats.index(m)
            for f in part.faces:
                f.material_index = mi
            tmp = bpy.data.meshes.new('tmp')
            part.to_mesh(tmp)
            bm.from_mesh(tmp)
            bpy.data.meshes.remove(tmp)
            part.free()
        mesh = bpy.data.meshes.new(self.name)
        bm.to_mesh(mesh)
        bm.free()
        for m in mats:
            mesh.materials.append(material(m))
        for p in mesh.polygons:
            p.use_smooth = False
        obj = bpy.data.objects.new(self.name, mesh)
        obj.location = offset
        bpy.context.scene.collection.objects.link(obj)
        return obj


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


def export(obj, name):
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    loc = obj.location.copy()
    obj.location = (0, 0, 0)
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_materials='EXPORT', export_yup=True)
    obj.location = loc
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print(f'exported {path}  ({tris} triangles)')


def preview(objs, path, rear=False):
    """A studio render of the line-up, three-quarter view from the front left."""
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    sh = scene.display.shading
    sh.light = 'STUDIO'
    sh.color_type = 'MATERIAL'
    sh.show_cavity = True
    sh.show_shadows = True
    sh.show_object_outline = False
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.film_transparent = False
    scene.world = scene.world or bpy.data.worlds.new('w')
    sh.background_type = 'VIEWPORT'
    sh.background_color = (0.78, 0.8, 0.83)
    # ground
    g = bpy.data.objects.get('rv_ground')
    if not g:
        bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
        g = bpy.context.active_object
        g.name = 'rv_ground'
        gm = bpy.data.materials.new('rv_groundmat')
        gm.diffuse_color = (0.3, 0.31, 0.33, 1)
        g.data.materials.append(gm)
    cam = bpy.data.objects.get('rv_cam')
    if not cam:
        cam = bpy.data.objects.new('rv_cam', bpy.data.cameras.new('rv_cam'))
        scene.collection.objects.link(cam)
    cam.data.lens = 50
    centre = sum((o.location for o in objs), Vector()) / len(objs)
    span = max(12, (max(o.location.y for o in objs) - min(o.location.y for o in objs)) + 8)
    cam.location = centre + Vector((span * (-0.95 if rear else 0.95), -span * 0.75, span * 0.48))
    d = (centre + Vector((0, 0, 1.2))) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('preview', path)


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
            export(obj, name)
    if prev:
        preview(objs, prev, rear='--rear' in argv)


main()
