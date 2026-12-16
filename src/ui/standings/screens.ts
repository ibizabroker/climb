import type { MenuCue } from '../../audio/cues';
import type { Reply, StandingsClient } from '../../standings/client';
import { BOARDS, type Board, type Device, type PlayerKey, type RunUpload, type StandingsView, type SubmitCode, type SubmitOutcome } from '../../standings/contract';
import { checkName, newPlayerKey, parsePlayerKey } from '../../standings/identity';
import { loadClimbs } from '../../store/climbs';
import { afterSubmit, loadRecord, queueRun, sameRun, updateRecord, type Player, type QueuedRun, type SubmitResult } from '../../store/standings';
import { viewBody } from './board';
import { confirmDialog, facts, formDialog, type Dialog } from './dialog';
import { createFullBoard } from './full';
import { BOARD_NAMES, isTransient, nameFaultText, reasonText, totalText } from './format';
import { createLayer, el } from './layer';
import { timesBody } from './times';

export interface StandingsScreensDeps {
  readonly root: HTMLElement;
  readonly client: StandingsClient;
  readonly sound: (cue: MenuCue) => void;
  /** Milliseconds between asks for the view while the player's run is being checked. */
  readonly pollMs?: number;
}

/** The Global Standings as one layer over the game: the name dialog, the standings, the full board and the personal times. */
export interface StandingsScreens {
  /**
   * The player went on from the end card of a whole run. `run` is its recording, or null for a whole run that cannot
   * be sent. Calls `done` once, when the player leaves the screens, or at once when there is nothing to show.
   * A call while the screens are open does nothing.
   */
  readonly afterEndCard: (run: RunUpload | null, done: () => void) => void;
  /**
   * The run reached the crown. Saves it so a tab closed on the end card loses nothing: the next launch sends it for a
   * player with a name and offers it to one without. The flow after the end card takes it from there.
   */
  readonly keep: (run: RunUpload) => void;
  /** Offers the run `keep` saved to a player with no name yet, when none of the screens is open. A player with a name sends it silently at launch. */
  readonly offerKept: () => void;
  /** Opens the standings from the title menu. While they are open, no input reaches the menu under them. */
  readonly open: () => void;
}

type Tab = Board | 'times';
/** A player with a name to send a run under. */
type Named = Pick<QueuedRun, 'key' | 'name'>;
const TAB_NAMES: Readonly<Record<Tab, string>> = {
  ...BOARD_NAMES,
  times: 'My times',
};
const QUEUED = 'Your climb is waiting. It will be sent when you are back online.';
const REJECTED = 'Your last climb did not check out, so it is not on the board.';
const SLOWER = 'This climb is not faster than your best, so the board keeps your best.';
const NAME_HELP = 'Only your best time is kept. You can change your name later.';

/** What a submit's answer means for the record. */
function resultOf(reply: Reply<SubmitOutcome, SubmitCode>): SubmitResult {
  if (reply.ok) return 'sent';
  if (isTransient(reply.error.code)) return 'waiting';
  return reply.error.code === 'name-taken' || reply.error.code === 'name-invalid' ? 'name-refused' : 'refused';
}

/** The stored key, when the server knows it. */
const knownKey = (): PlayerKey | null => {
  const { player } = loadRecord();
  return player?.known ? player.key : null;
};

export function createStandingsScreens({ root, client, sound, pollMs = 4000 }: StandingsScreensDeps): StandingsScreens {
  const layer = createLayer(root, sound);
  const coarse = window.matchMedia('(pointer: coarse)');
  const compact = (): boolean => coarse.matches;
  const device = (): Device => (compact() ? 'phone' : 'desktop');
  let leave: () => void = () => {};
  let timer: number | undefined;
  /** Moves on with each screen, so an answer that arrives after its screen went does nothing. */
  let epoch = 0;
  let flushing = false;
  /** The submit in flight. Every submit waits for the one before it, so one key never races itself. */
  let sending: Promise<unknown> = Promise.resolve();
  /** Runs sent and not yet answered. A queued run among them is not waiting for the browser to be back. */
  const inFlight: QueuedRun[] = [];
  const goes = (entry: QueuedRun): boolean => inFlight.some((sent) => sameRun(sent, entry));
  let current: Tab = 'normal';
  /** The player's rank on `current`, for "Jump to me". */
  let myRank: number | null = null;

  function turn(): number {
    window.clearTimeout(timer);
    return ++epoch;
  }

  function exit(): void {
    turn();
    layer.close();
    const done = leave;
    leave = () => {};
    done();
  }

  /**
   * Sends one run, after any submit still in flight, and settles the record by the answer. An answer from the server
   * sends what is left in the queue, as a faster run kept there while a slower one went.
   */
  async function send(entry: QueuedRun): Promise<Reply<SubmitOutcome, SubmitCode>> {
    const reply = sending.then(() => client.submit(entry)).catch((): Reply<SubmitOutcome, SubmitCode> => ({ ok: false, error: { code: 'unavailable' } }));
    sending = reply;
    inFlight.push(entry);
    const answer = await reply;
    inFlight.splice(inFlight.indexOf(entry), 1);
    updateRecord((record) => afterSubmit(record, entry, resultOf(answer)));
    if (answer.ok || !isTransient(answer.error.code)) void flush();
    return answer;
  }

  /**
   * Sends each queued run not already in flight, once. Stops at the first that still cannot go. Returns whether any
   * went. The queue is read again after each answer, so a run queued meanwhile goes too.
   */
  async function flush(): Promise<boolean> {
    if (flushing) return false;
    flushing = true;
    let sent = false;
    const tried: QueuedRun[] = [];
    try {
      for (;;) {
        const next = loadRecord().queue.find((queued) => !goes(queued) && !tried.some((done) => sameRun(done, queued)));
        if (!next) break;
        tried.push(next);
        const reply = await send(next);
        if (!reply.ok && isTransient(reply.error.code)) break;
        sent ||= reply.ok;
      }
    } finally {
      flushing = false;
    }
    return sent;
  }
  window.addEventListener('online', () => void flush().then((sent) => sent && layer.isOpen() && refreshBoard()));
  const kept = loadRecord();
  if (kept.player?.name && kept.pending) {
    const entry = { key: kept.player.key, name: kept.player.name, device: device(), run: kept.pending };
    updateRecord((record) => ({ ...record, queue: queueRun(record.queue, entry), pending: null }));
  }
  if (navigator.onLine) void flush();

  function remember(player: Omit<Player, 'known'>): void {
    updateRecord((record) => ({ ...record, player: { ...player, known: true } }));
  }

  /**
   * Queues the run under `player`, whose key stays on this device as asked for until the server takes it, then sends it.
   * The run waits in the queue until its answer, so a tab closed before then sends it again at the next launch.
   */
  function queueAndSend(player: Named, run: RunUpload) {
    const entry = { key: player.key, name: player.name, device: device(), run };
    updateRecord((record) => ({ ...record, player: record.player?.name ? record.player : { ...player, known: false }, queue: queueRun(record.queue, entry), pending: null }));
    return send(entry);
  }

  /** The run is not recorded: not sent, not queued, not kept. Its time stays in My times. */
  const discard = (): void => {
    updateRecord((record) => ({ ...record, pending: null }));
    exit();
  };

  function confirmDiscard(run: RunUpload, key: PlayerKey, typed: string): void {
    turn();
    const dialog = confirmDialog({
      title: 'Are you sure?',
      lines: ['This run will not be recorded.'],
      ok: 'OK',
      back: 'Back',
      onOk: discard,
      onBack: () => askName(run, key, typed),
    });
    layer.show(dialog.element, () => askName(run, key, typed), dialog.back);
  }

  function askName(run: RunUpload, key: PlayerKey = newPlayerKey(), typed = '', message?: string): void {
    const mine = turn();
    const { claimed } = run;
    const dialog = formDialog({
      title: 'Add your climb to the Global Standings?',
      extra: [
        facts([
          ['Time', totalText(claimed)],
          ['Deaths', String(claimed.deaths)],
          ['Collectibles', String(claimed.collectibles)],
        ]),
      ],
      label: 'Your name',
      value: typed,
      submit: 'Add my climb',
      cancel: 'Not now',
      small: NAME_HELP,
      onCancel: () => confirmDiscard(run, key, dialog.input.value),
      onSubmit: async (raw) => {
        const checked = checkName(raw);
        if (!checked.ok) return dialog.say(nameFaultText(checked.fault), true);
        const name = checked.name;
        dialog.lock(true);
        dialog.say('Adding your climb...');
        const reply = await queueAndSend({ key, name }, run);
        if (mine !== epoch) return;
        dialog.lock(false);
        if (reply.ok)
          return showBoard(run.chain.mode, {
            view: reply.value.view,
            notice: reply.value.kept ? undefined : SLOWER,
          });
        if (isTransient(reply.error.code)) return showBoard(run.chain.mode);
        dialog.say(reasonText(reply.error), true);
        if (reply.error.code !== 'name-taken' && reply.error.code !== 'name-invalid') dialog.submit.hidden = true;
      },
    });
    layer.show(dialog.element, () => confirmDiscard(run, key, dialog.input.value), compact() ? null : dialog.input);
    if (message) dialog.say(message, true);
  }

  async function sendAsReturning(run: RunUpload, player: Named): Promise<void> {
    showBoard(run.chain.mode, { notice: 'Sending your climb...', wait: true });
    const mine = epoch;
    const reply = await queueAndSend(player, run);
    if (mine !== epoch) return;
    if (reply.ok)
      return showBoard(run.chain.mode, {
        view: reply.value.view,
        notice: reply.value.kept ? undefined : SLOWER,
      });
    if (isTransient(reply.error.code)) return showBoard(run.chain.mode);
    if (resultOf(reply) === 'name-refused') return askName(run, newPlayerKey(), player.name, reasonText(reply.error));
    showBoard(run.chain.mode, {
      notice: `Your climb was not added. ${reasonText(reply.error)}`,
    });
  }

  function refreshBoard(): void {
    showBoard(current);
  }

  function showBoard(tab: Tab, opts: { view?: StandingsView; notice?: string; wait?: boolean } = {}): void {
    const mine = turn();
    current = tab;
    myRank = null;
    const record = loadRecord();
    const small = compact();
    const player = record.player;
    /** The key the board is read with: only one the server knows, so a name still being asked for costs no guess. */
    const key = player?.known ? player.key : null;
    const screen = el('section', 'st-screen st-board');
    const head = el('header', 'menu-head');
    head.append(el('h1', 'menu-title st-title', 'Global Standings'));
    const tabs = el('div', 'st-tabs');
    tabs.dataset['line'] = '';
    tabs.setAttribute('role', 'tablist');
    const names: Tab[] = player ? [...BOARDS, 'times'] : [...BOARDS];
    const buttons = names.map((name) => {
      const button = el('button', 'menu-button menu-pill st-tab', TAB_NAMES[name]);
      button.type = 'button';
      button.dataset['tab'] = name;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String(name === tab));
      button.addEventListener('click', () => name !== tab && showBoard(name));
      return button;
    });
    tabs.append(...buttons);
    const notice = el('p', 'st-notice');
    notice.setAttribute('role', 'status');
    const content = el('div', 'st-content');
    const actions = el('div', 'st-actions');
    actions.dataset['line'] = '';
    const action = (label: string, run: () => void): HTMLButtonElement => {
      const button = el('button', 'menu-button menu-pill', label);
      button.type = 'button';
      button.addEventListener('click', run);
      return button;
    };
    const full = action('Full board', () => tab !== 'times' && showFull(tab));
    full.hidden = tab === 'times';
    actions.append(
      full,
      action('Keep my name', () => showCode(tab)),
      ...(player?.known ? [action('Change name', () => showRename(tab, player))] : []),
      action('Close', exit),
    );
    screen.append(head, tabs, notice, content, actions);
    layer.show(screen, exit, buttons[names.indexOf(tab)]);

    const waiting = (extra?: string): void => {
      notice.textContent = [extra, loadRecord().queue.some((queued) => !goes(queued)) ? QUEUED : ''].filter(Boolean).join(' ');
    };
    waiting(opts.notice);
    if (tab === 'times') {
      content.replaceChildren(timesBody(loadClimbs(), small));
      return;
    }

    const apply = (view: StandingsView): void => {
      content.replaceChildren(viewBody(view, { compact: small, focusable: false }));
      // The server drops a player whose only run its replay rejected, so the name has to be asked for again.
      const forgotten = key !== null && view.you === null;
      if (forgotten) updateRecord((r) => ({ ...r, player: r.player?.key === key ? null : r.player }));
      const rejected = forgotten || view.you?.latest === 'rejected';
      const told = !forgotten && loadRecord().told.includes(tab);
      if (rejected !== told)
        updateRecord((r) => ({
          ...r,
          told: rejected ? [...r.told, tab] : r.told.filter((board) => board !== tab),
        }));
      waiting(rejected && !told ? REJECTED : opts.notice);
      myRank = view.you?.around.find((row) => row.mine)?.rank ?? null;
      if (view.you?.latest === 'checking') timer = window.setTimeout(() => void load(), pollMs);
    };
    const load = async (): Promise<void> => {
      const reply = await client.view(tab, key);
      if (mine !== epoch) return;
      if (reply.ok) return apply(reply.value);
      content.replaceChildren(el('p', 'st-empty', reasonText(reply.error)));
      const retry = action('Try again', () => void load());
      content.append(retry);
      if (key && isTransient(reply.error.code)) timer = window.setTimeout(() => void load(), pollMs * 2);
    };
    if (opts.view) apply(opts.view);
    else if (!opts.wait) void load();
  }

  function showFull(board: Board): void {
    turn();
    const view = createFullBoard({
      client,
      board,
      key: knownKey(),
      compact: compact(),
      myRank,
      back: () => showBoard(board),
    });
    layer.show(view.element, () => showBoard(board), view.start);
  }

  function showRename(tab: Tab, player: Player): void {
    const mine = turn();
    const dialog: Dialog = formDialog({
      title: 'Change your name',
      lines: ['Your times stay. Only the name on the board changes.'],
      label: 'Your name',
      value: player.name ?? '',
      submit: 'Save name',
      cancel: 'Cancel',
      onCancel: () => showBoard(tab),
      onSubmit: async (raw) => {
        const checked = checkName(raw);
        if (!checked.ok) return dialog.say(nameFaultText(checked.fault), true);
        const name = checked.name;
        dialog.lock(true);
        const reply = await client.rename(player.key, name);
        if (mine !== epoch) return;
        dialog.lock(false);
        if (!reply.ok && reply.error.code === 'unknown-player') {
          updateRecord((record) => ({ ...record, player: null }));
          return showBoard(tab, { notice: reasonText(reply.error) });
        }
        if (!reply.ok) return dialog.say(reasonText(reply.error), true);
        remember({ key: player.key, name: reply.value.name });
        showBoard(tab, { notice: `Your name is now ${reply.value.name}.` });
      },
    });
    layer.show(dialog.element, () => showBoard(tab), compact() ? null : dialog.input);
  }

  function showCode(tab: Tab): void {
    const mine = turn();
    const key = knownKey();
    const code = el('p', 'st-code', key ?? 'No code yet');
    const dialog: Dialog = formDialog({
      title: 'Keep my name',
      lines: key
        ? ['This code keeps your name. It shows only on this device. Type it on another device to get your name back.']
        : ['Played on another device? Type the code you saw there to get your name back.'],
      extra: key ? [code] : [],
      label: 'Code from another device',
      submit: 'Use this code',
      cancel: 'Back',
      onCancel: () => showBoard(tab),
      onSubmit: async (raw) => {
        const key: PlayerKey | null = parsePlayerKey(raw);
        if (!key) return dialog.say('That is not a keep-my-name code. It looks like UMBO-7QK2-M9XF.', true);
        dialog.lock(true);
        const reply = await client.view('normal', key);
        if (mine !== epoch) return;
        dialog.lock(false);
        if (!reply.ok) return dialog.say(reasonText(reply.error), true);
        if (!reply.value.you) return dialog.say('No name goes with that code.', true);
        remember({ key, name: reply.value.you.name });
        showBoard(tab, { notice: `Welcome back, ${reply.value.you.name}.` });
      },
    });
    layer.show(dialog.element, () => showBoard(tab), compact() ? null : dialog.input);
  }

  return {
    keep(run) {
      updateRecord((record) => ({ ...record, pending: run }));
    },
    offerKept() {
      const { player, pending } = loadRecord();
      if (layer.isOpen() || player?.name || !pending) return;
      leave = () => {};
      askName(pending, player?.key);
    },
    afterEndCard(run, done) {
      if (layer.isOpen()) return;
      const player = loadRecord().player;
      if (!run && !player) return done();
      leave = done;
      if (!run) return showBoard('normal');
      if (player?.name) void sendAsReturning(run, { ...player, name: player.name });
      else askName(run, player?.key);
    },
    open() {
      if (layer.isOpen()) return;
      leave = () => {};
      const { player, pending } = loadRecord();
      if (!player?.name && pending) askName(pending, player?.key);
      else showBoard('normal');
    },
  };
}
