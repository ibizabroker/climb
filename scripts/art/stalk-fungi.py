"""Render the near stalks' stipe as a packed card for the scenery.

blender --background --python scripts/art/stalk-fungi.py -- src/art/fungi

One atlas, packed like `heroes.png` (red = haze light, green = glow light, blue = coverage, alpha opaque):
  stalk-stipe.png: one stipe seen side on, a window exactly one period of its length tall, so it repeats seamlessly
    up the tower. Anything on it is placed three times, a period apart, so it wraps across the seam too.
It is lit for the haze pass from behind, so the silhouette's edges catch a rim, and for the glow pass only by
the specks.
"""
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from stalk_model import bead, stipe, threads  # noqa: E402

OUT = Path(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "src/art/fungi")
SAMPLES = 40
STIPE_CELL = (320, 1280)
STIPE_RADIUS = 1.0
STIPE_WIDE = 2.6
PERIOD = STIPE_WIDE * STIPE_CELL[1] / STIPE_CELL[0]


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


def ambient(level):
    # A new world in Blender 5 renders its background node, a 0.05 grey by default, and ignores world.color.
    background = bpy.context.scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (level, level, level, 1)


def render_pair(name, glowing):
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
    scene.render.filepath = str(OUT / f"_{name}-glow.png")
    bpy.ops.render.render(write_still=True)
    haze, glow = (load(OUT / f"_{name}-{p}.png") for p in ("haze", "glow"))
    lum = lambda p: p[..., 0] * 0.3 + p[..., 1] * 0.55 + p[..., 2] * 0.15
    return np.stack([lum(haze), lum(glow) * glow[..., 3], haze[..., 3], np.ones(haze.shape[:2], np.float32)], axis=-1)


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
    return render_pair("stipe", specks)


def save(name, pixels):
    image = bpy.data.images.new(name, pixels.shape[1], pixels.shape[0], alpha=True)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw = str(OUT / f"{name}.png")
    image.file_format = "PNG"
    image.save()


OUT.mkdir(parents=True, exist_ok=True)
save("stalk-stipe", stipe_cell())
