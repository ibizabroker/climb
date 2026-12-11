/** The menus and the touch pause button: the UI overlay that must carry no words. */
export const UI_SELECTOR = '#menu, .menu-pause, .power-card';

/**
 * Walks every visible element under the UI overlay, through open shadow roots, and lists each place a letter in any
 * script can show: text nodes, SVG `<title>` and `<desc>`, `title` and `alt` attributes (tooltips), input values and
 * placeholders, and `::before` or `::after` content, which also catches `attr(aria-label)` rendered as text. Digits
 * and symbols pass, and so does a word in `CAPTIONS` that is a whole mode caption on the New Climb screen. A key cap (`.menu-keycap` with a `data-code`, whose text is exactly what the game prints for that code) names a key and passes. The power card's "or" (`.power-or` reading exactly "or", on `.power-card`, between two key caps) passes, the operator's one other exception. `aria-label` itself passes, because it names a control for a screen reader and draws nothing.
 * `checked` counts the visible elements, so an overlay that failed to show cannot pass by being empty.
 */
export async function checkWordless(page, selector = UI_SELECTOR) {
  const result = await page.evaluate(async ([sel, captions]) => {
    const { keyCapText } = await import('/src/input/bindings.ts');
    const letter = /\p{L}/u;
    const visible = (el) =>
      typeof el.checkVisibility === 'function'
        ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        : el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const where = (el) => {
      const classes = (el.getAttribute('class') ?? '').trim().split(/\s+/).filter(Boolean);
      return [el.tagName.toLowerCase() + (el.id ? `#${el.id}` : ''), ...classes].join('.');
    };
    const words = [];
    let checked = 0;
    const flag = (el, form, text) => {
      if (letter.test(text)) words.push({ in: where(el), form, text: text.trim().slice(0, 60) });
    };
    const keyCap = (el) => el.classList.contains('menu-keycap') && el.hasAttribute('data-code') && el.textContent === keyCapText(el.dataset.code);
    const orBetweenCaps = (el) =>
      el.classList.contains('power-or') &&
      el.textContent === 'or' &&
      el.parentElement?.closest('.power-card') !== null &&
      el.previousElementSibling?.classList.contains('menu-keycap') &&
      el.nextElementSibling?.classList.contains('menu-keycap');
    const scan = (el) => {
      if (!visible(el)) return;
      checked++;
      if (keyCap(el) || orBetweenCaps(el)) return;
      for (const node of el.shadowRoot?.childNodes ?? []) {
        if (node.nodeType === Node.TEXT_NODE) flag(el, 'text', node.textContent);
      }
      for (const node of el.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          const mode = el.classList.contains('menu-caption') && el.closest("#menu[data-screen='newClimb']") && captions.includes(node.textContent);
          if (!mode) flag(el, 'text', node.textContent);
        } else if (node.nodeType === Node.ELEMENT_NODE && /^(title|desc)$/.test(node.localName) && el.namespaceURI?.endsWith('svg')) {
          flag(el, `svg ${node.localName}`, node.textContent);
        }
      }
      for (const attribute of ['title', 'alt', 'placeholder']) flag(el, attribute, el.getAttribute(attribute) ?? '');
      if (el instanceof HTMLInputElement && !['checkbox', 'radio', 'hidden'].includes(el.type)) flag(el, 'value', el.value);
      if (el instanceof HTMLTextAreaElement) flag(el, 'value', el.value);
      for (const pseudo of ['::before', '::after']) {
        const content = getComputedStyle(el, pseudo).content;
        if (/^["']/.test(content)) flag(el, pseudo, content);
      }
      for (const child of [...(el.shadowRoot?.children ?? []), ...el.children]) scan(child);
    };
    for (const root of document.querySelectorAll(sel)) scan(root);
    return { checked, words };
  }, [selector, CAPTIONS]);
  return { ...result, pass: result.checked > 0 && result.words.length === 0 };
}

/** The operator's one exception: New Climb names its modes. Only these exact words pass, and only as a mode caption on that screen. */
export const CAPTIONS = ['Normal', 'Gamer'];

/** Every form of hidden word the lever must catch, each as markup to plant under the menu panel. */
export const PLANTED_FORMS = {
  text: '<span id="planted">Play</span>',
  caption: '<span id="planted" class="menu-caption">Play</span>',
  title: '<span id="planted" title="Play">x</span>',
  'svg title': '<svg id="planted" width="10" height="10"><title>Play</title><rect width="10" height="10"/></svg>',
  value: '<input id="planted" value="Play">',
  placeholder: '<input id="planted" placeholder="Play">',
  'shadow root': '<span id="planted"></span>',
  'key cap': '<span id="planted" class="menu-keycap" data-code="KeyA">Play</span>',
  'caption off the picker': '<span id="planted" class="menu-caption">Normal</span>',
  'or off the card': '<span id="planted" class="power-or">or</span>',
  'other word in the or slot': '<span id="planted" class="power-or">Play</span>',
  '::after': '<style id="planted-style">#planted::after{content:attr(aria-label)}</style><span id="planted" aria-label="Play">x</span>',
};

/** Plants each form in turn and reports whether the lever caught it, so one blind spot cannot hide behind the others. */
export async function plantedWordCaught(page) {
  const caught = {};
  for (const [form, markup] of Object.entries(PLANTED_FORMS)) {
    const word = form === 'caption off the picker' ? 'Normal' : form === 'or off the card' ? 'or' : 'Play';
    await page.evaluate(
      ([html, shadow, offPicker]) => {
        const menu = document.querySelector('#menu');
        if (offPicker) {
          menu.dataset.was = menu.dataset.screen;
          menu.dataset.screen = 'title';
        }
        document.querySelector('#menu .menu-panel')?.insertAdjacentHTML('beforeend', html);
        if (shadow) document.querySelector('#planted').attachShadow({ mode: 'open' }).innerHTML = '<b>Play</b>';
      },
      [markup, form === 'shadow root', word === 'Normal'],
    );
    const result = await checkWordless(page);
    caught[form] = !result.pass && result.words.some((w) => w.text.includes(word));
    await page.evaluate(() => {
      document.querySelectorAll('#planted, #planted-style').forEach((el) => el.remove());
      const menu = document.querySelector('#menu');
      if (menu?.dataset.was) {
        menu.dataset.screen = menu.dataset.was;
        delete menu.dataset.was;
      }
    });
  }
  return caught;
}
