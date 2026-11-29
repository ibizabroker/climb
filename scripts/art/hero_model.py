"""The hero mushrooms' geometry for `hero-fungi.py`: a sculpted cap over gills, a ridged stipe, ring, and volva."""
import math
import random

import bpy
from mathutils import Vector, noise


def lathe(name, profile, segments, wobble):
    """A surface of revolution through (radius, z) points, each vertex pushed out by wobble(angle, z)."""
    verts, faces = [], []
    for r, z in profile:
        for i in range(segments):
            a = 2 * math.pi * i / segments
            rr = r + wobble(a, z, r)
            verts.append((rr * math.cos(a), rr * math.sin(a), z))
    for j in range(len(profile) - 1):
        for i in range(segments):
            k = (i + 1) % segments
            faces.append((j * segments + i, j * segments + k, (j + 1) * segments + k, (j + 1) * segments + i))
    return mesh_object(name, verts, faces)


def mesh_object(name, verts, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build(seed, radius, height, flare, stipe_r, length, ring, spots):
    rng = random.Random(seed)
    off = Vector((rng.random() * 50, rng.random() * 50, 0))
    under = lambda r: 0.1 * height * (1 - (r / radius) ** 2) - flare * 0.4 * (r / radius) ** 6

    def cap_wobble(a, z, r):
        p = Vector((math.cos(a) * 2.2, math.sin(a) * 2.2, z * 3)) + off
        return r * (0.05 * noise.noise(p) + 0.018 * noise.noise(p * 4.0))

    dome = []
    for j in range(41):
        t = j / 40
        r = radius * (1 - t) + 1e-3
        z = height * (1 - (1 - t) ** 2.4) ** 0.5 - flare * (1 - t) ** 6
        dome.append((r, z))
    cap = lathe("cap", dome, 160, cap_wobble)
    underside = lathe("underside", [(radius * (1 - j / 20) + 1e-3, under(radius * (1 - j / 20))) for j in range(21)], 160, cap_wobble)

    gill_verts, gill_faces = [], []
    count = 280
    for g in range(count):
        a = 2 * math.pi * (g + rng.random() * 0.3) / count
        start = stipe_r * 1.2 if g % 3 == 0 else radius * (0.35 + 0.25 * rng.random())
        base = len(gill_verts)
        steps = 10
        for s in range(steps + 1):
            r = start + (radius * 0.97 - start) * s / steps
            depth = 0.09 * height * math.sin(math.pi * min(1, (r - stipe_r) / (radius - stipe_r)) ** 0.7) + 0.004
            x, y = r * math.cos(a), r * math.sin(a)
            gill_verts += [(x, y, under(r) - 0.002), (x, y, under(r) - depth)]
        for s in range(steps):
            i = base + 2 * s
            gill_faces.append((i, i + 2, i + 3, i + 1))
    gills = mesh_object("gills", gill_verts, gill_faces)

    def stipe_wobble(a, z, r):
        ridges = 0.08 * math.sin(a * 9 + noise.noise(Vector((z * 1.5, 0, 0)) + off) * 4) ** 2
        return r * (ridges + 0.06 * noise.noise(Vector((math.cos(a), math.sin(a), z * 2)) + off))

    stem = []
    for j in range(61):
        t = j / 60
        z = -length + t * (length + under(stipe_r))
        r = stipe_r * (1 + 0.9 * math.exp(-t * 14)) * (1.15 - 0.25 * t)
        stem.append((r, z))
    stipe = lathe("stipe", stem, 64, stipe_wobble)
    parts = [cap, underside, gills, stipe]

    if ring:
        rz = -length * (1 - ring)
        skirt = [(stipe_r * (1.05 + 1.4 * t ** 0.8), rz - 0.25 * t) for t in [i / 8 for i in range(9)]]
        parts.append(lathe("ring", skirt, 64, lambda a, z, r: r * 0.12 * noise.noise(Vector((math.cos(a) * 3, math.sin(a) * 3, 0)) + off)))
    volva = [(stipe_r * (2.0 - 0.5 * t), -length - 0.02 + 0.16 * t) for t in [i / 6 for i in range(7)]]
    parts.append(lathe("volva", volva, 48, lambda a, z, r: r * 0.15 * noise.noise(Vector((math.cos(a) * 4, math.sin(a) * 4, z)) + off)))

    glowing = [gills]
    for i in range(spots):
        a = rng.uniform(-1.3, 1.3) - math.pi / 2
        t = rng.uniform(0.15, 0.75)
        r = radius * (1 - t)
        z = height * (1 - (1 - t) ** 2.4) ** 0.5
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.022 + 0.018 * rng.random(), location=(r * math.cos(a), r * math.sin(a), z))
        glowing.append(bpy.context.object)
    return parts, glowing
