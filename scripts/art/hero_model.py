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


def cap_parts(name, rng, cap, frame, stipe_r):
    off = Vector((rng.random() * 90, rng.random() * 90, rng.random() * 90))
    lobes = cap.lobes or (lambda a: 1.0)
    tear = cap.tear or (lambda a: 0.0)
    sag = cap.sag or (lambda a: 0.0)

    def local(t, a):
        tt = tear(a) + (1 - tear(a)) * t
        rf, zf = cap.prof(tt)
        r = cap.radius * lobes(a) * rf
        r *= 1 + 0.04 * n3(math.cos(a) * 2, math.sin(a) * 2, tt * 3, off) + 0.012 * n3(math.cos(a) * 9, math.sin(a) * 9, tt * 9, off)
        return r, cap.height * zf - sag(a) * (1 - tt) ** 3

    def top(t, a):
        r, z = local(t, a)
        return frame @ Vector((r * math.cos(a), r * math.sin(a), z))

    def under(r, a):
        rr, rz = local(0, a)
        f = min(1.0, max(0.0, (r - stipe_r) / max(1e-3, rr - stipe_r)))
        return cap.attach + (rz - cap.attach) * f ** 1.4, f, rr

    def underside(t, a):
        rr, _ = local(0, a)
        r = rr + (stipe_r * 0.9 - rr) * t
        return frame @ Vector((r * math.cos(a), r * math.sin(a), under(r, a)[0]))

    out = Hero()
    top_obj = grid(f"{name}-cap", 110, 400, top)
    out.parts.append(top_obj)
    out.caps.append(top_obj)
    if cap.pores:
        # Bolete pores: the underside itself glows, pitted like a sponge.
        und = grid(f"{name}-pores", 50, 400, underside, glow=lambda t, a: (1 - t) ** 0.7)
        displace(und, "VORONOI", 0.022, 0.018, mid=0.3)
        out.glowing.append(und)
        return out, top_obj, local
    und = grid(f"{name}-under", 40, 300, underside)
    out.dark.append(und)

    verts, faces, weights = [], [], []
    for g in range(cap.gills):
        if rng.random() < 0.12 * cap.ragged:
            continue
        a = 2 * math.pi * (g + rng.uniform(-0.4, 0.4) * cap.ragged) / cap.gills
        rr, _ = local(0, a)
        start = stipe_r * 1.15 if g % 3 == 0 else stipe_r + (rr - stipe_r) * rng.uniform(0.35, 0.65)
        end = rr * rng.uniform(0.93, 0.985)
        depth = cap.gill_depth * cap.radius * rng.uniform(1 - 0.4 * cap.ragged, 1 + 0.2 * cap.ragged)
        wave, phase = rng.uniform(0, 0.03) * cap.ragged, rng.random() * 6
        # Some gills glow less than their neighbours, so the underside reads as plates, not a lit disc.
        bright = rng.uniform(1 - 0.7 * cap.ragged, 1)
        base = len(verts)
        steps = 14
        for s in range(steps + 1):
            r = start + (end - start) * s / steps
            aa = a + wave * math.sin(r * 9 + phase) / max(r, 0.1)
            z, f, _ = under(r, aa)
            # Torn, uneven edges: the gill depth breaks up along its length.
            edge = 1 + cap.ragged * 0.5 * n3(r * 14, aa * 3, g * 0.37, off)
            d = depth * math.sin(math.pi * min(1.0, f) ** 0.7) * edge + 0.004
            x, y = r * math.cos(aa), r * math.sin(aa)
            verts += [tuple(frame @ Vector((x, y, z - 0.003))), tuple(frame @ Vector((x, y, z - d)))]
            weights += [f * bright, f * bright]
        for s in range(steps):
            i = base + 2 * s
            faces.append((i, i + 2, i + 3, i + 1))
    out.glowing.append(mesh_object(f"{name}-gills", verts, faces, weights))
    return out, top_obj, local


def stipe(name, rng, base, tip, radius, bulb=0.9, sharp=14, taper=0.25, bend=(0, 0), fibres=1.0, bands=0.0, rings=90):
    """A stipe from base to tip along a gentle curve, its surface streaked with long fibres and ridges."""
    off = Vector((rng.random() * 90, rng.random() * 90, 0))
    base, tip = Vector(base), Vector(tip)
    ctrl = (base + tip) / 2 + Vector((bend[0], bend[1], 0))
    length = (tip - base).length

    def point(t, a):
        c = base * (1 - t) ** 2 + ctrl * 2 * t * (1 - t) + tip * t * t
        r = radius * (1 + bulb * math.exp(-t * sharp)) * (1 + taper / 2 - taper * t)
        z = t * length
        streak = n3(math.cos(a) * 7, math.sin(a) * 7, z * 0.6, off)
        ridge = math.sin(a * 11 + 4 * n3(z * 1.3, 0, 0, off)) ** 2
        band = max(0.0, math.sin(z * 26 + 5 * n3(math.cos(a), math.sin(a), z, off))) ** 6
        r *= 1 + fibres * (0.05 * streak + 0.05 * ridge + 0.02 * n3(math.cos(a) * 20, math.sin(a) * 20, z * 3, off)) + bands * band
        return c + Vector((r * math.cos(a), r * math.sin(a), 0))

    obj = grid(name, rings, 160, point)
    displace(obj, "CLOUDS", 0.05, 0.006 * fibres)
    return obj, lambda t: base * (1 - t) ** 2 + ctrl * 2 * t * (1 - t) + tip * t * t


def skirt(name, rng, centre, radius, drop=0.24):
    """A torn ring hanging from the stipe."""
    off = Vector((rng.random() * 90, 0, 0))

    def point(t, a):
        r = radius * (1.05 + 1.3 * t ** 0.8)
        hang = drop * t * (1 + 0.6 * n3(math.cos(a) * 4, math.sin(a) * 4, 0, off))
        return Vector(centre) + Vector((r * math.cos(a), r * math.sin(a), -hang))

    return grid(name, 10, 120, point)


def blob(name, at, size, squash=0.5, rot=None):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=size, location=at)
    obj = bpy.context.object
    obj.name = name
    obj.scale = (1, 1, squash)
    if rot:
        obj.rotation_euler = rot
    displace(obj, "CLOUDS", size * 0.8, size * 0.5)
    return obj


def frame_at(centre, tilt=(0, 0)):
    return Matrix.Translation(Vector(centre)) @ Matrix.Rotation(tilt[0], 4, "X") @ Matrix.Rotation(tilt[1], 4, "Y")


def mushroom(name, rng, base, cap, centre, tilt=(0, 0), stipe_r=0.1, **stipe_kw):
    """A cap on a stipe, the stipe meeting the cap's underside."""
    frame = frame_at(centre, tilt)
    out, top, local = cap_parts(name, rng, cap, frame, stipe_r)
    tip = frame @ Vector((0, 0, cap.attach + 0.02))
    stem, path = stipe(f"{name}-stipe", rng, base, tip, stipe_r, **stipe_kw)
    out.parts.append(stem)
    return out, top, path


def dome(power=2.4, flare=0.0):
    return lambda t: (1 - t + 1e-3, (1 - (1 - t) ** power) ** 0.5 - flare * (1 - t) ** 6)


def ragged_rim(rng, amount, notches=4):
    off = Vector((rng.random() * 90, 0, 0))
    cuts = [(rng.uniform(0, 2 * math.pi), rng.uniform(0.08, 0.2)) for _ in range(notches)]
    return lambda a: amount * abs(n3(math.cos(a) * 6, math.sin(a) * 6, 0, off)) + sum(0.12 * bump(a, c, w) for c, w in cuts)


def parasol(seed):
    """Tall and slender: a wide flat cap with a central knob, coarse scales, a fringed rim, and a ring."""
    rng = random.Random(seed)
    knob = lambda t: (1 - t + 1e-3, 0.62 * (1 - (1 - t) ** 2) ** 0.5 + 0.4 * math.exp(-(((1 - t) / 0.2) ** 2)) - 0.12 * (1 - t) ** 6)
    cap = Cap(1.05, 0.34, knob, attach=0.02, tear=ragged_rim(rng, 0.07, 6), gills=320, ragged=0.4)
    hero, top, path = mushroom("parasol", rng, (0, 0, 0), cap, (0.02, 0, 2.78), (0.03, -0.04), 0.075, bulb=1.4, bend=(0.12, 0), bands=0.05)
    displace(top, "VORONOI", 0.085, 0.05, mid=0.35)
    hero.parts.append(skirt("parasol-ring", rng, path(0.74), 0.075 * 0.95))
    return hero


def bolete(seed):
    """Squat and heavy: a fat dome on a barrel stipe, its skin crazed into plates, pores glowing beneath."""
    rng = random.Random(seed)
    cap = Cap(1.02, 0.66, dome(2.0, 0.1), attach=0.08, pores=True)
    hero, top, _ = mushroom("bolete", rng, (0, 0, 0), cap, (0, 0, 1.42), (0.05, 0.06), 0.3, bulb=0.25, sharp=3, taper=-0.25, fibres=0.6)
    displace(top, "VORONOI", 0.16, 0.06, mid=0.55, crackle=True)
    displace(top, "CLOUDS", 0.03, 0.01)
    hero.parts.append(blob("bolete-foot", (0.05, 0.02, 0.02), 0.42, 0.3))
    return hero


SPECIES = {f.__name__: f for f in (parasol, bolete)}
