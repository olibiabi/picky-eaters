// PICKY EATERS — little animals eat noodles with your face.
//   Rank 7 toppings from favourite to least favourite: your top 2 give you a short shield, your bottom 3 slow you down.
//   Chew (open + close your mouth) to eat. Shake your head to fling a topping into the other bowl.
//   Press 1–7 (or click the tray between the animals) to throw that topping into your opponent's bowl.
//   Always two players, a bowl each: against a computer animal, or 1 v 1 online.

const W = 960, H = 640;
const ROUND_TIME = 30, RANK_TIME = 15, THROW_CD = 1.0;
const PICK = { x: 480, y: 250, gap: 38 };         // the row of toppings you throw from, between the two animals
const TOP_N = 2, BOTTOM_N = 3;                    // your top 2 give a shield, your bottom 3 slow you down
const SHIELD_TIME = 1.0, SLOW_TIME = 2.5;         // keep the shield short so it doesn't break the game
const SHIELD_SPEED = 1.5, SLOW_SPEED = 0.35;      // bite size while shielded / slowed
const SAUCE_ON = 0.3;                             // how strong a sauce must be before you taste it
const SEAT_Y = 238, CRITTER_S = 1.12;
const FLAVORS = [];                               // sauces were taken out of the game; the sauce code below simply never fires
const FLAVOR_COL = { spicy: '#e2452f', sour: '#a8662c', sweet: '#f29bbb' };
const TOPPINGS = ['cilantro', 'scallion', 'garlic', 'mushroom', 'shrimp', 'egg', 'beef'];
const FOODS = TOPPINGS;                           // keys 1–7 throw these in this order
const WORD = { cilantro: 'CILANTRO', scallion: 'SCALLION', garlic: 'GARLIC', mushroom: 'MUSHROOM', shrimp: 'SHRIMP',
               egg: 'EGG', beef: 'BEEF', spicy: 'CHILI', sour: 'VINEGAR', sweet: 'SUGAR' };
const BOT_NAMES = ['MOMO', 'TOFU', 'BEANS', 'PICKLE', 'NOODLE', 'BAO'];
// two bowls side by side: you on the left, your opponent on the right
const LAYOUT = { bowls: [{ x: 250, y: 400, w: 440, h: 154 }, { x: 710, y: 400, w: 440, h: 154 }], seats: [{ x: 250, b: 0 }, { x: 710, b: 1 }] };

let S = 1, mode = 'custom', modeT = 0, roundT = 0, sel = 0;
let gameMode = 'bot', layout = LAYOUT, bowlArt = null, broths = [];   // gameMode: 'bot' (vs computer) or 'duel' (online)
let me = null, players = [], flying = [], drops = [], toasts = [];
let rankPick = [], rankCursor = 0, myName = '', throwCd = 0, lastRound = -1, netMsg = '';
let myCfg, camG;
let buttons = [], thrownI = -1, thrownT = 0;        // which tray slot was just used (for a little press flash)

// ---------- art: hand-drawn pieces made with an image model (see art/raw), cut out in art/sprites ----------
const ART = {};
function preload() {
  const P = 'art/sprites/';
  ART.bg = loadImage(P + 'bg.jpg');
  ART.bowl = loadImage(P + 'bowl.png');
  for (const t of TOPPINGS) ART[t] = loadImage(P + t + '.png');
  loadCritterArt(P);
}

// ---------- setup ----------
function setup() {
  const c = createCanvas(10, 10); c.parent('stage');
  fit();
  try { myCfg = JSON.parse(localStorage.getItem('oneBowlCritter')); } catch (e) {}
  if (!myCfg || myCfg.species === undefined) myCfg = { species: 0, fur: 0, pattern: 1, eyes: 0, cheeks: 0 };
  if (myCfg.species >= SPECIES.length) myCfg.species = 0;
  if (myCfg.pattern >= PATTERNS.length) myCfg.pattern = 0;
  if (myCfg.eyeColor === undefined) myCfg.eyeColor = 0;
  if (!(myCfg.fur < FURS.length)) myCfg.fur = 0;
  try { myName = localStorage.getItem('oneBowlName') || ''; } catch (e) {}
  bakeScene();
  camG = createGraphics(72, 54); camG.pixelDensity(1);
  Face.onBite = () => { if (mode === 'eat') bite(me); };
  Face.onShake = () => { if (mode === 'eat') shake(me); };
  Net.onRoom = room => onRoom(room);
  Net.onThrow = (item, from) => receiveThrow(item, from);
  Net.init();
  setupForms();
  textFont('Gaegu');
}
function fit() { S = Math.min((windowWidth - 24) / W, (windowHeight - 70) / H); resizeCanvas(Math.floor(W * S), Math.floor(H * S)); }
function windowResized() { fit(); }
function setMode(m) {
  mode = m; modeT = 0;
  document.getElementById('nameForm').hidden = m !== 'name';
  document.getElementById('codeForm').hidden = m !== 'join';
  if (m === 'name') setTimeout(() => { const i = document.getElementById('nameInput'); i.value = myName; i.focus(); }, 0);
  if (m === 'join') setTimeout(() => document.getElementById('codeInput').focus(), 0);
}

// ---------- art ----------
function bakeScene() {}
// the bowl drawing's rim is an oval centred at (482, 175), 960 wide; scale it so the rim matches the bowl's oval
const BOWL_RIM = { x: 482, y: 175, w: 960 };
function bakeBowl(b) {
  const decor = [];
  for (let i = 0; i < 7; i++) decor.push({ type: random(TOPPINGS), x: b.x + random(-b.w * 0.33, b.w * 0.33), y: b.y + random(-b.h * 0.22, b.h * 0.2), r: random(-0.6, 0.6) });
  return { decor };
}
function freshBowls() {
  if (!bowlArt) bowlArt = layout.bowls.map(bakeBowl);
  broths = layout.bowls.map(() => ({ spicy: 0, sour: 0, sweet: 0 }));
}

// ---------- players ----------
function makePlayer(name, cfg, seat, kind) {
  return { name, cfg, seat, kind, rank: {}, eaten: 0, shieldT: 0, slowT: 0, happyT: 0,
           phase: random(10), toppings: [], live: { mouth: 0, eyesClosed: 0 },
           botBite: 0, botThrow: random(3, 6), shaken: new Set(), id: null, mood: '' };
}
const bowlOf = p => layout.seats[p.seat].b;
const seatX = p => layout.seats[p.seat].x;
const brothOf = p => broths[bowlOf(p)];
function randomRank() { const r = {}; shuffle(FOODS.slice()).forEach((f, i) => { r[f] = i + 1; }); return r; }
function tier(p, food) { const r = p.rank[food]; return !r ? 'ok' : r <= TOP_N ? 'love' : r > FOODS.length - BOTTOM_N ? 'hate' : 'ok'; }

function newBotGame() {
  gameMode = 'bot'; freshBowls();
  me = makePlayer(myName || 'YOU', myCfg, 0, 'me');
  const bot = makePlayer(random(BOT_NAMES), randomCritter(), 1, 'bot'); bot.rank = randomRank();
  players = [me, bot];
  resetRound();
}
function newDuelGame() {
  gameMode = 'duel'; freshBowls();
  me = makePlayer(myName, myCfg, 0, 'me'); me.id = Net.uid;
  const opp = Net.opponent();
  players = [me];
  if (opp) { const o = makePlayer(opp.name, opp.cfg, 1, 'remote'); o.id = opp.id; players.push(o); }
  resetRound();
}
function resetRound() { flying = []; drops = []; toasts = []; rankPick = []; rankCursor = 0; throwCd = 0; roundT = 0; }
function throwSlot(i) { if (throwCd > 0) return; thrownI = i; thrownT = 0.25; throwFood(me, FOODS[i]); }

const mouthPos = p => ({ x: seatX(p), y: SEAT_Y + (HEAD.y - CH / 2 + MOUTH_Y) * CRITTER_S });
const soupPos = p => { const b = layout.bowls[bowlOf(p)]; return { x: b.x + (seatX(p) - b.x) * 0.55, y: b.y + 6 }; };

// ---------- eating ----------
function saucesFor(p) {   // which tasted sauces in your bowl matter to you right now
  const br = brothOf(p), out = { love: false, hate: null };
  for (const f of FLAVORS) if (br[f] > SAUCE_ON) { const t = tier(p, f); if (t === 'love') out.love = true; if (t === 'hate') out.hate = f; }
  return out;
}
function biteSize(p) {
  let m = 1;
  if (p.slowT > 0) m *= SLOW_SPEED;
  else if (p.shieldT > 0) m *= SHIELD_SPEED;
  const s = saucesFor(p);
  if (s.hate && p.shieldT <= 0) m *= 0.5;
  if (s.love) m *= 1.25;
  return 4 * m;
}
function bite(p) {
  if (!p || p.kind === 'remote') return;
  p.eaten += biteSize(p);
  p.phase += 0.4;
  for (const t of p.toppings) t.t += 0.14;
  if (Math.random() < 0.3) p.toppings.push({ type: random(TOPPINGS), t: 0 });
  const done = p.toppings.filter(t => t.t >= 1);
  p.toppings = p.toppings.filter(t => t.t < 1);
  for (const t of done) eatFood(p, t.type);
  if (p === me) blip(300 + Math.random() * 60, 0.04, 'triangle');
}
// your favourites give a short shield (only once any slowdown has worn off); your worst three slow you down
function eatFood(p, food) {
  const t = tier(p, food), mine = p === me;
  if (t === 'love') {
    if (p.slowT > 0) { if (mine) toast(p, 'too slow to enjoy it', '#c9c3e6'); return; }
    p.shieldT = SHIELD_TIME; p.happyT = 1;
    if (mine) { toast(p, 'SHIELD! ' + WORD[food], '#ffd34a'); blip(880, 0.08); blip(1175, 0.1, 'square', 0.08); }
  } else if (t === 'hate') {
    if (p.shieldT > 0) { if (mine) { toast(p, 'BLOCKED ' + WORD[food], '#ffd34a'); blip(1000, 0.06); } return; }
    p.slowT = SLOW_TIME;
    if (mine) { toast(p, 'BLEH! ' + WORD[food], '#8fd46b'); blip(160, 0.25, 'sawtooth'); }
  }
}
// fling the topping closest to your mouth: it flies into your opponent's bowl
function shake(p) {
  if (!p || p.kind === 'remote') return;
  const near = p.toppings.filter(t => t.t > 0.3).sort((a, b) => b.t - a.t)[0];
  if (!near) return;
  p.toppings.splice(p.toppings.indexOf(near), 1);
  const at = strandPoint(p, near.t);
  const target = players.find(o => o !== p) || null;
  sendFood(p, target, near.type, at);
  if (p === me) { toast(p, 'FLING!', '#ffffff'); blip(600, 0.12, 'square', 0, 220); }
}
// throw food: toppings land on the target's noodles, sauces go into the target's soup
function throwFood(p, food) {
  if (!p || throwCd > 0 && p === me) return;
  const others = players.filter(o => o !== p);
  if (!others.length) return;
  const target = random(others);
  if (p === me) { throwCd = THROW_CD; blip(520, 0.06); }
  sendFood(p, target, food, mouthPos(p));
}
function sendFood(from, target, food, at) {
  const to = target ? (TOPPINGS.includes(food) ? strandPoint(target, 0.25) : soupPos(target)) : soupPos(from);
  flying.push({ type: food, sx: at.x, sy: at.y, tx: to.x, ty: to.y, k: 0, target, spin: random(-8, 8), x: at.x, y: at.y,
                apply: !target || target.kind !== 'remote' });
  if (target && target.kind === 'remote') Net.throwAt(target.id, food);   // their own game applies it
}
function landFood(target, food) {
  if (!target) return;
  if (TOPPINGS.includes(food)) target.toppings.push({ type: food, t: 0.25 });
  else { const br = brothOf(target); br[food] = Math.min(1, br[food] + 0.4); splashSoup(target, FLAVOR_COL[food]); }
}
function receiveThrow(food, fromId) {
  if (mode !== 'eat' || !me) return;
  const from = players.find(p => p.id === fromId);
  const at = from ? mouthPos(from) : { x: W, y: 200 };
  const to = TOPPINGS.includes(food) ? strandPoint(me, 0.25) : soupPos(me);
  flying.push({ type: food, sx: at.x, sy: at.y, tx: to.x, ty: to.y, k: 0, target: me, spin: random(-8, 8), x: at.x, y: at.y, apply: true });
}
function splashSoup(p, col) {
  const s = soupPos(p);
  for (let i = 0; i < 16; i++) drops.push({ x: s.x + random(-30, 30), y: s.y - 20, vx: random(-40, 40), vy: random(-120, -40), col, t: 0.7 });
}
function moodOf(p) {
  if (p.kind === 'remote') return p.mood || '';
  const s = saucesFor(p);
  if (s.hate && p.shieldT <= 0) return s.hate;
  if (p.slowT > 0) return 'gag';
  return p.shieldT > 0 || p.happyT > 0 ? 'happy' : '';
}

function updatePlayers(dt) {
  throwCd = Math.max(0, throwCd - dt);
  for (const p of players) {
    if (p.kind === 'remote') continue;
    p.shieldT = Math.max(0, p.shieldT - dt); p.slowT = Math.max(0, p.slowT - dt); p.happyT = Math.max(0, p.happyT - dt);
    if (p.kind !== 'bot') continue;
    // computer players: chew at their own pace, fling what they hate (not always in time), throw things around
    p.live.mouth = Math.max(0, Math.sin(modeT * 9 + p.seat) * 0.9);
    p.botBite -= dt;
    if (p.botBite <= 0) { bite(p); p.botBite = random(0.42, 0.7) / Math.max(0.35, biteSize(p) / 4); }
    const bad = p.toppings.find(t => t.t > 0.55 && tier(p, t.type) === 'hate' && !p.shaken.has(t));
    if (bad) { p.shaken.add(bad); if (Math.random() < 0.7) shake(p); }
    p.botThrow -= dt;
    if (p.botThrow <= 0) { throwFood(p, random(FOODS)); p.botThrow = random(3, 6); }
  }
  // sauces slowly fade from the bowls we look after (online, the other bowl reports its own)
  broths.forEach((br, i) => { if (gameMode === 'duel' && i !== bowlOf(me)) return; for (const f of FLAVORS) br[f] = Math.max(0, br[f] - 0.02 * dt); });
}

// ---------- ranking ----------
const rankLeft = () => FOODS.filter(f => !rankPick.includes(f));
function pickRank(food) {
  if (mode !== 'rank' || rankPick.includes(food)) return;
  rankPick.push(food);
  blip(500 + rankPick.length * 50, 0.05);
  if (rankLeft().length === 1) rankPick.push(rankLeft()[0]);   // the last one places itself
  rankCursor = Math.min(rankCursor, Math.max(0, rankLeft().length - 1));
  if (rankPick.length === FOODS.length) finishRanking();
}
function finishRanking() {
  for (const f of shuffle(rankLeft())) rankPick.push(f);     // time ran out: the rest go to the bottom at random
  me.rank = {};
  rankPick.forEach((f, i) => { me.rank[f] = i + 1; });
  setMode('howEat');
}

// ---------- online (1 v 1) ----------
function onRoom(room) {
  if (gameMode !== 'duel' && !['lobby', 'online'].includes(mode)) return;
  if (room.phase === 'rank' && room.round !== lastRound && ['lobby', 'done', 'online'].includes(mode)) {
    lastRound = room.round;
    newDuelGame();
    ensureCamera('howCards');
  }
  if (mode === 'wait') Net.maybeStartEating();
  if (room.phase === 'eat' && room.eatAt && (mode === 'wait' || mode === 'howEat')) setMode('count');
  // mirror the opponent
  const o = players.find(p => p.kind === 'remote');
  const d = o && Net.players().find(q => q.id === o.id);
  if (o && d) {
    o.eaten = d.eaten || 0; o.live.mouth = d.mouth || 0; o.live.eyesClosed = d.eyes || 0; o.mood = d.mood || '';
    o.shieldT = d.inv ? 1 : 0; o.slowT = d.slow ? 1 : 0;
    o.toppings = (d.tops || []).map(([i, t]) => ({ type: TOPPINGS[i], t: t / 100 }));
    if (d.broth) FLAVORS.forEach((f, i) => { broths[bowlOf(o)][f] = d.broth[i] || 0; });
    if (d.rank) o.rank = d.rank;
    o.phase = (d.eaten || 0) / 10;
  }
  if (gameMode === 'duel' && ['count', 'eat'].includes(mode) && !d && o) netMsg = o.name + ' left the table';
}
function sendMyState(force) {
  if (gameMode !== 'duel' || !Net.code) return;
  const br = brothOf(me);
  Net.sendState({ eaten: Math.round(me.eaten * 10) / 10, mouth: Math.round(me.live.mouth * 100) / 100, eyes: me.live.eyesClosed > 0.55 ? 1 : 0,
                  mood: moodOf(me), inv: me.shieldT > 0 ? 1 : 0, slow: me.slowT > 0 ? 1 : 0,
                  tops: me.toppings.map(t => [TOPPINGS.indexOf(t.type), Math.round(t.t * 100)]),
                  broth: FLAVORS.map(f => Math.round(br[f] * 100) / 100) }, force);
}
function roundClock() { return gameMode === 'duel' && Net.room && Net.room.eatAt ? (Net.now() - Net.room.eatAt) / 1000 : roundT; }

// ---------- name + room code forms ----------
function setupForms() {
  document.getElementById('nameForm').addEventListener('submit', e => {
    e.preventDefault();
    const n = document.getElementById('nameInput').value.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim().slice(0, 8);
    if (!n) { document.getElementById('nameErr').textContent = 'letters or numbers, please'; return; }
    myName = n; try { localStorage.setItem('oneBowlName', n); } catch (err) {}
    setMode('online');
  });
  document.getElementById('codeForm').addEventListener('submit', async e => {
    e.preventDefault();
    const err = document.getElementById('codeErr');
    const code = document.getElementById('codeInput').value.toUpperCase().replace(/[^A-Z]/g, '');
    if (code.length !== 4) { err.textContent = 'the code has 4 letters'; return; }
    err.textContent = 'joining...';
    let r; try { r = await Net.join(code, myName, myCfg); } catch (x) { r = { ok: false, error: 'no access to rooms' }; }
    if (!r.ok) { err.textContent = r.error; return; }
    err.textContent = ''; gameMode = 'duel'; setMode('lobby');
  });
  document.getElementById('codeBack').addEventListener('click', () => setMode('online'));
}
async function createRoom() {
  netMsg = 'making a room...';
  let r; try { r = await Net.create(myName, myCfg); } catch (e) { r = { ok: false, error: 'no access to rooms' }; }
  netMsg = r.ok ? '' : r.error;
  if (r.ok) { gameMode = 'duel'; setMode('lobby'); }
}
function leaveRoom() { Net.leave(); gameMode = 'bot'; players = []; me = null; setMode('custom'); }

// ---------- input ----------
function keyPressed() {
  if (mode === 'name' || mode === 'join') return true;
  unlockAudio();
  const k = key.toLowerCase();
  if (mode === 'custom') {
    if (keyCode === UP_ARROW) sel = (sel + PARTS.length) % (PARTS.length + 1);
    else if (keyCode === DOWN_ARROW) sel = (sel + 1) % (PARTS.length + 1);
    else if (keyCode === LEFT_ARROW) changePart(-1);
    else if (keyCode === RIGHT_ARROW) changePart(1);
    else if (k === 'r') randomizeMe();
    else if (keyCode === ENTER) playBot();
    return false;
  }
  if (mode === 'calib' && k === ' ') { setMode('howCards'); return false; }
  if (mode === 'howCards' && (k === ' ' || keyCode === ENTER)) { setMode('rank'); return false; }
  if (mode === 'rank') {
    const left = rankLeft();
    if (keyCode === LEFT_ARROW || k === 'a') rankCursor = (rankCursor + left.length - 1) % left.length;
    else if (keyCode === RIGHT_ARROW || k === 'd') rankCursor = (rankCursor + 1) % left.length;
    else if (keyCode === UP_ARROW || keyCode === DOWN_ARROW || k === 'w' || k === 's') rankCursor = (rankCursor + 4) % Math.max(1, left.length);
    else if (k === ' ' || keyCode === ENTER) pickRank(left[rankCursor]);
    else if (keyCode === BACKSPACE && rankPick.length) rankPick.pop();
    return false;
  }
  if (mode === 'howEat' && modeT > 0.5 && (k === ' ' || keyCode === ENTER)) { readyToEat(); return false; }
  if (mode === 'eat') {
    if (k === 'j') bite(me);
    if (k === 'k') shake(me);
    const n = '1234567'.indexOf(key);
    if (n >= 0) throwSlot(n);
    return false;
  }
  if (mode === 'done' && modeT > 1 && (keyCode === ENTER || key === ' ')) { again(); return false; }
}
function mousePressed() {
  if (mode === 'name' || mode === 'join') return;
  unlockAudio();
  const mx = mouseX / S, my = mouseY / S;
  if (mode === 'custom') {
    PARTS.forEach((pt, i) => {
      const y = partY(i);
      if (my > y - 22 && my < y + 22 && mx > 520) { sel = i; if (mx > 630 && mx < 710) changePart(-1); else if (mx > 815 && mx < 905) changePart(1); }
    });
  }
  const b = buttons.find(b => mx > b.x && mx < b.x + b.w && my > b.y && my < b.y + b.h);
  if (b) b.fn();
}
function changePart(d) {
  if (sel >= PARTS.length) return;
  const pt = PARTS[sel];
  myCfg[pt.key] = ((myCfg[pt.key] || 0) + d + pt.list.length) % pt.list.length;
  saveMe(); blip(d > 0 ? 720 : 560, 0.04);
}
function randomizeMe() { myCfg = randomCritter(); saveMe(); blip(880, 0.05); }
function saveMe() { try { localStorage.setItem('oneBowlCritter', JSON.stringify(myCfg)); } catch (e) {} }
function ensureCamera(next) {
  if (Face.state === 'off') { Face.start(); Face.resetCalibration(); setMode('calib'); calibNext = next; }
  else setMode(next);
}
let calibNext = 'howCards';
function playBot() { newBotGame(); ensureCamera('howCards'); }
function playOnline() { if (!Net.ok) return; if (!myName) setMode('name'); else setMode('online'); }
function readyToEat() {
  if (gameMode === 'duel') { Net.updateMe({ ready: true, cfg: myCfg, rank: null }); setMode('wait'); Net.maybeStartEating(); }
  else setMode('count');
}
function again() { if (gameMode === 'duel') { if (Net.isHost()) Net.startRound(); } else playBot(); }

// ---------- draw ----------
function draw() {
  const dt = Math.min(deltaTime / 1000, 0.05);
  modeT += dt;
  buttons = [];
  if (Face.ready()) Face.update();
  if (me) { me.live.mouth = Face.ready() ? Face.mouth : (keyIsDown(74) ? 0.8 : 0); me.live.eyesClosed = Face.ready() ? Face.eyesClosed : 0; }

  if (mode === 'calib') {
    if (Face.state === 'denied') setMode(calibNext);
    if (Face.ready()) Face.sampleCalibration();
    if (Face.calibrated() && modeT > 1.5) setMode(calibNext);
  }
  if (mode === 'rank' && modeT > RANK_TIME) finishRanking();
  if (mode === 'wait') Net.maybeStartEating();
  if (mode === 'count') {
    const left = gameMode === 'duel' && Net.room && Net.room.eatAt ? (Net.room.eatAt - Net.now()) / 1000 : 3 - modeT;
    if (left <= 0) { roundT = 0; setMode('eat'); }
  }
  if (mode === 'eat') {
    roundT += dt;
    updatePlayers(dt);
    sendMyState();
    if (roundClock() >= ROUND_TIME) {
      if (gameMode === 'duel') Net.updateMe({ eaten: Math.round(me.eaten * 10) / 10, rank: me.rank });
      setMode('done'); fanfare();
    }
  }

  push(); scale(S);
  drawScene(dt);
  if (mode === 'custom') drawCustom();
  if (mode === 'online') drawOnline();
  if (mode === 'name' || mode === 'join') panel();
  if (mode === 'lobby') drawLobby();
  if (mode === 'calib') drawCalib();
  if (mode === 'howCards') drawHowCards();
  if (mode === 'rank') drawRank();
  if (mode === 'howEat') drawHowEat();
  if (mode === 'wait') { panel(); txt('waiting for ' + ((Net.opponent() || {}).name || 'your opponent') + '...', W / 2, H / 2, 46, '#ffd34a'); }
  if (mode === 'count') { const n = gameMode === 'duel' && Net.room && Net.room.eatAt ? Math.ceil((Net.room.eatAt - Net.now()) / 1000) : 3 - Math.floor(modeT); bigText(String(Math.max(1, Math.min(3, n))), '#ffffff'); }
  if (mode === 'eat') drawHud();
  if (mode === 'done') drawDone();
  pop();
}

function drawScene(dt) {
  const t = millis() / 1000;
  image(ART.bg, 0, 0, W, H);
  const inGame = ['howCards', 'rank', 'howEat', 'wait', 'count', 'eat', 'done'].includes(mode) && players.length;
  if (inGame) for (const p of players) {
    drawCritter(p.cfg, seatX(p), SEAT_Y, CRITTER_S, p.live, mode === 'eat' ? moodOf(p) : '', t);
    if (mode === 'eat' && p.shieldT > 0) { noFill(); stroke(255, 211, 74, 200); strokeWeight(5); ellipse(seatX(p), SEAT_Y + 4, 186, 174); }
  }
  if (!bowlArt) freshBowls();
  const art = bowlArt;
  layout.bowls.forEach((b, i) => {
    const k = b.w / BOWL_RIM.w;
    noStroke(); fill(120, 70, 30, 50); ellipse(b.x, b.y + (ART.bowl.height - BOWL_RIM.y) * k - 6, b.w * 0.5, 22);      // a soft shadow on the counter
    image(ART.bowl, b.x - BOWL_RIM.x * k, b.y - BOWL_RIM.y * k, ART.bowl.width * k, ART.bowl.height * k);
    for (const d of art[i].decor) drawTopping(d.type, d.x, d.y, 0.85, d.r);
  });
  if (inGame) {
    for (const p of players) drawPaws(p.cfg, seatX(p), layout.bowls[bowlOf(p)].y - layout.bowls[bowlOf(p)].h / 2 + 4, CRITTER_S);
    for (const p of players) drawStrand(p);
    for (const p of players) for (const tp of p.toppings) { const q = strandPoint(p, tp.t); drawTopping(tp.type, q.x, q.y, 0.9, tp.t * 4); }
  }
  // things in the air
  for (const f of flying) {
    f.k += dt * 1.6;
    const k = Math.min(1, f.k);
    f.x = lerp(f.sx, f.tx, k); f.y = lerp(f.sy, f.ty, k) - Math.sin(k * PI) * 160;
    if (TOPPINGS.includes(f.type)) drawTopping(f.type, f.x, f.y, 1, f.k * f.spin);
    else { noStroke(); fill(FLAVOR_COL[f.type]); ellipse(f.x, f.y, 16, 20); triangle(f.x - 7, f.y - 4, f.x + 7, f.y - 4, f.x, f.y - 16); }
    if (f.k >= 1 && f.apply && f.target) landFood(f.target, f.type);
  }
  flying = flying.filter(f => f.k < 1);
  noStroke();
  for (const d of drops) { d.t -= dt; d.vy += 420 * dt; d.x += d.vx * dt; d.y += d.vy * dt; fill(d.col); ellipse(d.x, d.y, 7, 9); }
  drops = drops.filter(d => d.t > 0);
  if (mode === 'eat') drawToasts(dt); else toasts = [];
}

function strandPoint(p, t) {
  const a = soupPos(p), b = mouthPos(p);
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
  const w = Math.sin(t * PI * 5 - p.phase * 2) * 9 * Math.sin(PI * t);
  return { x: a.x + dx * t + nx * w, y: a.y + dy * t + ny * w };
}
function drawStrand(p) {
  noFill();
  for (const [off, colA, colB] of [[-6, '#d9a95f', '#f6dd9f'], [0, '#d9a95f', '#f8e3aa'], [6, '#d9a95f', '#f6dd9f']]) {
    for (const [col, wgt] of [[colA, 7], [colB, 4.5]]) {
      stroke(col); strokeWeight(wgt); beginShape();
      for (let i = 0; i <= 24; i++) { const k = i / 24, q = strandPoint(p, k); vertex(q.x + off * (1 - k * 0.8), q.y); }
      endShape();
    }
  }
}

function drawTopping(type, x, y, s = 1, r = 0) {
  const img = ART[type];
  if (!img) return;
  const k = 34 * s / Math.max(img.width, img.height);   // about 34 px across at s = 1
  push(); translate(x, y); rotate(r); imageMode(CENTER); image(img, 0, 0, img.width * k, img.height * k); pop();
}

// the camera as a small two-colour print: blue ink on cream paper, soft and grainy, never a sharp photo
function drawCamSticker(x, y, w, h) {
  if (!Face.video || !Face.ready()) return;
  camG.push(); camG.translate(camG.width, 0); camG.scale(-1, 1); camG.image(Face.video, 0, 0, camG.width, camG.height); camG.pop();
  camG.loadPixels();
  const d = camG.pixels, cw = camG.width;
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let i = 0; i < d.length; i += 4) {
    const px = (i / 4) % cw, py = Math.floor(i / 4 / cw);
    const lum = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255 + (bayer[(py % 4) * 4 + (px % 4)] / 16 - 0.5) * 0.35;
    const [r, g, b] = lum > 0.62 ? [246, 241, 231] : lum > 0.38 ? [143, 166, 230] : [44, 79, 181];
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
  }
  camG.updatePixels();
  push();
  noStroke(); fill(0, 0, 0, 80); rect(x + 4, y + 6, w, h, 14);
  fill('#f6f1e7'); rect(x - 5, y - 5, w + 10, h + 10, 16);
  beginClip(); rect(x, y, w, h, 12); endClip();
  image(camG, x, y, w, h);
  pop();
  if (Face.mouthOpen) { noFill(); stroke('#ffd34a'); strokeWeight(4); rect(x - 5, y - 5, w + 10, h + 10, 16); }
}

// ---------- screens ----------
// the page is cream paper now, so free-standing text is drawn in pencil brown; accents turn tomato red
const PAPER_INK = { '#ffffff': '#5a3422', '#f6f1e7': '#5a3422', '#ffd34a': '#e0603a', '#c9c3e6': '#9a7458',
                    '#7d76a3': '#c4a990', '#8f88a8': '#c4a990', '#ff8f8f': '#d23f3f' };
function txt(s, x, y, size, col = '#ffffff', align = CENTER, shadow = true) {
  textAlign(align, CENTER); textSize(size); textStyle(BOLD); noStroke();
  if (shadow) { col = PAPER_INK[col] || col; fill(255, 250, 238, 170); text(s, x + 1, y + 2); }
  fill(col); text(s, x, y);
}
function bigText(s, col) { txt(s, W / 2, 120, 110, col); }
// a chunky pill button: darker base for depth, a soft highlight on top
function button(x, y, w, h, label, fn, bg = '#ffd34a', fg = INK, size = h * 0.62, enabled = true) {
  const c = color(enabled ? bg : '#4a4560'), r = Math.min(h / 2, 22);
  noStroke(); fill(90, 52, 34, 50); rect(x + 2, y + 7, w, h, r);
  fill(lerpColor(c, color('#6b4027'), 0.25)); rect(x, y + 4, w, h, r);
  fill(c); stroke('#6b4027'); strokeWeight(2.5); rect(x, y, w, h, r); noStroke();
  fill(255, 255, 255, 80); rect(x + r * 0.7, y + 5, w - r * 1.4, 4, 2);
  txt(label, x + w / 2, y + h / 2 - 1, size, enabled ? fg : '#8f88a8', CENTER, false);
  if (enabled) buttons.push({ x, y, w, h, fn });
}
// screens that sit over the table use a painted navy page with a thin cream frame, like a picture-book spread
let pageG = null;
function panel() {
  if (!pageG) {
    pageG = createGraphics(W, H);
    crayon(pageG, '#fbf3e2', g => g.rect(0, 0, W, H), { x: 0, y: 0, w: W, h: H }, 0.3);
    pageG.noFill(); pageG.stroke('#f2a7b5'); pageG.strokeWeight(4);       // a wavy pink ribbon, like the wall trim
    for (const yy of [20, H - 20]) { pageG.beginShape(); for (let xx = 16; xx <= W - 16; xx += 4) pageG.vertex(xx, yy + Math.sin(xx / 14) * 4); pageG.endShape(); }
    pageG.stroke('#6b4027'); pageG.strokeWeight(2); pageG.rect(10, 10, W - 20, H - 20, 20);
  }
  image(pageG, 0, 0);
}
function keyCap(label, x, y, w = 54) {
  noStroke(); fill(10, 12, 40, 70); rect(x - w / 2 + 2, y - 22, w, 50, 12);
  fill('#d9cfb8'); rect(x - w / 2, y - 24, w, 50, 12);
  fill('#f6f1e7'); rect(x - w / 2, y - 27, w, 48, 12); txt(label, x, y - 4, 28, INK, CENTER, false);
}
function tag(label, x, y, bg, fg, size = 22) {   // a little rounded label
  textSize(size); textStyle(BOLD);
  const w = textWidth(label) + size * 1.1, h = size * 1.35;
  noStroke(); fill(90, 52, 34, 45); rect(x - w / 2 + 1, y - h / 2 + 3, w, h, h / 2);
  fill(bg); stroke('#6b4027'); strokeWeight(2); rect(x - w / 2, y - h / 2, w, h, h / 2); noStroke();
  txt(label, x, y - 1, size, fg, CENTER, false);
}
const partY = i => 190 + i * 80;

function drawCustom() {
  panel();
  txt('PICKY EATERS', 250, 60, 68, '#ffd34a');
  txt('chew to eat. shake your head to fling.', 250, 112, 26, '#f6f1e7');
  push();
  beginClip(); rect(70, 150, 360, 330, 24); endClip();
  image(ART.bg, 70, 150, 360, 330, 520, 200, 560, 513);
  drawCritter(myCfg, 250, 345, 1.95, { mouth: Face.ready() ? Face.mouth : (Math.sin(millis() / 300) > 0.6 ? 0.6 : 0), eyesClosed: Face.ready() ? Face.eyesClosed : 0 }, '', millis() / 1000);
  pop();
  noFill(); stroke('#6b4027'); strokeWeight(2.5); rect(70, 150, 360, 330, 24); noStroke();
  PARTS.forEach((pt, i) => {
    const y = partY(i), on = sel === i;
    if (on) { fill(120, 70, 40, 22); rect(500, y - 26, 410, 52, 16); }
    txt(pt.label, 516, y, 26, on ? '#ffd34a' : '#c9c3e6', LEFT);
    txt('<', 668, y, 40, on ? '#ffffff' : '#7d76a3');
    txt(pt.list[myCfg[pt.key] || 0], 763, y, 34, '#ffffff');
    txt('>', 858, y, 40, on ? '#ffffff' : '#7d76a3');
  });
  button(70, 510, 110, 56, 'RANDOM', randomizeMe, '#c9b8ff', INK, 30);
  button(500, 490, 200, 62, 'VS COMPUTER', playBot, '#7fe0a0', INK, 32);
  button(716, 490, 194, 62, '1 v 1 ONLINE', playOnline, '#ffd34a', INK, 32, Net.ok);
  if (!Net.ok) txt(Net.error || 'connecting...', 705, 580, 22, '#c9c3e6');
}

function drawOnline() {
  panel();
  txt('1 v 1 ONLINE', W / 2, 110, 64, '#ffd34a');
  txt('hi ' + myName + '! one of you makes a room, the other joins with its code.', W / 2, 180, 28, '#f6f1e7');
  button(W / 2 - 230, 260, 210, 70, 'MAKE A ROOM', createRoom, '#7fe0a0', INK, 34);
  button(W / 2 + 20, 260, 210, 70, 'JOIN A ROOM', () => setMode('join'), '#ffd34a', INK, 34);
  if (netMsg) txt(netMsg, W / 2, 370, 26, '#ff8f8f');
  button(W / 2 - 230, 420, 210, 52, 'CHANGE NAME', () => setMode('name'), '#c9b8ff', INK, 26);
  button(W / 2 + 20, 420, 210, 52, 'BACK', () => setMode('custom'), '#c9b8ff', INK, 26);
}

function drawLobby() {
  panel();
  if (!Net.room) { txt('connecting...', W / 2, H / 2, 40, '#ffd34a'); return; }
  txt('ROOM', W / 2, 60, 34, '#c9c3e6');
  txt(Net.code, W / 2, 120, 96, '#ffd34a');
  txt('tell your friend this code', W / 2, 180, 26, '#f6f1e7');
  const ps = Net.players();
  for (let i = 0; i < 2; i++) {
    const x = W / 2 + (i === 0 ? -170 : 170), p = ps[i];
    noStroke(); fill(120, 70, 40, 18); rect(x - 130, 220, 260, 250, 22);
    if (!p) { txt('waiting...', x, 345, 32, '#7d76a3'); continue; }
    push(); beginClip(); rect(x - 130, 220, 260, 250, 22); endClip();
    drawCritter(p.id === Net.uid ? myCfg : p.cfg, x, 380, 1.1, { mouth: 0 }, '', millis() / 1000); pop();
    txt(p.name + (p.id === Net.uid ? ' (you)' : ''), x, 245, 28, p.id === Net.uid ? '#ffd34a' : '#ffffff');
  }
  if (Net.isHost()) button(W / 2 - 120, 500, 240, 62, ps.length < 2 ? 'START ALONE' : 'START', () => Net.startRound(), '#7fe0a0', INK, 34);
  else txt('the host starts the game', W / 2, 530, 28, '#c9c3e6');
  button(40, 570, 140, 50, 'LEAVE', leaveRoom, '#c9b8ff', INK, 26);
}

function drawCalib() {
  panel();
  const msg = Face.state === 'asking' ? 'please allow the camera' : Face.state === 'loading' ? 'warming up the kitchen...'
    : !Face.present ? 'show me your face' : 'look here, mouth closed';
  txt(msg, W / 2, 140, 46, '#ffd34a');
  drawCamSticker(W / 2 - 120, 240, 240, 180);
  const k = Math.min(1, Face.base.n / 20);
  fill(120, 70, 40, 30); rect(W / 2 - 150, 460, 300, 14, 7); fill('#7fe0a0'); rect(W / 2 - 150, 460, 300 * k, 14, 7);
  txt('SPACE = play with the keyboard', W / 2, 520, 26, '#c9c3e6');
}

function drawHowCards() {
  panel();
  txt('FIRST: RANK YOUR FOOD', W / 2, 70, 54, '#ffd34a');
  txt('Pick from your favourite to your least favourite. You have ' + RANK_TIME + ' seconds.', W / 2, 128, 28, '#f6f1e7');
  // a little demo: three foods dropping into place one after another
  ['egg', 'beef', 'cilantro'].forEach((f, i) => {
    const show = (modeT * 1.2) % 4 > i + 0.5, x = W / 2 - 120 + i * 120;
    noStroke(); fill(120, 70, 40, 18); rect(x - 46, 230, 92, 110, 16);
    txt(String(i + 1), x, 214, 26, '#c9c3e6');
    if (show) drawTopping(f, x, 282, 2);
  });
  txt('click the food in order, or use the arrows + SPACE. BACKSPACE undoes.', W / 2, 410, 24, '#c9c3e6');
  txt('Be honest. Your ranking stays secret.', W / 2, 450, 26, '#f6f1e7');
  button(W / 2 - 110, 540, 220, 60, 'GOT IT', () => setMode('rank'));
}

function drawRank() {
  panel();
  const left = Math.max(0, RANK_TIME - modeT);
  txt('from your favourite to your least favourite', W / 2, 40, 34, '#ffd34a');
  fill(120, 70, 40, 30); noStroke(); rect(W / 2 - 200, 70, 400, 10, 5);
  fill(left < 6 ? '#e2452f' : '#ffd34a'); rect(W / 2 - 200, 70, 400 * left / RANK_TIME, 10, 5);
  // food still to place
  const rest = rankLeft();
  rest.forEach((f, i) => {
    const x = W / 2 - 270 + (i % 4) * 180, y = 160 + Math.floor(i / 4) * 140, on = i === rankCursor;
    noStroke(); fill(90, 52, 34, 45); rect(x - 70 + 3, y - 55 + 5, 140, 120, 18);
    fill(on ? '#fff1c9' : '#ffffff'); stroke('#6b4027'); strokeWeight(2.5); rect(x - 70, y - 55, 140, 120, 18); noStroke();
    if (on) { noFill(); stroke('#e0603a'); strokeWeight(4); rect(x - 74, y - 59, 148, 128, 20); noStroke(); }
    drawTopping(f, x, y - 12, 2.1);
    txt(WORD[f], x, y + 42, 24, INK);
    buttons.push({ x: x - 70, y: y - 55, w: 140, h: 120, fn: () => pickRank(f) });
  });
  // the ranking rail
  for (let i = 0; i < FOODS.length; i++) {
    const x = W / 2 - 300 + i * 100, y = 470, f = rankPick[i];
    const col = '#c9c3e6';
    noStroke(); fill(120, 70, 40, f ? 30 : 14); rect(x - 38, y - 34, 76, 92, 14);
    txt(String(i + 1), x, y - 50, 24, col);
    if (f) { drawTopping(f, x, y + 2, 1.5); txt(WORD[f].slice(0, 7), x, y + 42, 16, '#f6f1e7'); }
  }
  txt('favourite', W / 2 - 300, 590, 22, '#c9c3e6'); txt('least favourite', W / 2 + 300, 590, 22, '#c9c3e6');
  if (rankPick.length) button(W / 2 - 70, 568, 140, 46, 'UNDO', () => rankPick.pop(), '#c9b8ff', INK, 26);
}

function drawHowEat() {
  panel();
  txt('NOW: A BOWL EACH. FIGHT DIRTY.', W / 2, 54, 48, '#ffd34a');
  txt('Whoever eats the most noodles in ' + ROUND_TIME + ' seconds wins.', W / 2, 100, 28, '#f6f1e7');
  const rows = [
    { draw: (x, y) => { const o = (Math.sin(modeT * 8) + 1) / 2; fill('#f2b39b'); ellipse(x, y, 56, 56); fill('#b8322a'); ellipse(x, y + 8, 18, 4 + o * 18); },
      title: 'CHEW', body: 'open and close your mouth to slurp a bite', keys: 'J' },
    { draw: (x, y) => { push(); translate(x + Math.sin(modeT * 14) * 8, y); fill('#f2b39b'); ellipse(0, 0, 56, 56); pop(); drawTopping('cilantro', x + 40, y - 20, 1.2, modeT * 6); },
      title: 'SHAKE YOUR HEAD', body: 'fling a topping off your noodles, straight into their bowl', keys: 'K' },
    { draw: (x, y) => { drawTopping('cilantro', x - 22, y, 1.3); drawTopping('shrimp', x + 4, y, 1.2); drawTopping('egg', x + 30, y, 1.1); },
      title: 'THROW FOOD', body: 'press 1-7 to throw that topping into their bowl', keys: '1 - 7' },
  ];
  rows.forEach((r, i) => {
    const y = 190 + i * 96;
    noStroke(); fill(120, 70, 40, 18); rect(50, y - 38, 860, 76, 18);
    r.draw(110, y);
    txt(r.title, 170, y - 13, 30, '#ffd34a', LEFT);
    txt(r.body, 170, y + 16, 23, '#f6f1e7', LEFT);
    if (!Face.ready() || i >= 2) keyCap(r.keys, 840, y + 2, r.keys.length > 2 ? 110 : 54);
  });
  txt('now you know: your top ' + TOP_N + ' give a 1-second shield, your bottom ' + BOTTOM_N + ' slow you for ' + SLOW_TIME + ' s', W / 2, 500, 26, '#ffd34a');
  if (modeT > 0.5) button(W / 2 - 120, 556, 240, 60, gameMode === 'duel' ? 'READY' : 'LET\'S EAT', readyToEat);
}

function drawHud() {
  const left = Math.max(0, ROUND_TIME - roundClock()), hurry = left < 10;
  // the clock: a little plate with a ring that runs down
  noStroke(); fill(90, 52, 34, 60); ellipse(W / 2 + 2, 52, 84, 84);
  fill('#fffaf0'); stroke('#6b4027'); strokeWeight(2.5); ellipse(W / 2, 48, 84, 84);
  noFill(); stroke(hurry ? '#e2452f' : '#ffd34a'); strokeWeight(7); strokeCap(ROUND);
  arc(W / 2, 48, 66, 66, -HALF_PI, -HALF_PI + TWO_PI * left / ROUND_TIME);
  txt(String(Math.ceil(left)), W / 2, 46, 36, hurry ? '#c23a2a' : INK, CENTER, false);
  for (const p of players) {
    const x = seatX(p);
    tag(p.name, x, 56, p === me ? '#ffd34a' : '#f6f1e7', INK, 24);
    txt(Math.floor(p.eaten) + ' cm', x, 86, 22, '#f6f1e7');
    if (p.shieldT > 0) tag('SHIELD', x, 114, '#ffd34a', INK, 18);
    else if (p.slowT > 0) tag('SLOW', x, 114, '#8fd46b', INK, 18);
  }
  if (netMsg) txt(netMsg, W / 2, 80, 24, '#ff8f8f');
  drawPickRow();
  if (Face.ready()) { drawCamSticker(W - 140, 18, 120, 90); if (!Face.present) txt('where is your face?', W - 80, 126, 20, '#ffd34a'); }
  else txt('J chew · K shake', W / 2, 108, 22, '#c9c3e6');
}

// the toppings you can throw sit on a little wooden tray between the two animals, where your eyes already are
let trayG = null;
function drawPickRow() {
  const { x, y, gap } = PICK, n = FOODS.length, x0 = x - gap * (n - 1) / 2, ready = throwCd <= 0;
  const tw = gap * n + 18, th = 64;
  if (!trayG) {
    trayG = createGraphics(Math.ceil(tw) + 8, th + 12);
    crayon(trayG, '#a8693f', g => g.rect(4, 4, tw, th, 16), { x: 0, y: 0, w: tw + 8, h: th + 8 }, 0.8);
    trayG.noFill(); trayG.stroke('#7d4a2a'); trayG.strokeWeight(3); trayG.rect(8, 8, tw - 8, th - 8, 13);
  }
  noStroke(); fill(90, 52, 34, 60); rect(x - tw / 2 + 2, y - th / 2 + 6, tw, th, 16);
  image(trayG, x - tw / 2 - 4, y - th / 2 - 4);
  txt('press 1 - 7 to throw', x, y - 50, 20, ready ? '#ffd34a' : '#8f88a8');
  thrownT = Math.max(0, thrownT - deltaTime / 1000);
  FOODS.forEach((f, i) => {
    const cx = x0 + i * gap, pressed = i === thrownI && thrownT > 0, sz = 34;
    const dy = pressed ? 3 : 0;
    noStroke(); fill('#efe6d2'); rect(cx - sz / 2, y - sz / 2 + 3, sz, sz, 10);
    fill(pressed ? '#ffe9a8' : '#f9f5ec'); rect(cx - sz / 2, y - sz / 2 + dy, sz, sz - 2, 10);
    drawTopping(f, cx, y + dy, 0.85);
    fill(INK); ellipse(cx - sz / 2 + 4, y - sz / 2 + 3, 16, 16);
    txt(String(i + 1), cx - sz / 2 + 4, y - sz / 2 + 2, 13, '#f6f1e7', CENTER, false);
    buttons.push({ x: cx - sz / 2, y: y - sz / 2, w: sz, h: sz, fn: () => throwSlot(i) });
  });
  if (!ready) {   // cooldown: the tray dims and a bar fills back up
    noStroke(); fill(90, 52, 34, 110); rect(x - tw / 2, y - th / 2, tw, th, 16);
    fill('#ffd34a'); rect(x - tw / 2 + 14, y + th / 2 - 10, (tw - 28) * (1 - throwCd / THROW_CD), 4, 2);
  }
}

// results: one picture-book card per animal, winner first
function drawDone() {
  panel();
  const rank = players.slice().sort((a, b) => b.eaten - a.eaten), t = millis() / 1000;
  txt(rank[0] === me ? 'YOU ATE THE MOST!' : rank[0].name + ' ATE THE MOST!', W / 2, 62, 52, '#ffd34a');
  rank.forEach((p, i) => {
    const cw = 360, chh = 420, cx = i === 0 ? 90 : 510, cy = 112, mid = cx + cw / 2;
    push(); translate(mid, cy + chh / 2); rotate(i === 0 ? -0.025 : 0.02); translate(-mid, -(cy + chh / 2));
    noStroke(); fill(90, 52, 34, 45); rect(cx + 4, cy + 8, cw, chh, 24);
    fill('#fffaf0'); stroke('#6b4027'); strokeWeight(2.5); rect(cx, cy, cw, chh, 24); noStroke();
    // the animal in a little window of the noodle shop
    push(); beginClip(); rect(cx + 20, cy + 20, cw - 40, 176, 16); endClip();
    image(ART.bg, cx + 20, cy + 20, cw - 40, 176, 300, 260, 960, 517);
    drawCritter(p.cfg, mid, cy + 104, 1.0, { mouth: 0 }, i === 0 ? 'happy' : 'gag', t);
    pop();
    noFill(); stroke('#6b4027'); strokeWeight(2); rect(cx + 20, cy + 20, cw - 40, 176, 16); noStroke();
    // place badge
    fill(i === 0 ? '#ffd34a' : '#e6dccb'); stroke('#6b4027'); strokeWeight(2.5); ellipse(cx + 26, cy + 24, 54, 54); noStroke();
    txt(i === 0 ? '1st' : '2nd', cx + 26, cy + 22, 26, INK, CENTER, false);
    txt(p.name + (p === me && p.name !== 'YOU' ? ' (you)' : ''), mid, cy + 222, 32, '#ffffff');
    txt(Math.floor(p.eaten) + ' cm of noodles', mid, cy + 260, 30, i === 0 ? '#ffd34a' : '#ffffff');
    const order = FOODS.slice().filter(f => p.rank[f]).sort((a, b) => p.rank[a] - p.rank[b]);
    const row = (label, foods, y, col) => {
      txt(label, cx + 34, y, 24, col, LEFT);
      foods.forEach((f, j) => { const fx = cx + 140 + j * 62; fill('#f4ead6'); stroke('#d9c6a5'); strokeWeight(2); ellipse(fx, y, 50, 50); noStroke(); drawTopping(f, fx, y, 1.15); });
    };
    if (order.length) { row('loves', order.slice(0, TOP_N), cy + 315, '#e0603a'); row('hates', order.slice(-BOTTOM_N), cy + 375, '#7a8f4a'); }
    else txt('their ranking is on its way...', mid, cy + 340, 22, '#c9c3e6');
    pop();
  });
  if (modeT > 1) {
    if (gameMode === 'duel') {
      if (Net.isHost()) button(W / 2 - 180, 560, 170, 54, 'AGAIN', again); else txt('the host can start another round', W / 2 - 100, 587, 22, '#c9c3e6');
      button(W / 2 + 10, 560, 170, 54, 'LEAVE', leaveRoom, '#c9b8ff');
    } else {
      button(W / 2 - 180, 560, 170, 54, 'AGAIN', again);
      button(W / 2 + 10, 560, 170, 54, 'DRESS UP', () => setMode('custom'), '#c9b8ff');
    }
  }
}

function toast(p, s, col) { toasts.push({ p, s, col, t: 1.2 }); }
function drawToasts(dt) {
  const stack = new Map();
  for (const k of toasts) {
    k.t -= dt;
    const m = mouthPos(k.p), n = stack.get(k.p) || 0;
    stack.set(k.p, n + 1);
    txt(k.s, m.x, m.y + 46 + n * 24 - (1.2 - k.t) * 16, 24, k.col);
  }
  toasts = toasts.filter(k => k.t > 0);
}

// ---------- tiny sounds ----------
let actx = null;
function unlockAudio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (actx && actx.state === 'suspended') actx.resume();
}
function blip(freq, dur, type = 'square', delay = 0, slideTo = 0) {
  if (!actx) return;
  const t0 = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.06, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function fanfare() { [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.16, 'square', i * 0.13)); }
