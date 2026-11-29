"""The near stalks' geometry for `stalk-fungi.py`: a fibrous stipe that repeats along its length, and bracket clusters."""
import math
import random

import bpy
import numpy as np
from mathutils import Vector


class Periodic:
    """Value noise that wraps: period cells across u and v, so a stipe built from it tiles along its length."""

    def __init__(self, rng, pu, pv, octaves=3):
        self.layers = [(pu * 2**o, pv * 2**o, 0.5**o, np.array([[rng.random() for _ in range(pv * 2**o)] for _ in range(pu * 2**o)]))
                       for o in range(octaves)]
        self.norm = sum(w for _, _, w, _ in self.layers)

    def __call__(self, u, v):
        """u and v in periods, so u in [0, 1) covers the whole of u's wrap."""
        total = 0
        for pu, pv, w, grid in self.layers:
            x, y = u * pu, v * pv
            i, j = np.floor(x).astype(int), np.floor(y).astype(int)
            fx, fy = x - i, y - j
            fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
            at = lambda di, dj: grid[(i + di) % pu, (j + dj) % pv]
            total = total + w * ((at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy)
        return total / self.norm


def mesh_object(name, verts, faces, colors=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = True
    if colors is not None:
        attr = mesh.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
        attr.data.foreach_set("color", np.repeat(np.asarray(colors, np.float32), 4).reshape(-1, 4).ravel())
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def grid_faces(rows, cols, wrap):
    faces = []
    for j in range(rows - 1):
        for i in range(cols if wrap else cols - 1):
            k = (i + 1) % cols
            faces.append((j * cols + i, j * cols + k, (j + 1) * cols + k, (j + 1) * cols + i))
    return faces


def stipe(seed, radius, period, rows=1100, segments=1200):
    """A stipe from z = -0.2 to 1.2 periods: bundles of fibres meandering along it, split by deep grooves, with lumps.
    Every term wraps once a period, so the window from 0 to one period tiles. Returns the mesh and `surface`, which
    gives the radius and the fibres' twist at any angle and height, for laying things on the bark."""
    rng = random.Random(seed)
    fibres = Periodic(rng, 130, 5, 2)
    strands = Periodic(rng, 38, 3, 2)
    bundles = Periodic(rng, 9, 2, 2)
    lumps = Periodic(rng, 5, 2, 2)
    tone = Periodic(rng, 9, 4, 3)
    phase = [rng.random() * 6.28 for _ in range(4)]

    def surface(a, z):
        w = np.asarray(z) / period
        # Fibres twist one way then back, so they read as grown rather than combed straight.
        twist = 0.12 * np.sin(2 * math.pi * w + phase[0]) + 0.05 * np.sin(4 * math.pi * w + phase[1])
        u = ((np.asarray(a) + twist) / (2 * math.pi)) % 1
        groove = 1 - np.abs(2 * bundles(u, w) - 1)
        r = radius * (1 + 0.04 * np.sin(2 * math.pi * w + phase[2]) + 0.02 * np.sin(6 * math.pi * w + phase[3])
                      + 0.18 * (lumps(u, w) - 0.5) - 0.035 * np.abs(2 * fibres(u, w) - 1)
                      - 0.05 * np.abs(2 * strands(u, w) - 1) ** 0.6 - 0.16 * groove ** 4)
        return r, twist, u, w, groove

    z = np.linspace(-0.2, 1.2, rows) * period
    a = np.linspace(0, 2 * math.pi, segments, endpoint=False)
    A, Z = np.meshgrid(a, z)
    r, _, u, w, groove = surface(A, Z)
    sway = 0.02 * radius * np.sin(4 * math.pi * w + phase[1])
    verts = np.stack([r * np.cos(A) + sway, r * np.sin(A), Z], axis=-1).reshape(-1, 3)
    colors = (0.5 + 0.7 * tone(u, w) - 0.4 * groove ** 2).reshape(-1)

    def at(a, z, lift=0.0):
        """The point on the bark at angle a and height z, raised by lift."""
        r = surface(np.array([a]), np.array([z]))[0][0]
        sw = 0.02 * radius * math.sin(4 * math.pi * z / period + phase[1])
        return Vector(((r + lift) * math.cos(a) + sw, (r + lift) * math.sin(a), z))

    return mesh_object("stipe", verts, grid_faces(rows, segments, True), colors), surface, at


def hyphae(rng, surface, at, period, count, width):
    """Threads of mycelium running along the bark's face with the fibres, now and then branching, beaded with
    brighter knots and fading at their ends. Returns, for each of the glow levels, the lines that glow at it.
    Each line is placed three times, a period apart, so the window wraps."""
    levels = [[] for _ in range(4)]
    step = period / 260

    def run(a, z, length, wander, strength):
        n = max(3, int(length / step))
        knots = rng.uniform(4, 9)
        pts, glow = [], []
        for k in range(n):
            t = k / (n - 1)
            pts.append((a, z))
            glow.append(strength * math.sin(math.pi * t) ** 0.6 * (0.6 + 0.4 * math.sin(t * knots * math.pi) ** 8))
            twist0 = surface(np.array([a]), np.array([z]))[1][0]
            z += step
            a += surface(np.array([a]), np.array([z]))[1][0] - twist0 + rng.gauss(wander, 0.003)
            if rng.random() < 0.006 and length > period * 0.15:
                run(a, z, length * rng.uniform(0.15, 0.35), rng.choice((-1, 1)) * rng.uniform(0.008, 0.02), strength * 0.7)
        level = lambda k: -1 if min(glow[k], glow[k + 1]) < 0.08 else min(3, int((glow[k] + glow[k + 1]) * 2))
        k = 0
        while k < n - 1:
            j = k
            while j + 1 < n - 1 and level(j + 1) == level(k):
                j += 1
            if level(k) >= 0:
                for wrap in (-period, 0, period):
                    levels[level(k)].append([at(a_, z_ + wrap, width) for a_, z_ in pts[k:j + 2]])
            k = j + 1

    for _ in range(count):
        a = -math.pi / 2 + rng.gauss(0, 0.45)
        run(a, rng.uniform(0, period), period * rng.uniform(0.15, 0.6), rng.gauss(0, 0.002), rng.uniform(0.35, 1.0))
    return levels


def lichen(rng, at, period, patches):
    """Rosettes of tiny glowing specks on the bark, a few to a patch. Returns (position, radius, bright) per speck."""
    specks = []
    for _ in range(patches):
        a0, z0 = -math.pi / 2 + rng.gauss(0, 0.5), rng.uniform(0, period)
        spread = rng.uniform(0.02, 0.05)
        for _ in range(rng.randint(6, 22)):
            a, z = a0 + rng.gauss(0, spread), z0 + rng.gauss(0, spread * 1.4)
            for wrap in (-period, 0, period):
                specks.append((at(a, z + wrap), rng.uniform(0.003, 0.007), rng.random() < 0.15))
    return specks


def shelf(name, rng, origin, depth, width, thick, droop, zones=None, rows=56, cols=48):
    """A bracket growing out of the trunk's plane at x = origin.x: concentric growth zones on top, flat pores below,
    and a fuzz of mycelium where it meets the trunk. Only a thin band of pores at the margin glows, with a hard edge."""
    zones = zones or rng.uniform(5, 9)
    lean = rng.uniform(-0.15, 0.15)
    lobes = rng.uniform(3, 7)

    def surface(s, phi):
        wob = 1 + 0.1 * math.sin(phi * lobes + zones) + 0.05 * math.sin(phi * 13 + lobes) + 0.02 * math.sin(phi * 37)
        x = origin.x + depth * s * wob * max(0.0, math.cos(phi)) ** 0.7
        y = origin.y + width / 2 * s * wob * math.sin(phi) + lean * s * depth
        sag = droop * s ** 2.5
        ridge = 0.14 * thick * abs(math.sin(s * zones * math.pi + 0.6 * math.sin(phi * 3))) * s
        return x, y, origin.z + thick * (1 - s ** 1.6) ** 0.8 + ridge - sag, origin.z - 0.15 * thick * (1 - s ** 3) - sag

    top, bottom, tone, glow = [], [], [], []
    for j in range(rows):
        # Rows crowd toward the margin, so the glowing band's inner edge is one thin row, not a ramp.
        s = 1 - (1 - j / (rows - 1)) ** 2
        for i in range(cols):
            phi = -math.pi / 2 + math.pi * i / (cols - 1)
            x, y, z_top, z_bottom = surface(s, phi)
            top.append((x, y, z_top))
            bottom.append((x, y, z_bottom))
            tone.append(0.6 + 0.35 * math.sin(s * zones * math.pi * 2 + phi) ** 2 + 0.4 * s ** 8)
            glow.append(1.0 if s > 0.95 else 0.0)
    upper = mesh_object(name, top, grid_faces(rows, cols, False), tone)
    pores = mesh_object(name + "-pores", bottom, grid_faces(rows, cols, False), glow)
    strands = []
    for _ in range(int(220 * depth)):
        s, phi = rng.uniform(0.05, 0.75) ** 1.5, rng.uniform(-1.4, 1.4)
        x, y, z, _ = surface(s, phi)
        tilt = Vector((rng.uniform(-0.3, 0.6), rng.uniform(-0.3, 0.3), 1)).normalized() * rng.uniform(0.03, 0.09) * depth
        strands.append([Vector((x, y, z - 0.005)), Vector((x, y, z)) + tilt * 0.5 + Vector((0, 0, 0.01)), Vector((x, y, z)) + tilt])
    return upper, pores, threads("fuzz", strands, 0.0025)


def threads(name, lines, width, radii=None):
    """Thin tubes along each list of points, as one object; radii, per line, scale the width at each point."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = width
    curve.bevel_resolution = 1
    for n, points in enumerate(lines):
        spline = curve.splines.new("POLY")
        spline.points.add(len(points) - 1)
        for k, (p, q) in enumerate(zip(spline.points, points)):
            p.co = (*q, 1)
            if radii:
                p.radius = radii[n][k]
    obj = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def bead(at, radius):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=at, segments=12, ring_count=8)
    return bpy.context.object


def hanging(rng, start, length, width):
    """A thread of hyphae hanging and swaying a little, with a glowing bead at its tip."""
    sway = rng.uniform(-0.15, 0.15)
    pts = [Vector((start.x + sway * t * t * length, start.y, start.z - t * length)) for t in [k / 8 for k in range(9)]]
    return threads("thread", [pts], width), bead(pts[-1], width * 2.6)


def bracket_cluster(seed, shelves, size, conk=False):
    """Shelves stepping up a trunk, the biggest lowest, threads hanging from their margins. A conk is a hoof: thick,
    narrow, and closely banded. Returns body and glowing parts."""
    rng = random.Random(seed)
    body, glowing = [], []
    z = 0.0
    for k in range(shelves):
        scale = size * (1 - 0.22 * k) * rng.uniform(0.85, 1.1)
        origin = Vector((0, rng.uniform(-0.15, 0.15), z))
        if conk:
            upper, pores, fuzz = shelf(f"conk{k}", rng, origin, scale * 0.7, scale * 1.1, scale * 0.6, 0, rng.uniform(10, 15))
        else:
            upper, pores, fuzz = shelf(f"shelf{k}", rng, origin, scale, scale * rng.uniform(1.3, 1.8), scale * 0.32, scale * rng.uniform(0.02, 0.15))
        body += [upper, fuzz]
        glowing.append(pores)
        for _ in range(rng.randint(0, 3)):
            s = rng.uniform(0.4, 0.95)
            start = Vector((s * scale * 0.9, origin.y - scale * 0.3, z - scale * 0.03 - scale * 0.1 * s ** 2.5))
            line, tip = hanging(rng, start, rng.uniform(0.15, 0.45) * size, 0.006)
            body.append(line)
            glowing.append(tip)
        z += scale * rng.uniform(0.35, 0.55)
    return body, glowing


def frame(direction):
    """Two unit vectors square to direction and to each other."""
    d = direction.normalized()
    side = d.cross(Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))).normalized()
    return side, d.cross(side)


def lathe(name, profile, base, axis, tone, segments=28):
    """A surface of revolution: profile is (radius, height) pairs along axis from base; tone is per profile point."""
    side, up = frame(axis)
    axis = axis.normalized()
    verts, colors = [], []
    for (r, h), t in zip(profile, tone):
        for i in range(segments):
            a = 2 * math.pi * i / segments
            verts.append(base + axis * h + (side * math.cos(a) + up * math.sin(a)) * r)
            colors.append(t)
    return mesh_object(name, verts, grid_faces(len(profile), segments, True), colors)


def coral(seed, size):
    """Staghorn fungus: forked horns rising out from the trunk, tapering to glowing tips."""
    rng = random.Random(seed)
    lines, radii, tips = [], [], []

    def grow(start, direction, length, width, depth):
        p, d = start.copy(), direction.normalized()
        pts, rs = [p.copy()], [width]
        for k in range(6):
            d = (d + Vector((rng.gauss(0, 0.1), rng.gauss(0, 0.05), 0.08))).normalized()
            p = p + d * length / 6
            pts.append(p.copy())
            rs.append(width * (1 - 0.45 * (k + 1) / 6))
        lines.append(pts)
        radii.append(rs)
        if depth == 0:
            tips.append(bead(p, 0.0045 * size * rs[-1] / 0.5 + 0.003))
            return
        for _ in range(rng.choice((2, 2, 3))):
            turn = rng.uniform(0.3, 0.7) * rng.choice((-1, 1))
            fork = Vector((d.x * math.cos(turn) - d.z * math.sin(turn), d.y + rng.gauss(0, 0.2), d.x * math.sin(turn) + d.z * math.cos(turn)))
            grow(p, fork, length * rng.uniform(0.55, 0.8), rs[-1] * 0.85, depth - 1)

    for _ in range(rng.randint(3, 5)):
        rise = math.radians(rng.uniform(15, 65))
        root = Vector((0, rng.uniform(-0.15, 0.15), rng.uniform(-0.3, 0.1) * size))
        grow(root, Vector((math.cos(rise), rng.uniform(-0.3, 0.3), math.sin(rise))), size * rng.uniform(0.25, 0.4), 1.0, rng.choice((2, 3)))
    return [threads("coral", lines, 0.03 * size, radii)], tips


def jelly_ears(seed, size):
    """Wood ears: thin cupped lobes of jelly, wrinkled and wavy, lit through: brightest where thinnest, toward the
    margin, and along the ridges of their wrinkles."""
    rng = random.Random(seed)
    body, glowing = [], []
    for k in range(rng.randint(3, 5)):
        r0 = size * rng.uniform(0.1, 0.17)
        lobes, waves, cup = rng.uniform(2, 4), rng.uniform(7, 12), rng.uniform(0.25, 0.5)
        tilt = rng.uniform(-0.5, 0.6)
        anchor = Vector((0, rng.uniform(-0.2, 0.2), rng.uniform(-0.3, 0.3) * size))
        out = Vector((math.cos(tilt), rng.uniform(-0.2, 0.5), math.sin(tilt))).normalized()
        side, up = frame(out)

        def point(s, phi):
            radius = r0 * (1 + 0.15 * math.sin(phi * lobes + k) + 0.04 * math.sin(phi * waves))
            wave = 0.06 * r0 * math.sin(phi * waves + s * 3) * s ** 2
            local = out * (r0 + s * radius * math.cos(phi)) + side * (s * radius * math.sin(phi))
            return anchor + local + up * (cup * r0 * s ** 2 + wave)

        rows, cols = 20, 56
        verts, tone = [], []
        for j in range(rows):
            s = j / (rows - 1)
            for i in range(cols):
                phi = 2 * math.pi * i / (cols - 1)
                verts.append(point(max(s, 0.02), phi))
                tone.append((0.1 + 0.9 * s ** 2) * (0.3 + 0.7 * math.sin(phi * waves + s * 5) ** 2))
        glowing.append(mesh_object(f"ear{k}", verts, grid_faces(rows, cols, False), tone))
        glowing[-1]["emit"] = 0.14
        rim = [point(1.0, 2 * math.pi * i / 80) for i in range(81)]
        glowing.append(threads(f"ear-rim{k}", [rim], 0.002))
        glowing[-1]["emit"] = 0.35
    return body, glowing


def bonnets(seed, size):
    """A tuft of bonnet mushrooms, the glowing kind: thin stems curving out of the trunk and up, luminous bell caps,
    brightest at the margin, nodding away from the camera so the glowing gills beneath show."""
    rng = random.Random(seed)
    stems, radii, gills, body, glowing = [], [], [], [], []
    for k in range(rng.randint(5, 9)):
        reach = size * rng.uniform(0.25, 0.7)
        rise = rng.uniform(0.3, 0.7)
        base = Vector((0, rng.uniform(-0.15, 0.15), rng.uniform(-0.25, 0.05) * size))
        bend = rng.uniform(0.3, 0.9)
        pts = [base + Vector((reach * t ** bend * 0.6, 0, reach * rise * t ** 1.5)) for t in (i / 10 for i in range(11))]
        stems.append(pts)
        radii.append([1.0 - 0.3 * i / 10 for i in range(11)])
        axis = (pts[-1] - pts[-2]).normalized().lerp(Vector((0, 0, 1)), 0.6) + Vector((0, rng.uniform(0.25, 0.45), 0))
        cap = size * rng.uniform(0.04, 0.09)
        bell = [(cap * math.sin(t * math.pi / 2) ** 0.8, cap * 1.3 * (1 - t ** 1.6)) for t in (i / 12 for i in range(13))]
        glowing.append(lathe(f"cap{k}", bell, pts[-1], axis, [0.1 + 0.9 * (i / 12) ** 4 for i in range(13)]))
        glowing[-1]["emit"] = 0.16
        side, up = frame(axis)
        axis = axis.normalized()
        for g in range(14):
            spoke = side * math.cos(g * math.pi / 7) + up * math.sin(g * math.pi / 7)
            under = [(0.93 * cap * math.sin(t * math.pi / 2) ** 0.8, 0.8 * cap * (1 - t ** 1.6)) for t in (0.3 + 0.07 * i for i in range(10))]
            gills.append([pts[-1] + axis * h + spoke * r for r, h in under])
    body.append(threads("stems", stems, 0.007 * size, radii))
    glowing.append(threads("gills", gills, 0.0018))
    glowing[-1]["emit"] = 0.5
    return body, glowing
