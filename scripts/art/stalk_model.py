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


def stipe(seed, radius, period, rows=900, segments=900):
    """A stipe from z = -0.2 to 1.2 periods: bundles of fibres meandering along it, split by deep grooves, with lumps.
    Every term wraps once a period, so the window from 0 to one period tiles."""
    rng = random.Random(seed)
    fibres = Periodic(rng, 130, 5, 2)
    strands = Periodic(rng, 38, 3, 2)
    bundles = Periodic(rng, 9, 2, 2)
    lumps = Periodic(rng, 5, 2, 2)
    tone = Periodic(rng, 9, 4, 3)
    phase = [rng.random() * 6.28 for _ in range(4)]
    z = np.linspace(-0.2, 1.2, rows) * period
    a = np.linspace(0, 2 * math.pi, segments, endpoint=False)
    A, Z = np.meshgrid(a, z)
    w = Z / period
    # Fibres twist one way then back, so they read as grown rather than combed straight.
    twist = 0.12 * np.sin(2 * math.pi * w + phase[0]) + 0.05 * np.sin(4 * math.pi * w + phase[1])
    u = ((A + twist) / (2 * math.pi)) % 1
    groove = 1 - np.abs(2 * bundles(u, w) - 1)
    r = radius * (1 + 0.04 * np.sin(2 * math.pi * w + phase[2]) + 0.02 * np.sin(6 * math.pi * w + phase[3])
                  + 0.18 * (lumps(u, w) - 0.5) - 0.035 * np.abs(2 * fibres(u, w) - 1)
                  - 0.05 * np.abs(2 * strands(u, w) - 1) ** 0.6 - 0.16 * groove ** 4)
    sway = 0.02 * radius * np.sin(4 * math.pi * w + phase[1])
    verts = np.stack([r * np.cos(A) + sway, r * np.sin(A), Z], axis=-1).reshape(-1, 3)
    colors = (0.5 + 0.7 * tone(u, w) - 0.4 * groove ** 2).reshape(-1)
    return mesh_object("stipe", verts, grid_faces(rows, segments, True), colors)
