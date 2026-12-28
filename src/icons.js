// Icons for weapons, tomes, items and the HUD, drawn as inline SVG on a 24 x 24 grid so they look
// the same on every machine (the old ones were whatever glyph the system font happened to have).
// They take the text colour of whatever they sit in.

const f = (d, o) => `<path d="${d}"${o ? ` opacity="${o}"` : ''}/>`;
const s = (d, w = 2, o) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${o ? ` opacity="${o}"` : ''}/>`;
const c = (x, y, r, o) => `<circle cx="${x}" cy="${y}" r="${r}"${o ? ` opacity="${o}"` : ''}/>`;
const ring = (x, y, r, w = 2, o) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="currentColor" stroke-width="${w}"${o ? ` opacity="${o}"` : ''}/>`;
// engraved detail on top of a filled shape
const cut = (d, w = 1.5) => `<path d="${d}" fill="none" stroke="#0b0e14" stroke-opacity=".72" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const cutf = (d) => `<path d="${d}" fill="#0b0e14" fill-opacity=".72"/>`;
const cutc = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#0b0e14" fill-opacity=".72"/>`;
const rot = (deg, inner, o) => `<g transform="rotate(${deg} 12 12)"${o ? ` opacity="${o}"` : ''}>${inner}</g>`;

const HEART = 'M12 21s-7.5-4.7-9.3-9.6C1.5 8 3.6 4.5 7 4.5c2 0 3.6 1 5 2.8 1.4-1.8 3-2.8 5-2.8 3.4 0 5.5 3.5 4.3 6.9C19.5 16.3 12 21 12 21z';
const FLAME = 'c1 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.2.9-3.7 2.2-5 .2 1.7 1 2.8 2 3.3';
const SKULL =
  '<path fill-rule="evenodd" d="M12 3C7.6 3 4.5 6 4.5 10c0 2.4 1.1 4.2 2.5 5.4V18h2.2v2.5h1.9V18h1.8v2.5h1.9V18H17v-2.6c1.4-1.2 2.5-3 2.5-5.4 0-4-3.1-7-7.5-7zM9 9.3a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8zm6 0a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z"/>';
const BLADE = f('M12 1.5l2.3 3.8H9.7z');
const ARROW = 'M12 2.5l3.2 4.8H13V15h-2V7.3H8.8z';
const MAGNET = '<path d="M6 7.5V12a6 6 0 0 0 12 0V7.5" fill="none" stroke="currentColor" stroke-width="4"/>' + f('M4 2.5h4V6H4zM16 2.5h4V6h-4z', 0.6);
const ROUND = 'M10.3 3.5h3.4l1.1 3.2V16h-5.6V6.7z';
const fanned = (deg, o, inner = f(ROUND)) => `<g transform="rotate(${deg} 12 23)"${o ? ` opacity="${o}"` : ''}>${inner}</g>`;
const DAGGER = f('M12 1.5l1.9 3.8V14h-3.8V5.3z') + f('M8.2 14h7.6v1.9H8.2z') + f('M11 15.9h2v3.9h-2z') + c(12, 20.8, 1.4);
const SHANK = f('M12 2.2l1.9 4.3V13h-3.8V6.5z') + f('M10.8 13.9h2.4v4.8h-2.4z');
// a long, narrow blade with a square guard and a short grip
const LONGBLADE = f('M12 .8l1.3 2.4V15.4h-2.6V3.2z') + f('M8.6 15.4h6.8v1.7H8.6z') + f('M11.1 17.1h1.8v4.4h-1.8z') + cut('M12 3.6v11', 0.8);
// a crossbow seen from above: the stock, the bow across it, its string drawn back and a bolt laid on
const CROSSBOW = s('M6 9.2c3.6-2.6 8.4-2.6 12 0', 2.1) + s('M6.4 9.4L12 13l5.6-3.6', 1, 0.75) + f('M10.9 7h2.2v10.6l1.4 3.9h-5l1.4-3.9z') + f('M12 1.8l1.5 3.2h-3z');
// a juggling club: a bottle-shaped body with a band round it, a thin handle and a knob on the end
const CLUB = f('M12 1.8c1.9 0 3 1.7 3 4 0 2.5-1.5 4.6-2.1 7.2h-1.8C10.5 10.4 9 8.3 9 5.8c0-2.3 1.1-4 3-4z') + cut('M9.4 7.2h5.2', 1.2) + f('M11.2 13h1.6v5.6h-1.6z') + c(12, 20, 1.6);
// a tongue of flame licking up off the top of a ring centred on (12, 12)
const FLICK = f('M12 1c1.3 1.6 2.2 2.9.1 5-2.1-2.1-1.4-3.4-.1-5z');

const ICONS = {
  // ---------------------------------------------------------------- weapons
  cleaver: f('M8 3h12a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1h-8.5L8 9.5z') + cutc(17.8, 6.2, 1.1) + s('M9.5 11L4 20.5', 3),
  sixgun: f('M2 8h10V6h7l2 2v4h-1.2l1.2 8h-5l-1-6h-2.5A2.5 2.5 0 0 1 10 11.5V11H2z') + cutc(16, 9.2, 1.4),
  ember: f(`M12 2${FLAME}C10.2 8.3 10.5 4.8 12 2z`) + cutf('M12 12.5c.6 1.4 2 2.2 2 4a2 2 0 0 1-4 0c0-1.6 1.4-2.6 2-4z'),
  stormrod: f('M13.5 2L5 13.5h5.5L9 22l10-12.5h-6z'),
  halo: ring(12, 12, 6.2, 2.4) + s('M12 1.8v2.4M12 19.8v2.4M1.8 12h2.4M19.8 12h2.4M4.8 4.8l1.7 1.7M17.5 17.5l1.7 1.7M4.8 19.2l1.7-1.7M17.5 6.5l1.7-1.7', 1.8, 0.6),
  orbit: c(12, 12, 3.4) + '<ellipse cx="12" cy="12" rx="9.5" ry="4.2" transform="rotate(-24 12 12)" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".55"/>' + c(3.5, 15.7, 2) + c(20.5, 8.3, 2),
  hatchet: s('M5 21L15.5 6.5', 2.6) + f('M12 6.5l4.5-4c3.3 1.4 5 4.8 4.5 8.5l-5.5.5z'),
  afterburn: f('M15 4c.8 3 4.5 4.8 4.5 9.3a4.7 4.7 0 0 1-9.4 0c0-1.9.8-3.2 1.9-4.3.2 1.5.9 2.4 1.7 2.8C13.5 9.4 13.8 6.5 15 4z') + s('M2.5 10h5M4 14h3.5M2.5 18h6', 2, 0.7),
  frost:
    s('M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7', 2) +
    s('M9.5 4.2L12 6.5l2.5-2.3M9.5 19.8l2.5-2.3 2.5 2.3M3.5 10.8l3.2-1 .7-3.3M20.5 13.2l-3.2 1-.7 3.3M3.5 13.2l3.2 1 .7 3.3M20.5 10.8l-3.2-1-.7-3.3', 1.6),
  longbow: s('M7 3c7.5 3 7.5 15 0 18', 2.4) + s('M7 3v18', 1.2, 0.55) + s('M3 12h14', 2) + f('M22 12l-5.5-3.2v6.4z') + s('M3 12l2.2-2.2M3 12l2.2 2.2', 1.6),
  mines: c(12, 12, 5.5) + s('M12 2.5V6M12 18v3.5M2.5 12H6M18 12h3.5M5.3 5.3l2.5 2.5M16.2 16.2l2.5 2.5M5.3 18.7l2.5-2.5M16.2 7.8l2.5-2.5', 2.2) + cutc(12, 12, 2),
  chakram: ring(12, 12, 5.2, 2.4) + BLADE + rot(90, BLADE) + rot(180, BLADE) + rot(270, BLADE) + c(12, 12, 1.3),
  shotgun: f('M1.5 6.6h13.2V9H1.5z') + f('M1.5 9.9h13.2v2.4H1.5z', 0.8) + f('M14.7 6h3.9l3.9 9.6-3.4 1.4-2.7-4.7h-1.7z') + f('M5.5 13.2h6.2v2.3H5.5z', 0.9) + s('M15.2 12.6c.2 1.9 1.9 2.2 2.6.9', 1.3),
  daggers: rot(38, DAGGER) + rot(-38, DAGGER),
  dogs: f('M3.5 2.5l5.7 5h5.6l5.7-5 .8 8.6-4.6 5.3L12 21.5l-4.7-5.1-4.6-5.3z') + cutf('M6.8 10.6l3.6 1.5-.8 1.5zM17.2 10.6l-3.6 1.5.8 1.5z') + cutc(12, 18.2, 1.3),
  riptide: f('M2 19.5c2.2 0 3.3-1.5 4.6-4.2C8.5 11 10.9 6 15.6 6c3.4 0 5.9 2.3 5.9 5.2 0 2.1-1.4 3.6-3.3 3.6-1.5 0-2.6-1.1-2.6-2.5 0-.9.5-1.6 1.2-2-2.9-.3-4.9 2.3-6.2 5.5-1.1 2.8-1.9 4.2-.7 5.2H2z') + cutc(17.9, 12.1, 1.1) + s('M1.8 22h20.4', 1.6, 0.6),
  // a bone blowpipe with its joints, and a dart leaving the end of it
  // a long blade from each hand, crossed
  blades: rot(34, LONGBLADE) + rot(-34, LONGBLADE),
  blowpipe: s('M2.5 20.5L14 12', 3.2) + cut('M6.4 18.2l-1.2-1.7M10.2 15.5L9 13.8', 1.2) + c(15.4, 9.7, 1.7, 0.85) + f('M22 3.5l-6 3.4 1.4 1.9z') + s('M18.4 13.6c1.2.5 2.3.2 3-.7M17.6 16.4c1 .4 1.9.1 2.4-.6', 1.2, 0.55),
  // three juggling clubs fanned out, a band round each
  clubs: rot(-30, CLUB, 0.7) + rot(30, CLUB, 0.7) + CLUB,
  // a speech bubble split by a crack, letters flying off it
  wisecrack: f('M11 3.5C6.3 3.5 2.5 6.3 2.5 10s3.8 6.5 8.5 6.5c.5 0 1 0 1.5-.1l4 3.9-.5-4.8c1.9-1.2 3-3.1 3-5.5 0-3.7-3.8-6.5-8.5-6.5z') + cut('M9.6 4.6l2 2.8-2.4 2 2.4 2.8', 1.4) + f('M19.2 4.8l3.2-1.6-1.4 3.3zM21 11l2.2.4-1.8 1.6z', 0.75),
  // a needle, its thread looping away from the eye
  needle: rot(45, f('M12 .8l1.5 15.2v4a1.5 1.5 0 0 1-3 0v-4z') + cut('M12 16.6v2.8', 1.3)) + s('M5.6 18.6c-3.4-1-4-4.6-1.4-6 2.4-1.2 4.4 1.6 2.6 3.2-1.6 1.4-4-.6-3.6-3.6.4-3 3-5 6.4-5.2', 1.4, 0.75),
  // a pair of notes joined by a beam, and the sound coming off them
  earworm: c(6.4, 18.2, 3) + c(16.8, 16, 3) + f('M7.9 5.2L19.8 2.2v3.4L7.9 8.6z') + s('M8.6 18V6.4M19 15.8V4', 1.6) + s('M22.2 9.4c.9 1.7.9 3.6 0 5.2M2 6.2c-.9 1.6-.9 3.4 0 5', 1.3, 0.6),
  // the loadout weapons (data.js: LOADOUTS)
  // a pair of cymbals clapped together, the crash flying off them
  cymbals: '<ellipse cx="7.6" cy="14" rx="3" ry="8" transform="rotate(-16 7.6 14)"/><ellipse cx="16.4" cy="14" rx="3" ry="8" transform="rotate(16 16.4 14)"/>' + cutc(7.6, 14, 1.2) + cutc(16.4, 14, 1.2) + s('M12 1.5v3.2M8.8 2.6l1 2.4M15.2 2.6l-1 2.4', 1.5, 0.75),
  // a pincushion bristling with pins
  pins: f('M2.8 16.4c0-3.6 4.1-5.6 9.2-5.6s9.2 2 9.2 5.6-4.1 5.4-9.2 5.4-9.2-1.8-9.2-5.4z') + cut('M12 11v10.6M7 11.8c-1.4 3-1.4 6.2 0 9M17 11.8c1.4 3 1.4 6.2 0 9', 1.1) + s('M12 11V4.6M7.4 11.4L4.8 6.2M16.6 11.4l2.6-5.2', 1.4) + c(12, 3.2, 1.8) + c(4.2, 5, 1.7) + c(19.8, 5, 1.7),
  // a bolt of lightning with the rush of air behind it
  livewire: f('M15 1.5L7.5 12.5H12L10.5 22.5 19.5 9.8h-5z') + s('M1.5 9.5h4.5M3 13.5h3.5M1.5 17.5h5', 2, 0.7),
  // a heavy slug punching through, the streak of its flight behind it
  slug: f('M9 8.6h7.2a3.4 3.4 0 0 1 0 6.8H9z') + cut('M11.4 8.6v6.8', 1.3) + s('M1.5 10h5M3 14h3.5', 2, 0.7) + s('M21.5 6.5l-1.5 2M21.5 17.5l-1.5-2', 1.6, 0.6),
  // a horned soldier of shadow, sword held up, and a fainter one behind it: the one cast again
  soldiers:
    c(19.3, 6.6, 2.3, 0.45) +
    f('M16.2 4.9L15.6 2.3 17.4 4zM22.4 4.9L23 2.3 21.2 4zM15.4 19.5l.8-5.9L18 12h2.6l1.8 1.6.8 5.9z', 0.45) +
    c(12.5, 8, 3.3) +
    f('M9.6 6L8.4 2.4 11 4.8zM15.4 6l1.2-3.6L14 4.8zM6.6 22l1-6.9 2.4-2.2h5l2.4 2.2 1 6.9z') +
    cutf('M10.6 7.6h3.8v1.1h-3.8z') +
    cutc(12.5, 16.6, 1.1) +
    f('M1.4 3.6l1.4-.5 5.6 11.5-1.2.8z') +
    s('M5.6 16.6l4-2.8', 1.5) +
    s('M7.6 15.2L9 17.6', 1.6),
  // a pool of shadow, thorns standing up out of it
  mire: f('M2 19c0-1.9 4.5-3.4 10-3.4s10 1.5 10 3.4-4.5 3.4-10 3.4S2 20.9 2 19z', 0.55) + f('M12 2.5l2.2 15h-4.4zM6.2 8l1.8 9.5H4.6zM17.8 8l1.6 9.5h-3.4z'),
  // a circle scribbled a little more than once round
  circle: s('M12.5 4.2c4.4.2 7.8 3.4 7.6 7.8-.2 4.3-3.8 7.6-8.3 7.4-4.4-.2-7.8-3.6-7.6-7.9.2-4.4 4.2-7.6 8.8-7 1.9.2 3.4 1 4.4 2', 2.2) + c(12, 12, 1.8, 0.7),
  // a whirlpool turning in on itself
  whirlpool: s('M12.3 12.1c.3-.9 1.6-1 2.1-.1.7 1.3-.4 2.9-1.8 3.1-2 .3-3.6-1.5-3.4-3.5.3-2.9 3.4-4.6 6-3.6 3.4 1.2 4.6 5.3 2.8 8.3-2.1 3.6-7 4.5-10.4 2.2C3.9 15.8 3.2 10.4 6.1 6.9 8.4 4 12.2 3 15.6 4', 2),
  // two crossbows crossed, each with a bolt on it
  crossbows: rot(-30, CROSSBOW) + rot(30, CROSSBOW),
  // a lance with the charge strapped to it, about to blow
  lances: rot(45, f('M12 1l2.1 4.6H9.9z') + f('M11.3 5.6h1.4v10.2h-1.4z') + f('M9.7 15.8h4.6v4.8H9.7z') + cut('M9.7 18.2h4.6', 1.1)),
  // a stick of dynamite, its fuse lit
  dynamite: rot(-28, f('M9.4 7h5.2v14H9.4z') + cut('M9.4 11.6h5.2M9.4 16.4h5.2', 1.2)) + s('M14.6 6.1c.6-1.8 1.9-2.6 3.5-2.2', 1.5) + f('M19.5 1.5l.6 1.6 1.7.2-1.3 1.1.4 1.7-1.4-.9-1.5.9.4-1.7-1.3-1.1 1.7-.2z'),
  // a hoop with flames licking off its rim
  hoop: ring(12, 12, 6.6, 2.6) + rot(0, FLICK) + rot(72, FLICK, 0.8) + rot(144, FLICK) + rot(216, FLICK, 0.8) + rot(288, FLICK),
  // a stage lamp shining a cone of light down onto a pool
  spotlight: f('M7.6 2h8.8l-1.2 4.2H8.8z') + f('M9.2 6.6h5.6l5.4 12.4H3.8z', 0.45) + f('M3 20.2c0-1 4-1.8 9-1.8s9 .8 9 1.8-4 1.8-9 1.8-9-.8-9-1.8z'),
  crayon: rot(40, f('M9.6 6.5h4.8v12.5H9.6z') + f('M9.6 6.5L11.2 2h1.6l1.6 4.5z') + cut('M9.6 9.2h4.8M9.6 16.3h4.8', 1.3)) + s('M2.5 21.5c1.4-2.6 2.6.4 4-2s2.6.4 4-2', 1.7, 0.75),

  // ---------------------------------------------------------------- tomes
  might: f('M12 2l2.3 3.2V14H9.7V5.2z') + f('M7 14h10v2.2H7z') + f('M11 16.2h2V20h-2z') + c(12, 21, 1.5),
  haste: ring(12, 13.5, 7, 2) + s('M12 13.5v-4M12 13.5l3 1.8M10 2.5h4M12 2.5V6', 2),
  volley: f(ARROW) + `<g transform="rotate(-30 12 21)" opacity=".75">${f(ARROW)}</g><g transform="rotate(30 12 21)" opacity=".75">${f(ARROW)}</g>`,
  reach: s('M9 9L3.5 3.5M15 9l5.5-5.5M9 15l-5.5 5.5M15 15l5.5 5.5', 2) + s('M3.5 8V3.5H8M16 3.5h4.5V8M3.5 16v4.5H8M20.5 16v4.5H16', 2) + c(12, 12, 1.6),
  focus: ring(12, 12, 6.5, 2) + s('M12 1.8v5M12 17.2v5M1.8 12h5M17.2 12h5', 2) + c(12, 12, 1.7),
  vitality: f(HEART),
  mending: f('M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z'),
  ward: s('M12 2.5l8 3V11c0 5-3.2 8.8-8 10.5C7.2 19.8 4 16 4 11V5.5z', 2) + f('M12 6v13c2.8-1.5 4.5-4.2 4.5-7.5V7.7z', 0.9),
  plating: f('M5 3.5h14l-1 6.5H6z') + f('M6.3 11.5h11.4l-1 4.5H7.3z', 0.8) + f('M7.8 17.5h8.4L15 21H9z', 0.6),
  swift: f('M9 3h5.5v8.5l4.8 3c1 .6 1.7 1.5 1.7 2.7V20H9z') + s('M2.5 8h4M4 12h2.5M2.5 16h4', 2, 0.7),
  fortune: c(9, 8.5, 3.5) + c(15, 8.5, 3.5) + c(9, 14.5, 3.5) + c(15, 14.5, 3.5) + s('M12 12c.3 4 1.7 7 4.5 9.3', 2),
  insight: f('M3 5.5c3-1.2 6-.8 8.2.8v13.2c-2.2-1.6-5.2-2-8.2-.8z') + f('M21 5.5c-3-1.2-6-.8-8.2.8v13.2c2.2-1.6 5.2-2 8.2-.8z', 0.7),
  pull: MAGNET,
  shadow: f('M15.5 2.5a9.5 9.5 0 1 0 6 14A8.2 8.2 0 0 1 15.5 2.5z') + c(17.5, 7.5, 1.1, 0.7) + c(20.5, 11, 0.8, 0.5),
  barbs: f('M12 1.5l2 6.2 5.4-3.1-3.1 5.4 6.2 2-6.2 2 3.1 5.4-5.4-3.1-2 6.2-2-6.2-5.4 3.1 3.1-5.4-6.2-2 6.2-2-3.1-5.4 5.4 3.1z') + cutc(12, 12, 2),
  force: s('M2.5 12H12', 2.4) + s('M8.5 8l4 4-4 4', 2.4) + s('M15.5 5v14', 2.6) + s('M18.5 7.5l2.5-2M19 12h3M18.5 16.5l2.5 2', 1.8, 0.7),
  leech: f('M12 2.5c3.3 4.3 6 7.7 6 11.2a6 6 0 0 1-12 0c0-3.5 2.7-6.9 6-11.2z') + cut('M9.3 14.5a2.8 2.8 0 0 0 2.7 2.8', 1.6),
  momentum: s('M4.2 17a8.5 8.5 0 1 1 15.6 0', 2.2) + s('M12 15.5l4.3-6', 2.2) + c(12, 15.5, 1.9),
  vigor: ring(12, 12, 8.7, 2) + f('M13 5.5L7.5 13h4l-.8 5.5L16.5 11h-4z'),
  curse: SKULL,
  greed: '<ellipse cx="12" cy="7" rx="7.5" ry="3.2"/>' + s('M4.5 7v10c0 1.8 3.4 3.2 7.5 3.2s7.5-1.4 7.5-3.2V7', 2) + s('M4.5 12c0 1.8 3.4 3.2 7.5 3.2s7.5-1.4 7.5-3.2', 2, 0.7),
  linger: s('M12 12c-1.6-2.6-3.2-4-5.2-4a4 4 0 0 0 0 8c2 0 3.6-1.4 5.2-4zm0 0c1.6 2.6 3.2 4 5.2 4a4 4 0 0 0 0-8c-2 0-3.6 1.4-5.2 4z', 2.4),

  // one figure in the thick of a crowd
  throng: c(12, 8, 3) + f('M7.4 20.5c0-4.6 1.7-7.7 4.6-7.7s4.6 3.1 4.6 7.7z') + c(4.8, 9.6, 2, 0.6) + c(19.2, 9.6, 2, 0.6) + f('M1.6 19.4c0-3.6 1.2-6 3.2-6 .9 0 1.6.4 2.1 1.2-.8 1.4-1.2 3-1.2 4.8zM22.4 19.4c0-3.6-1.2-6-3.2-6-.9 0-1.6.4-2.1 1.2.8 1.4 1.2 3 1.2 4.8z', 0.6) + c(8.2, 3.6, 1.4, 0.4) + c(15.8, 3.6, 1.4, 0.4),

  // a sound and its echoes going out from it, each fainter
  echo: c(4.6, 12, 2.6) + s('M9.6 7.6c1.9 2.6 1.9 6.2 0 8.8', 2.1) + s('M13.6 5c3.1 4.1 3.1 9.9 0 14', 2.1, 0.65) + s('M17.6 2.6c4.2 5.5 4.2 13.3 0 18.8', 2.1, 0.38),

  // ---------------------------------------------------------------- items
  heart: s(HEART, 2.2) + f('M12 7.3c-1.4-1.8-3-2.8-5-2.8-3.4 0-5.5 3.5-4.3 6.9C4.5 16.3 12 21 12 21z', 0.85),
  whet: f('M3.5 15L7 8.5h10l3.5 6.5-2.5 4H6z') + cut('M3.5 15h17M10 8.5L8.5 15M14 8.5l1.5 6.5') + s('M18 2.5V6M16.2 4.2h3.6', 1.6),
  glass:
    s('M6.5 3h11M6.5 21h11', 2.2) +
    s('M7.5 3v3c0 3 4.5 4.5 4.5 6s-4.5 3-4.5 6v3M16.5 3v3c0 3-4.5 4.5-4.5 6s4.5 3 4.5 6v3', 2) +
    f('M9.3 20c.4-1.8 1.6-2.7 2.7-3.6 1.1.9 2.3 1.8 2.7 3.6z') +
    f('M10 7h4c-.4 1.2-1.2 2-2 2.7-.8-.7-1.6-1.5-2-2.7z', 0.7),
  lens: ring(10.5, 10.5, 6.5, 2.2) + s('M15.5 15.5L21 21', 2.8) + s('M8.5 6.5l2 3L9 11l2.5 3.5', 1.4, 0.7),
  clover: c(12, 7.3, 3.7) + c(7.8, 13.3, 3.7) + c(16.2, 13.3, 3.7) + s('M12 12v9.5', 2.2),
  coin: ring(12, 12, 8.5, 2.2) + f('M12 6.8l1.55 3.3 3.65.45-2.7 2.5.7 3.6L12 14.9l-3.2 1.75.7-3.6-2.7-2.5 3.65-.45z'),
  page: f('M6 2.5h8l5 5v14H6z') + cutf('M14 2.5v5h5z') + cut('M9 12h7M9 15.5h7M9 19h4', 1.4),
  cell: '<rect x="3.5" y="7.5" width="15" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>' + f('M19.5 10.5h1.8v3h-1.8z') + f('M12.2 8.8L8.3 12.5H11l-.9 2.7 3.9-3.7h-2.7z'),
  wax: f('M4 10.5L7 6h10l3 4.5V16H4z') + cut('M4 10.5h16', 1.4) + s('M3 20.5c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0', 1.8, 0.7),
  feather: f('M20.5 3c-7.5 0-12.5 4-14 10.5L5.5 19l5.5-1c6-1.5 9.5-6.5 9.5-15z') + cut('M4 20.5L15.5 8', 1.4) + s('M3 21.5L6.5 18', 2),
  shell: s('M12.5 17.5A5.5 5.5 0 1 1 18 12c0 2-1.5 3.5-3.5 3.5s-3-1.3-3-3 1.2-2.5 2.5-2.5', 2) + s('M2.5 18.5h15c2 0 3.5-1 4-3', 2.2),
  fang: f('M7 3h10c0 3-.5 6-1.5 9-.9 2.7-2 5.5-3.5 9-1.5-3.5-2.6-6.3-3.5-9C7.5 9 7 6 7 3z') + c(18.5, 18, 1.8, 0.7),
  spring: s('M7 3.5h10L7 8h10L7 12.5h10L7 17h10', 2) + s('M4.5 21h15', 2.4),
  boom: f('M2 12l5.5-3.5v7z') + s('M10.5 6.5a8 8 0 0 1 0 11', 2.2) + s('M14.5 3.5a12 12 0 0 1 0 17', 2.2, 0.65),
  meteor: c(15.5, 15.5, 5) + s('M3.5 3.5l7 7M9.5 2.5L14 7M2.5 9.5L7 14', 2, 0.75) + cutc(17, 14, 1.2),
  kick: s('M19.5 2.5v19', 2.8) + s('M4 20l12.5-8L4 4', 2) + s('M4 9V4h5', 2),
  wake: s('M3 7c3-2.5 6 2.5 9 0s6-2.5 9 0M3 12c3-2.5 6 2.5 9 0s6-2.5 9 0M3 17c3-2.5 6 2.5 9 0s6-2.5 9 0', 2),
  belt: f('M2 9h20v6H2z', 0.55) + '<rect x="8" y="6.5" width="8" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="2.2"/>' + f('M11.5 11H17v2h-5.5z'),
  lung: s('M3 9h9.5a3 3 0 1 0-3-3M3 13h14.5a3 3 0 1 1-3 3M3 17h6.5', 2),
  jet: f('M12 2c3 2.5 4.5 6 4.5 10v3h-9v-3c0-4 1.5-7.5 4.5-10z') + f('M7.5 12.5L4 16.5V19h3.5zM16.5 12.5l3.5 4V19h-3.5z', 0.75) + f('M9.8 16.5h4.4L12 22.5z', 0.6) + cutc(12, 9, 1.5),
  foot: '<ellipse cx="12" cy="15.8" rx="4.8" ry="4"/>' + c(6.2, 10.3, 2) + c(10, 6.5, 2.1) + c(14, 6.5, 2.1) + c(17.8, 10.3, 2),
  cloak: f('M12 2c-2.1 0-3.7 1.6-3.7 3.6 0 .8.2 1.4.6 2C6 9.3 4 13.5 3 21.5h18c-1-8-3-12.2-5.9-13.9.4-.6.6-1.2.6-2C15.7 3.6 14.1 2 12 2z') + cut('M12 9.5v12', 1.6) + cutc(12, 5.8, 1.7),
  clock: ring(11, 12, 7.5, 2) + s('M11 7.5V12l3 1.8', 2) + s('M19.5 7.5L22 12l-2.5 4.5', 2, 0.8),
  charm: s('M6.5 2.5C6.5 7 9 9 12 9s5.5-2 5.5-6.5', 1.6, 0.6) + f('M12 8l5.5 6.5L12 22l-5.5-7.5z') + cut('M6.5 14.5h11M12 8v14', 1.2),
  lode: MAGNET + s('M9 19.5l-2.5 2.5M15 19.5l2.5 2.5M12 20.5V23', 1.6, 0.7),
  mirror: '<ellipse cx="12" cy="9.3" rx="6.3" ry="7.3" fill="none" stroke="currentColor" stroke-width="2.2"/>' + s('M12 16.6V22', 2.8) + s('M9.3 7.3l3-2.6M9.8 11.6l4.8-4.2', 1.5, 0.7),
  bramble: s('M4 20.5C9 17 8 10 13 7.5s6.5-4 7.5-5', 2.2) + f('M7.6 16l-4.3-.6 3-2.6z') + f('M9.6 10.8L6.4 8l4.2.1z') + f('M13.2 12.6l4 1-1.8-3.6z') + f('M16.6 6.8l3.8 1.6-.9-3.9z'),
  die: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/>' + cutc(8.2, 8.2, 1.5) + cutc(15.8, 8.2, 1.5) + cutc(12, 12, 1.5) + cutc(8.2, 15.8, 1.5) + cutc(15.8, 15.8, 1.5),
  battery: '<rect x="6" y="5" width="12" height="16.5" rx="2.2"/>' + f('M9.8 2.3h4.4V5H9.8z') + cutf('M13.2 7.8l-4.4 6h2.9l-.9 4.4 4.4-6h-2.9z'),
  kite: f('M12 2l6.2 8L12 18.5 5.8 10z') + cut('M5.8 10h12.4M12 2v16.5', 1.3) + s('M12 18.5c0 1.6 2.4 1.4 2.4 3.2', 1.6, 0.75),
  twin: f('M5 8.5L8.2 3l3.2 5.5V21H5z') + f('M12.6 8.5L15.8 3 19 8.5V21h-6.4z', 0.8) + cut('M5 17h6.4M12.6 17H19', 1.4),

  // ---------------------------------------------------------------- hero abilities
  overdrive: f('M2.5 5l8 7-8 7z', 0.6) + f('M9 5l8 7-8 7z', 0.8) + f('M15.5 5l7 7-7 7z'),
  fanfire: fanned(-32, 0.7) + fanned(32, 0.7) + f(ROUND) + s('M6 21.5h12', 2.4),
  stickem: fanned(-34, 0.7, SHANK) + fanned(34, 0.7, SHANK) + SHANK + s('M6 21.5h12', 2.4),
  arise: c(12, 7.6, 3.4) + f('M5.2 19.5c0-4.4 3-7.3 6.8-7.3s6.8 2.9 6.8 7.3z') + cutc(10.7, 7.6, 0.8) + cutc(13.3, 7.6, 0.8) + s('M2.5 21h19', 2.2) + s('M2.8 10.5l1.9-2.4 1.9 2.4M17.4 10.5l1.9-2.4 1.9 2.4', 1.6, 0.7),
  scuffle:
    c(8.6, 13, 4.4) + c(13.6, 9.8, 4.8) + c(16.4, 14.6, 4) + c(11.2, 16.4, 3.8) + cut('M7 13.3c1.4-2.4 3.4-2.4 4.4 0s3.2 2.4 4.6-.4', 1.4) +
    s('M5 9L2.5 6.2M19.6 18.4l2.4 2.6M5.4 18.6l-2.6 2', 2.2) + c(2.6, 6, 1.6) + c(22, 21, 1.6) + f('M19.5 1.6l.9 1.9 2.1.3-1.5 1.5.4 2-1.9-1-1.9 1 .4-2-1.5-1.5 2.1-.3z'),
  // Tusk's charge (gore.js): a pair of tusks curling up, and the rush of air past them
  gore: f('M4.5 21C2.8 15 4 9 9 4c-2.4 5.6-2.8 11.2-1.4 17z') + f('M19.5 21c1.7-6 .5-12-4.5-17 2.4 5.6 2.8 11.2 1.4 17z') + s('M12 6v3.5M12 12.5V16', 1.6, 0.55),
  // a goblin flung up off a boar's back, darts raining down from him
  hoglaunch:
    f('M3 21.5l1.4-3.6c.9-2 2.9-3.2 5.4-3.2h4c2.3 0 4 1.3 4.7 3.4l.9 3.4z') +
    cutc(15.6, 17.4, 0.8) +
    s('M18.2 19.6c1.9-.1 3-1.2 3.3-2.9', 1.5) +
    c(12, 4.6, 2.3) +
    s('M10 4.2L6.6 2.8M14 4.2l3.4-1.4', 1.5) +
    s('M5.8 8.8l-1 2.6M12 8.8v2.8M18.2 8.8l1 2.6', 1.7, 0.75),
  // a boar thrown up out of a goblin's hands, bolts raining down from him
  hogtoss:
    f('M3 8.5l1.4-3.6c.9-2 2.9-3.2 5.4-3.2h4c2.3 0 4 1.3 4.7 3.4l.9 3.4z') +
    cutc(15.6, 4.4, 0.8) +
    s('M18.2 6.6c1.9-.1 3-1.2 3.3-2.9', 1.5) +
    c(12, 19.6, 2.3) +
    s('M10 19.2L6.6 17.8M14 19.2l3.4-1.4', 1.5) +
    s('M10.4 17.6L9.4 12.6M13.6 17.6l1-5', 1.6) +
    s('M4.8 11.2l-1.2 3M19.2 11.2l1.2 3', 1.7, 0.75),
  coldsnap:
    s('M12 1.5v11M7.2 4.3l9.6 5.4M7.2 9.7l9.6-5.4', 1.9) + s('M10.3 2.6L12 4.1l1.7-1.5M10.3 11.4l1.7-1.5 1.7 1.5', 1.3) +
    f('M1.5 21c2 0 2.5-3.6 5.3-3.6s3.1 3.6 5.2 3.6 2.6-3.6 5.3-3.6 3 3.6 5.2 3.6v1.5h-21z') + s('M1.5 16.2c2 0 2.5-1.8 5.3-1.8s3.1 1.8 5.2 1.8 2.6-1.8 5.3-1.8 3 1.8 5.2 1.8', 1.5, 0.6),
  // a grappling anchor on its line: three barbs swept up from the point, the shaft, the eye, and
  // the line running off it, with a puff of steam
  anchor:
    s('M12 20.5c-3.6 0-6.2-2.6-6.8-6.4M12 20.5c3.6 0 6.2-2.6 6.8-6.4', 2.1) +
    f('M3.6 15.6l1.5-4.1 2.4 3z') +
    f('M20.4 15.6l-1.5-4.1-2.4 3z') +
    f('M10.7 18.6h2.6l-1.3 3.6z') +
    s('M12 7.6v12', 2.4) +
    ring(12, 5.4, 2, 1.7) +
    s('M13.5 4.1c2.4-1.9 4.7-2.4 7.7-1.9', 1.5, 0.75) +
    c(5.4, 5.4, 1.6, 0.5) +
    c(3.4, 8, 1.1, 0.4),
  tenshadows: f('M12 7.5c3.7 0 6.3 2.4 6.3 6.1 0 3.4-2.4 6-4 7.9h-4.6c-1.6-1.9-4-4.5-4-7.9 0-3.7 2.6-6.1 6.3-6.1z') + s('M6.4 10.2C3.4 9.6 1.9 7 2.5 3.6M17.6 10.2c3-.6 4.5-3.2 3.9-6.6', 2.3) + cutc(9.4, 12.8, 1.1) + cutc(14.6, 12.8, 1.1) + cutc(10.6, 18.6, 0.8) + cutc(13.4, 18.6, 0.8),
  // a trampoline on its legs, and the way it throws you
  trampoline: f('M2 14.2c0-1.7 4.5-3 10-3s10 1.3 10 3-4.5 3-10 3-10-1.3-10-3z') + s('M4 16.4V21M20 16.4V21M9 17.6v4.4M15 17.6v4.4', 1.8) + f('M12 1.5l3.6 4.2h-2.4V9.6h-2.4V5.7H8.4z'),
  // a dummy's head, monocle in, jaw dropped in a laugh
  punchline: f('M12 2.5c4.2 0 7.2 2.9 7.2 6.9 0 2.2-.9 3.9-2.4 4.9H7.2c-1.5-1-2.4-2.7-2.4-4.9 0-4 3-6.9 7.2-6.9z') + f('M7.6 15.9h8.8l-1.3 4.6H8.9z') + cut('M8.4 9.3h2.2', 1.4) + `<circle cx="15.1" cy="9.1" r="1.8" fill="none" stroke="#0b0e14" stroke-opacity=".72" stroke-width="1.2"/>` + s('M1.8 4.2l2.4 1.4M22.2 4.2l-2.4 1.4M1.5 10.5h2.4M22.5 10.5h-2.4', 1.5, 0.6),
  // Coil's stomps (stomp.js): coming down hard on a head
  stomp: f('M10.8 1.8h2.4v8.6h3.4L12 15.8l-4.6-5.4h3.4z') + c(12, 19.6, 2.6) + s('M4.5 18.5l-2-1.2M19.5 18.5l2-1.2M5 22h14', 1.6, 0.6),

  // a bag drawn shut by its string
  drawstring: f('M8.6 9.6h6.8c3.2 2.6 5 5.4 5 8 0 3-3 4.6-8.4 4.6s-8.4-1.6-8.4-4.6c0-2.6 1.8-5.4 5-8z') + f('M7.4 2.6l2.4 1.2L12 2l2.2 1.8 2.4-1.2-1.4 4.8H8.8z', 0.8) + s('M7.6 8.5h8.8', 2) + s('M16.4 8.5c2.6-.4 4.6.4 5.6 2.4M16.4 8.5c1.8.9 2.8 2.2 2.9 4', 1.3, 0.8),
  // Bobbin's loops (thread.js): a line that has crossed itself
  loop: s('M3 21.5c4.2-2.4 7.4-5.4 9.8-9 2-3 2.8-5.4 2.2-7.4-.7-2.4-3.6-2.8-5.4-.8-2.2 2.4-1.8 6 .6 9.2 2.4 3 5.8 5.6 10.8 8', 2.3) + c(12, 8, 1.2, 0.7),

  // a drum, and two sticks coming down on it
  drumsolo: f('M4 11.5h16v7c0 1.6-3.6 2.9-8 2.9s-8-1.3-8-2.9z') + '<ellipse cx="12" cy="11.5" rx="8" ry="2.9" opacity=".7"/>' + cut('M4.6 13.6l3.7 6 3.7-5.6 3.7 5.6 3.7-6', 1.2) + s('M4.6 2.6l5.6 6.6M19.4 2.6l-5.6 6.6', 1.9) + c(4.6, 2.6, 1.4) + c(19.4, 2.6, 1.4),
  // Ruckus's notes (beat.js): one note, rung out
  note: c(8.6, 18, 3.4) + f('M10.5 2.8h1.9V18h-1.9z') + f('M12.4 2.8c4.6.9 6.7 3.4 6.2 7.6-1.4-2.4-3.3-3.7-6.2-3.9z') + s('M19.6 14.6c.7 1.3.7 2.9 0 4.2', 1.3, 0.6),

  // ---------------------------------------------------------------- shared
  shard: f('M12 1.8l6.2 7.2L12 22.2 5.8 9z') + cut('M5.8 9h12.4M12 1.8v20.4', 1.2),
  lock: '<rect x="5" y="10.5" width="14" height="11" rx="2.2"/>' + s('M8 10.5V7.6a4 4 0 0 1 8 0v2.9', 2.3) + cutc(12, 15.6, 1.7),
  reroll: s('M19.3 9A7.8 7.8 0 0 0 5.2 8.2M4.7 15a7.8 7.8 0 0 0 14.1.8', 2.2) + f('M20.8 3.2v6.3h-6.3z') + f('M3.2 20.8v-6.3h6.3z'),
  banish: ring(12, 12, 8.6, 2.3) + s('M5.9 5.9l12.2 12.2', 2.3),
  target: ring(12, 12, 8.7, 2) + ring(12, 12, 4.6, 2) + c(12, 12, 1.7),
  boon: f('M12 2l2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7z'),
  gold: ring(12, 12, 8.3, 2.4) + c(12, 12, 3.4),
  kills: SKULL,
  hp: f(HEART),
  play: f('M7 4l13 8-13 8z'),
  expand: s('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', 2.2),
  gear:
    ring(12, 12, 4.2, 2.2) +
    s('M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1', 2.6),
  down: s('M5 9l7 7 7-7', 2.4),
};

const escapeHtml = (v) => String(v).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

/** SVG markup for an id (a weapon, tome or item id, or one of the shared names); falls back to a text glyph. */
export function icon(id, fallback = '') {
  const body = ICONS[id];
  if (!body) return fallback ? `<span class="glyph">${escapeHtml(fallback)}</span>` : '';
  return `<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${body}</svg>`;
}

export const hasIcon = (id) => !!ICONS[id];
