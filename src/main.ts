import { DefaultLoadingManager } from 'three';
import { createAudio } from './audio/engine';
import { musicKeyAt, type MusicKey } from './audio/music';
import { copyText } from './debug/clipboard';
import { createGod } from './debug/god';
import { installDebugHook, runSummary } from './debug/hook';
import { createPanel } from './debug/panel';
import { parseReplay, stringifyReplay } from './debug/replay-json';
import { loadTuning, saveTuning } from './debug/storage';
import { cameraView, columnDrawHeight, followCamera, type CameraState } from './game/camera';
import { createLoop, STEP_HZ } from './game/loop';
import { createPressLatency } from './game/press-latency';
import { fadeOpacity } from './game/respawn';
import { worldNamed } from './game/worlds';
import { createIntents, KEPT_INTO_A_NEW_RUN, KEPT_THROUGH_MENUS } from './input/intents';
import { bindKeyboard } from './input/keyboard';
import { createInputScript } from './input/script';
import { createTouchControls } from './input/touch';
import { filmAt, skippable, slotOf, type Film, type FilmSlot } from './films/films';
import { DEFAULT_WORLD, loadWorld, WORLD_ABOVE, worldIdOf, type WorldId } from './level/worlds';
import { arrivalSave, bestSteps, changesSave, clearSave, loadBests, loadSave, savedWorld, saveOf, withFinish, writeBests, writeSave, type Resume } from './store/save';
import { clockOutlivesDeath, isBestClimb, isWhole, LADDER, loadClimbs, recordClimb, totalSteps, type Splits } from './store/climbs';
import { loadSettings, saveSettings } from './store/settings';
import { createFetchClient } from './standings/client';
import type { RunUpload } from './standings/contract';
import { arrives, biomeSplits, followChain, newChain, saveLink, type ChainRecorder } from './standings/record';
import { clearRecording, loadRecording, writeRecording } from './store/recording';
import { atTitle, bootOf, FILM, handoffOf, PLAYING, quitWorld, savesOnLeave, scorePlays, simSteps, TITLE, transition, type AppAction, type AppState, type Handoff } from './ui/app';
import { createAbilityCard, powerToTeach } from './ui/ability-card';
import { createCards } from './ui/cards';
import { createFilmPlayer, type FilmAfter, type FilmEnd } from './ui/film';
import { loadSeen, markSeen } from './store/films';
import { createMenu } from './ui/menu';
import { createStandingsScreens } from './ui/standings/screens';
import { createTitleScene } from './ui/title-scene';
import { biomeName, climbOf } from './ui/menu-model';
import { createCracked } from './render/cracked';
import { createHiddenLedges } from './render/hidden';
import { createHud } from './render/hud';
import { createLanterns } from './render/lanterns';
import { createCrumblers } from './render/crumblers';
import { createLife } from './render/life';
import { createPlayerView } from './render/player-view';
import { createPotions } from './render/potions';
import { createShadow, shadowNearness, SICK_RED } from './render/shadow';
import { createSparks } from './render/sparks';
import { paletteNamed } from './render/umbo-atlas';
import { lookNamed } from './render/umbo-look';
import { bandsFor } from './render/bands';
import { createStage } from './render/stage';
import type { ColumnViewport } from './render/layout';
import {
  chooseQuality,
  loadQuality,
  PROBE_FRAMES,
  PROBE_WARMUP_FRAMES,
  probedQuality,
  QUALITY,
  type Quality,
  readDevice,
  saveQuality,
} from './render/quality';
import { createTerrain } from './render/terrain';
import { createThorns } from './render/thorns';
import { createWind } from './render/wind';
import { createSpores } from './render/spores';
import { createWake } from './render/wake';
import { createDashTrail } from './render/dash-trail';
import { createShrines } from './render/shrine';
import { createGates } from './render/gate';
import { createEnding } from './render/ending';
import { createParting } from './render/parting';
import { createArrival, createShade } from './render/shade';
import { createHoldToSkip } from './ui/skip';
import { createAnimator } from './rig/animator';
import { createPowerStage, type PowerStage } from './render/power-stage';
import type { Power } from './level/entities';
import { runEvents, type RunEvent } from './sim/events';
import { isGliding } from './sim/glide';
import { PLAYER_BODY } from './sim/player';
import { recordReplay, type Replay, type ReplayRecorder } from './sim/replay';
import { respawned, stepRun } from './sim/run';
import { startAtLantern } from './sim/lanterns';
import { GAMER_START, NEW_CLIMB, startRun, type RunMode, type RunStart, type RunState } from './sim/run-types';
import { DEFAULT_TUNING, type Tuning } from './sim/tuning';
import { meterHeight } from './sim/world';

const container = document.getElementById('app');
if (!container) throw new Error('missing #app');
// A native menu over the game takes the keyup of a key held under it, as a two-finger tap on a trackpad does.
container.addEventListener('contextmenu', (event) => event.preventDefault());

/** The debug parameters: `?world=`, `?start=`, `?play`, `?god` and the rest. A build reads none, whatever the link says. */
const query = new URLSearchParams(__DEV_SERVER__ ? location.search : '');
const parseStarted = performance.now();
const boot = bootOf(handoffOf(history.state), worldIdOf(query.get('world')), worldIdOf(savedWorld()));
// A handoff is for one load: a refresh after it boots the save.
if (boot.arrive) history.replaceState(null, '');
const worldId = boot.world;
const world = loadWorld(worldId);
const parseMs = performance.now() - parseStarted;
const tuning: { -readonly [K in keyof Tuning]: Tuning[K] } = { ...(__DEV_SERVER__ ? loadTuning() : DEFAULT_TUNING) };

let settings = loadSettings();
const qualityChoice = chooseQuality(query.get('quality'), settings.quality, loadQuality(), readDevice());
if (qualityChoice.source === 'device') saveQuality(qualityChoice.quality, 'device');
const quality = QUALITY[qualityChoice.quality];
// A first launch the device rated high times its own warm-up and remembers low for the next launch if it is slow.
// Automated browsers draw in software, so their frame gaps say nothing about the device.
let probeGaps: number[] | null =
  qualityChoice.source === 'device' && quality.quality === 'high' && !navigator.webdriver ? [] : null;
let probedNext: Quality | null = null;
const look = lookNamed(query.get('umbo'));
const palette = paletteNamed(query.get('palette') ?? look.palette);
const wake = createWake(PLAYER_BODY);
const bands = bandsFor(worldId, world.height);
const stage = createStage(container, columnDrawHeight(world.height), bands, quality, wake.marks);
const hud = createHud(container);
if (world.entities.hazards.length > 0) stage.scene.add(createThorns(world.entities.hazards, world.solids, stage.uniforms));
if (world.entities.winds.length > 0) stage.scene.add(createWind(world.entities.winds, stage.uniforms));
const lanterns = createLanterns(world.entities.lanterns, stage.uniforms);
if (world.entities.lanterns.length > 0) stage.scene.add(lanterns.mesh);
const crumblerRects = world.entities.crumblers.map(({ rect }) => rect);
// Crumblers come first: they find their piece by index, hidden ledges by rect.
const ledges = world.entities.hidden.filter(({ cracked }) => !cracked);
const crackedRock = world.entities.hidden.filter(({ cracked }) => cracked);
const terrain = createTerrain(world.solids, [...crumblerRects, ...ledges.map(({ rect }) => rect)], world.height, columnDrawHeight(world.height), stage.uniforms, quality);
const crumblers = createCrumblers(world.entities.crumblers, terrain.pieces);
stage.scene.add(...terrain.strips, ...terrain.pieces.slice(0, crumblerRects.length).map((piece) => piece.mesh), ...crumblers.objects);
const hiddenLedges = createHiddenLedges(ledges, terrain.pieces);
// A level with no hidden ledge has no mesh, and three.js logs an error for an `add` given nothing.
for (const mesh of hiddenLedges.meshes) stage.scene.add(mesh);
const cracked = crackedRock.length > 0 ? createCracked(crackedRock, world.solids, stage.uniforms) : null;
if (cracked) stage.scene.add(cracked.mesh);
const potions = createPotions(world.entities, stage.uniforms);
stage.scene.add(potions.mesh);
const sparks = createSparks(world.entities.sparks, stage.uniforms);
if (world.entities.sparks.length > 0) stage.scene.add(sparks.mesh);
const playerView = createPlayerView(stage.scene, PLAYER_BODY, palette, look);
stage.setUmbo(playerView.umbo, look.emissive.size > 0);
const dashTrail = createDashTrail(playerView.umbo, palette.light);
stage.scene.add(dashTrail.object);
const shadow = world.sick ? createShadow(world, look) : null;
if (shadow) stage.scene.add(shadow.object);
const shrines = createShrines(world.entities.shrines);
stage.scene.add(shrines.object);
const gates = createGates(world.entities.shrines, stage.uniforms);
stage.scene.add(gates.object);
const crown = world.entities.shrines.find((shrine) => shrine.kind === 'crown');
/** The gate where the shadow tears loose, into the world that starts sick. */
const sickGate = worldId === 'biome-2' ? world.entities.shrines.find((shrine) => shrine.kind === 'gate') : undefined;
const shade = crown || sickGate || world.sick ? createShade(look) : null;
if (shade) stage.scene.add(shade.object);
const arrival = shade && world.sick ? createArrival(shade, world.spawn, shadow?.loose) : null;
const ending = shade && crown ? createEnding(crown.base, world, stage, playerView.umbo, quality, palette, look, shade) : null;
const scene = ending ?? (shade && sickGate ? createParting(sickGate.base, world, stage, playerView.umbo, shade) : null);
let stuck = 0;
const spores = look.spores
  ? createSpores(world.solids, stage.uniforms, stage.pixelRatio, (x, y, now) => {
      if (stuck++ % 3 === 0) wake.mark(x, y, now, 0.7);
    })
  : null;
if (spores) {
  spores.points.name = 'spores';
  stage.scene.add(spores.points);
}
let sporeBurst = 0;
const life = createLife(world.solids, world.height, PLAYER_BODY, playerView.umbo, quality, stage.uniforms, stage.pointScale);
stage.scene.add(...life.objects);
const intents = createIntents();
bindKeyboard(window, intents, () => settings.bindings);
const inputScript = createInputScript(intents);
const pressLatency = createPressLatency();
const touchControls = createTouchControls(container, intents, settings.touch, (at) => pressLatency.pressed(at, performance.now()));

type Session =
  | { readonly kind: 'live' }
  | { readonly kind: 'recording'; readonly recorder: ReplayRecorder }
  | { readonly kind: 'playing'; readonly replay: Replay; index: number };

const BLINK_SEED = 1;

const audio = createAudio(window);
audio.setVolumes(settings);

/** Where a Normal climb begins. On the dev server `?start=<lantern id>` begins at that lantern, lit. */
const devStart: RunStart = startAtLantern(world, query.get('start')) ?? NEW_CLIMB;
/** How the current run began: a Restart and a recording both begin it again, so a Gamer run stays Gamer. */
let start: RunStart = boot.arrive === 'gamer' ? GAMER_START : devStart;
/** Steps climbed in this world in earlier sessions of this climb, and in the Gamer tries a death ended above Biome 1, so a best time counts the whole climb and not the time since Continue. */
let stepOffset = 0;
/** The biomes this climb has already been through, each with its steps. */
let earlier: Splits = boot.earlier;
let resume: Resume | null = loadSave(world, worldId);
/** How long the gate's fade takes, out of one world and again into the next. */
const CROSS_MS = 900;
/** When the fade out of this world began, and when the fade into it began, for a page a crossing booted. */
let crossedAt: number | null = null;
let arrivedAt: number | null = null;

/** A Gamer run counts its steps from zero again when it begins again; above Biome 1 the climb's clock keeps the try it lost. */
function keepClock(lost: RunState): void {
  if (lost.mode === 'gamer' && clockOutlivesDeath(worldId)) stepOffset += lost.step;
}

/**
 * The recording of the climb for the Global Standings, or null when this climb cannot be sent: one begun on the dev
 * server's debug terms, one whose chain lost a piece, and one from before the recording.
 */
let chain: ChainRecorder | null = null;

/** New Climb starts the recording over. */
function beginChain(mode: RunMode): void {
  clearRecording();
  chain = newChain(mode);
}

function dropChain(): void {
  clearRecording();
  chain = null;
}

/** Stores the chain cut at this step, beside a save at `steps` or at a biome's finish. A write that fails breaks the chain. */
function keepChain(steps: number): void {
  const recording = chain?.recording(steps);
  if (chain && !(recording && writeRecording(recording))) dropChain();
}

if (boot.arrive === null) {
  // A Gamer climb writes no save, so a page loaded on its own has lost it.
  if (loadRecording()?.chain.mode === 'gamer') clearRecording();
} else if (worldId === DEFAULT_WORLD) beginChain(boot.arrive);
else {
  const recording = loadRecording();
  chain = recording && arrives(recording, worldId, boot.arrive) ? followChain(recording, 'gate', worldId) : null;
}

/** Loads the page again into `handoff`'s run, or with none, which boots the saved climb's world to its title. */
function reboot(handoff: Handoff | null = null): void {
  for (const key of ['world', 'start', 'play']) query.delete(key);
  history.replaceState(handoff, '', `${location.pathname}${query.size > 0 ? `?${query}` : ''}`);
  location.reload();
}
let bests = loadBests();

let tick = 0;
/** On the dev server only, `?god` stops deaths, turns on every power, and lets `F` toggle flight. */
const god = __DEV_SERVER__ && query.has('god') ? createGod(window, world) : null;
let previous: RunState = startRun(world, start);
let current: RunState = previous;
let animator = createAnimator(BLINK_SEED, current.player, tuning);
let session: Session = { kind: 'live' };
let lastReplay: Replay | null = null;
let best = 0;

const viewOf = () => cameraView(stage.getViewport().visibleHeight, world.height, tuning);
/** The camera with no easing left to do, for a player who was just placed. */
const cameraAt = (run: RunState): CameraState => followCamera({ y: run.player.pos.y }, run.player, viewOf());
let camera = cameraAt(current);

/** A placed player has no step before it: nothing draws between the old place and the new one. */
const place = (run: RunState): void => {
  previous = current = run;
  audio.endSlide();
  animator = createAnimator(BLINK_SEED, run.player, tuning);
  camera = cameraAt(run);
  crumblers.reset();
  shrines.snap();
  scene?.reset();
};

function startRecording(): void {
  dropChain();
  place(startRun(world, start));
  session = { kind: 'recording', recorder: recordReplay(worldId, start, tuning) };
  panel?.setStatus('recording');
}

function stopRecording(): void {
  if (session.kind !== 'recording') return;
  lastReplay = session.recorder.finish();
  session = { kind: 'live' };
  panel?.setStatus(`recorded ${lastReplay.frames.length} steps`);
}

function play(replay: Replay): void {
  dropChain();
  stepOffset = 0;
  earlier = {};
  place(startRun(world, replay.start));
  session = { kind: 'playing', replay, index: 0 };
  panel?.setStatus('replaying');
}

const panel = __DEV_SERVER__ ? createPanel({
  live: tuning,
  onTuningChange: () => {
    saveTuning(tuning);
    if (session.kind === 'recording') {
      session = { kind: 'live' };
      panel?.setStatus('tuning edited, recording discarded');
    }
  },
  replay: {
    start: startRecording,
    stop: stopRecording,
    playLast: () => {
      if (lastReplay) play(lastReplay);
      else panel?.setStatus('nothing recorded');
    },
  },
  onCollisionBoxToggle: playerView.showCollisionBox,
  copyText: (text) => void copyText(text),
  startOpen: query.has('debug'),
  startCollapsed: window.matchMedia('(pointer: coarse)').matches,
}) : null;

/** On the dev server `?nofilm` leaves the films out, so a scenario that crosses a gate does not wait on one. */
const filmsOff = __DEV_SERVER__ && query.has('nofilm');
const filmIn = (slot: FilmSlot | null): Film | null => (filmsOff ? null : filmAt(slot));
/** The film that opens the biome a gate led into, which plays before control and before any step of the clock. */
const arrivalSlot = boot.arrive ? slotOf(worldId, 'start') : null;
const arrivalFilm = filmIn(arrivalSlot);

let app: AppState = arrivalFilm ? FILM : query.has('play') || boot.arrive ? PLAYING : TITLE;

function dispatch(action: AppAction): void {
  const { state: next, effect } = transition(app, action);
  if (next === app) return;
  if (effect?.kind === 'start' && boot.home !== worldId) return reboot({ world: boot.home, arrive: effect.mode, earlier: {} });
  const openingSlot = effect?.kind === 'start' ? slotOf(worldId, 'start') : null;
  const opening = filmIn(openingSlot);
  const state = opening ? FILM : next;
  const at = performance.now();
  if (effect) {
    if (effect.kind === 'quit') {
      persistIfClimbing();
      // A title of another world than the save's would hide its Continue.
      if (quitWorld(boot, worldIdOf(savedWorld())) !== worldId) return reboot();
    }
    if (effect.kind === 'restart') {
      keepClock(current);
      place(respawned(current, world));
      chain?.restart();
    }
    else {
      if (effect.kind === 'start') {
        start = effect.mode === 'gamer' ? GAMER_START : devStart;
        stepOffset = 0;
        earlier = {};
        beginChain(effect.mode);
      } else if (effect.kind === 'continue' && resume) {
        start = resume.start;
        stepOffset = resume.steps;
        earlier = resume.earlier;
        const recording = loadRecording();
        const link = recording && saveLink(recording, worldId, resume.steps);
        chain = recording && link ? followChain(recording, link, worldId) : null;
      } else if (effect.kind === 'continue') chain = null;
      place(startRun(world, start));
    }
    session = { kind: 'live' };
  }
  const startsRun = effect?.kind === 'start' || effect?.kind === 'continue';
  intents.releaseAll(at, startsRun ? KEPT_INTO_A_NEW_RUN : KEPT_THROUGH_MENUS);
  touchControls.releaseDirections(at);
  if (simSteps(state)) intents.drain(at);
  if (app.kind === 'finished') cards.hideEndCard();
  if (state.kind !== 'playing') cards.hideTitleCard();
  if (effect?.kind === 'start') {
    if (!opening) cards.showTitleCard();
    taught.clear();
  }
  if (state.kind === 'learning') beginLesson(state.power);
  else if (app.kind === 'learning') abilityCard.hide();
  app = state;
  menu.show(app);
  if (opening && openingSlot) beginFilm(openingSlot, opening, 'fade', false, openTitleCard);
}

const standings = createStandingsScreens({ root: container, client: createFetchClient(), sound: audio.playMenu });
/** The recording of the whole run the end card shows, or null for a whole run that cannot be sent. Undefined when the end card shows less than a whole run. */
let endedRun: RunUpload | null | undefined;
const cards = createCards(container, () => {
  filmPlayer.clear();
  const quit = (): void => dispatch({ kind: 'quit' });
  if (endedRun === undefined) quit();
  else standings.afterEndCard(endedRun, quit);
});
const abilityCard = createAbilityCard(container, () => settings.bindings, () => dispatch({ kind: 'learned' }));

const filmPlayer = createFilmPlayer(container);
/** The films this save has seen, so a later climb may skip them. */
let seen = loadSeen();
/** Whether a press may skip the film that plays now. */
let filmSkippable = false;

const openTitleCard = (): void => {
  dispatch({ kind: 'filmed' });
  cards.showTitleCard();
};

/** Loads a film ahead, so it starts at once when its moment comes. */
function preloadFilm(slot: FilmSlot | null): void {
  const film = filmIn(slot);
  if (slot && film) filmPlayer.preload(slot, film);
}

/**
 * Plays a film with the game in its film state, where the sim, the clock and the score stand still, and then runs `next`.
 * A film that fails to load or play ends at once, so the game never waits on one.
 */
function beginFilm(slot: FilmSlot, film: Film, after: FilmAfter, fromBlack: boolean, next: (end: FilmEnd) => void): void {
  filmSkippable = skippable(film, seen.has(slot));
  audio.hush(true);
  cards.hideTitleCard();
  dispatch({ kind: 'film' });
  void filmPlayer.play(slot, film, { after, fromBlack, volume: Math.max(settings.music, settings.sfx) }).then((end) => {
    if (end !== 'failed') seen = markSeen(seen, slot);
    audio.hush(false);
    next(end);
  });
}

/**
 * Ends a biome: the scene, unless the film replaces it, then the film, then `next`. `leaves` holds the screen black for the
 * crossing. Otherwise the film's last picture stays under the end card, in place of the world it left at the crown.
 */
function endBiome(next: () => void, leaves: boolean): void {
  const slot = slotOf(worldId, 'end');
  const film = session.kind === 'playing' ? null : filmIn(slot);
  // The next biome's film loads under this one, which a crossing then plays with no wait.
  if (leaves) preloadFilm(slotOf(WORLD_ABOVE[worldId] ?? worldId, 'start'));
  // A film that replaces the scene and fails to play hands back to the scene, so the parting and the ending are never lost.
  const afterFilm = (end: FilmEnd): void => (scene && film?.replacesScene && end === 'failed' ? playScene(next) : next());
  const withFilm = slot && film ? () => beginFilm(slot, film, leaves ? 'black' : 'still', false, afterFilm) : next;
  if (scene && !film?.replacesScene) playScene(withFilm);
  else withFilm();
}

/** The powers the card has taught on this climb, so a power teaches once however often the run loses and wins it back. */
const taught = new Set<Power>();
/** On the dev server `?nocard` leaves the card out, so a scenario that scripts a climb past a shrine keeps stepping. */
const cardOff = __DEV_SERVER__ && (query.has('nocard') || god !== null);

/** The card's demo, made when a card first shows, so a climb that never reaches a shrine never draws a second Umbo. */
let powerStage: PowerStage | null = null;

function beginLesson(power: Power): void {
  powerStage ??= createPowerStage(stage, bands, palette, look, tuning, quality);
  powerStage.begin(power, current.player.pos.y);
  abilityCard.show(power, coarsePointer.matches);
}

if (boot.arrive && !arrivalFilm) cards.showTitleCard();
/** When a skip cut to a scene's last picture, which fades in from black. */
let cutAt = -Infinity;
createHoldToSkip(
  container,
  () => app.kind === 'scene' || (app.kind === 'film' && filmSkippable),
  () => {
    if (app.kind === 'film') return filmPlayer.skip();
    if (!scene?.skip) return afterScene();
    scene.skip();
    cutAt = performance.now();
  },
);

const coarsePointer = window.matchMedia('(pointer: coarse)');
createTitleScene(container);
const menu = createMenu({
  root: container,
  settings,
  dispatch,
  hasSave: () => resume !== null,
  climb: () => climbOf(current, world, worldId),
  sound: audio.playMenu,
  onSettings: (next) => {
    settings = next;
    saveSettings(settings);
    touchControls.setSettings(settings.touch);
    audio.setVolumes(settings);
  },
  onQuality: () => location.reload(),
  onStandings: standings.open,
});
menu.show(app);
standings.offerKept();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  persistIfClimbing();
  dispatch({ kind: 'pause' });
});
window.addEventListener('pagehide', persistIfClimbing);

window.addEventListener('keydown', (event) => {
  if (event.code === 'Backquote') panel?.toggle();
});

const recorder = __DEV_SERVER__ ? installDebugHook({
  getState: () => ({
    tick,
    viewport: stage.getViewport(),
    player: current.player,
    run: runSummary(current, world),
    camera,
    meter: { height: meterHeight(current.player, world), best, top: world.height - world.spawn.y },
    parseMs,
    drawCalls: stage.drawCalls(),
    triangles: stage.triangles(),
    quality: quality.quality,
    qualitySource: qualityChoice.source,
    pixelRatio: stage.pixelRatio.value,
    body: PLAYER_BODY,
    world,
    tuning,
    pose: animator.pose(),
    app: app.kind,
    clock: totalSteps(earlier) + stepOffset + current.step,
    film: filmPlayer.debug(),
    settings,
    replay: {
      mode: session.kind,
      step:
        session.kind === 'playing'
          ? session.index
          : session.kind === 'recording'
            ? session.recorder.length()
            : 0,
    },
  }),
  scriptInput: (events) => {
    inputScript.schedule(events, tick);
    return tick;
  },
  loadReplay: (json) => {
    const { replay } = parseReplay(json, worldNamed);
    if (replay.world !== worldId) throw new Error(`the replay runs in '${replay.world}', and this page shows '${worldId}'`);
    lastReplay = replay;
    play(replay);
  },
  lastReplay: () => (lastReplay ? stringifyReplay(lastReplay, world) : null),
  audio: audio.debug,
}) : null;

/** Writes the climb as it stands: the checkpoint lantern stays, the steps and what was gathered move on. A replay leaves no save. */
function persist(): void {
  if (session.kind === 'playing') return;
  const throughGate = current.mode === 'normal' && Object.keys(earlier).length > 0;
  const save =
    saveOf(current, world, worldId, stepOffset, earlier) ??
    (throughGate ? arrivalSave(world, worldId, earlier, stepOffset + current.step) : null);
  if (save && writeSave(save)) {
    resume = loadSave(world, worldId);
    keepChain(save.steps);
  }
}

/** Leaving a live climb keeps its clock, so Continue does not rewind the best time. */
function persistIfClimbing(): void {
  if (savesOnLeave(app)) persist();
}

/** A run begun by `?start=` skips the climb up to its lantern, so its time says nothing about the climb. Nor does one in god mode. */
const timesCount = (): boolean => !god && session.kind !== 'playing' && (start !== devStart || devStart === NEW_CLIMB);
/** A climb the board could take: no debug term of the dev server ever touched it, and it runs under the tuning the server replays. */
const recordable = (): boolean =>
  timesCount() && !boot.named && devStart === NEW_CLIMB && (Object.keys(DEFAULT_TUNING) as (keyof Tuning)[]).every((key) => tuning[key] === DEFAULT_TUNING[key]);

/** Progress saves the climb, and a finish keeps its time if it is the best. */
function keepProgress(events: readonly RunEvent[]): void {
  if (changesSave(events)) persist();
  for (const event of events) {
    if (event.kind !== 'biomeFinished') continue;
    const steps = stepOffset + event.steps;
    if (timesCount()) {
      const next = withFinish(bests, worldId, current.mode, steps);
      if (next !== bests && writeBests(next)) bests = next;
    }
    // A biome whose time does not count stays out, so the climb never counts as whole.
    const splits: Splits = timesCount() ? { ...earlier, [worldId]: steps } : earlier;
    const above = WORLD_ABOVE[worldId];
    if (above) keepChain(steps);
    // A Normal crossing saves the next world's spawn before the fade, so a tab closed during it keeps the climb.
    if (current.mode === 'normal' && session.kind !== 'playing') {
      if (above ? writeSave(arrivalSave(loadWorld(above), above, splits)) : clearSave()) resume = null;
    }
    if (above && session.kind !== 'playing') {
      endBiome(() => cross(above, splits), true);
      continue;
    }
    const whole = timesCount() && isWhole(splits);
    const total = whole ? totalSteps(splits) : steps;
    const best = timesCount() && (whole ? isBestClimb(loadClimbs(), current.mode, total) : bestSteps(bests, worldId, current.mode) === steps);
    if (whole) recordClimb({ mode: current.mode, splits, steps: total, at: new Date().toISOString(), ...chain?.tally() });
    endedRun = whole ? (chain?.upload(biomeSplits(splits)) ?? null) : undefined;
    if (endedRun) standings.keep(endedRun);
    dropChain();
    const biomes = whole ? LADDER.map((id) => ({ name: biomeName(id), steps: splits[id] ?? 0 })) : [];
    const card = { steps: total, biomes, seeds: [...current.taken], best, crowned: ending !== null };
    endBiome(() => {
      cards.showEndCard(card);
      dispatch({ kind: 'finish' });
    }, false);
  }
}

/** Fades out, and loads the world above behind the dark. */
function cross(above: WorldId, splits: Splits): void {
  crossedAt = performance.now();
  dispatch({ kind: 'cross' });
  const mode = current.mode;
  window.setTimeout(() => reboot({ world: above, arrive: mode, earlier: splits }), CROSS_MS);
}

/** What the scene leads to: the end card, or the crossing. */
let afterScene = (): void => {};

function playScene(after: () => void): void {
  scene?.begin(current, animator);
  afterScene = after;
  dispatch({ kind: 'scene' });
}

/** Plays one step of the scene, which goes on under what follows it. The run stays as it was at the touch that began it. */
function stepScene(): void {
  const from = scene?.time() ?? null;
  if (!scene || from === null) return;
  scene.step();
  const to = scene.time() ?? from;
  camera = followCamera(camera, current.player, viewOf());
  if (app.kind !== 'scene') return;
  for (const { at, sound } of scene.sounds) if (at >= from && at < to) audio.playInTune(sound);
  if (to >= scene.length) afterScene();
}

/** Frames the world still draws behind the title: until its textures load, and a few more to upload them, so the first frame of play is ready. */
let warmFrames = Infinity;
DefaultLoadingManager.onLoad = () => {
  warmFrames = 10;
};
let placedFor: ColumnViewport | null = null;
let musicKey: MusicKey | null = null;
let batchStart = 0;
let batchEnd = 0;
let batchSteps = 0;

const loop = createLoop({
  step: (stepTime) => {
    if (!simSteps(app)) return stepScene();
    if (batchSteps === 0) batchStart = performance.now();
    inputScript.feed(tick, stepTime);
    const frame = intents.sampleFrame(stepTime);
    for (const latency of pressLatency.stepped(stepTime, performance.now())) {
      recorder?.recordPressLatency(latency);
    }
    previous = current;
    let input = frame;
    let stepTuning: Tuning = tuning;
    let ended = false;
    if (session.kind === 'playing') {
      const recorded = session.replay.frames[session.index];
      if (recorded) {
        input = recorded;
        stepTuning = session.replay.tuning;
        session.index++;
      } else {
        session = { kind: 'live' };
        panel?.setStatus('replay finished');
        ended = true;
      }
    } else if (session.kind === 'recording') {
      session.recorder.push(frame);
    }
    // The step that finds the replay over leaves the run where the replay's last frame put it.
    if (!ended) current = stepRun(current, input, world, stepTuning);
    if (god && session.kind === 'live') current = god.after(previous, current, input, stepTuning);
    const events = runEvents(previous, current, world);
    recorder?.recordEvents(tick, events);
    if (chain && !recordable()) dropChain();
    chain?.step(input, current, events);
    audio.play(ending ? events.filter((event) => event.kind !== 'biomeFinished') : events, current.player.pos.y / world.height);
    keepProgress(events);
    const unlocked = cardOff || session.kind !== 'live' ? null : powerToTeach(events, taught);
    if (unlocked) {
      taught.add(unlocked);
      dispatch({ kind: 'learn', power: unlocked });
    }
    if (events.some((event) => event.kind === 'respawned')) {
      keepClock(previous);
      place(current);
    }
    else animator.step(previous.player, current.player, input, stepTuning, isGliding(previous, input));
    shadow?.step(previous, current, animator.pose(), performance.now() / 1000);
    scene?.follow?.(previous.player, current, animator.pose());
    dashTrail.step(current.player);
    touchControls.showDash(current.powers.dash);
    touchControls.setSick(current.sick !== undefined);
    if (current.dash.charges > previous.dash.charges) touchControls.glintDash();
    wake.step(previous.player, current.player, performance.now() / 1000);
    life.step(previous.player, current.player, performance.now() / 1000);
    if (previous.player.mode.kind !== current.player.mode.kind && current.player.mode.kind !== 'dead') sporeBurst += 3;
    camera = followCamera(camera, current.player, viewOf());
    best = Math.max(best, meterHeight(current.player, world));
    tick++;
    batchSteps++;
    batchEnd = performance.now();
  },
  render: (alpha) => {
    if (stage.getViewport() !== placedFor) {
      placedFor = stage.getViewport();
      menu.place(placedFor);
    }
    playerView.draw(previous.player, current.player, alpha, animator.pose());
    dashTrail.draw(playerView.umbo.object.position.x, playerView.umbo.object.position.y, alpha);
    if (shadow) {
      shadow.frame(previous, current, alpha, performance.now() / 1000);
      playerView.umbo.setSick(current.sick ? 1 : 0);
      dashTrail.setColor(current.sick ? SICK_RED : Number.parseInt(palette.light.slice(1), 16));
    }
    shrines.frame(current.powers, playerView.umbo.object.position.x, playerView.umbo.object.position.y, performance.now() / 1000);
    gates.frame(current.finishedAt !== null, performance.now() / 1000);
    if (spores) {
      const { x, y } = playerView.umbo.object.position;
      spores.update(x, y + 0.75, Math.hypot(current.player.vel.x, current.player.vel.y), sporeBurst, performance.now() / 1000);
      sporeBurst = 0;
    }
    const carried = current.mode === 'normal' ? current.sparks : null;
    lanterns.frame(current.mode === 'normal' ? current.lit : null, (carried ?? 0) > 0, current.player.pos.y, performance.now() / 1000);
    life.frame(playerView.umbo.object.position.x, playerView.umbo.object.position.y, performance.now() / 1000);
    crumblers.frame(current, performance.now() / 1000);
    hiddenLedges.frame(current, performance.now() / 1000);
    cracked?.frame(current, performance.now() / 1000);
    potions.frame(current);
    sparks.frame(current);
    const now = performance.now();
    if (boot.arrive && app.kind !== 'film') arrivedAt ??= now;
    const crossing = crossedAt === null ? 0 : Math.min(1, (now - crossedAt) / CROSS_MS);
    const arriving = arrivedAt === null ? (boot.arrive ? 1 : 0) : Math.max(0, 1 - (now - arrivedAt) / CROSS_MS);
    const cut = Math.max(0, 1 - (now - cutAt) / CROSS_MS);
    const sceneAt = scene?.time() ?? null;
    if (sceneAt !== null) dashTrail.object.visible = false;
    if (shadow) shadow.object.visible = sceneAt === null;
    arrival?.frame(current, animator.pose(), now / 1000);
    stage.setCameraY(scene?.frame(camera.y, now / 1000) ?? camera.y);
    if (!scorePlays(app)) musicKey = null;
    else {
      musicKey = musicKeyAt(world.entities.sections, current.player.pos.y, musicKey);
      if (scene && sceneAt !== null) musicKey = scene.music(sceneAt, musicKey);
    }
    audio.setScene({ music: musicKey, height: current.player.pos.y / world.height, shadow: app.kind === 'playing' && sceneAt === null ? shadowNearness(current) : 0 });
    hud.update({
      timerSteps: current.mode === 'gamer' ? totalSteps(earlier) + stepOffset + current.step : null,
      sparks: world.entities.sparks.length > 0 ? carried : null,
      fade: Math.max(fadeOpacity(current.phase), crossing, arriving, cut),
      bars: scene?.bars?.() ?? 0,
      viewport: stage.getViewport(),
    });
    if (!atTitle(app) || probeGaps || warmFrames > 0) stage.render();
    if (warmFrames > 0) warmFrames--;
    if (app.kind === 'learning' && powerStage) abilityCard.setPressed(powerStage.draw(performance.now(), abilityCard.window()));
  },
  now: () => performance.now(),
});

document.addEventListener('gesturestart', (event) => event.preventDefault());

let lastFrameAt = performance.now();
function onFrame(): void {
  const started = performance.now();
  batchSteps = 0;
  loop.frame();
  const finished = performance.now();
  const stepMs = batchSteps > 0 ? (batchEnd - batchStart) / batchSteps : 0;
  recorder?.recordFrame(started - lastFrameAt, finished - started, batchSteps, stepMs);
  if (probeGaps && probeGaps.push(started - lastFrameAt) === PROBE_WARMUP_FRAMES + PROBE_FRAMES) {
    probedNext = probedQuality(probeGaps.slice(PROBE_WARMUP_FRAMES));
    saveQuality(probedNext, 'probe');
    probeGaps = null;
  }
  lastFrameAt = started;
  requestAnimationFrame(onFrame);
}

if (__DEV_SERVER__ && query.has('perf')) {
  void import('./debug/readout').then(({ mountReadout }) =>
    mountReadout(() => ({
      quality: quality.quality,
      qualitySource: qualityChoice.source,
      probedNext: probedNext !== quality.quality ? probedNext : null,
      pixelRatio: stage.pixelRatio.value,
    })),
  );
}

if (arrivalSlot && arrivalFilm) beginFilm(arrivalSlot, arrivalFilm, 'cut', true, openTitleCard);
// The biome's end film loads once the world has had its first seconds, and the first film only where a New Climb starts.
window.setTimeout(() => {
  preloadFilm(slotOf(worldId, 'end'));
  if (!boot.arrive && worldId === boot.home) preloadFilm(slotOf(worldId, 'start'));
}, 2000);

stage.compileAll();
console.log(`climb: loop ${STEP_HZ}Hz`);
requestAnimationFrame(onFrame);
