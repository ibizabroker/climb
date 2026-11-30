"""Render the hero mushrooms as packed cards for the scenery.

blender --background --python scripts/art/hero-fungi.py -- src/art/fungi
blender --background --python scripts/art/hero-fungi.py -- <dir> --only parasol,aged --samples 16   (preview cards)

Each hero is modelled from a seed by its species builder in `hero_model.py`, then rendered twice in Cycles with an
orthographic camera a little below the cap:
  haze pass: lit only by soft light from above and behind, the way the haze lights the forest.
  glow pass: lit only by its own gills, pores and ridges, inside thin haze, so they cast a cone of light.
They are packed into one atlas, `heroes.png`, in rows of COLUMNS cells, one cell per hero: red = haze light,
green = glow light, blue = coverage. Alpha stays opaque, because browsers may drop the colour of fully transparent
pixels, and the light scattered below the cap lives exactly there. The game tints red with the band's haze and green
with its glow, so the cards follow the height bands. Red and green are stored sRGB-encoded, so the shader squares
red back to linear. Green is also stored square-rooted, so the faint tails of the cones keep enough levels, and the
shader squares it back. `heroes.json` gives the grid and lists the cards in atlas order, left to right and top to
bottom, with the band of each card, bottom to top as a fraction of its height, that its caps cover, so the game can
keep a cap on every screen, and the span across it, left to right, of any dark mouth facing the climber, so the game
can keep that out from behind the column.
"""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from hero_model import SPECIES  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = Path(ARGS[0] if ARGS else "src/art/fungi")
ONLY = ARGS[ARGS.index("--only") + 1].split(",") if "--only" in ARGS else None
SAMPLES = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 48
CELL = (512, 768)
# Cards per atlas row: ten cards in one row would pass 4096 px, the widest texture some phones take.
COLUMNS = 5
CELL_TALL = 3.45
BOTTOM = -0.1
HAZE_DENSITY = 0.25

# Atlas order, with each species' seed.
HEROES = [("parasol", 3), ("bolete", 11), ("cluster", 23), ("funnel", 5), ("bracket", 17), ("buttons", 29), ("aged", 31), ("inkcap", 37), ("bonnets", 41), ("leaner", 43)]


def material(name, emit, albedo=0.6, floor=0.05):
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
    bsdf.inputs["Roughness"].default_value = 0.75
    if emit:
        # Each glowing mesh carries a glow weight per vertex: brightest at the rim, in shadow near the stipe.
        bsdf.inputs["Emission Color"].default_value = (1, 1, 1, 1)
        weight = nodes.new("ShaderNodeAttribute")
        weight.attribute_name = "glow"
        ramp = nodes.new("ShaderNodeMapRange")
        ramp.inputs["From Min"].default_value = 0.0
        ramp.inputs["From Max"].default_value = 1.0
        ramp.inputs["To Min"].default_value = emit * floor
        ramp.inputs["To Max"].default_value = emit
        links.new(weight.outputs["Fac"], ramp.inputs["Value"])
        links.new(ramp.outputs["Result"], bsdf.inputs["Emission Strength"])
    # Fine grain as bump; the coarse scales and cracks are real displacement in the model.
    tex = nodes.new("ShaderNodeTexVoronoi")
    tex.inputs["Scale"].default_value = 60
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.2
    links.new(tex.outputs["Distance"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def haze_volume():
    """Thin haze filling the frame, so the gills cast a cone of light down through it."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, BOTTOM + CELL_TALL / 2))
    box = bpy.context.object
    box.scale = (2.6, 2.6, CELL_TALL + 0.2)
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
    return box


def cone_lights(caps, box, energy):
    """A spot of light under each cap that lights only the haze, so a cap whose gills are dim or face away still casts
    a cone as bright as the other species'. A spot fans out from under the cap with soft sides; a disc lit the haze
    from a flat plane whose edge showed as a ruled line wherever the cap was torn. Nothing but the haze shadows it:
    a stipe's straight shadow cut the cone into ruled edges."""
    haze_only = bpy.data.collections.new("haze-only")
    haze_only.objects.link(box)
    for k, cap in enumerate(caps):
        radius = cap["cone_radius"]
        light = bpy.data.lights.new(f"cone{k}", "SPOT")
        light.spot_size = math.radians(100)
        light.spot_blend = 1.0
        light.shadow_soft_size = radius * 0.6
        # By the cap's area, so a small cap of a troop casts a smaller cone than a giant's.
        light.energy = energy * radius * radius
        obj = bpy.data.objects.new(light.name, light)
        obj.matrix_world = Matrix([cap["cone_at"][i:i + 4] for i in range(0, 16, 4)])
        obj.light_linking.receiver_collection = haze_only
        obj.light_linking.blocker_collection = haze_only
        bpy.context.scene.collection.objects.link(obj)


def ambient(level):
    # A new world in Blender 5 renders its Background node, a 0.05 grey by default, and ignores world.color.
    world = bpy.context.scene.world
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (level, level, level, 1)


def render(path):
    scene = bpy.context.scene
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def pixels(path):
    image = bpy.data.images.load(str(path))
    # Read the stored, sRGB-encoded values: a 16-bit PNG would otherwise load converted to linear.
    image.colorspace_settings.name = "Non-Color"
    w, h = image.size
    data = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return data.reshape(h, w, 4), w, h


def setup_scene():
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
    # Every hero stands on z = 0 at the bottom edge of the same frame, so the game can place cards by their foot.
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = CELL_TALL
    scene.render.resolution_x = CELL[0]
    scene.render.resolution_y = CELL[1]
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    # A little below the cap and looking slightly up, as the climber sees it from the column.
    pitch = math.radians(9)
    mid = BOTTOM + CELL_TALL / 2
    cam.location = (0, -20 * math.cos(pitch), mid - 20 * math.sin(pitch))
    cam.rotation_euler = (math.pi / 2 + pitch, 0, 0)
    scene.camera = cam
    return cam


def cap_band(cam, caps):
    """The band of the card, bottom to top as fractions of its height, that the caps cover."""
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    ys = []
    for obj in caps:
        mesh = obj.evaluated_get(depsgraph).to_mesh()
        ys += [world_to_camera_view(scene, cam, obj.matrix_world @ v.co).y for v in list(mesh.vertices)[::7]]
        obj.evaluated_get(depsgraph).to_mesh_clear()
    return [round(max(0.0, min(ys)), 3), round(min(1.0, max(ys)), 3)]


def mouth_span(cam, objs):
    """The span of the card, left to right as fractions of its width, that dark climber-facing surfaces cover."""
    if not objs:
        return None
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    xs = []
    for obj in objs:
        mesh = obj.evaluated_get(depsgraph).to_mesh()
        xs += [world_to_camera_view(scene, cam, obj.matrix_world @ v.co).x for v in list(mesh.vertices)[::7]]
        obj.evaluated_get(depsgraph).to_mesh_clear()
    return [round(max(0.0, min(xs)), 3), round(min(1.0, max(xs)), 3)]


def hero(name, seed):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    model = SPECIES[name](seed)
    cam = setup_scene()
    band = {"cap": cap_band(cam, model.caps)}
    mouth = mouth_span(cam, model.mouth)
    if mouth:
        band["mouth"] = mouth
    body, dark, glow = material("body", 0), material("underside", 0, 0.12), material("glow", model.glow, model.glow_albedo, model.glow_floor)
    for obj in model.parts:
        obj.data.materials.append(body)
    # Moss catches more of the haze than the wood under it, so an overgrown mound reads as more than one dark lump.
    moss = material("moss", 0, 1.0)
    for obj in model.moss:
        obj.data.materials.append(moss)
    # Gills and pores sit in the cap's shadow, so the haze barely lights them; their colour comes from the glow pass.
    for obj in model.dark + model.glowing:
        obj.data.materials.append(dark)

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
    ambient(0.02)
    render(OUT / f"_{name}-haze.png")

    for obj in lights:
        obj.hide_render = True
    ambient(0)
    for obj in model.glowing:
        obj.data.materials[0] = glow
    # Gill light falling on a stipe or trunk is a faint bounce: at full albedo it saturated in the game into flat
    # vertical bands, straight-sided where a cap's shadow ends.
    lit_body = material("lit-body", 0, 0.25)
    for obj in model.parts + model.moss:
        obj.data.materials[0] = lit_body
    # The glow pass renders onto black, not a transparent film: a PNG stores straight colour, which clips wherever
    # thin haze has little alpha, so the haze light came out dimmer beside a body than in front of it.
    bpy.context.scene.render.film_transparent = False
    # The cones fade out over a few levels of an 8-bit PNG, and the game lifts faint light on phones, so the glow
    # pass keeps 16 bits until it is packed.
    bpy.context.scene.render.image_settings.color_depth = "16"
    box = haze_volume()
    if model.cone:
        cone_lights(model.caps, box, model.cone)
    render(OUT / f"_{name}-glow.png")

    haze_px, w, h = pixels(OUT / f"_{name}-haze.png")
    glow_px, _, _ = pixels(OUT / f"_{name}-glow.png")
    lum = lambda p: p[..., 0] * 0.3 + p[..., 1] * 0.55 + p[..., 2] * 0.15
    # Glow is light added onto the scene, so the light scattered in the haze below the cap counts there too.
    packed = np.stack([lum(haze_px), np.sqrt(lum(glow_px)), haze_px[..., 3], np.ones((h, w), np.float32)], axis=-1)
    (OUT / f"_{name}-haze.png").unlink()
    (OUT / f"_{name}-glow.png").unlink()
    return packed, band


def save(pixels_, path):
    image = bpy.data.images.new(path.stem, pixels_.shape[1], pixels_.shape[0], alpha=True)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(pixels_.ravel())
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()


OUT.mkdir(parents=True, exist_ok=True)
if ONLY:
    for name, seed in HEROES:
        if name in ONLY:
            card, band = hero(name, seed)
            save(card, OUT / f"{name}.png")
            print(f"card {name} {band}")
else:
    rendered = [hero(name, seed) for name, seed in HEROES]
    blank = np.zeros_like(rendered[0][0])
    blank[..., 3] = 1
    cells = [card for card, _ in rendered] + [blank] * (-len(rendered) % COLUMNS)
    # Blender images run bottom up, so the first row of cards is the last block of rows in the array.
    rows = [np.concatenate(cells[i:i + COLUMNS], axis=1) for i in range(0, len(cells), COLUMNS)]
    save(np.concatenate(rows[::-1], axis=0), OUT / "heroes.png")
    cards = [{"name": name, **band} for (name, _), (_, band) in zip(HEROES, rendered)]
    (OUT / "heroes.json").write_text(json.dumps({"columns": COLUMNS, "rows": len(rows), "cards": cards}, indent=2) + "\n")
