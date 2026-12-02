import { buttonFor, type Bindings } from './bindings';
import { BUTTONS, type Button, type Intents } from './intents';

/**
 * `bindings` is read on every keydown, so a rebind applies at once. A keyup releases its key code from every button,
 * so a key rebound while held still lets go. Bind it before any menu or card that takes keys.
 */
export function bindKeyboard(target: Window, intents: Intents, bindings: () => Bindings): void {
  const down = new Set<string>();

  const releaseCode = (code: string, at: number): void => {
    for (const button of BUTTONS) intents.release(button, code, at);
  };
  const isDirection = (button: Button | undefined): boolean => button === 'left' || button === 'right';
  const releaseDirections = (at: number): void => {
    for (const code of down) {
      if (!isDirection(buttonFor(bindings(), code))) continue;
      releaseCode(code, at);
      down.delete(code);
    }
  };

  const boundButton = (event: KeyboardEvent): Button | undefined =>
    event.metaKey || event.ctrlKey || event.altKey || typesText(event.target) ? undefined : buttonFor(bindings(), event.code);

  // Capture runs before a menu or a card can take the key, so the keyboard sees every key go down. A direction is a
  // state, so one pressed in a menu holds and walks on resume. A jump or dash is a press, and only one the game hears counts.
  target.addEventListener(
    'keydown',
    (event) => {
      // macOS sends no keyup for a key let go while Cmd is down, so a direction held into Cmd+Shift+4 would walk on.
      // A jump keeps its arc: if its keyup is lost, its next press lets go of it.
      if (event.key === 'Meta') releaseDirections(event.timeStamp);
      const button = boundButton(event);
      if (!button) return;
      // A fresh press of a key still down means its keyup never came, so it lets go first and the press counts.
      if (!event.repeat && down.has(event.code)) releaseCode(event.code, event.timeStamp);
      down.add(event.code);
      // A repeat proves a key is down, so a direction whose hold was dropped picks up again.
      if (isDirection(button)) intents.hold(button, event.code, event.timeStamp);
    },
    { capture: true },
  );

  target.addEventListener('keydown', (event) => {
    const button = boundButton(event);
    if (!button) return;
    event.preventDefault();
    if (!event.repeat && !isDirection(button)) intents.hold(button, event.code, event.timeStamp);
  });

  // Capture, since lil-gui stops every keyup in its debug panel, and a key let go there must still let go.
  target.addEventListener(
    'keyup',
    (event) => {
      if (down.delete(event.code)) releaseCode(event.code, event.timeStamp);
    },
    { capture: true },
  );

  // A key released while the window is unfocused or the tab is hidden never sends keyup.
  target.addEventListener('blur', (event) => {
    down.clear();
    intents.releaseAll(event.timeStamp);
  });
  target.document.addEventListener('visibilitychange', (event) => {
    if (target.document.visibilityState !== 'hidden') return;
    down.clear();
    intents.releaseAll(event.timeStamp);
  });
}

const TEXT_INPUT_TYPES = new Set(['text', 'number', 'search', 'email', 'password', 'url', 'tel']);

/** A key typed into a field, such as one of the debug panel's, is text and not play. A checkbox or a slider is not a field. */
function typesText(target: EventTarget | null): boolean {
  if (!target || !('tagName' in target)) return false;
  const element = target as HTMLElement;
  if (element.isContentEditable || element.tagName === 'TEXTAREA') return true;
  return element.tagName === 'INPUT' && TEXT_INPUT_TYPES.has((element as HTMLInputElement).type);
}
