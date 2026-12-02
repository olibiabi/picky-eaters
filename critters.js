// Little animals around the bowl, drawn in code so every part can be swapped.
// Style: finished picture-book stickers made with an image model; only the face parts move.

const SPECIES = ['BUNNY', 'KITTY', 'PUPPY', 'BEAR'];
// c = fur colour (used for splashes and checks), paw = which paw picture matches
const FURS = [
  { name: 'SNOW',  c: '#f6f1e7', paw: 0 },
  { name: 'COCOA', c: '#8b5a3c', paw: 4 },
  { name: 'BLUSH', c: '#f4a6bb', paw: 5 },
  { name: 'SKY',   c: '#93b8ea', paw: 6 },
];
const PATTERNS = ['PLAIN', 'HOOD', 'SPOTS'];
const EYES = ['HAPPY', 'DOTS', 'SLEEPY', 'BIG'];
// eye colours: d is used on light fur, l (a lighter version of the same colour) on dark fur
const EYE_COLORS = [
  { name: 'BLACK',  d: '#25222b', l: '#f6f1e7' },
  { name: 'BROWN',  d: '#5a3422', l: '#e8c49a' },
  { name: 'BLUE',   d: '#2a4aa8', l: '#a8c8ff' },
  { name: 'GREEN',  d: '#2e6b3a', l: '#aee6a6' },
  { name: 'PURPLE', d: '#5b3290', l: '#d6bcff' },
  { name: 'RED',    d: '#a8283c', l: '#ffa8b4' },
];
const CHEEKS = ['PINK', 'NONE', 'FRECKLES'];
const PARTS = [   // faces come drawn into the pictures now, so you pick the animal, fur and pattern
  { label: 'ANIMAL', key: 'species', list: SPECIES },
  { label: 'FUR', key: 'fur', list: FURS.map(f => f.name) },
  { label: 'PATTERN', key: 'pattern', list: PATTERNS },
];
const INK = '#25222b', CREAM = '#f6f1e7', EAR_PINK = '#f4a7b9', BLUSH = '#f28aa0';

// only really dark colours (like INK) count as dark; mid browns still get dark eyes and a dark patch
const isDark = hex => { const c = color(hex); return red(c) * 0.3 + green(c) * 0.59 + blue(c) * 0.11 < 75; };
const furCol = cfg => FURS[cfg.fur].c;

function randomCritter() {
  return { species: floor(random(SPECIES.length)), fur: floor(random(FURS.length)), pattern: floor(random(PATTERNS.length)),
           eyes: floor(random(EYES.length)), eyeColor: floor(random(EYE_COLORS.length)), cheeks: floor(random(CHEEKS.length)) };
}

// ---- crayon fill: flat colour, then lots of short strokes of nearby shades, clipped to the shape ----
function shade(hex, amt) {
  const c = color(hex);
  return color(constrain(red(c) + amt, 0, 255), constrain(green(c) + amt, 0, 255), constrain(blue(c) + amt, 0, 255));
}
function crayon(g, col, shapeFn, box, density = 1) {
  g.push();
  g.noStroke(); g.fill(col); shapeFn(g);
  g.beginClip(); shapeFn(g); g.endClip();
  const n = Math.floor(box.w * box.h / 28 * density);
  g.strokeWeight(1.4);
  for (let i = 0; i < n; i++) {
    const x = box.x + Math.random() * box.w, y = box.y + Math.random() * box.h, a = -0.9 + Math.random() * 0.5, l = 3 + Math.random() * 6;
    const s = shade(col, Math.random() < 0.5 ? -18 - Math.random() * 14 : 10 + Math.random() * 14);
    s.setAlpha(120); g.stroke(s);
    g.line(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l);
  }
  g.pop();
}


// ---- every animal is a finished picture with its face drawn in: 4 animals x 3 patterns x 4 furs x 4 faces,
// generated in art/raw, cut by script and packed into one atlas per animal + pattern. The game just picks the face that matches yours. ----
const CW = 180, CH = 210, HEAD = { x: 90, y: 118, w: 124, h: 100 };
const MOUTH_Y = 24;                       // where the mouth sits below the head centre (for the noodle strand)
const BODY_H = 126, FOOT_Y = 72;         // bottom-to-head-top height, and where the bottom sits below the head centre, at scale 1
const FACES = { calm: 0, chomp: 1, happy: 2, yuck: 3 };
const bodyName = (cfg, face) => `${SPECIES[cfg.species].toLowerCase()}_${PATTERNS[cfg.pattern].toLowerCase()}_${cfg.fur}_${face}`;

function loadCritterArt(P) {
  for (const a of new Set(Object.values(BODY_META).map(m => m.atlas))) ART[a] = loadImage(P + 'atlas/' + a + '.webp');
  for (const f of FURS) ART['paw_' + f.paw] = loadImage(P + 'p/paw_' + f.paw + '.png');
}

// mood: '' | 'gag' | 'happy'
// live: { mouth 0..1, eyesClosed 0..1 } — the player's real face, or a bot's fake one
function drawCritter(cfg, x, y, s, live = {}, mood = '', t = 0) {
  const face = mood === 'gag' ? FACES.yuck
    : mood === 'happy' || (live.eyesClosed || 0) > 0.55 ? FACES.happy
    : (live.mouth || 0) > 0.25 ? FACES.chomp : FACES.calm;
  const meta = BODY_META[bodyName(cfg, face)], img = meta && ART[meta.atlas];
  push();
  translate(x, y); scale(s);
  translate(0, HEAD.y - CH / 2);                                       // now (0,0) = head centre
  // every animal is scaled to the same height from its bottom to the top of its head (ears not counted),
  // and stands on the same line, so all animals, patterns and furs come out the same size
  if (img && meta) { const k = BODY_H / meta.ht; image(img, -meta.bx * k, FOOT_Y - meta.by * k, meta.w * k, meta.h * k, meta.sx, meta.sy, meta.w, meta.h); }
  if (mood === 'happy') {                                              // a few sparkles while shielded
    fill('#ffd34a'); stroke('#6b4027'); strokeWeight(1.5);
    for (const [dx, dy, ph] of [[-70, -34, 0], [68, -44, 0.4], [62, 6, 0.7]]) { const k = 0.6 + 0.4 * Math.sin(t * 10 + ph * 6); push(); translate(dx, dy); scale(k); beginShape(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 3.5 : 10, a = i * PI / 4; vertex(Math.cos(a) * r, Math.sin(a) * r); } endShape(CLOSE); pop(); }
  }
  pop();
}

// two little paws resting on the bowl's rim (drawn after the bowl so they sit on top of it)
function drawPaws(cfg, x, y, s) {
  const img = ART['paw_' + FURS[cfg.fur].paw];
  if (!img || !img.width) return;
  push(); translate(x, y); scale(s);
  for (const sx of [-1, 1]) { push(); translate(sx * 40, 0); scale(sx, 1); const w = 34, h = w * img.height / img.width; image(img, -w / 2, -h / 2, w, h); pop(); }
  pop();
}
