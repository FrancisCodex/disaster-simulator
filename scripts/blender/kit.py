# Shared kit for the Blender vehicle scripts (responders.py, cars.py): the
# palette, a Model that joins boxes, cylinders and extruded side profiles into
# one low-poly object with flat material colours, the .glb export and a studio
# preview render. Conventions: x forward, z up, the ground at z = 0.
import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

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
    # civilian vehicles (cars.py). 'paint' marks the body panels the game recolours per car.
    'paint': (0.7, 0.7, 0.7),
    'trim': (0.045, 0.045, 0.05),
    'plate': (0.9, 0.9, 0.86),
    'interior': (0.02, 0.02, 0.022),
    'blue': (0.04, 0.14, 0.45),
    'green': (0.03, 0.36, 0.2),
    'sky': (0.1, 0.42, 0.72),
    'cream': (0.86, 0.8, 0.62),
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



def export(obj, name, out):
    os.makedirs(out, exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    loc = obj.location.copy()
    obj.location = (0, 0, 0)
    path = os.path.join(out, name + '.glb')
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

