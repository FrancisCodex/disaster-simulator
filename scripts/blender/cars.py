# Builds the civilian traffic in Blender and exports each vehicle as a .glb into
# public/models/cars/: cars, a pickup, a van, a taxi, a police car, a jeepney,
# a city bus and a delivery truck, as seen on the streets of a Philippine city.
# Parts made of the 'paint' material are recoloured per car in the game, so one
# model gives many colours. Low-poly, flat colours, x forward, z up, the ground
# at 0 (kit.py). Original designs: no make or model is copied.
#
# usage (from the repo root):
#   blender --background --python scripts/blender/cars.py -- [--preview out.png] [--rear] [--only sedan,van] [--no-export]
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from kit import ROOT, Model, export as export_glb, preview  # noqa: E402

OUT = os.path.join(ROOT, 'public', 'models', 'cars')


# ------------------------------------------------------------------ helpers
def slab(M, a, b, width, mat, out, y=0.0, inset=0.0, t=0.045):
    """A thin sheet laid just proud of the slope a→b (side profile points), on the side `out` (+1 front, −1 back)."""
    (xa, za), (xb, zb) = a, b
    dx, dz = xb - xa, zb - za
    n = math.hypot(dx, dz)
    nx, nz = dz / n, -dx / n
    if nx * out < 0:
        nx, nz = -nx, -nz
    ux, uz = dx / n * inset, dz / n * inset
    o, i = 0.02, -t
    pts = [(xa + ux + nx * o, za + uz + nz * o), (xb - ux + nx * o, zb - uz + nz * o), (xb - ux + nx * i, zb - uz + nz * i), (xa + ux + nx * i, za + uz + nz * i)]
    return M.prism(pts, width, mat, y=y)


def lerp_x(p, q, z):
    """x on the line from p to q (side profile points) at height z."""
    (x0, z0), (x1, z1) = p, q
    return x0 + (x1 - x0) * (z - z0) / (z1 - z0)


def wheels(M, xs, r, W, rim='chrome'):
    """Tyres at each x, with a dark arch behind them and a hub cap."""
    for x in xs:
        M.cyl(r + 0.07, W + 0.012, (x, 0, r), 'trim', seg=16)  # wheel arch
        for s in (-1, 1):
            y = s * (W / 2 - 0.1)
            M.cyl(r, 0.24, (x, y, r), 'tyre', seg=16)
            M.cyl(r * 0.58, 0.25, (x, y, r), rim, seg=10)
            M.cyl(r * 0.2, 0.27, (x, y, r), 'steel', seg=6)


def greenhouse(M, rb, fb, ft, rt, W, mat='paint', b_pillars=(), dark=None):
    """
    The cabin above the belt line: a body-coloured shell from the rear base rb,
    front base fb, windscreen top ft and rear window top rt (side profile
    points), with the windscreen, rear window and side windows in glass, split by
    pillars at the given x.
    """
    Wg = W - 0.12
    M.prism([rb, fb, ft, rt], Wg, mat, bevel=0.03)
    slab(M, fb, ft, Wg - 0.16, 'glass', 1, inset=0.05)
    slab(M, rt, rb, Wg - 0.16, 'glass', -1, inset=0.05)
    zb, zt = fb[1] + 0.06, ft[1] - 0.06
    xf = lambda z: lerp_x(fb, ft, z) - 0.08  # noqa: E731
    xr = lambda z: lerp_x(rb, rt, z) + 0.08  # noqa: E731
    cuts = [None, *sorted(b_pillars, reverse=True), None]
    for q in range(len(cuts) - 1):
        front, back = cuts[q], cuts[q + 1]
        pts = [
            (back + 0.06 if back is not None else xr(zb), zb),
            (front - 0.06 if front is not None else xf(zb), zb),
            (front - 0.06 if front is not None else xf(zt), zt),
            (back + 0.06 if back is not None else xr(zt), zt),
        ]
        for s in (-1, 1):
            M.prism(pts, 0.02, dark or 'glass', y=s * (Wg / 2 + 0.008))


def lights(M, xf, xr, W, zh, zt, head_w=0.36, tail_w=0.3):
    """Headlights and indicators on the front face (x = xf), tail lights on the back (x = xr)."""
    for s in (-1, 1):
        M.box((0.06, head_w, 0.13), (xf, s * (W / 2 - 0.08 - head_w / 2), zh), 'head', bevel=0.02)
        M.box((0.06, 0.1, 0.07), (xf, s * (W / 2 - 0.06), zh - 0.1), 'amber')
        M.box((0.06, tail_w, 0.12), (xr, s * (W / 2 - 0.06 - tail_w / 2), zt), 'tail', bevel=0.02)


def bumpers(M, xf, xr, W, z=0.42, h=0.2, mat='trim'):
    M.box((0.14, W + 0.02, h), (xf, 0, z), mat, bevel=0.03)
    M.box((0.14, W + 0.02, h), (xr, 0, z), mat, bevel=0.03)
    M.box((0.03, 0.5, 0.13), (xr - 0.07, 0, z + h / 2 + 0.1), 'plate')
    M.box((0.03, 0.5, 0.13), (xf + 0.07, 0, z), 'plate')


def mirrors(M, x, z, W):
    for s in (-1, 1):
        M.box((0.12, 0.14, 0.1), (x, s * (W / 2 + 0.03), z), 'trim', bevel=0.015)


def handles(M, xs, z, W):
    for x in xs:
        for s in (-1, 1):
            M.box((0.16, 0.02, 0.03), (x, s * (W / 2 + 0.004), z), 'trim')


# ====================================================================== cars
def saloon(name, body='paint'):
    """A four-door saloon, 4.6 m: the commonest car on the road."""
    M = Model('cv_' + name)
    L, W, r = 4.6, 1.8, 0.31
    xf, xr = L / 2, -L / 2
    belt = 0.92
    M.prism([(xr, 0.34), (xf, 0.34), (xf, 0.66), (xf - 0.12, 0.76), (1.2, 0.86), (0.75, belt), (-1.25, belt), (xr + 0.2, 0.9), (xr, 0.8)], W, body, bevel=0.05)
    greenhouse(M, (-1.25, belt - 0.01), (0.75, belt - 0.01), (-0.05, 1.42), (-0.75, 1.42), W, mat=body, b_pillars=(-0.38,))
    for s in (-1, 1):  # door seams
        for x in (0.62, -0.38, -1.15):
            M.box((0.02, 0.02, 0.5), (x, s * (W / 2 + 0.003), 0.63), 'trim')
    handles(M, (0.25, -0.75), 0.82, W)
    M.box((0.05, 0.7, 0.14), (xf + 0.005, 0, 0.6), 'trim')  # grille
    lights(M, xf - 0.02, xr + 0.02, W, 0.68, 0.74)
    bumpers(M, xf + 0.03, xr - 0.03, W, z=0.4, h=0.16)
    mirrors(M, 0.6, 1.02, W)
    wheels(M, (1.38, -1.32), r, W)
    return M


def taxi():
    """A white saloon on the meter, with its roof sign and the operator's band along the side."""
    M = saloon('taxi', body='white')
    W = 1.8
    M.box((0.5, 0.28, 0.2), (-0.4, 0, 1.53), 'yellow', bevel=0.04)
    M.box((0.52, 0.29, 0.05), (-0.4, 0, 1.45), 'trim')
    for s in (-1, 1):
        M.box((3.2, 0.02, 0.1), (0.1, s * (W / 2 + 0.006), 0.5), 'sky')
    return M


def police():
    """A patrol saloon: white with a blue band, a light bar on the roof."""
    M = saloon('police', body='white')
    W = 1.8
    for s in (-1, 1):
        M.box((4.3, 0.02, 0.2), (0, s * (W / 2 + 0.006), 0.6), 'blue')
    M.lightbar(-0.4, 1.44, 1.2, ['lens_red', 'lens_white', 'lens_blue'])
    return M


def hatchback():
    """A small five-door hatchback, 4.0 m."""
    M = Model('cv_hatch')
    L, W, r = 4.0, 1.72, 0.3
    xf, xr = L / 2, -L / 2
    belt = 0.94
    M.prism([(xr, 0.34), (xf, 0.34), (xf, 0.66), (xf - 0.12, 0.76), (0.95, 0.88), (0.6, belt), (xr + 0.08, belt), (xr, 0.86)], W, 'paint', bevel=0.05)
    greenhouse(M, (xr + 0.1, belt - 0.01), (0.6, belt - 0.01), (-0.15, 1.48), (xr + 0.3, 1.46), W, b_pillars=(-0.5,))
    for s in (-1, 1):
        for x in (0.5, -0.5):
            M.box((0.02, 0.02, 0.5), (x, s * (W / 2 + 0.003), 0.64), 'trim')
    handles(M, (0.15, -0.85), 0.84, W)
    M.box((0.05, 0.6, 0.12), (xf + 0.005, 0, 0.6), 'trim')
    lights(M, xf - 0.02, xr + 0.02, W, 0.7, 0.82, head_w=0.3, tail_w=0.22)
    bumpers(M, xf + 0.03, xr - 0.03, W, z=0.4, h=0.16)
    mirrors(M, 0.48, 1.04, W)
    M.box((0.25, 0.9, 0.04), (xr + 0.28, 0, 1.48), 'paint')  # spoiler over the tailgate
    wheels(M, (1.25, -1.2), r, W)
    return M


def suv():
    """A seven-seat SUV on a ladder frame, 4.7 m, high off the road, roof rails."""
    M = Model('cv_suv')
    L, W, r = 4.7, 1.85, 0.38
    xf, xr = L / 2, -L / 2
    belt = 1.12
    M.prism([(xr, 0.46), (xf, 0.46), (xf, 0.86), (xf - 0.1, 0.96), (1.25, 1.05), (0.85, belt), (xr + 0.06, belt), (xr, 1.04)], W, 'paint', bevel=0.05)
    greenhouse(M, (xr + 0.08, belt - 0.01), (0.85, belt - 0.01), (0.15, 1.72), (xr + 0.15, 1.72), W, b_pillars=(-0.3, -1.35))
    for s in (-1, 1):
        for x in (0.75, -0.3, -1.3):
            M.box((0.02, 0.02, 0.6), (x, s * (W / 2 + 0.003), 0.78), 'trim')
        M.box((2.2, 0.05, 0.05), (-1.03, s * 0.72, 1.76), 'steel')  # roof rails
        M.box((L - 0.3, 0.06, 0.16), (0, s * (W / 2 + 0.01), 0.52), 'trim')  # cladding along the sills
    handles(M, (0.4, -0.65), 1.02, W)
    M.box((0.05, 0.95, 0.24), (xf + 0.005, 0, 0.78), 'trim')
    M.box((0.06, 0.95, 0.03), (xf + 0.02, 0, 0.84), 'chrome')
    lights(M, xf - 0.02, xr + 0.02, W, 0.9, 1.0, head_w=0.34, tail_w=0.18)
    bumpers(M, xf + 0.04, xr - 0.04, W, z=0.55, h=0.22)
    mirrors(M, 0.78, 1.2, W)
    wheels(M, (1.42, -1.38), r, W)
    return M


def pickup():
    """A double-cab pickup, 5.3 m, with an open load bed."""
    M = Model('cv_pickup')
    L, W, r = 5.3, 1.86, 0.38
    xf, xr = L / 2, -L / 2
    belt = 1.12
    cab_back = -0.55
    M.prism([(cab_back, 0.48), (xf, 0.48), (xf, 0.88), (xf - 0.1, 0.98), (1.55, 1.06), (1.15, belt), (cab_back, belt)], W, 'paint', bevel=0.05)
    greenhouse(M, (cab_back + 0.02, belt - 0.01), (1.15, belt - 0.01), (0.45, 1.76), (cab_back + 0.06, 1.76), W, b_pillars=(0.3,))
    for s in (-1, 1):
        for x in (1.05, 0.3):
            M.box((0.02, 0.02, 0.62), (x, s * (W / 2 + 0.003), 0.8), 'trim')
    handles(M, (0.7, -0.15), 1.03, W)
    # the bed: floor, sides, tailgate, a roll bar
    bx0, bx1 = xr, cab_back - 0.04
    M.box((bx1 - bx0, W - 0.1, 0.1), ((bx0 + bx1) / 2, 0, 0.72), 'trim')
    for s in (-1, 1):
        M.box((bx1 - bx0, 0.07, 0.45), ((bx0 + bx1) / 2, s * (W / 2 - 0.035), 0.92), 'paint', bevel=0.02)
    M.box((0.07, W, 0.45), (bx0 + 0.035, 0, 0.92), 'paint', bevel=0.02)
    M.box((0.06, W - 0.1, 0.4), (bx1, 0, 0.95), 'paint')
    for s in (-1, 1):
        M.box((0.06, 0.06, 0.4), (bx1 - 0.1, s * (W / 2 - 0.1), 1.33), 'chrome')
    M.box((0.06, W - 0.2, 0.06), (bx1 - 0.1, 0, 1.53), 'chrome')
    M.box((L - 0.4, 0.9, 0.22), (0, 0, 0.5), 'trim')  # the frame under it
    M.box((0.05, 1.0, 0.28), (xf + 0.005, 0, 0.78), 'chrome')
    for z in (0.7, 0.78, 0.86):
        M.box((0.06, 0.95, 0.03), (xf + 0.02, 0, z), 'trim')
    lights(M, xf - 0.02, xr - 0.02, W, 0.92, 0.95, head_w=0.32, tail_w=0.12)
    bumpers(M, xf + 0.04, xr - 0.05, W, z=0.56, h=0.22, mat='steel')
    mirrors(M, 1.05, 1.22, W)
    wheels(M, (1.72, -1.4), r, W)
    return M


def van():
    """A 12-seat van with a short bonnet: shuttle, school service or a family's car."""
    M = Model('cv_van')
    L, W, r = 4.8, 1.82, 0.34
    xf, xr = L / 2, -L / 2
    belt = 1.08
    M.prism([(xr, 0.4), (xf, 0.4), (xf, 0.74), (xf - 0.12, 0.86), (1.75, 0.98), (1.5, belt), (xr + 0.03, belt), (xr, 1.0)], W, 'paint', bevel=0.05)
    greenhouse(M, (xr + 0.03, belt - 0.01), (1.5, belt - 0.01), (1.0, 1.98), (xr + 0.06, 1.98), W, b_pillars=(0.65, -0.5, -1.55))
    for s in (-1, 1):
        M.box((0.02, 0.02, 0.62), (1.42, s * (W / 2 + 0.003), 0.74), 'trim')
    M.box((0.02, 0.02, 1.5), (0.55, -(W / 2 + 0.003), 1.15), 'trim')  # the sliding door
    M.box((0.02, 0.02, 1.5), (-0.6, -(W / 2 + 0.003), 1.15), 'trim')
    M.box((1.0, 0.04, 0.04), (-0.05, -(W / 2 + 0.01), 1.96), 'steel')  # its rail
    handles(M, (1.15, 0.45), 1.0, W)
    M.box((0.05, 0.85, 0.2), (xf + 0.005, 0, 0.66), 'trim')
    lights(M, xf - 0.02, xr + 0.02, W, 0.82, 1.0, head_w=0.32, tail_w=0.14)
    bumpers(M, xf + 0.03, xr - 0.03, W, z=0.48, h=0.18)
    mirrors(M, 1.35, 1.25, W)
    wheels(M, (1.55, -1.45), r, W)
    return M


def jeepney():
    """
    A jeepney: a long-nosed public utility jeep with a passenger body behind, two
    side benches, an open window band under a flat roof, and a rear entrance.
    Its body is painted (recoloured per vehicle); the chrome and the stripes stay.
    """
    M = Model('cv_jeepney')
    L, W, r = 6.6, 1.92, 0.36
    xf, xr = L / 2, -L / 2
    hood_back = 1.75
    # bonnet and front wings
    M.prism([(hood_back, 0.5), (xf, 0.5), (xf, 1.0), (xf - 0.08, 1.12), (hood_back, 1.2)], W - 0.2, 'paint', bevel=0.04)
    for s in (-1, 1):
        M.prism([(xf - 0.05, 0.62), (xf - 0.1, 0.82), (hood_back + 0.3, 0.88), (hood_back - 0.2, 0.62)], 0.24, 'paint', y=s * (W / 2 - 0.08))
    # the chrome face: grille, headlamps in their pods, a big bumper
    M.box((0.05, 1.0, 0.42), (xf + 0.01, 0, 0.82), 'chrome')
    for z in (0.66, 0.74, 0.82, 0.9, 0.98):
        M.box((0.06, 0.9, 0.025), (xf + 0.03, 0, z), 'trim')
    for s in (-1, 1):
        M.cyl(0.13, 0.1, (xf - 0.02, s * 0.68, 0.95), 'chrome', axis='X', seg=12)
        M.cyl(0.1, 0.12, (xf - 0.01, s * 0.68, 0.95), 'head', axis='X', seg=12)
    M.box((0.2, W + 0.16, 0.2), (xf + 0.1, 0, 0.52), 'chrome', bevel=0.03)
    M.box((0.04, 0.5, 0.13), (xf + 0.2, 0, 0.52), 'plate')
    # the passenger body: lower panels, the open window band, a flat roof overhanging all round
    body_front = hood_back
    M.box((body_front - xr, W, 0.72), ((body_front + xr) / 2, 0, 0.86), 'paint', bevel=0.03)
    M.box((body_front - xr - 0.2, W - 0.12, 0.85), ((body_front + xr) / 2 - 0.05, 0, 1.64), 'interior')
    M.box((body_front - xr + 0.15, W + 0.14, 0.12), ((body_front + xr) / 2 - 0.05, 0, 2.12), 'paint', bevel=0.03)
    M.box((body_front - xr + 0.1, W + 0.16, 0.05), ((body_front + xr) / 2 - 0.05, 0, 2.05), 'chrome')
    # windscreen, its frame
    slab(M, (body_front, 1.22), (body_front - 0.05, 2.04), W - 0.3, 'glass', 1)
    for s in (-1, 1):
        M.box((0.08, 0.08, 0.85), (body_front, s * (W / 2 - 0.08), 1.62), 'paint')
    # window posts along each side, chrome
    for s in (-1, 1):
        x = body_front - 0.55
        while x > xr + 0.1:
            M.box((0.06, 0.05, 0.85), (x, s * (W / 2 - 0.02), 1.64), 'chrome')
            x -= 0.72
        M.box((body_front - xr, 0.05, 0.05), ((body_front + xr) / 2, s * (W / 2 + 0.005), 1.22), 'chrome')  # sill rail
        # stripes along the panels
        M.box((body_front - xr - 0.1, 0.02, 0.07), ((body_front + xr) / 2, s * (W / 2 + 0.01), 1.06), 'yellow')
        M.box((body_front - xr - 0.1, 0.02, 0.05), ((body_front + xr) / 2, s * (W / 2 + 0.01), 0.96), 'red')
        M.box((body_front - xr - 0.1, 0.02, 0.04), ((body_front + xr) / 2, s * (W / 2 + 0.01), 0.68), 'sky')
        M.box((0.12, 0.16, 0.1), (body_front + 0.05, s * (W / 2 + 0.08), 1.5), 'chrome')  # mirrors
    # the rear entrance: a dark doorway, a grab rail, the step
    M.box((0.06, 0.8, 1.3), (xr - 0.005, 0, 1.4), 'interior')
    for s in (-1, 1):
        M.box((0.05, 0.05, 1.3), (xr - 0.03, s * 0.42, 1.4), 'chrome')
        M.box((0.05, 0.28, 0.14), (xr - 0.02, s * 0.7, 0.75), 'tail', bevel=0.02)
    M.box((0.35, 0.9, 0.06), (xr - 0.12, 0, 0.45), 'chrome')
    # roof rack rail and a horn on the bonnet
    for s in (-1, 1):
        M.box((3.6, 0.04, 0.08), (-0.9, s * 0.85, 2.22), 'chrome')
    M.cyl(0.04, 0.5, (2.4, 0, 1.24), 'chrome', axis='X', seg=8)
    M.box((L - 0.6, 0.9, 0.22), (-0.1, 0, 0.5), 'trim')  # chassis
    wheels(M, (2.55, -1.75), r, W, rim='steel')
    return M


def city_bus():
    """An 11 m city bus with its operator's fixed livery, doors on the right (the kerb side)."""
    M = Model('cv_bus')
    L, W, r = 11.0, 2.5, 0.5
    xf, xr = L / 2, -L / 2
    roof = 3.05
    M.box((L, W, roof - 0.35), (0, 0, (roof + 0.35) / 2), 'white', bevel=0.08)
    M.box((L + 0.01, W + 0.01, 0.3), (0, 0, 0.6), 'green')  # skirt band
    M.box((L + 0.01, W + 0.01, 0.08), (0, 0, 1.25), 'green')
    M.box((L - 1.0, W - 0.4, 0.28), (-0.5, 0, roof + 0.12), 'offwhite', bevel=0.05)  # air-con pod
    # windows: a band along each side split by pillars, the big windscreen
    for s in (-1, 1):
        x = xf - 1.4
        while x > xr + 0.8:
            M.box((1.3, 0.03, 1.05), (x - 0.65, s * (W / 2 + 0.006), 2.05), 'glass')
            x -= 1.45
        M.box((0.08, 0.03, 1.05), (xf - 0.4, s * (W / 2 + 0.006), 2.05), 'glass')
    M.box((0.04, W - 0.16, 1.6), (xf + 0.01, 0, 1.95), 'glass')
    M.box((0.05, W - 0.6, 0.28), (xf + 0.02, 0, 2.88), 'interior')  # destination sign
    M.box((0.05, W - 0.9, 0.12), (xf + 0.04, 0, 2.88), 'amber')
    # doors on the right (−y): front and middle, glass
    for x in (xf - 0.75, -0.6):
        M.box((1.1, 0.04, 2.3), (x, -(W / 2 + 0.01), 1.55), 'glass')
        M.box((0.03, 0.05, 2.3), (x, -(W / 2 + 0.02), 1.55), 'trim')
    for s in (-1, 1):
        M.box((0.06, 0.3, 0.16), (xf + 0.02, s * (W / 2 - 0.25), 0.75), 'head', bevel=0.02)
        M.box((0.06, 0.3, 0.5), (xr - 0.02, s * (W / 2 - 0.22), 0.9), 'tail', bevel=0.02)
        M.box((0.3, 0.08, 0.06), (xf - 0.1, s * (W / 2 + 0.25), 2.6), 'trim')  # mirror arms
        M.box((0.08, 0.12, 0.4), (xf + 0.03, s * (W / 2 + 0.33), 2.4), 'trim')
    M.box((0.06, W - 0.5, 0.9), (xr - 0.02, 0, 2.2), 'glass')
    M.box((0.15, W + 0.02, 0.3), (xf + 0.06, 0, 0.5), 'trim', bevel=0.03)
    M.box((0.15, W + 0.02, 0.3), (xr - 0.06, 0, 0.5), 'trim', bevel=0.03)
    wheels(M, (xf - 2.0, xr + 2.7), r, W, rim='steel')
    return M


def truck():
    """A light delivery truck: a forward-control cab (painted) and a white box body."""
    M = Model('cv_truck')
    L, W, r = 6.8, 2.1, 0.42
    xf, xr = L / 2, -L / 2
    cab_back = xf - 1.55
    roof = 2.35
    M.prism([(cab_back, 0.55), (xf, 0.55), (xf + 0.02, 1.25), (xf - 0.12, roof - 0.12), (xf - 0.3, roof), (cab_back, roof)], W, 'paint', bevel=0.05)
    slab(M, (xf + 0.01, 1.4), (xf - 0.13, roof - 0.15), W - 0.24, 'glass', 1)
    for s in (-1, 1):
        M.box((0.75, 0.03, 0.62), (xf - 0.65, s * (W / 2 + 0.005), roof - 0.52), 'glass')
        M.box((0.03, 0.025, 1.2), (cab_back + 0.15, s * (W / 2 + 0.01), 1.3), 'trim')
        M.box((0.2, 0.025, 0.04), (xf - 0.95, s * (W / 2 + 0.015), 1.4), 'trim')
        M.box((0.06, 0.3, 0.16), (xf + 0.03, s * (W / 2 - 0.25), 0.82), 'head', bevel=0.02)
    M.box((0.05, W * 0.5, 0.32), (xf + 0.03, 0, 0.9), 'trim')
    M.box((0.18, W + 0.04, 0.24), (xf + 0.07, 0, 0.52), 'trim', bevel=0.03)
    M.mirror(xf - 0.05, roof - 0.55, W / 2 - 0.05)
    # the box body
    bx1 = cab_back - 0.12
    M.box((bx1 - xr, W + 0.1, 2.3), ((bx1 + xr) / 2, 0, 2.05), 'offwhite', bevel=0.04)
    for s in (-1, 1):
        M.box((bx1 - xr - 0.2, 0.02, 0.12), ((bx1 + xr) / 2, s * (W / 2 + 0.06), 1.2), 'sky')
        M.box((0.05, 0.22, 0.3), (xr - 0.02, s * 0.9, 0.95), 'tail', bevel=0.02)
    M.box((0.03, 0.04, 2.2), (xr - 0.01, 0, 2.05), 'steel')  # rear doors
    M.box((0.3, W, 0.1), (xr - 0.1, 0, 0.55), 'steel')
    M.box((L - 0.5, 0.9, 0.24), (0, 0, 0.62), 'trim')
    M.axle(xf - 1.0, r, 0.28, W - 0.3)
    M.axle(xr + 1.6, r, 0.26, W - 0.3, dual=True)
    return M


VEHICLES = {
    'sedan': lambda: saloon('sedan'),
    'hatch': hatchback,
    'suv': suv,
    'pickup': pickup,
    'van': van,
    'taxi': taxi,
    'police': police,
    'jeepney': jeepney,
    'bus': city_bus,
    'truck': truck,
}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    prev = argv[argv.index('--preview') + 1] if '--preview' in argv else None
    only = argv[argv.index('--only') + 1].split(',') if '--only' in argv else list(VEHICLES)
    do_export = '--no-export' not in argv and bpy.app.background
    if bpy.app.background:
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    objs = []
    y = 0.0
    for name in only:
        M = VEHICLES[name]()
        obj = M.build(offset=(0, y, 0))
        y += 3.6 if name in ('bus', 'truck') else 2.9
        objs.append(obj)
        if do_export:
            export_glb(obj, name, OUT)
    if prev:
        # the game paints each car its own colour: show that in the review render
        demo = [(0.55, 0.05, 0.04), (0.06, 0.18, 0.42), (0.9, 0.9, 0.88), (0.03, 0.03, 0.035), (0.35, 0.37, 0.4), (0.62, 0.08, 0.05), (0.07, 0.22, 0.5), (0.65, 0.2, 0.05)]
        q = 0
        for o in objs:
            for i, m in enumerate(o.data.materials):
                if m and m.name == 'rv_paint':
                    c = m.copy()
                    c.diffuse_color = (*demo[q % len(demo)], 1)
                    o.data.materials[i] = c
                    q += 1
        preview(objs, prev, rear='--rear' in argv)


main()
