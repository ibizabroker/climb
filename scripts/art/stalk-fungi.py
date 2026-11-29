"""Render the near stalks as packed cards for the scenery.

blender --background --python scripts/art/stalk-fungi.py -- src/art/fungi
then `node scripts/art/webp.mjs` and `node scripts/art/stalk-half.mjs`, for the half-size atlases quality low loads.

Two atlases, packed like `heroes.png` (red = haze light, green = glow light, blue = coverage, alpha opaque):
  stalk-stipe.png: stipe variants side by side, each seen side on, a window exactly one period of its length tall,
    so it repeats seamlessly up the tower. Anything on it is placed three times, a period apart, so it wraps.
  stalk-cards.png: growths on the trunk seen from a little below, each growing rightward from the left edge of its
    cell, where it meets the trunk at mid height.
and stalks.json, the layout the game reads: how many stipe variants, the cards' grid, and each card's species and
size relative to the layer's bracket size.
Both are lit for the haze pass from behind, so the silhouette's edges catch a rim, and for the glow pass only by
what glows: pores, beads, hyphae, lichen, gills.
"""
import json
import math
import os
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from stalk_model import bead, bonnets, bracket_cluster, coral, hyphae, jelly_ears, lichen, stipe, threads  # noqa: E402

OUT = Path(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "src/art/fungi")
# PARTS=cards renders only the cards, for a quicker look.
PARTS = os.environ.get("PARTS", "stipe,cards")
# RES scales every cell and SAMPLES the samples, for a quicker look.
RES = float(os.environ.get("RES", "1"))
SAMPLES = int(os.environ.get("SAMPLES", "40"))
STIPE_CELL = (int(512 * RES), int(2048 * RES))
STIPE_RADIUS = 1.0
STIPE_WIDE = 2.6
PERIOD = STIPE_WIDE * 4
# Per variant: the stipe's seed and its ornaments' seed. Each side of the column takes its own.
STIPES = [(3, 8), (17, 29)]
CARD = int(384 * RES)
CARD_WIDE = 1.3
CARD_COLUMNS = 4
# Where a growth meets the trunk, as a fraction of its card's width.
CARD_ROOT = 0.04
# How far from the root, in model units, a growth fades in.
ROOT_FEATHER = 0.16

# species, seed, size in model units, and the card's size relative to a bracket card in the game.
CARDS = [
    ("shelf", 5, 3, 0.75, 1), ("shelf", 9, 2, 0.65, 1), ("shelf", 14, 1, 0.8, 1), ("shelf", 21, 4, 0.58, 1),
    ("shelf", 33, 2, 0.75, 1), ("conk", 41, 2, 0.75, 0.8), ("conk", 6, 1, 0.95, 0.75), ("coral", 12, 0, 1.0, 0.5),
    ("coral", 27, 0, 1.0, 0.45), ("ears", 3, 0, 1.0, 0.55), ("ears", 18, 0, 1.0, 0.5), ("bonnets", 7, 0, 1.0, 0.55),
]


def material(name, emit=0.0, albedo=0.5, tone=False):
    mat = bpy.data.materials.new(name)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.75
    if tone:
        attr = nodes.new("ShaderNodeAttribute")
        attr.attribute_name = "tone"
        scale = nodes.new("ShaderNodeMath")
        scale.operation = "MULTIPLY"
        scale.inputs[1].default_value = albedo
        links.new(attr.outputs["Fac"], scale.inputs[0])
        links.new(scale.outputs["Value"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (albedo, albedo, albedo, 1)
    if emit:
        bsdf.inputs["Emission Color"].default_value = (1, 1, 1, 1)
        if tone:
            strength = nodes.new("ShaderNodeMath")
            strength.operation = "MULTIPLY"
            strength.inputs[1].default_value = emit
            links.new(attr.outputs["Fac"], strength.inputs[0])
            links.new(strength.outputs["Value"], bsdf.inputs["Emission Strength"])
        else:
            bsdf.inputs["Emission Strength"].default_value = emit
    return mat


def assign(objs, mat):
    for obj in objs:
        obj.data.materials.clear()
        obj.data.materials.append(mat)


def scene_setup(width, height, wide, centre, pitch):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.world = bpy.data.worlds.new("world")
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = wide * max(width, height) / width
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = Vector(centre) + Vector((0, -30 * math.cos(pitch), -30 * math.sin(pitch)))
    cam.rotation_euler = (math.pi / 2 + pitch, 0, 0)
    scene.camera = cam


def haze_lights(rake):
    """Light from behind, grazing both sides and the top, the way the band haze lights the forest's edges. A rake
    skims across the face from one side, so its ridges catch a faint line of light."""
    lights = []
    rakes = [((-1, 0.12, -0.3), rake)] if rake else []
    for i, (direction, strength) in enumerate([((1, -0.7, -0.3), 4), ((-1, -0.7, -0.3), 4), ((0.1, -0.25, -1), 1.2), ((0, 0.5, -1), 0.8)] + rakes):
        sun = bpy.data.lights.new(f"haze{i}", "SUN")
        sun.energy = strength
        sun.angle = math.radians(15)
        obj = bpy.data.objects.new(sun.name, sun)
        obj.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(obj)
        lights.append(obj)
    return lights


def ambient(level):
    # A new world in Blender 5 renders its background node, a 0.05 grey by default, and ignores world.color.
    background = bpy.context.scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (level, level, level, 1)


def render_pair(name, glowing, rake=0):
    """Render the haze pass, then swap to the glow pass and render again; return the packed cell. An object's
    "emit" property, when set, is how bright it glows."""
    scene = bpy.context.scene
    lights = haze_lights(rake)
    ambient(0.01)
    scene.render.filepath = str(OUT / f"_{name}-haze.png")
    bpy.ops.render.render(write_still=True)
    for obj in lights:
        obj.hide_render = True
    ambient(0)
    for obj in glowing:
        toned = obj.type == "MESH" and "tone" in obj.data.color_attributes
        assign([obj], material("glow", obj.get("emit", 0.4 if toned else 1.2), tone=toned))
        # The pass records only what glows: light it casts on its neighbours would be noise, undenoised.
        obj.visible_diffuse = obj.visible_glossy = obj.visible_transmission = False
    # Onto black, not a transparent film: a PNG stores straight colour, which clips wherever thin haze has little alpha.
    scene.render.film_transparent = False
    # Only emission lights this pass, so it is clean without denoising, which would smear thin glowing lines.
    scene.cycles.use_denoising = False
    scene.render.filepath = str(OUT / f"_{name}-glow.png")
    bpy.ops.render.render(write_still=True)
    haze, glow = (load(OUT / f"_{name}-{p}.png") for p in ("haze", "glow"))
    lum = lambda p: p[..., 0] * 0.3 + p[..., 1] * 0.55 + p[..., 2] * 0.15
    return np.stack([lum(haze), lum(glow), haze[..., 3], np.ones(haze.shape[:2], np.float32)], axis=-1)


def load(path):
    image = bpy.data.images.load(str(path))
    w, h = image.size
    data = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    path.unlink()
    return data.reshape(h, w, 4)


def stipe_cell(seed, ornament_seed):
    scene_setup(*STIPE_CELL, STIPE_WIDE, (0, 0, PERIOD / 2), 0)
    body, surface, at = stipe(seed, STIPE_RADIUS, PERIOD)
    rng = random.Random(ornament_seed)
    specks = []
    for _ in range(9):
        a = rng.uniform(-math.pi * 0.95, -math.pi * 0.05)
        z = rng.uniform(0, PERIOD)
        size = rng.uniform(0.008, 0.02)
        for wrap in (-PERIOD, 0, PERIOD):
            specks.append(bead(at(a, z + wrap, -size * 0.3), size))
    for point, size, bright in lichen(rng, at, PERIOD, 7):
        specks.append(bead(point, size))
        specks[-1]["emit"] = 0.7 if bright else 0.25
    glowing = specks
    for level, lines in enumerate(hyphae(rng, surface, at, PERIOD, 11, 0.002)):
        if lines:
            glowing.append(threads(f"hyphae{level}", lines, 0.0022))
            glowing[-1]["emit"] = (0.04, 0.07, 0.11, 0.16)[level]
    strands = []
    for _ in range(700):
        a = rng.choice((0, math.pi)) + rng.gauss(0, 0.25)
        z = rng.uniform(0, PERIOD)
        reach = rng.uniform(0.04, 0.16) * (3 if rng.random() < 0.08 else 1)
        out = Vector((math.cos(a), math.sin(a), 0))
        droop = Vector((0, 0, -reach * rng.uniform(0.2, 1.2)))
        for wrap in (-PERIOD, 0, PERIOD):
            root = out * STIPE_RADIUS * 0.92 + Vector((0, 0, z + wrap))
            strands.append([root, root + out * (0.12 + reach * 0.6) + droop * 0.3, root + out * (0.12 + reach) + droop])
    fuzz = threads("fuzz", strands, 0.003)
    assign([fuzz], material("fuzz", albedo=0.6))
    assign([body], material("bark", albedo=0.45, tone=True))
    assign(glowing, material("speck", albedo=0.3))
    return render_pair(f"stipe{seed}", glowing, rake=0.9)


GROWTHS = {
    "shelf": lambda seed, shelves, size: bracket_cluster(seed, shelves, size),
    "conk": lambda seed, shelves, size: bracket_cluster(seed, shelves, size, conk=True),
    "coral": lambda seed, _, size: coral(seed, size),
    "ears": lambda seed, _, size: jelly_ears(seed, size),
    "bonnets": lambda seed, _, size: bonnets(seed, size),
}


def card_cell(species, seed, shelves, size):
    scene_setup(CARD, CARD, CARD_WIDE, (CARD_WIDE * (0.5 - CARD_ROOT), 0, 0), math.radians(9))
    body, glowing = GROWTHS[species](seed, shelves, size)
    # A cluster of shelves sits so its middle shelf is at the card's mid height, where the game attaches it.
    lift = -size * 0.45 * (shelves - 1) / 2 if shelves else 0
    for obj in body + glowing:
        obj.location.z += lift
    shelf, strand = material("shelf", albedo=0.5, tone=True), material("strand", albedo=0.6)
    for obj in body:
        assign([obj], shelf if obj.type == "MESH" else strand)
    assign(glowing, material("pores", albedo=0.3))
    cell = render_pair(f"card{seed}", glowing)
    # A growth's root is a flat cut. It fades out over the stalk it grows from, so no straight edge shows.
    x = (np.arange(CARD) + 0.5) / CARD * CARD_WIDE - CARD_WIDE * CARD_ROOT
    t = np.clip(x / ROOT_FEATHER, 0, 1)
    cell[..., 1:3] *= (t * t * (3 - 2 * t))[None, :, None]
    return cell


def save(name, pixels):
    image = bpy.data.images.new(name, pixels.shape[1], pixels.shape[0], alpha=True)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw = str(OUT / f"{name}.png")
    image.file_format = "PNG"
    image.save()


OUT.mkdir(parents=True, exist_ok=True)
if "stipe" in PARTS:
    save("stalk-stipe", np.concatenate([stipe_cell(*spec) for spec in STIPES], axis=1))
if "cards" in PARTS:
    cards = [card_cell(*spec[:4]) for spec in CARDS]
    # Rows of cells, the first card in the bottom-left: Blender's pixel rows run bottom to top.
    rows = [np.concatenate(cards[i:i + CARD_COLUMNS], axis=1) for i in range(0, len(cards), CARD_COLUMNS)]
    save("stalk-cards", np.concatenate(rows, axis=0))
layout = {"stipeVariants": len(STIPES), "cardColumns": CARD_COLUMNS, "cardRoot": CARD_ROOT,
          "cards": [{"species": spec[0], "scale": spec[4]} for spec in CARDS]}
(OUT / "stalks.json").write_text(json.dumps(layout, indent=2) + "\n")
