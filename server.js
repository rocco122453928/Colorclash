const express = require('express'), http = require('http'), fs = require('fs'), crypto = require('crypto');
const app = express(), srv = http.createServer(app), io = require('socket.io')(srv);
app.use(express.static(__dirname + '/public'));

const DB = __dirname + '/data.json';
let users = {};
try { users = JSON.parse(fs.readFileSync(DB)); } catch {}
let saveT;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => fs.writeFile(DB, JSON.stringify(users), () => {}), 300); };
const SHOP = { lava: ['back', 150], ocean: ['back', 150], gold: ['back', 400], neon: ['design', 200], glass: ['design', 300] };
const profile = u => ({ ...u, level: 1 + Math.floor(u.xp / 300) });

const rooms = new Map();
const find = id => [...rooms.values()].find(r => r.players.some(p => p.id === id));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const seat = (id, name, sid, back) => ({ id, name, sid, back, bot: !id, off: false, hand: [], stock: [], disc: [[], [], [], []] });
const addBot = r => r.players.push(seat(null, 'Bot ' + ['Rubin', 'Zafír', 'Smaragd', 'Borostyán'][r.players.length], null, 'aurora'));

function newRoom(pub) {
  let code; do code = crypto.randomBytes(3).toString('hex').toUpperCase(); while (rooms.has(code));
  const r = { code, pub, players: [], started: false };
  rooms.set(code, r); return r;
}
function lobby(r) {
  const data = { code: r.code, pub: r.pub, names: r.players.map(p => p.name + (p.off ? ' (nincs kapcsolat)' : '')) };
  r.players.forEach((p, i) => p.id && io.to(p.sid).emit('room', { ...data, host: i === 0 }));
}
function push(r) {
  r.players.forEach((me, i) => me.id && io.to(me.sid).emit('state', {
    me: i, turn: r.turn, left: Math.max(0, r.deadline - Date.now()), winner: r.winner, last: r.last,
    draw: r.draw.length, builds: r.builds.map(b => ({ n: b.length, top: b[b.length - 1] })),
    players: r.players.map(p => ({ name: p.name, bot: p.bot, off: p.off, back: p.back, hand: p.hand.length,
      stock: p.stock.length, top: p.stock[p.stock.length - 1], disc: p.disc.map(d => ({ n: d.length, top: d[d.length - 1] })) })),
    hand: me.hand, reward: me.reward
  }));
}
function fill(r, p) {
  while (p.hand.length < 5) {
    if (!r.draw.length) { r.draw = shuffle(r.used); r.used = []; if (!r.draw.length) break; }
    p.hand.push(r.draw.pop());
  }
}
function start(r) {
  clearTimeout(r.q);
  const deck = [];
  for (let n = 1; n <= 12; n++) for (let k = 0; k < 12; k++) deck.push(n);
  for (let k = 0; k < 18; k++) deck.push(0); // 0 = Joker
  Object.assign(r, { started: true, draw: shuffle(deck), used: [], builds: [[], [], [], []], winner: null, last: null, turn: 0 });
  const size = r.players.length === 2 ? 20 : 15;
  r.players.forEach(p => { p.stock = r.draw.splice(-size); p.hand = []; p.disc = [[], [], [], []]; p.reward = null; });
  fill(r, r.players[0]);
  r.deadline = Date.now() + 60000;
  push(r); schedule(r);
}
function endTurn(r) {
  r.turn = (r.turn + 1) % r.players.length;
  fill(r, r.players[r.turn]);
  r.deadline = Date.now() + 60000;
}
function move(r, s, { src, i, to }) {
  const p = r.players[s];
  if (r.winner !== null || s !== r.turn || ![0, 1, 2, 3].includes(to)) return false;
  const from = src === 'hand' ? p.hand : src === 'stock' ? p.stock : src === 'disc' && [0, 1, 2, 3].includes(i) ? p.disc[i] : null;
  if (!from) return false;
  const at = src === 'hand' ? i : from.length - 1;
  if (!Number.isInteger(at) || at < 0 || at >= from.length) return false;
  const card = from[at], build = r.builds[to];
  if (card !== 0 && card !== build.length + 1) return false;
  from.splice(at, 1); build.push(card);
  r.last = { from: src === 'stock' ? 's' + s : src === 'disc' ? `d${s}-${i}` : 'h' + s, to: 'b' + to };
  if (build.length === 12) { r.used.push(...build); r.builds[to] = []; }
  if (!p.stock.length) finish(r, s);
  else if (!p.hand.length) { fill(r, p); if (!p.hand.length) endTurn(r); }
  return true;
}
function discard(r, s, { i, to }) {
  const p = r.players[s];
  if (r.winner !== null || s !== r.turn || ![0, 1, 2, 3].includes(to) || !Number.isInteger(i) || p.hand[i] === undefined) return false;
  p.disc[to].push(...p.hand.splice(i, 1));
  r.last = { from: 'h' + s, to: `d${s}-${to}` };
  endTurn(r); return true;
}
function reward(r, p, won) {
  const u = users[p.id]; if (!u) return;
  const half = r.players.filter(x => !x.bot).length < 2 ? 2 : 1;
  const coins = (won ? 50 : 10) / half, xp = (won ? 100 : 30) / half;
  u.coins += coins; u.xp += xp; u[won ? 'wins' : 'losses']++;
  p.reward = { coins, xp }; save();
  io.to(p.sid).emit('profile', profile(u));
}
function finish(r, s) {
  r.winner = s;
  r.players.forEach((p, i) => p.id && reward(r, p, i === s));
}
function botStep(r) {
  const s = r.turn, p = r.players[s];
  const sources = [{ src: 'stock' }, ...[0, 1, 2, 3].map(i => ({ src: 'disc', i })),
    ...p.hand.map((c, i) => ({ src: 'hand', i, c })).sort((a, b) => (a.c === 0) - (b.c === 0))];
  for (const m of sources) for (let to = 0; to < 4; to++) if (move(r, s, { ...m, to })) return;
  if (!p.hand.length) return endTurn(r);
  const i = p.hand.indexOf(Math.max(...p.hand)), c = p.hand[i];
  let to = p.disc.findIndex(d => d.length && (d[d.length - 1] === c || d[d.length - 1] === c + 1));
  if (to < 0) to = p.disc.findIndex(d => !d.length);
  if (to < 0) to = crypto.randomInt(4);
  discard(r, s, { i, to });
}
// Botok, lekapcsolódott és időből kifutott játékosok helyett a szerver lép.
function schedule(r) {
  clearTimeout(r.t);
  if (!r.started || r.winner !== null) return;
  const p = r.players[r.turn], auto = p.bot || p.off;
  r.t = setTimeout(() => { botStep(r); push(r); schedule(r); }, auto ? 900 : Math.max(900, r.deadline - Date.now()));
}
function leave(id) {
  const r = find(id); if (!r) return;
  const i = r.players.findIndex(p => p.id === id), p = r.players[i];
  if (!r.started) r.players.splice(i, 1);
  else {
    if (r.winner === null) reward(r, p, false);
    Object.assign(p, { id: null, sid: null, bot: true });
  }
  if (!r.players.some(x => x.id)) { clearTimeout(r.t); clearTimeout(r.q); rooms.delete(r.code); }
  else if (r.started) { push(r); schedule(r); }
  else lobby(r);
}
function quickTimer(r) {
  clearTimeout(r.q);
  r.q = setTimeout(() => { if (r.players.length < 2) addBot(r); start(r); }, r.players.length < 2 ? 15000 : 5000);
}

io.on('connection', sock => {
  let id;
  const on = (ev, fn) => sock.on(ev, (data, cb) => {
    if (typeof cb !== 'function') return;
    if (ev !== 'hello' && !users[id]) return cb({ err: 'Nincs kapcsolat, töltsd újra az oldalt.' });
    cb(fn(data || {}) || {});
  });
  const join = r => {
    const u = users[id];
    r.players.push(seat(id, u.name, sock.id, u.back));
    lobby(r);
    if (r.pub) quickTimer(r);
  };
  on('hello', ({ token }) => {
    id = Object.hasOwn(users, token) ? token : crypto.randomUUID();
    users[id] ||= { name: 'Játékos' + crypto.randomInt(1000, 9999), coins: 100, xp: 0, wins: 0, losses: 0, owned: ['aurora', 'classic'], back: 'aurora', design: 'classic', daily: '' };
    save();
    const r = find(id);
    if (r) {
      Object.assign(r.players.find(p => p.id === id), { sid: sock.id, off: false });
      setImmediate(() => { if (r.started) { push(r); schedule(r); } else lobby(r); });
    }
    return { token: id, profile: profile(users[id]), inRoom: !!r };
  });
  on('name', ({ name }) => {
    const n = String(name).replace(/[<>&"']/g, '').trim().slice(0, 16);
    if (!n) return { err: 'Adj meg egy nevet.' };
    users[id].name = n; save(); return { profile: profile(users[id]) };
  });
  on('create', () => { leave(id); join(newRoom(false)); });
  on('join', ({ code }) => {
    const r = rooms.get(String(code).trim().toUpperCase());
    if (!r) return { err: 'Nincs ilyen szoba.' };
    if (r.players.some(p => p.id === id)) return;
    if (r.started || r.players.length >= 4) return { err: 'A szoba megtelt vagy már elindult.' };
    leave(id); join(r);
  });
  on('quick', () => {
    leave(id);
    join([...rooms.values()].find(r => r.pub && !r.started && r.players.length < 4) || newRoom(true));
  });
  on('bots', ({ n }) => {
    leave(id);
    const r = newRoom(false); join(r);
    for (let k = 0; k < ([1, 2, 3].includes(n) ? n : 1); k++) addBot(r);
    start(r);
  });
  on('start', () => {
    const r = find(id);
    if (!r || r.players[0].id !== id || (r.started && r.winner === null)) return { err: 'Csak a házigazda indíthat.' };
    if (r.players.length < 2) return { err: 'Legalább 2 játékos kell.' };
    start(r);
  });
  on('addbot', () => {
    const r = find(id);
    if (!r || r.started || r.players[0].id !== id || r.players.length >= 4) return { err: 'Most nem adható hozzá bot.' };
    addBot(r); lobby(r);
  });
  on('leave', () => leave(id));
  const act = fn => d => {
    const r = find(id);
    if (!r || !r.started || !fn(r, r.players.findIndex(p => p.id === id), d)) return { err: 'Ez a lépés nem szabályos.' };
    push(r); schedule(r);
  };
  on('move', act(move));
  on('discard', act(discard));
  on('buy', ({ item }) => {
    const u = users[id];
    if (!Object.hasOwn(SHOP, item) || u.owned.includes(item)) return { err: 'Nem megvásárolható.' };
    if (u.coins < SHOP[item][1]) return { err: 'Nincs elég érméd.' };
    u.coins -= SHOP[item][1]; u.owned.push(item); save(); return { profile: profile(u) };
  });
  on('equip', ({ item }) => {
    const u = users[id];
    if (!u.owned.includes(item)) return { err: 'Ez még nincs meg.' };
    u[item === 'aurora' ? 'back' : item === 'classic' ? 'design' : SHOP[item][0]] = item; save();
    return { profile: profile(u) };
  });
  on('daily', () => {
    const u = users[id], today = new Date().toISOString().slice(0, 10);
    if (u.daily === today) return { err: 'A mai jutalmat már átvetted.' };
    u.daily = today; u.coins += 100; save(); return { profile: profile(u) };
  });
  on('top', () => ({ list: Object.values(users).sort((a, b) => b.wins - a.wins || b.xp - a.xp).slice(0, 10).map(profile) }));
  sock.on('disconnect', () => {
    const r = find(id), p = r?.players.find(x => x.id === id);
    if (!p || p.sid !== sock.id) return;
    p.off = true;
    if (r.started) { push(r); schedule(r); }
    else { lobby(r); const me = id; setTimeout(() => { if (p.off && find(me) === r && !r.started) leave(me); }, 30000); }
  });
});
const PORT = process.env.PORT || 3000;
module.exports = srv;
if (require.main === module) srv.listen(PORT, () => console.log(`COLOR CLASH fut: http://localhost:${PORT}`));
