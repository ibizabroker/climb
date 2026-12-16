import { NAME_MAX_TYPED } from '../../standings/identity';
import { el } from './layer';

export interface FormSpec {
  readonly title: string;
  /** Plain lines under the title. */
  readonly lines?: readonly string[];
  /** Nodes between the lines and the field, such as a run's numbers or a code. */
  readonly extra?: readonly HTMLElement[];
  readonly label: string;
  readonly value?: string;
  readonly submit: string;
  readonly cancel: string;
  /** The small line under the buttons. */
  readonly small?: string;
  readonly onSubmit: (value: string) => void | Promise<void>;
  readonly onCancel: () => void;
}

export interface Dialog {
  readonly element: HTMLElement;
  readonly input: HTMLInputElement;
  readonly submit: HTMLButtonElement;
  /** Shows a line under the field. `bad` marks a refusal. */
  readonly say: (text: string, bad?: boolean) => void;
  /** Disables the buttons while a request is out. */
  readonly lock: (locked: boolean) => void;
}

/** A title, a text field and two buttons: the name dialog, the rename dialog and the code entry share it. */
export function formDialog(spec: FormSpec): Dialog {
  const element = el('section', 'st-screen st-dialog');
  const head = el('header', 'menu-head');
  head.append(el('h1', 'menu-title st-dialog-title', spec.title));
  const form = el('form', 'st-form');
  form.noValidate = true;
  const field = el('label', 'st-field');
  const input = el('input', 'st-input');
  input.type = 'text';
  input.value = spec.value ?? '';
  input.maxLength = NAME_MAX_TYPED;
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  input.enterKeyHint = 'done';
  field.append(el('span', 'st-label', spec.label), input);
  const message = el('p', 'st-message');
  message.setAttribute('role', 'status');
  const submit = el('button', 'menu-button menu-pill', spec.submit);
  const cancel = el('button', 'menu-button menu-pill', spec.cancel);
  submit.type = 'button';
  cancel.type = 'button';
  const buttons = el('div', 'st-actions');
  buttons.dataset['line'] = '';
  buttons.append(submit, cancel);
  form.append(...(spec.lines ?? []).map((line) => el('p', 'st-line', line)), ...(spec.extra ?? []), field, message, buttons);
  if (spec.small) form.append(el('p', 'st-small', spec.small));
  element.append(head, form);

  const send = (): void => void spec.onSubmit(input.value);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!submit.disabled) send();
  });
  submit.addEventListener('click', send);
  cancel.addEventListener('click', spec.onCancel);
  return {
    element,
    input,
    submit,
    say(text, bad = false) {
      message.textContent = text;
      message.classList.toggle('bad', bad);
    },
    lock(locked) {
      submit.disabled = locked;
      input.readOnly = locked;
    },
  };
}

export interface ConfirmSpec {
  readonly title: string;
  readonly lines: readonly string[];
  readonly ok: string;
  readonly back: string;
  readonly onOk: () => void;
  readonly onBack: () => void;
}

/** A question with two buttons. `back` is the safe one and takes focus first, so a stray Enter changes nothing. */
export function confirmDialog(spec: ConfirmSpec): { readonly element: HTMLElement; readonly back: HTMLButtonElement } {
  const element = el('section', 'st-screen st-dialog');
  const head = el('header', 'menu-head');
  head.append(el('h1', 'menu-title st-dialog-title', spec.title));
  const ok = el('button', 'menu-button menu-pill', spec.ok);
  const back = el('button', 'menu-button menu-pill', spec.back);
  ok.type = 'button';
  back.type = 'button';
  ok.addEventListener('click', spec.onOk);
  back.addEventListener('click', spec.onBack);
  const buttons = el('div', 'st-actions');
  buttons.dataset['line'] = '';
  buttons.append(ok, back);
  const form = el('div', 'st-form');
  form.append(...spec.lines.map((line) => el('p', 'st-line', line)), buttons);
  element.append(head, form);
  return { element, back };
}

/** A run's numbers as a short line of labelled figures. */
export function facts(items: readonly (readonly [label: string, value: string])[]): HTMLElement {
  const list = el('dl', 'st-facts');
  for (const [label, value] of items) {
    const item = el('div');
    item.append(el('dt', '', label), el('dd', '', value));
    list.append(item);
  }
  return list;
}
