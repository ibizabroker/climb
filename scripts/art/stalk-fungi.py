"""Render the near stalks as packed cards for the scenery.

blender --background --python scripts/art/stalk-fungi.py -- src/art/fungi

Two atlases, packed like `heroes.png` (red = haze light, green = glow light, blue = coverage, alpha opaque):
  stalk-stipe.png: one stipe seen side on, a window exactly one period of its length tall, so it repeats seamlessly
    up the tower. Anything on it is placed three times, a period apart, so it wraps across the seam too.
  stalk-cards.png: bracket clusters seen from a little below, each growing rightward from the left edge of its cell,
    where it meets the trunk at mid height.
Both are lit for the haze pass from behind, so the silhouette's edges catch a rim, and for the glow pass only by
the pores, beads, and specks.
"""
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
from stalk_model import bead, bracket_cluster, stipe, threads  # noqa: E402

OUT = Path(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "src/art/fungi")
# PARTS=cards renders only the cards, for a quicker look.
PARTS = os.environ.get("PARTS", "stipe,cards")
SAMPLES = 40
STIPE_CELL = (320, 1280)
STIPE_RADIUS = 1.0
STIPE_WIDE = 2.6
PERIOD = STIPE_WIDE * STIPE_CELL[1] / STIPE_CELL[0]
CARD = 320
CARD_WIDE = 1.8
# How far from the root, in model units, a cluster fades in.
ROOT_FEATHER = 0.22

# seed, shelves, size of the lowest shelf
CLUSTERS = [(5, 3, 0.8), (9, 2, 0.65), (14, 1, 0.95), (21, 4, 0.6), (33, 2, 0.85), (41, 3, 0.7)]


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


def haze_lights():
    """Light from behind, grazing both sides and the top, the way the band haze lights the forest's edges."""
    lights = []
    for i, (direction, strength) in enumerate((((1, -0.7, -0.3), 4), ((-1, -0.7, -0.3), 4), ((0.1, -0.25, -1), 1.2), ((0, 0.5, -1), 0.8))):
        sun = bpy.data.lights.new(f"haze{i}", "SUN")
        sun.energy = strength
        sun.angle = math.radians(15)
        obj = bpy.data.objects.new(sun.name, sun)
        obj.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(obj)
        lights.append(obj)
    return lights


def haze_volume(location, size, spherical):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    box = bpy.context.object
    box.scale = size
    mat = bpy.data.materials.new("haze")
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    for node in list(nodes):
        if node.type != "OUTPUT_MATERIAL":
            nodes.remove(node)
    scatter = nodes.new("ShaderNodeVolumeScatter")
    if spherical:
        coords = nodes.new("ShaderNodeTexCoord")
        scale = nodes.new("ShaderNodeVectorMath")
        scale.operation = "SCALE"
        scale.inputs["Scale"].default_value = 2
        falloff = nodes.new("ShaderNodeTexGradient")
        falloff.gradient_type = "SPHERICAL"
        density = nodes.new("ShaderNodeMath")
        density.operation = "MULTIPLY"
        density.inputs[1].default_value = 0.04
        links.new(coords.outputs["Object"], scale.inputs[0])
        links.new(scale.outputs["Vector"], falloff.inputs["Vector"])
        links.new(falloff.outputs["Fac"], density.inputs[0])
        links.new(density.outputs["Value"], scatter.inputs["Density"])
    else:
        scatter.inputs["Density"].default_value = 0.08
    links.new(scatter.outputs["Volume"], nodes["Material Output"].inputs["Volume"])
    box.data.materials.append(mat)


def ambient(level):
    # A new world in Blender 5 renders its background node, a 0.05 grey by default, and ignores world.color.
    background = bpy.context.scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (level, level, level, 1)


def render_pair(name, glowing, volume):
    """Render the haze pass, then swap to the glow pass and render again; return the packed cell."""
    scene = bpy.context.scene
    lights = haze_lights()
    ambient(0.01)
    scene.render.filepath = str(OUT / f"_{name}-haze.png")
    bpy.ops.render.render(write_still=True)
    for obj in lights:
        obj.hide_render = True
    ambient(0)
    for obj in glowing:
        toned = obj.type == "MESH" and "tone" in obj.data.color_attributes
        assign([obj], material("glow", 0.4 if toned else 1.2, tone=toned))
    # Onto black, not a transparent film: a PNG stores straight colour, which clips wherever thin haze has little alpha.
    scene.render.film_transparent = False
    volume()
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


def stipe_cell():
    scene_setup(*STIPE_CELL, STIPE_WIDE, (0, 0, PERIOD / 2), 0)
    body = stipe(3, STIPE_RADIUS, PERIOD)
    rng = random.Random(8)
    specks = []
    for _ in range(14):
        a = rng.uniform(-math.pi * 0.95, -math.pi * 0.05)
        z = rng.uniform(0, PERIOD)
        size = rng.uniform(0.008, 0.022)
        for wrap in (-PERIOD, 0, PERIOD):
            specks.append(bead((math.cos(a) * STIPE_RADIUS * 0.97, math.sin(a) * STIPE_RADIUS * 0.97, z + wrap), size))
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
    assign(specks, material("speck", albedo=0.3))
    return render_pair("stipe", specks, lambda: None)


def card_cell(seed, shelves, size):
    scene_setup(CARD, CARD, CARD_WIDE, (CARD_WIDE / 2 - 0.06, 0, 0), math.radians(9))
    body, glowing = bracket_cluster(seed, shelves, size)
    # The cluster sits so its middle shelf is at the card's mid height, where the game attaches it.
    lift = -size * 0.45 * (shelves - 1) / 2
    for obj in body + glowing:
        obj.location.z += lift
    shelf, strand = material("shelf", albedo=0.5, tone=True), material("strand", albedo=0.6)
    for obj in body:
        assign([obj], shelf if obj.type == "MESH" else strand)
    assign(glowing, material("pores", albedo=0.3))
    cell = render_pair(f"card{seed}", glowing, lambda: haze_volume((CARD_WIDE / 2, 0, -0.3), (2.6, 2.6, 2.6), True))
    # The cluster's root is a flat cut. It fades out over the stalk it grows from, so no straight edge shows.
    x = (np.arange(CARD) + 0.5) / CARD * CARD_WIDE - 0.06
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
    save("stalk-stipe", stipe_cell())
if "cards" in PARTS:
    cards = [card_cell(*spec) for spec in CLUSTERS]
    # Two columns of cells, the first card in the bottom-left: Blender's pixel rows run bottom to top.
    rows = [np.concatenate(cards[i:i + 2], axis=1) for i in range(0, len(cards), 2)]
    save("stalk-cards", np.concatenate(rows, axis=0))
