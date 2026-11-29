"""The hero mushrooms' geometry for `hero-fungi.py`: one builder per species, each standing on z = 0.

Every builder returns a `Hero`: the body parts, the dark surfaces under the caps, the parts that glow, and the caps
(so the renderer can tell the game where each card's cap sits). Glowing meshes carry a per-vertex `glow` weight.
"""
import math
import random
from dataclasses import dataclass, field

import bpy
from mathutils import Matrix, Vector, noise


@dataclass
class Hero:
    parts: list = field(default_factory=list)
    dark: list = field(default_factory=list)
    glowing: list = field(default_factory=list)
    caps: list = field(default_factory=list)

    def add(self, other):
        for name in ("parts", "dark", "glowing", "caps"):
            getattr(self, name).extend(getattr(other, name))


def mesh_object(name, verts, faces, glow=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = True
    if glow is not None:
        mesh.attributes.new("glow", "FLOAT", "POINT").data.foreach_set("value", glow)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def grid(name, rings, segments, point, glow=None):
    """A closed-around surface: point(u, a) for u in [0, 1] across rings and angle a around."""
    verts, weights = [], []
    for j in range(rings):
        u = j / (rings - 1)
        for i in range(segments):
            a = 2 * math.pi * i / segments
            verts.append(tuple(point(u, a)))
            if glow:
                weights.append(glow(u, a))
    faces = []
    for j in range(rings - 1):
        for i in range(segments):
            k = (i + 1) % segments
            faces.append((j * segments + i, j * segments + k, (j + 1) * segments + k, (j + 1) * segments + i))
    return mesh_object(name, verts, faces, weights if glow else None)


def displace(obj, kind, size, strength, mid=0.5, crackle=False, depth=2):
    """Real displacement along the normals, so scales, cracks and pits change the silhouette and catch the light."""
    tex = bpy.data.textures.new(f"{obj.name}-{kind}", kind)
    tex.noise_scale = size
    if kind == "VORONOI":
        tex.distance_metric = "DISTANCE"
        # F2 - F1 is near zero along cell borders, so the borders sink into cracks between raised plates.
        tex.weight_1, tex.weight_2 = (-1.0, 1.0) if crackle else (1.0, 0.0)
        tex.noise_intensity = 2.0 if crackle else 1.0
    else:
        tex.noise_depth = depth
    mod = obj.modifiers.new(kind, "DISPLACE")
    mod.texture = tex
    mod.texture_coords = "LOCAL"
    mod.direction = "NORMAL"
    mod.strength = strength
    mod.mid_level = mid
    return mod


def bump(a, centre, width):
    """1 at angle `centre`, falling smoothly to 0 at `width` radians either side."""
    d = math.atan2(math.sin(a - centre), math.cos(a - centre)) / width
    return max(0.0, 1 - d * d) ** 2


def n3(x, y, z, off):
    return noise.noise(Vector((x, y, z)) + off)


@dataclass
class Cap:
    """A cap in its own frame, apex up. prof(t) gives (radius, height) fractions, t = 0 at the rim and 1 at the apex."""
    radius: float
    height: float
    prof: object
    attach: float
    lobes: object = None
    tear: object = None
    sag: object = None
    gills: int = 260
    gill_depth: float = 0.08
    ragged: float = 0.3
    pores: bool = False
