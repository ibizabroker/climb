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
    moss: list = field(default_factory=list)
    # Dark surfaces that face the climber, such as a trumpet's hollow mouth. The game keeps them out from behind the column.
    mouth: list = field(default_factory=list)
    # Emission of the glowing parts. A cap whose gills face the camera edge to edge needs less, or its underside
    # saturates to a flat band in the game.
    glow: float = 1.2
    # Albedo of the glowing parts in the glow pass. Dense gills light each other, which evens out a stained underside,
    # so the stained caps take a low one.
    glow_albedo: float = 0.6
    # Emission of a glowing part's darkest vertices, as a fraction of `glow`. The card stores light sRGB-encoded, so a
    # floor of 0.05 already reads as a quarter lit in the game, and a stained cap's shadows need a lower one.
    glow_floor: float = 0.05
    # Power, per square unit of cap radius, of a light under each cap that lights only the haze. Dim, stained or edge-on gills
    # cast too faint a cone on their own.
    cone: float = 0.0

    def add(self, other):
        for name in ("parts", "dark", "glowing", "caps", "moss", "mouth"):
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
    # Radial grooves running in from the rim, as fine as `striate` times the radius deep.
    striate: float = 0.0
    # How much of the gill light old age takes away: spore-stained patches, dark sectors of gills, and a deep shadowed
    # recess around the stipe, so a tilted underside shows plates and shadows instead of one lit plane.
    stain: float = 0.0
    # Pores only: growth zones ringing the underside, and a speckle of pore mouths, so a shelf seen almost edge-on
    # shows banded, pitted pores instead of one flat lit plane.
    zones: int = 0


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
        groove = math.sin(a * cap.gills / 4 + 3 * n3(math.cos(a) * 3, math.sin(a) * 3, t * 2, off)) ** 2
        z -= cap.striate * cap.radius * min(1.0, t * 8) * (1 - t) ** 2 * groove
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
    cone_source(top_obj, frame @ Matrix.Translation((0, 0, min(cap.attach, local(0, 0)[1]) - 0.02)), cap.radius)
    out.parts.append(top_obj)
    out.caps.append(top_obj)
    def spores(x, y):
        """1 on clean gills, down to 1 - stain inside the spore-stained patches."""
        s = n3(x * 3.5 / cap.radius, y * 3.5 / cap.radius, 11, off) + 0.5 * n3(x * 9 / cap.radius, y * 9 / cap.radius, 13, off)
        return 1 - cap.stain * min(1.0, max(0.0, (s + 0.1) / 0.25))

    if cap.pores:
        # Bolete pores: the underside itself glows, pitted like a sponge.
        def pore_glow(t, a):
            if not cap.zones:
                return (1 - t) ** 0.7
            rr, _ = local(0, a)
            r = rr + (stipe_r * 0.9 - rr) * t
            x, y = r * math.cos(a), r * math.sin(a)
            zone = 0.5 + 0.5 * math.cos(2 * math.pi * cap.zones * t + 2.5 * n3(x * 2, y * 2, 21, off))
            speck = min(1.0, max(0.0, 0.5 + 1.5 * n3(x * 70, y * 70, 23, off)))
            return (1 - t) ** 0.7 * (0.35 + 0.65 * zone) * (0.65 + 0.35 * speck) * spores(x, y)

        und = grid(f"{name}-pores", 120 if cap.zones else 50, 400, underside, glow=pore_glow)
        displace(und, "VORONOI", 0.022, 0.018, mid=0.3)
        out.glowing.append(und)
        return out, top_obj, local
    # The flesh between the gills glows faintly too, so the gaps between plates don't cut the lit rim into teeth.

    def sector(a):
        """Runs of neighbouring gills that glow together, then a darker run, so the plates read as ribs."""
        return 1 - cap.stain * 0.9 * min(1.0, max(0.0, 0.5 + 2.5 * n3(math.cos(a) * 9, math.sin(a) * 9, 17, off)))

    def flesh(t, a):
        rr, _ = local(0, a)
        r = rr + (stipe_r * 0.9 - rr) * t
        return 0.12 * (1 - t) ** (0.7 + 2 * cap.stain) * spores(r * math.cos(a), r * math.sin(a))

    out.glowing.append(grid(f"{name}-under", 40, 300, underside, glow=flesh))

    # The gills end along one wandering line, and their free edges hang by a noise that neighbouring gills share, so
    # the lit underside ends in a soft, uneven fringe. Noise per gill made a saw-toothed edge where the front gills
    # hang below the rim.
    reach = lambda a: 0.95 + 0.025 * n3(math.cos(a) * 4, math.sin(a) * 4, 7, off)
    hang = lambda x, y: 1 + cap.ragged * 0.4 * n3(x * 2.5 / cap.radius, y * 2.5 / cap.radius, 3, off)
    verts, faces, weights = [], [], []
    for g in range(cap.gills):
        if rng.random() < 0.05 * cap.ragged:
            continue
        a = 2 * math.pi * (g + rng.uniform(-0.15, 0.15) * cap.ragged) / cap.gills
        rr, _ = local(0, a)
        start = stipe_r * 1.15 if g % 3 == 0 else stipe_r + (rr - stipe_r) * rng.uniform(0.35, 0.65)
        end = rr * reach(a)
        depth = cap.gill_depth * cap.radius * (rng.uniform(1 - 0.5 * cap.stain, 1 + cap.stain) if cap.stain else 1)
        wave, phase = rng.uniform(0, 0.03) * cap.ragged, rng.random() * 6
        # Some gills glow less than their neighbours, so the underside reads as plates, not a lit disc.
        bright = rng.uniform(1 - 0.7 * cap.ragged, 1)
        base = len(verts)
        steps = 14
        for s in range(steps + 1):
            r = start + (end - start) * s / steps
            aa = a + wave * math.sin(r * 9 + phase) / max(r, 0.1)
            z, f, _ = under(r, aa)
            x, y = r * math.cos(aa), r * math.sin(aa)
            d = depth * hang(x, y) * math.sin(math.pi * min(1.0, f) ** 0.7) + 0.004
            verts += [tuple(frame @ Vector((x, y, z - 0.003))), tuple(frame @ Vector((x, y, z - d)))]
            # The free edge glows dimmer than the root, so the fringe fades out instead of ending on a bright line.
            lit = f ** (1 + 2 * cap.stain) * bright * sector(aa) * spores(x, y)
            weights += [lit, lit * 0.3]
        for s in range(steps):
            i = base + 2 * s
            faces.append((i, i + 2, i + 3, i + 1))
    out.glowing.append(mesh_object(f"{name}-gills", verts, faces, weights))
    return out, top_obj, local


def cone_source(cap, at, radius):
    """Where the renderer puts the haze light under `cap`: a disc of `radius` at `at`, shining down its -Z."""
    cap["cone_at"] = [v for row in at for v in row]
    cap["cone_radius"] = radius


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
        # Each fibre wanders on its own, so lit ridges never run as straight, parallel lines.
        ridge = math.sin(a * 11 + 4 * n3(math.cos(a) * 1.5, math.sin(a) * 1.5, z * 1.3, off)) ** 2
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


def blob(name, at, size, squash=0.5, rot=None, detail=2, lumps=0.5):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=size, location=at)
    obj = bpy.context.object
    obj.name = name
    obj.scale = (1, 1, squash)
    if rot:
        obj.rotation_euler = rot
    displace(obj, "CLOUDS", size * 0.8, size * lumps)
    return obj


def warts(name, rng, cap, count, size, reach=(0.15, 0.85)):
    """Warts, scales or torn veil on a cap's grid (`cap_parts`), between `reach` fractions from rim to apex. They break
    the cap's outline as well as its surface, so the cap reads rough even where the card shows only its silhouette."""
    rows, segs = 110, 400
    out = []
    for k in range(count):
        v = cap.data.vertices[int(rng.uniform(*reach) * (rows - 1)) * segs + rng.randrange(segs)]
        at = v.co + v.normal * size * 0.25
        out.append(blob(f"{name}-wart{k}", at, size * rng.uniform(0.5, 1.3), rng.uniform(0.35, 0.6), v.normal.to_track_quat("Z", "Y").to_euler()))
    return out


def moss(name, rng, objs, count, size, up=0.2):
    """Moss over the upward faces of `objs`: low, overlapping cushions furred with fine strands, so a mound or a stump
    reads as overgrown. Round cushions alone read as pebbles up close."""
    bpy.context.view_layer.update()
    spots = []
    for obj in objs:
        to_world, turn = obj.matrix_world, obj.matrix_world.to_3x3()
        for v in list(obj.data.vertices)[::3]:
            n = (turn @ v.normal).normalized()
            if n.z > up:
                spots.append((to_world @ v.co, n))
    out = []
    curve = bpy.data.curves.new(f"{name}-fuzz", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = size * 0.035
    curve.bevel_resolution = 0
    for k in range(count):
        at, n = rng.choice(spots)
        grain, squash = size * rng.uniform(0.7, 1.5), rng.uniform(0.12, 0.2)
        turn = n.to_track_quat("Z", "Y")
        out.append(blob(f"{name}-moss{k}", at, grain, squash, turn.to_euler(), lumps=0.12))
        for _ in range(40):
            rho, th = rng.random() ** 0.5 * 0.95, rng.uniform(0, 2 * math.pi)
            h = squash * math.sqrt(1 - rho * rho)
            root = Vector((rho * math.cos(th), rho * math.sin(th), h * 0.8)) * grain
            # Along the cushion's surface normal, leaning at random: a fuzz, not a brush.
            way = Vector((rho * math.cos(th), rho * math.sin(th), h / squash**2)).normalized()
            way = (way + Vector((rng.gauss(0, 0.5), rng.gauss(0, 0.5), 0.3))).normalized()
            reach = grain * rng.uniform(0.35, 0.9)
            spline = curve.splines.new("POLY")
            spline.points.add(2)
            for s, pt in enumerate(spline.points):
                u = s / 2
                local = root + way * reach * u - Vector((0, 0, 0.25 * reach * u * u))
                pt.co = (*(at + turn @ local), 1)
                pt.radius = 1 - 0.8 * u
    fuzz = bpy.data.objects.new(curve.name, curve)
    bpy.context.scene.collection.objects.link(fuzz)
    return out + [fuzz]


def rootlets(name, rng, objs, count, length, radius):
    """Thin roots leaving the foot of `objs` outward over the ground, thick where they leave and tapering into it."""
    bpy.context.view_layer.update()
    feet = []
    for obj in objs:
        to_world, turn = obj.matrix_world, obj.matrix_world.to_3x3()
        for v in obj.data.vertices:
            p, n = to_world @ v.co, (turn @ v.normal).normalized()
            if 0.02 < p.z < 0.12 and abs(n.z) < 0.5:
                feet.append((p, math.atan2(n.y, n.x)))
    out = []
    for k in range(count):
        start, a = rng.choice(feet)
        far = length * rng.uniform(0.5, 1.2)
        curl = rng.uniform(-2.0, 2.0)
        curve = bpy.data.curves.new(f"{name}-root{k}", "CURVE")
        curve.dimensions = "3D"
        curve.bevel_depth = radius * rng.uniform(0.6, 1.3)
        curve.bevel_resolution = 2
        spline = curve.splines.new("POLY")
        steps = 16
        spline.points.add(steps)
        x, y = start.x, start.y
        for s, pt in enumerate(spline.points):
            u = s / steps
            pt.co = (x, y, start.z * (1 - u) ** 1.5 - 0.03 * u + 0.02 * math.sin(math.pi * u), 1)
            pt.radius = (1 - u) ** 0.8 + 0.05
            heading = a + curl * u * u + 1.2 * n3(x * 9, y * 9, k * 3.1, Vector((0, 0, 0)))
            x, y = x + far / steps * math.cos(heading), y + far / steps * math.sin(heading)
        obj = bpy.data.objects.new(curve.name, curve)
        bpy.context.scene.collection.objects.link(obj)
        out.append(obj)
    return out


def sprouts(name, rng, spots):
    """Tiny mushrooms, (base, height, cap radius, lean) each, their gills lit, on a mound or a stump."""
    out = Hero()
    for k, (base, height, r, lean) in enumerate(spots):
        cap = Cap(r, r * 0.6, dome(1.8, 0.1), attach=r * 0.08, tear=ragged_rim(rng, 0.03, 1), gills=40, gill_depth=0.1, ragged=0.4)
        centre = Vector(base) + Vector((lean * height, 0, height))
        part, _, _ = mushroom(f"{name}-sprout{k}", rng, base, cap, tuple(centre), (0, lean * 0.8), r * 0.18, bulb=0.5, sharp=6, taper=0.2, fibres=0.3)
        part.caps.clear()
        out.add(part)
    return out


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
    cuts = [(rng.uniform(0, 2 * math.pi), rng.uniform(0.2, 0.35)) for _ in range(notches)]
    # Smooth in angle: an abs() of the noise made cusps, and the lit underside showed through them as teeth.
    return lambda a: amount * (0.5 + 0.5 * n3(math.cos(a) * 5, math.sin(a) * 5, 0, off)) + sum(0.12 * bump(a, c, w) for c, w in cuts)


def parasol(seed):
    """Tall and slender: a wide flat cap with a central knob, coarse scales, a fringed rim, and a ring."""
    rng = random.Random(seed)
    knob = lambda t: (1 - t + 1e-3, 0.62 * (1 - (1 - t) ** 2) ** 0.5 + 0.4 * math.exp(-(((1 - t) / 0.2) ** 2)) - 0.12 * (1 - t) ** 6)
    cap = Cap(1.05, 0.34, knob, attach=0.02, tear=ragged_rim(rng, 0.07, 6), gills=320, ragged=0.4, striate=0.03)
    hero, top, path = mushroom("parasol", rng, (0, 0, 0), cap, (0.02, 0, 2.78), (0.03, -0.04), 0.075, bulb=1.4, bend=(0.12, 0), bands=0.05)
    displace(top, "VORONOI", 0.085, 0.05, mid=0.35)
    hero.parts.append(skirt("parasol-ring", rng, path(0.74), 0.075 * 0.95))
    hero.glow = 0.5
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


def cluster(seed):
    """Three caps and a youngster from one root, leaning apart, their rims split."""
    rng = random.Random(seed)
    hero = Hero()
    root = (0.05, 0.05, 0)
    for i, (cx, cy, cz, r, tilt) in enumerate([(-0.52, 0.05, 2.42, 0.56, (0.08, -0.32)), (0.55, -0.12, 1.92, 0.46, (-0.05, 0.36)), (0.1, 0.3, 2.95, 0.38, (0.15, 0.08)), (0.32, -0.28, 0.72, 0.2, (0, 0.3))]):
        cap = Cap(r, r * 0.75, dome(1.7, 0.18), attach=0.03 * r / 0.5, tear=ragged_rim(rng, 0.04, 2), gills=200, ragged=0.6, striate=0.04)
        base = (root[0] + cx * 0.15, root[1] + cy * 0.15, 0)
        part, top, _ = mushroom(f"cluster{i}", rng, base, cap, (cx, cy, cz), tilt, 0.055 + 0.07 * r, bulb=0.6, bend=(-cx * 0.15, 0))
        displace(top, "VORONOI", 0.07 * r, 0.035 * r, mid=0.6, crackle=True)
        displace(top, "CLOUDS", 0.06, 0.02 * r)
        hero.parts += warts(f"cluster{i}", rng, top, int(40 * r), 0.07 * r, (0.3, 0.95))
        if r < 0.3:
            # The youngster at the foot is not a cap the game frames.
            part.caps.clear()
        hero.add(part)
    hero.parts.append(blob("cluster-root", (0.06, 0.06, 0.05), 0.3, 0.45))
    return hero


def funnel(seed):
    """A trumpet: a long narrow horn flaring into a bell, its wavy rim rolled into a thick lit lip and tipped toward the
    climber so the dark hollow mouth shows, a few soft ridges fading down the bell's outside."""
    rng = random.Random(seed)
    off = Vector((rng.random() * 90, 0, 0))
    # The bell is narrower than the card, so in the near layer its dark mouth fits beside the column.
    sr, rim_z, join_z, radius = 0.13, 2.92, 1.6, 0.66
    lobes = lambda a: radius * (1 + 0.09 * math.sin(5 * a + 1.3) + 0.06 * n3(math.cos(a) * 3, math.sin(a) * 3, 0, off))
    wave = lambda a: rim_z + 0.09 * math.sin(4 * a + 0.4) + 0.04 * n3(math.cos(a) * 5, math.sin(a) * 5, 1, off)
    # Tipped toward the camera about the horn's foot, so the bell's mouth opens into an ellipse with the dark hollow
    # inside. Seen level, the flared outside alone read as a fan of rays.
    tip = Matrix.Translation((0, 0, join_z)) @ Matrix.Rotation(0.26, 4, "X") @ Matrix.Translation((0, 0, -join_z))

    def outer_rz(f, a):
        """The horn stays narrow for most of its height and flares only near the rim, as a trumpet's bell does."""
        # The horn's foot matches the stipe's tip, so no collar shows where they meet.
        r = sr * 0.95 + (lobes(a) - sr * 0.95) * f**2.4
        return r, join_z + (wave(a) - join_z) * (1 - (1 - f) ** 1.5)

    def normal(f, a):
        """The outer surface's normal in (r, z), pointing into the horn."""
        r, z = outer_rz(f, a)
        r2, z2 = outer_rz(min(1, f + 0.01), a)
        ln = math.hypot(z2 - z, r2 - r) or 1
        return -(z2 - z) / ln, (r2 - r) / ln

    def wall(f, a, depth):
        r, z = outer_rz(f, a)
        nr, nz = normal(f, a)
        r, z = r + nr * depth, z + nz * depth
        return Vector((r * math.cos(a), r * math.sin(a), z))

    thick = lambda f: 0.06 + 0.04 * (1 - f)

    def inner(t, a):
        if t == 1:
            _, z = outer_rz(0.2, a)
            return Vector((0, 0, z + 0.06))
        f = 1 - 0.8 * t
        return wall(f, a, thick(f)) + Vector((0, 0, 0.012 * math.sin(f * 40)))

    def outer(t, a):
        return wall(1 - t, a, 0)

    def lip(t, a):
        """The rim rolled inward: a half round from the outside over to the inside wall."""
        r0, z0 = outer_rz(1, a)
        r1, z1 = outer_rz(0.99, a)
        ln = math.hypot(r0 - r1, z0 - z1) or 1
        out_r, out_z = (r0 - r1) / ln, (z0 - z1) / ln
        nr, nz = normal(1, a)
        th = thick(1)
        c = 0.6 * th
        r = r0 + nr * c * (1 - math.cos(math.pi * t)) + out_r * c * 1.4 * math.sin(math.pi * t)
        z = z0 + nz * c * (1 - math.cos(math.pi * t)) + out_z * c * 1.4 * math.sin(math.pi * t)
        return Vector((r * math.cos(a), r * math.sin(a), z))

    hero = Hero()
    top = grid("funnel-inner", 110, 400, inner)
    displace(top, "CLOUDS", 0.05, 0.02)
    # The hollow is in the dark like gills are, so the mouth reads as a dark opening inside the lit lip, not a lid.
    hero.dark.append(top)
    hero.caps.append(top)
    hero.mouth.append(top)
    cone_source(top, tip @ Matrix.Translation((0, 0, join_z + 0.55)), radius * 0.7)
    # The bell's outside glows softly where it flares and fades to dark down the horn, so at game scale it reads as
    # one lit bell on a dark horn; the thick rolled lip glows brightest of all and draws the mouth's outline. A bright
    # horn full of ridges read as a curtain of strands.
    sheen = lambda t, a: 0.22 * max(0.0, 1 - t / 0.45) ** 2.5 + 0.35 * max(0.0, 1 - t / 0.06) ** 2
    hero.glowing.append(grid("funnel-outer", 80, 400, outer, glow=sheen))
    hero.glowing.append(grid("funnel-lip", 10, 400, lip, glow=lambda t, a: (0.6 * math.sin(math.pi * min(1, t * 1.4)) + 0.6 * (1 - t) + 0.3) * (0.8 + 0.2 * n3(math.cos(a) * 6, math.sin(a) * 6, 5, off))))
    verts, faces, weights = [], [], []

    def ridge(path, bright, seed):
        """A ridge standing off the outer surface along `path`, a list of (f, angle) from the stipe up to the rim."""
        base = len(verts)
        for s, (f, a) in enumerate(path):
            r, z = outer_rz(f, a)
            r2, z2 = outer_rz(min(1, f + 0.01), a)
            # Ridges stand out along the outer surface's normal.
            nr, nz = -(z2 - z), (r2 - r)
            ln = math.hypot(nr, nz) or 1
            # Tall where the trumpet flares, sinking into the surface over the last stretch at either end.
            u = s / (len(path) - 1)
            ends = min(1.0, 0.2 + u * 6, (1 - u) * 8)
            d = 0.022 * math.sin(math.pi * min(1, f) ** 0.6) * ends * (1 + 0.6 * n3(f * 12, seed, 0, off)) + 0.003
            p = Vector((r * math.cos(a), r * math.sin(a), z))
            q = p + Vector((nr / ln * math.cos(a), nr / ln * math.sin(a), nz / ln)) * -d
            verts.extend([tuple(p), tuple(q)])
            # Dim toward the stipe, flickering along the ridge, and dimmer at the sides where ridges seen edge-on
            # pile up into a bright comb.
            facing = 0.5 - 0.5 * math.sin(a)
            w = 0.35 * f**4 * bright * (0.65 + 0.35 * n3(f * 5, seed * 1.7, 2, off)) * (0.6 + 0.4 * facing) * ends ** 0.5
            weights.extend([w, w * 0.6])
        for s in range(len(path) - 1):
            k = base + 2 * s
            faces.append((k, k + 2, k + 3, k + 1))

    # A few ridges at uneven spacing on the bell only, bending together in a flow that wanders around the trumpet,
    # some forking on the way up and some ending short of the rim. Evenly spaced straight ridges read as a comb, and
    # ridges down the whole horn as a curtain.
    flow = lambda a, f: 0.9 * f ** 1.3 * n3(math.cos(a) * 1.8, math.sin(a) * 1.8, 4, off) + 0.12 * n3(math.cos(a) * 5, math.sin(a) * 5, f * 3, off)
    angles = [rng.uniform(0, 1)]
    while angles[-1] < angles[0] + 2 * math.pi - 0.1:
        angles.append(angles[-1] + 2 * math.pi / 26 * rng.choice((0.5, 0.7, 0.9, 1.1, 1.4, 1.8)))
    steps = 24
    for g, a0 in enumerate(angles[:-1]):
        start, end = rng.uniform(0.5, 0.65), rng.uniform(0.9, 0.99)
        bright = rng.uniform(0.55, 1)
        own = rng.uniform(-0.15, 0.15)
        trunk = lambda f, a0=a0, own=own: a0 + flow(a0, f) + own * f
        fork = rng.uniform(0.68, 0.8) if rng.random() < 0.4 else None
        split = rng.choice((-1, 1)) * rng.uniform(0.05, 0.1)
        if fork is None:
            ridge([(f, trunk(f)) for f in (start + (end - start) * s / steps for s in range(steps + 1))], bright, g)
        else:
            # The ridge splits in two, the halves easing apart above the fork.
            lower = [start + (fork - start) * s / 8 for s in range(9)]
            upper = [fork + (end - fork) * s / 16 for s in range(1, 17)]
            apart = lambda f: ((f - fork) / (end - fork)) ** 0.7
            ridge([(f, trunk(f)) for f in lower] + [(f, trunk(f) + split * 0.4 * apart(f)) for f in upper], bright, g)
            ridge([(fork, trunk(fork))] + [(f * 0.97 + 0.03 * end, trunk(f) - split * 0.6 * apart(f)) for f in upper], bright * 0.8, g + 0.5)
    hero.glowing.append(mesh_object("funnel-ridges", verts, faces, weights))
    for obj in hero.glowing + hero.dark:
        obj.matrix_world = tip
    stem, _ = stipe("funnel-stipe", rng, (0, 0, 0), (0, 0, join_z + 0.02), sr, bulb=0.8, sharp=10, taper=0.1, bend=(-0.1, 0))
    # The stipe takes the horn's dark flesh and its low albedo in both passes, so no tone step marks where they meet.
    hero.dark.append(stem)
    # Ridges facing the camera edge to edge saturate the horn into one flat band at the default emission.
    hero.glow, hero.glow_albedo, hero.glow_floor, hero.cone = 0.6, 0.12, 0.005, 40
    return hero


def bracket(seed):
    """A broken giant stipe, snapped off high, with shelf brackets stacked up both sides."""
    rng = random.Random(seed)
    off = Vector((rng.random() * 90, 0, 0))
    sr, height = 0.3, 3.0

    # Old wood swells and pinches along its height, knotted by burls, and wavers off plumb, so neither side of the
    # trunk reads as a ruled line against the sky.
    burls = [(rng.uniform(0, 2 * math.pi), rng.uniform(0.3, 2.6), rng.uniform(0.1, 0.22)) for _ in range(7)]
    burls += [(rng.uniform(-0.5, 0.5), z, rng.uniform(0.12, 0.2)) for z in (0.7, 1.5, 2.2)]

    def trunk(t, a):
        snap = 0.32 * abs(n3(math.cos(a) * 2.5, math.sin(a) * 2.5, 0, off)) + 0.18 * bump(a, 1.0, 0.5)
        z = t * (height - snap)
        r = sr * (1 + 0.7 * math.exp(-t * 9)) * (1.05 - 0.15 * t)
        r *= 1 + 0.08 * n3(math.cos(a) * 9, math.sin(a) * 9, z * 0.5, off) + 0.05 * math.sin(a * 17 + 3 * n3(math.cos(a) * 1.5, math.sin(a) * 1.5, z, off)) ** 2
        r *= 1 + 0.14 * n3(math.cos(a) * 1.2, math.sin(a) * 1.2, z * 2.2, off) + 0.06 * n3(math.cos(a) * 3, math.sin(a) * 3, z * 6, off)
        r *= 1 + sum(0.3 * bump(a, ba, 0.7) * math.exp(-(((z - bz) / bh) ** 2)) for ba, bz, bh in burls)
        lean = Vector((0.05 * n3(0, 3, z * 0.9, off) + 0.025 * n3(0, 7, z * 2.4, off), 0.03 * n3(5, 0, z * 0.9, off), 0))
        return Vector((r * math.cos(a), r * math.sin(a), z)) + lean

    def lid(t, a):
        p = trunk(1, a)
        return Vector((p.x * (1 - t), p.y * (1 - t), p.z - 0.15 * t * (1 + n3(math.cos(a) * 3, math.sin(a) * 3, t, off))))

    hero = Hero()
    stump = grid("bracket-trunk", 120, 200, trunk)
    displace(stump, "VORONOI", 0.11, 0.03, mid=0.55, crackle=True)
    hero.parts += [stump, grid("bracket-snap", 8, 200, lid)]
    shelves = [(2.3, math.pi + 0.2, 0.85, 0.22), (1.75, 0.15, 0.98, 0.26), (1.25, math.pi - 0.2, 0.62, 0.16), (0.85, -0.3, 0.7, 0.2), (2.05, -1.2, 0.45, 0.14), (0.42, math.pi + 0.4, 0.5, 0.15)]
    for i, (z, side, reach, thick) in enumerate(shelves):
        shape = lambda a, side=side: 0.06 + 0.94 * ((1 + math.cos(a - side)) / 2) ** 2.2
        # Growth zones: concentric ridges, one for each flush of growth, like a turkey tail's.
        zoned = lambda t: (1 - t + 1e-3, (1 - (1 - t) ** 1.6) ** 0.6 + 0.12 * math.sin(t * 30) * (1 - t))
        # Lobed and notched, its lower edge sagging and lifting along the rim, so the lit underside ends in a broken
        # line instead of a straight one.
        rough = ragged_rim(rng, 0.07, 3)
        wobble = lambda a, k=i: 0.045 * reach * n3(math.cos(a) * 3, math.sin(a) * 3, k * 3.1, off)
        cap = Cap(reach, thick, zoned, attach=0.06, lobes=shape, tear=rough, sag=wobble, pores=True, zones=5)
        centre = (sr * 0.55 * math.cos(side), sr * 0.55 * math.sin(side), z)
        part, top, _ = cap_parts(f"bracket{i}", rng, cap, frame_at(centre, (0.1 * math.sin(side), -0.12 * math.cos(side))), sr * 0.5)
        displace(top, "CLOUDS", 0.04, 0.025)
        hero.add(part)
    # Pores facing the camera saturate into a flat pale band at the default emission. The cone comes from a haze
    # light under each shelf instead, so the shelves' light reaches the haze below them.
    hero.glow, hero.glow_floor, hero.cone = 0.5, 0.02, 10
    return hero


def buttons(seed):
    """A young pair: two closed, egg-shaped caps on stout stipes, flecked with torn veil."""
    rng = random.Random(seed)
    egg = lambda t: (math.sin(2.15 * (1 - t)) + 1e-3, math.cos(2.15 * (1 - t)))
    hero = Hero()
    for i, (x, y, cz, r, tilt) in enumerate([(-0.33, 0.0, 1.72, 0.68, (0.05, -0.08)), (0.5, -0.15, 1.02, 0.45, (-0.06, 0.2))]):
        rim_z = r * 0.95 * math.cos(2.15)
        cap = Cap(r, r * 0.95, egg, attach=rim_z + 0.05 * r, tear=ragged_rim(rng, 0.03, 2), gills=160, gill_depth=0.05)
        part, top, _ = mushroom(f"button{i}", rng, (x * 0.8, y, 0), cap, (x, y, cz), tilt, r * 0.33, bulb=0.5, sharp=5, taper=0.15, bend=(x * 0.1, 0))
        displace(top, "VORONOI", 0.09 * r, 0.03 * r, mid=0.6, crackle=True)
        hero.add(part)
        frame = frame_at((x, y, cz), tilt)
        for k in range(22):
            a = rng.uniform(0, 2 * math.pi)
            th = 2.15 * (1 - rng.uniform(0.25, 0.95))
            p = frame @ Vector((r * math.sin(th) * math.cos(a), r * math.sin(th) * math.sin(a), r * 0.95 * math.cos(th)))
            hero.parts.append(blob(f"wart{i}-{k}", p, r * rng.uniform(0.06, 0.13), 0.6, (-th * math.sin(a), th * math.cos(a), 0)))
    return hero


def aged(seed):
    """Old and broken: a bent stipe, the cap tipped over with a chunk torn out, one side sagging, the skin crazed."""
    rng = random.Random(seed)
    rough = ragged_rim(rng, 0.06, 5)
    tear = lambda a: rough(a) + 0.55 * bump(a, math.pi - 0.35, 0.4)
    sag = lambda a: 0.42 * bump(a, 0.1, 1.2) - 0.1 * bump(a, 2.2, 0.8)
    cap = Cap(1.0, 0.46, dome(2.6, 0.06), attach=0.04, tear=tear, sag=sag, gills=280, gill_depth=0.05, ragged=0.5, striate=0.03, stain=0.8)
    hero, top, path = mushroom("aged", rng, (-0.15, 0, 0), cap, (0.12, 0, 2.55), (-0.06, 0.36), 0.11, bulb=1.0, bend=(-0.32, 0), fibres=1.6)
    displace(top, "VORONOI", 0.2, 0.07, mid=0.6, crackle=True)
    displace(top, "CLOUDS", 0.04, 0.015)
    ring = skirt("aged-ring", rng, path(0.7), 0.11, drop=0.35)
    displace(ring, "CLOUDS", 0.05, 0.03)
    hero.parts.append(ring)
    hero.glow, hero.glow_albedo, hero.glow_floor, hero.cone = 0.75, 0.1, 0.005, 12
    return hero


def inkcap(seed):
    """Shaggy ink caps: tall, closed bullet caps on slender stipes, torn into upturned scales, the rims dripping ink."""
    rng = random.Random(seed)
    # Nearly straight sides rounding into a blunt top, the rim flaring a little as it starts to dissolve.
    bullet = lambda t: ((1 - t**3) ** 0.5 * (1 - 0.12 * t) + 0.12 * (1 - t) ** 8 + 1e-3, t)
    hero = Hero()
    for i, (x, y, cz, r, h, tilt) in enumerate([(-0.28, 0.05, 2.05, 0.34, 1.05, (0.04, -0.08)), (0.42, -0.1, 1.3, 0.25, 0.8, (-0.03, 0.16)), (0.05, 0.25, 0.42, 0.13, 0.42, (0.05, 0.1))]):
        cap = Cap(r, h, bullet, attach=h * 0.55, tear=ragged_rim(rng, 0.05, 3), gills=160, gill_depth=0.12, ragged=0.7, striate=0.05)
        part, top, _ = mushroom(f"ink{i}", rng, (x * 0.9, y, 0), cap, (x, y, cz), tilt, r * 0.24, bulb=0.7, sharp=8, taper=0.2, bend=(x * 0.12, 0))
        displace(top, "VORONOI", 0.06 * r / 0.34, 0.03 * r / 0.34, mid=0.3)
        part.parts += warts(f"ink{i}", rng, top, int(110 * r), 0.06 * r, (0.08, 0.8))
        frame = frame_at((x, y, cz), tilt)
        for k in range(int(26 * r / 0.34)):
            # Black ink gathering at the rim and running off it at the cap's sides, where the drops break its outline.
            # Glowing drops drew as hollow rings on phones, and dark ones in front of the lit gills read as holes.
            a = rng.choice((0, math.pi)) + rng.uniform(-0.6, 0.6)
            p = frame @ Vector((r * 1.06 * math.cos(a), r * 1.06 * math.sin(a), -rng.uniform(0.02, 0.06) * r))
            part.parts.append(blob(f"ink{i}-drop{k}", p, r * rng.uniform(0.03, 0.06), rng.uniform(1.8, 2.8)))
        if i == 2:
            part.caps.clear()
        hero.add(part)
    hero.parts.append(blob("ink-root", (0.05, 0.05, 0.03), 0.32, 0.35))
    hero.glow, hero.cone = 1.0, 12
    return hero


def bonnets(seed):
    """A troop of bonnets: small striate bells on long, hair-thin stipes fanning out of a fallen log, their rims lit."""
    rng = random.Random(seed)
    bell = lambda t: ((1 - t) ** 0.8 + 1e-3, (1 - (1 - t) ** 1.4) ** 0.8)
    hero = Hero()
    log_axis = lambda u: Vector((-0.95 + 1.6 * u, 0.1, 0.16 + 0.05 * math.sin(u * 3)))
    for i, (u, cx, cz, r, tilt) in enumerate([(0.15, -0.7, 2.15, 0.26, (0.1, -0.45)), (0.35, -0.15, 3.0, 0.22, (0.05, -0.1)), (0.5, 0.25, 2.5, 0.28, (-0.06, 0.25)), (0.7, 0.68, 1.6, 0.2, (0.05, 0.55)), (0.42, -0.35, 1.25, 0.17, (-0.1, -0.3))]):
        cap = Cap(r, r * 0.9, bell, attach=r * 0.3, tear=ragged_rim(rng, 0.03, 1), gills=90, gill_depth=0.1, ragged=0.3, striate=0.06)
        base = log_axis(u) + Vector((0, 0, 0.08))
        part, top, _ = mushroom(f"bonnet{i}", rng, tuple(base), cap, (cx, 0.1, cz), tilt, 0.022 + 0.04 * r, bulb=0.8, sharp=20, taper=0.1, bend=((base.x - cx) * 0.6, 0), fibres=0.5)
        displace(top, "CLOUDS", 0.05, 0.012 * r)
        hero.add(part)
    # A mossy mound of rotten wood they all grow from.
    for k, u in enumerate((0.05, 0.3, 0.5, 0.75)):
        at = log_axis(u) + Vector((0, rng.uniform(-0.1, 0.25), -0.12))
        hero.parts.append(blob(f"bonnet-mound{k}", at, rng.uniform(0.3, 0.42), rng.uniform(0.3, 0.45), detail=4))
    mound = [p for p in hero.parts if p.name.startswith("bonnet-mound")]
    hero.moss += moss("bonnet-mound", rng, mound, 200, 0.045)
    hero.parts += rootlets("bonnet-mound", rng, mound, 16, 0.3, 0.012)
    hero.add(sprouts("bonnet-mound", rng, [((-0.62, 0.0, 0.2), 0.16, 0.06, -0.3), ((-0.52, -0.05, 0.22), 0.1, 0.04, 0.2), ((0.45, -0.02, 0.2), 0.13, 0.05, 0.35)]))
    hero.glow, hero.cone = 1.0, 12
    return hero


def leaner(seed):
    """An old giant leaning far over on a long S-curved stipe, beside the snapped stump of another."""
    rng = random.Random(seed)
    off = Vector((rng.random() * 90, 0, 0))
    sag = lambda a: 0.18 * bump(a, 0.0, 1.4)
    cap = Cap(0.82, 0.3, dome(2.2, 0.08), attach=0.03, tear=ragged_rim(rng, 0.06, 3), sag=sag, gills=260, ragged=0.5, striate=0.03, stain=0.7)
    hero, top, path = mushroom("leaner", rng, (-0.72, 0, 0), cap, (0.42, 0, 2.7), (0.0, 0.15), 0.09, bulb=1.2, sharp=10, bend=(-0.55, 0), fibres=1.4)
    displace(top, "VORONOI", 0.12, 0.05, mid=0.6, crackle=True)
    hero.parts += warts("leaner", rng, top, 30, 0.05, (0.3, 0.9))

    def snapped(t, a):
        snap = 0.25 * abs(n3(math.cos(a) * 2.5, math.sin(a) * 2.5, 0, off)) + 0.2 * bump(a, 2.5, 0.6)
        z = t * (1.05 - snap)
        r = 0.2 * (1 + 0.9 * math.exp(-t * 7)) * (1 + 0.07 * n3(math.cos(a) * 6, math.sin(a) * 6, z, off))
        return Vector((-0.2 + r * math.cos(a), 0.3 + r * math.sin(a), z))

    stump = grid("leaner-stump", 50, 160, snapped)
    displace(stump, "VORONOI", 0.08, 0.025, mid=0.55, crackle=True)
    hero.parts.append(stump)
    hero.parts.append(blob("leaner-foot", (-0.55, 0.1, 0.03), 0.36, 0.35))
    foot = hero.parts[-1]
    hero.moss += moss("leaner-stump", rng, [stump, foot], 140, 0.04, up=0.3)
    hero.parts += rootlets("leaner-stump", rng, [stump, foot], 12, 0.28, 0.012)
    # A few small shelves climbing the stump's side, as on the bracket's trunk.
    for i, (z, side, reach) in enumerate(((0.35, -1.9, 0.16), (0.55, -1.3, 0.12), (0.72, -2.3, 0.09))):
        shelf = Cap(reach, reach * 0.3, lambda t: (1 - t + 1e-3, (1 - (1 - t) ** 1.6) ** 0.6), attach=0.02, lobes=lambda a, side=side: 0.1 + 0.9 * ((1 + math.cos(a - side)) / 2) ** 2, pores=True)
        centre = (-0.2 + 0.17 * math.cos(side), 0.3 + 0.17 * math.sin(side), z)
        part, top, _ = cap_parts(f"leaner-shelf{i}", rng, shelf, frame_at(centre), 0.1)
        displace(top, "CLOUDS", 0.03, 0.01)
        part.caps.clear()
        hero.add(part)
    hero.add(sprouts("leaner-stump", rng, [((0.0, 0.05, 0.12), 0.12, 0.045, 0.3), ((0.08, 0.1, 0.06), 0.07, 0.03, 0.5), ((-0.42, 0.1, 0.12), 0.1, 0.035, -0.3)]))
    hero.glow, hero.glow_albedo, hero.glow_floor, hero.cone = 0.55, 0.1, 0.005, 12
    return hero


SPECIES = {f.__name__: f for f in (parasol, bolete, cluster, funnel, bracket, buttons, aged, inkcap, bonnets, leaner)}
