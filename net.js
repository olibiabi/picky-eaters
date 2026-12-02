// 1 v 1 rooms through Firebase Realtime Database.
//
// /oneBowl/rooms/{CODE} = {
//   host, round (counts rematches), phase: 'lobby' | 'rank' | 'eat',
//   eatAt (server ms when the 30 s round starts),
//   players: { uid: { name, cfg, joinedAt, ready, eaten, mouth, eyes, mood, inv, slow, tops, broth, rank } },
//   throws: { pushId: { from, to, item, at } }
// }
// Each player owns their own bowl: they apply what's thrown at them and report how their bowl looks.

const MAX_PLAYERS_1V1 = 2;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

const Net = {
  ok: false, error: '', uid: null, api: null, db: null, offset: 0,
  code: null, room: null, roomRef: null, meRef: null, _unsubs: [], _joinedAt: 0, _lastSend: 0,
  onRoom: null,      // (room) => {}
  onThrow: null,     // (item, fromUid) => {}

  async init() {
    const cfg = window.oneBowlFirebaseConfig || {};
    if (!cfg.apiKey) { this.error = 'NO CONFIG'; return; }
    try {
      const V = 'https://www.gstatic.com/firebasejs/10.14.1/';
      const [appM, dbM, authM] = await Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-database.js'), import(V + 'firebase-auth.js')]);
      const app = appM.initializeApp(cfg, 'oneBowl');
      const auth = authM.getAuth(app);
      await authM.setPersistence(auth, authM.browserSessionPersistence);   // one player per tab
      this.uid = (await authM.signInAnonymously(auth)).user.uid;
      this.api = dbM;
      this.db = dbM.getDatabase(app);
      dbM.onValue(dbM.ref(this.db, '.info/serverTimeOffset'), s => { this.offset = s.val() || 0; });
      this.ok = true;
    } catch (e) { console.warn('One Bowl online is off:', e); this.error = 'OFFLINE'; }
  },

  now() { return Date.now() + this.offset; },
  path(code) { return 'oneBowl/rooms/' + code; },
  entry(name, cfg) { return { name, cfg, joinedAt: this.now(), ready: false, eaten: 0, mouth: 0, eyes: 0, mood: '', inv: 0, slow: 0 }; },

  async create(name, cfg) {
    const { ref, get, set } = this.api;
    for (let i = 0; i < 6; i++) {
      let code = '';
      for (let k = 0; k < 4; k++) code += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
      const r = ref(this.db, this.path(code));
      if ((await get(r)).exists()) continue;
      await set(r, { host: this.uid, round: 0, phase: 'lobby', eatAt: 0, players: { [this.uid]: this.entry(name, cfg) } });
      this._enter(code);
      return { ok: true, code };
    }
    return { ok: false, error: 'try again' };
  },

  async join(code, name, cfg) {
    const { ref, get, set } = this.api;
    code = code.toUpperCase();
    const snap = await get(ref(this.db, this.path(code)));
    if (!snap.exists()) return { ok: false, error: 'no such room' };
    const ps = snap.val().players || {};
    if (!ps[this.uid] && Object.keys(ps).length >= MAX_PLAYERS_1V1) return { ok: false, error: 'the room is full' };
    await set(ref(this.db, this.path(code) + '/players/' + this.uid), this.entry(name, cfg));
    this._enter(code);
    return { ok: true, code };
  },

  _enter(code) {
    const { ref, onValue, onChildAdded, onDisconnect, remove } = this.api;
    this.code = code;
    this.roomRef = ref(this.db, this.path(code));
    this.meRef = ref(this.db, this.path(code) + '/players/' + this.uid);
    this._joinedAt = this.now();
    onDisconnect(this.meRef).remove();
    this._unsubs.push(onValue(this.roomRef, s => {
      this.room = s.val();
      if (!this.room) return;
      this._fixHost();
      if (this.onRoom) this.onRoom(this.room);
    }));
    // things thrown at me: apply once, then clear them
    this._unsubs.push(onChildAdded(ref(this.db, this.path(code) + '/throws'), s => {
      const t = s.val();
      if (!t || t.to !== this.uid) return;
      remove(s.ref);
      if (t.at >= this._joinedAt - 2000 && this.onThrow) this.onThrow(t.item, t.from);
    }));
  },

  _fixHost() {
    const ps = this.players();
    if (!ps.length || ps.some(p => p.id === this.room.host)) return;
    if (ps[0].id === this.uid) this.api.update(this.roomRef, { host: this.uid });
  },

  leave() {
    if (!this.code) return;
    this._unsubs.forEach(u => u()); this._unsubs = [];
    const alone = this.players().every(p => p.id === this.uid);
    this.api.remove(alone ? this.roomRef : this.meRef);
    this.code = this.room = this.roomRef = this.meRef = null;
  },

  players() {
    const ps = (this.room && this.room.players) || {};
    return Object.entries(ps).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.joinedAt - b.joinedAt).slice(0, MAX_PLAYERS_1V1);
  },
  opponent() { return this.players().find(p => p.id !== this.uid) || null; },
  isHost() { return !!this.room && this.room.host === this.uid; },
  updateMe(f) { if (this.meRef) this.api.update(this.meRef, f); },

  // host: begin a new round — everyone ranks their food, then the bowl starts when both are ready
  startRound() {
    if (!this.isHost()) return;
    const f = { phase: 'rank', eatAt: 0, round: (this.room.round || 0) + 1, throws: null };
    for (const p of this.players()) Object.assign(f, { [`players/${p.id}/ready`]: false, [`players/${p.id}/eaten`]: 0, [`players/${p.id}/rank`]: null });
    this.api.update(this.roomRef, f);
  },
  // host: once both players have ranked and read the rules, set the start time
  maybeStartEating() {
    if (!this.isHost() || !this.room || this.room.phase !== 'rank' || this.room.eatAt) return;
    const ps = this.players();
    if (ps.length && ps.every(p => p.ready)) this.api.update(this.roomRef, { phase: 'eat', eatAt: this.now() + 3500 });
  },

  throwAt(to, item) {
    if (!this.roomRef || !to) return;
    const { ref, push } = this.api;
    push(ref(this.db, this.path(this.code) + '/throws'), { from: this.uid, to, item, at: this.now() });
  },

  // ~8 times a second while eating: how my animal and my bowl look right now
  sendState(s, force) {
    const t = performance.now();
    if (!force && t - this._lastSend < 120) return;
    this._lastSend = t;
    this.updateMe(s);
  },
};
