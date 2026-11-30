/** The menus and the touch pause button: the UI overlay that must carry no words. */
export const UI_SELECTOR = '#menu, .menu-pause';

/**
 * Walks every visible element under the UI overlay and lists each text node, and each `::before` or `::after`
 * content string, that holds a letter in any script. Digits and symbols pass. `checked` counts the visible
 * elements, so an overlay that failed to show cannot pass by being empty.
 */
export async function checkWordless(page, selector = UI_SELECTOR) {
  const result = await page.evaluate((sel) => {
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
    for (const root of document.querySelectorAll(sel)) {
      for (const el of [root, ...root.querySelectorAll('*')]) {
        if (!visible(el)) continue;
        checked++;
        for (const node of el.childNodes) {
          if (node.nodeType === Node.TEXT_NODE && letter.test(node.textContent)) {
            words.push({ in: where(el), text: node.textContent.trim().slice(0, 60) });
          }
        }
        for (const pseudo of ['::before', '::after']) {
          const content = getComputedStyle(el, pseudo).content;
          if (/^["']/.test(content) && letter.test(content)) words.push({ in: `${where(el)}${pseudo}`, text: content });
        }
      }
    }
    return { checked, words };
  }, selector);
  return { ...result, pass: result.checked > 0 && result.words.length === 0 };
}
