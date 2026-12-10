/**
 * The menus' only vocabulary (decision 18). Each glyph is drawn on a 24-unit grid in `currentColor`, the
 * button's lavender or the focus mint, and `--glow` is the amber of a lit lantern.
 */
const GLYPHS = {
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke-linejoin="round"/>',
  pause: '<path d="M9 6v12M15 6v12" stroke-width="3"/>',
  sprout:
    '<path d="M3.5 21h17"/><path d="M12 21c0-3 .4-5.5-.4-8" stroke-width="2.6"/>' +
    '<path d="M4.5 13.5C4.5 7.5 8 3.5 12 3.5s7.5 4 7.5 10c-2 .9-4.6 1.2-7.5 1.2s-5.5-.3-7.5-1.2z" fill="currentColor" stroke-linejoin="round"/>' +
    '<g fill="var(--glow-spot)" stroke="none"><circle cx="9" cy="9" r="1.3"/><circle cx="13.6" cy="7" r="1.1"/><circle cx="15.4" cy="11" r="1.2"/></g>' +
    '<path d="M6 21c0-1.4.3-2.2 0-3" stroke-width="1.6"/><path d="M3.6 18.4a2.4 2 0 0 1 4.8 0z" fill="currentColor" stroke-width="1.2"/>',
  lanternLit:
    '<path d="M12 1.8v2.2"/><path d="M8.5 6.2h7l-1.6-2.2h-3.8z" fill="currentColor" stroke-linejoin="round"/>' +
    '<rect x="7.5" y="6.2" width="9" height="12.3" rx="2.2"/><path d="M8.5 21h7"/>' +
    '<circle cx="12" cy="12.6" r="4" fill="var(--glow)" fill-opacity="0.25" stroke="none"/>' +
    '<path d="M12 8.6c1.9 1.9 2.3 3.6 2.3 4.8a2.3 2.3 0 0 1-4.6 0c0-1.2.4-2.9 2.3-4.8z" fill="var(--glow)" stroke="none"/>',
  lanternHourglass:
    '<g transform="translate(-2.5 0)">' +
    '<path d="M12 1.8v2.2"/><path d="M8.5 6.2h7l-1.6-2.2h-3.8z" fill="currentColor" stroke-linejoin="round"/>' +
    '<rect x="7.5" y="6.2" width="9" height="12.3" rx="2.2"/><path d="M8.5 21h7"/>' +
    '</g><circle cx="17.2" cy="16.8" r="5.6" fill="var(--menu-cap-solid)" stroke-width="1.6"/>' +
    '<path d="M14.9 13.6h4.6M14.9 20h4.6M15.6 13.6c0 1.9 3.2 1.6 3.2 3.2s-3.2 1.3-3.2 3.2M18.8 13.6c0 1.9-3.2 1.6-3.2 3.2s3.2 1.3 3.2 3.2" stroke-width="1.3"/>',
  restart: '<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M17.5 3.5v4h-4" stroke-linejoin="round"/>',
  gear:
    '<circle cx="12" cy="12" r="3"/>' +
    '<path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" stroke-width="2.4"/>' +
    '<circle cx="12" cy="12" r="6.3"/>',
  door:
    '<path d="M3 21h18"/><path d="M6 21V3.5h11V21"/>' +
    '<path d="M6 3.5l6.5 2.2V22.6L6 21z" fill="currentColor" stroke-linejoin="round"/>' +
    '<circle cx="11" cy="13" r="0.9" fill="var(--menu-cap-solid)" stroke="none"/>',
  note: '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5" fill="currentColor"/><circle cx="16.5" cy="16" r="2.5" fill="currentColor"/>',
  speaker:
    '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke-linejoin="round"/>' +
    '<path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  qualityLow:
    '<path d="M5 19v-4" stroke-width="3"/><path d="M11 19v-8M17 19V7" stroke-width="3" stroke-opacity="0.3"/>',
  qualityHigh: '<path d="M5 19v-4M11 19v-8M17 19V7" stroke-width="3"/>',
  qualityAuto:
    '<path d="M4 19v-4M9.5 19v-8" stroke-width="3"/><path d="M15 19v-5" stroke-width="3" stroke-opacity="0.3"/>' +
    '<path d="M18 3c.4 2.4 1.2 3.2 3.6 3.6-2.4.4-3.2 1.2-3.6 3.6-.4-2.4-1.2-3.2-3.6-3.6 2.4-.4 3.2-1.2 3.6-3.6z" fill="currentColor" stroke-linejoin="round" stroke-width="1"/>',
  touchSize:
    '<circle cx="12" cy="12" r="3.5" fill="currentColor"/><path d="M3 8V3h5M21 8V3h-5M3 16v5h5M21 16v5h-5"/>',
  touchOpacity:
    '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6" stroke-linejoin="round"/>',
  moveLeft: '<path d="M14 5l-7 7 7 7" stroke-width="3" stroke-linejoin="round"/><path d="M20 5l-7 7 7 7" stroke-opacity="0.35" stroke-width="3" stroke-linejoin="round"/>',
  moveRight: '<path d="M10 5l7 7-7 7" stroke-width="3" stroke-linejoin="round"/><path d="M4 5l7 7-7 7" stroke-opacity="0.35" stroke-width="3" stroke-linejoin="round"/>',
  jump: '<path d="M12 17V5M6 11l6-6 6 6" stroke-width="3" stroke-linejoin="round"/><path d="M5 21h14"/>',
  dash: '<path d="M3 8h8M2 12h10M3 16h8"/><circle cx="17" cy="12" r="3.2" fill="currentColor"/>',
  glide:
    '<path d="M3.5 11C3.5 6.5 7.2 3.5 12 3.5s8.5 3 8.5 7.5c-2.7 1.1-5.4 1.6-8.5 1.6S6.2 12.1 3.5 11z" fill="currentColor" stroke-linejoin="round"/>' +
    '<path d="M12 13v7M7.5 12.2 9 20M16.5 12.2 15 20" stroke-opacity="0.6" stroke-width="1.6"/>',
  keyboard:
    '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/>' +
    '<g fill="currentColor" stroke="none"><circle cx="7" cy="10" r="1.1"/><circle cx="12" cy="10" r="1.1"/><circle cx="17" cy="10" r="1.1"/></g><path d="M8 14.5h8"/>',
} as const;

export type IconName = keyof typeof GLYPHS;

export function iconSvg(name: IconName): string {
  return (
    '<svg class="menu-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" ' +
    `stroke-width="2" stroke-linecap="round">${GLYPHS[name]}</svg>`
  );
}

/** Umbo's cap as the title mark: the dark violet dome, the pale underside and the mint spots. */
export const EMBLEM_SVG =
  '<svg class="menu-emblem" viewBox="0 0 120 84" aria-hidden="true">' +
  '<defs><linearGradient id="menu-cap" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#47397f"/>' +
  '<stop offset="1" stop-color="#241c4d"/></linearGradient>' +
  '<radialGradient id="menu-halo"><stop offset="0" stop-color="#2ee6ea" stop-opacity="0.28"/>' +
  '<stop offset="1" stop-color="#2ee6ea" stop-opacity="0"/></radialGradient></defs>' +
  '<ellipse cx="60" cy="46" rx="60" ry="38" fill="url(#menu-halo)"/>' +
  '<path d="M48 54c-.5 9-2.5 16-5.5 24h33c-3-8-5-15-5.5-24z" fill="#cfc9db"/>' +
  '<path d="M64 56c.6 8 2.2 15 4.6 22h7.4c-3-8-5-15-5.5-22z" fill="#a69fba"/>' +
  '<path d="M52 66c3 1.2 13 1.2 16 0" stroke="#a69fba" stroke-width="2" fill="none" stroke-linecap="round"/>' +
  '<path d="M12 52C12 26 34 8 60 8s48 18 48 44c-12 6-30 8-48 8s-36-2-48-8z" fill="url(#menu-cap)"/>' +
  '<path d="M12 52c12 6 30 8 48 8s36-2 48-8c-2 5-22 10-48 10S14 57 12 52z" fill="#b3a9d8"/>' +
  '<g fill="#52ffc6"><circle cx="40" cy="28" r="5"/><circle cx="64" cy="20" r="4"/><circle cx="82" cy="36" r="5.5"/>' +
  '<circle cx="56" cy="40" r="3"/><circle cx="28" cy="44" r="2.5"/></g></svg>';
