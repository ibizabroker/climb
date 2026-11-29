"""Render the hero mushrooms as packed cards for the scenery.

blender --background --python scripts/art/hero-fungi.py -- src/art/fungi

Each hero is modelled from a seed (cap, gills, ridged stipe, ring, volva), then rendered twice in Cycles with an
orthographic camera a little below the cap:
  haze pass: lit only by soft light from above and behind, the way the haze lights the forest.
  glow pass: lit only by its own gills and cap spots, inside thin haze, so the gills cast a cone of light.
They are packed side by side into one atlas, `heroes.png`, one cell per hero: red = haze light, green = glow
light, blue = coverage. Alpha stays opaque, because browsers may drop the colour of fully transparent pixels,
and the light scattered below the cap lives exactly there. The game tints red with the band's haze and green
with its glow, so the cards follow the height bands. Red and green are stored sRGB-encoded, so the shader
squares them back to linear.
"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from hero_model import build  # noqa: E402

OUT = Path(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "src/art/fungi")
CELL = (640, 960)
CELL_TALL = 3.45
HAZE_DENSITY = 0.5
SAMPLES = 48

# name, seed, cap radius, cap height, flare, stipe radius, stipe length, ring height (0 for none), spots
HEROES = [
    ("parasol", 3, 1.0, 0.34, 0.10, 0.075, 2.3, 0.72, 0),
    ("dome", 11, 1.0, 0.62, 0.02, 0.12, 1.5, 0, 7),
    ("bell", 23, 1.0, 0.8, 0.16, 0.09, 1.9, 0.6, 0),
]


def material(name, emit, albedo=0.6):
    mat = bpy.data.materials.new(name)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    # Mottled tone, so no surface reads as smooth plastic.
    mottle = nodes.new("ShaderNodeTexNoise")
    mottle.inputs["Scale"].default_value = 4
    mottle.inputs["Detail"].default_value = 6
    tone = nodes.new("ShaderNodeMapRange")
    tone.inputs["To Min"].default_value = albedo * 0.45
    tone.inputs["To Max"].default_value = albedo * 1.3
    links.new(mottle.outputs["Fac"], tone.inputs["Value"])
    links.new(tone.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.7
    if emit:
        # Gills glow most toward the rim, where they are thinnest, and fall to shadow near the stipe.
        bsdf.inputs["Emission Color"].default_value = (1, 1, 1, 1)
        geo = nodes.new("ShaderNodeNewGeometry")
        length = nodes.new("ShaderNodeVectorMath")
        length.operation = "LENGTH"
        ramp = nodes.new("ShaderNodeMapRange")
        ramp.inputs["From Min"].default_value = 0.15
        ramp.inputs["From Max"].default_value = 1.0
        ramp.inputs["To Min"].default_value = emit * 0.05
        ramp.inputs["To Max"].default_value = emit
        links.new(geo.outputs["Position"], length.inputs[0])
        links.new(length.outputs["Value"], ramp.inputs["Value"])
        links.new(ramp.outputs["Result"], bsdf.inputs["Emission Strength"])
    # Scales and fibres as bump, so the surface reads sculpted rather than smooth.
    tex = nodes.new("ShaderNodeTexVoronoi")
    tex.inputs["Scale"].default_value = 26
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    links.new(tex.outputs["Distance"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def haze_volume(length):
    """Thin haze around the mushroom, so the gills cast a cone of light down through it."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -length / 2 + 0.2))
    box = bpy.context.object
    box.scale = (2.6, 2.6, length + 1.2)
    mat = bpy.data.materials.new("haze")
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    for node in list(nodes):
        if node.type != "OUTPUT_MATERIAL":
            nodes.remove(node)
    # Densest at the box's centre and gone at its faces, so the haze has no edges.
    coords = nodes.new("ShaderNodeTexCoord")
    scale = nodes.new("ShaderNodeVectorMath")
    scale.operation = "SCALE"
    scale.inputs["Scale"].default_value = 2
    falloff = nodes.new("ShaderNodeTexGradient")
    falloff.gradient_type = "SPHERICAL"
    density = nodes.new("ShaderNodeMath")
    density.operation = "MULTIPLY"
    density.inputs[1].default_value = HAZE_DENSITY
    scatter = nodes.new("ShaderNodeVolumeScatter")
    links.new(coords.outputs["Object"], scale.inputs[0])
    links.new(scale.outputs["Vector"], falloff.inputs["Vector"])
    links.new(falloff.outputs["Fac"], density.inputs[0])
    links.new(density.outputs["Value"], scatter.inputs["Density"])
    links.new(scatter.outputs["Volume"], nodes["Material Output"].inputs["Volume"])
    box.data.materials.append(mat)


def render(path):
    scene = bpy.context.scene
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def pixels(path):
    image = bpy.data.images.load(str(path))
    w, h = image.size
    data = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return data.reshape(h, w, 4), w, h


def setup_scene(length):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.world = bpy.data.worlds.new("world")
    scene.world.color = (0, 0, 0)
    # Every hero fills the same frame, its foot on the bottom edge, so the game can place cards by their foot.
    bottom = -length - 0.1
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = CELL_TALL
    scene.render.resolution_x = CELL[0]
    scene.render.resolution_y = CELL[1]
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    # A little below the cap and looking slightly up, as the climber sees it from the column.
    pitch = math.radians(9)
    mid = bottom + CELL_TALL / 2
    cam.location = (0, -20 * math.cos(pitch), mid - 20 * math.sin(pitch))
    cam.rotation_euler = (math.pi / 2 + pitch, 0, 0)
    scene.camera = cam


def hero(name, seed, radius, height, flare, stipe_r, length, ring, spots):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts, glowing = build(seed, radius, height, flare, stipe_r, length, ring, spots)
    setup_scene(length)
    body = material("body", 0)
    for obj in parts + glowing:
        obj.data.materials.append(body)
    bpy.data.objects["underside"].data.materials[0] = material("underside", 0, 0.12)

    lights = []
    for angle, strength in ((-50, 3.0), (-5, 0.3)):
        sun = bpy.data.lights.new(f"haze{angle}", "SUN")
        sun.energy = strength
        sun.angle = math.radians(20)
        obj = bpy.data.objects.new(sun.name, sun)
        # Light from behind and above, travelling down and toward the camera: the haze behind the forest.
        obj.rotation_euler = (math.radians(angle), math.radians(12), 0)
        bpy.context.scene.collection.objects.link(obj)
        lights.append(obj)
    bpy.context.scene.world.color = (0.02, 0.02, 0.02)
    render(OUT / f"_{name}-haze.png")

    for obj in lights:
        obj.hide_render = True
    bpy.context.scene.world.color = (0, 0, 0)
    glow = material("glow", 1.2)
    for obj in glowing:
        obj.data.materials[0] = glow
    haze_volume(length)
    render(OUT / f"_{name}-glow.png")

    haze_px, w, h = pixels(OUT / f"_{name}-haze.png")
    glow_px, _, _ = pixels(OUT / f"_{name}-glow.png")
    lum = lambda p: p[..., 0] * 0.3 + p[..., 1] * 0.55 + p[..., 2] * 0.15
    # Glow is premultiplied by its own alpha, so the light scattered in the haze below the cap adds onto the scene.
    packed = np.stack([lum(haze_px), lum(glow_px) * glow_px[..., 3], haze_px[..., 3], np.ones((h, w), np.float32)], axis=-1)
    (OUT / f"_{name}-haze.png").unlink()
    (OUT / f"_{name}-glow.png").unlink()
    return packed


OUT.mkdir(parents=True, exist_ok=True)
cards = [hero(*spec) for spec in HEROES]
atlas = np.concatenate(cards, axis=1)
image = bpy.data.images.new("heroes", atlas.shape[1], atlas.shape[0], alpha=True)
image.colorspace_settings.name = "Non-Color"
image.pixels.foreach_set(atlas.ravel())
image.filepath_raw = str(OUT / "heroes.png")
image.file_format = "PNG"
image.save()
