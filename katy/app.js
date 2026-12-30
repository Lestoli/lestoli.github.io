'use strict';
{
const DATA = 'https://raw.githubusercontent.com/Lestoli/lestoli.github.io/katy-data/';
const SNAP = window.KATY_SNAPSHOT;           // only set in the preview copy
const $ = (q, r = document) => r.querySelector(q);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number(n || 0).toLocaleString('en-US');
const main = $('#main'), sheet = $('#sheet'), sheetIn = $('#sheetIn');
const TZ = 'America/Chicago';
const clock = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ });
const day = t => new Date(t).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: TZ });
const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' hr ago' : Math.round(m / 1440) + (m < 2160 ? ' day ago' : ' days ago'); };
const plural = (n, w) => num(n) + ' ' + w + (n === 1 ? '' : 's');

/* saved on this device */
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('katy.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('katy.' + k, JSON.stringify(v)); return true; } catch { toast("Couldn't save. This browser is blocking storage."); return false; } },
};
const ui = store.get('ui', {});
ui.group ||= []; ui.pf ||= 'all'; ui.cf ||= 'all'; ui.bf ||= 'need'; ui.lg ||= 0; ui.ll ||= 0;
const saveUi = () => store.set('ui', ui);
let marks = store.get('marks', {}), briefs = store.get('briefs', {}), shared = {};

const RETIRED = { 1002: 'Trivia (old version)' };
const RANKED0 = d => Object.values(d.players);
let OLD = [], D, EV = [], ST = {}, GAMES = [], G = new Map(), LEVELS = 0, RANKED = [], loadErr = '', shown = 60, logQ = '', logTop = '0', badgeQ = '';
let edit = null, frame = 0, color = 'b', timer = 0;

/* ---------- data ---------- */
async function pull(f) { const r = await fetch(DATA + f + '?t=' + Math.floor(Date.now() / 60000)); if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); }
function take(d, e, s) {
  D = d; EV = e; ST = s;
  GAMES = D.games.filter(g => g.t === 0).sort((a, b) => a.r - b.r || a.i - b.i);
  G = new Map(D.games.map(g => [g.id, g]));
  // Games Activate has replaced: old scores are still on profiles, but the game is off its list.
  const ids = new Set(RANKED0(D).flatMap(p => Object.keys(p.s)));
  OLD = [...ids].map(Number).filter(id => !G.has(id)).sort((a, b) => a - b).map(id => ({ id, n: RETIRED[id] || 'Retired game', r: Math.floor(id / 100), t: 9, c: 10 }));
  for (const g of OLD) G.set(g.id, g);
  LEVELS = GAMES.reduce((n, g) => n + g.c, 0);
  RANKED = Object.values(D.players).sort((a, b) => b.total - a.total);
  $('#names').innerHTML = RANKED.map(p => `<option value="${esc(p.n)}">`).join('');
}
async function load(first) {
  try {
    if (SNAP) { if (first) take(SNAP.data, SNAP.events, SNAP.status); }
    else {
      const s = await pull('status.json');
      if (!first && s.checked === ST.checked) { const c = $('#checked'); if (c) c.textContent = ago(ST.checked); return; }
      const [d, e] = await Promise.all([pull('data.json'), pull('events.json')]);
      take(d, e, s);
    }
    if (first) shared = SNAP ? {} : await fetch('briefings.json').then(r => r.json()).catch(() => ({}));
    loadErr = '';
    const a = document.activeElement;
    if (first || !(edit || sheet.open || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)))) draw(first);
  } catch (e) { if (!D) { main.innerHTML = `<p class="empty">The scores couldn't be loaded. Check your connection, then reload the page.</p>`; } }
}

const P = n => n ? D.players[String(n).trim().toLowerCase()] : null;
const at = (p, g, l) => p.s[g]?.[l] || 0;
const rec = (g, l) => D.records[g]?.[l] || 0;
const isGold = (p, g, l) => { const v = at(p, g, l); return v > 0 && v >= rec(g, l); };
const roomName = id => D.rooms.find(r => r.id === id)?.n || 'Other';
const gName = id => G.get(id)?.n || 'Retired game';
function tally(p) { let c = 0, g = 0; for (const x of GAMES) for (let l = 0; l < x.c; l++) { if (at(p, x.id, l)) c++; if (isGold(p, x.id, l)) g++; } return { c, g }; }

/* one room block of tiles; cell(game, level) -> [class, spoken label, style] */
function board(cell, count, old = []) {
  return `<div class="rooms">` + D.rooms.map(r => {
    const gs = GAMES.filter(g => g.r === r.id); if (!gs.length) return '';
    return `<section class="room"><header><h2>${esc(r.n)}</h2><span>${count(gs)}</span></header>` + [...gs, ...old.filter(g => g.r === r.id)].map(g =>
      `<div class="game"><span>${esc(g.n)}</span>` + Array.from({ length: g.c }, (_, l) => {
        const [c, t, s] = cell(g, l);
        return `<button class="t ${c}" data-lv="${g.id}:${l}" aria-label="${esc(g.n)} level ${l + 1}, ${esc(t)}"${s ? ` style="${s}"` : ''}>${l + 1}</button>`;
      }).join('') + `</div>`).join('') + `</section>`;
  }).join('') + `</div>`;
}
const seg = (name, cur, opts) => `<div class="seg" role="group">` + opts.map(([v, t]) => `<button data-seg="${name}" data-v="${v}" aria-pressed="${cur === v}">${t}</button>`).join('') + `</div>`;
const finder = (id, ph, label) => `<form class="find" data-find="${id}"><input id="f-${id}" list="names" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="${ph}" aria-label="${ph}"><button class="btn">${label}</button></form>`;

/* ---------- log ---------- */
function vLog() {
  const q = logQ.trim().toLowerCase();
  const list = EV.filter(e => (logTop === '0' || (logTop === '1' ? e.top : !e.p)) && (!q || e.u.toLowerCase().includes(q) || gName(e.g).toLowerCase().includes(q)));
  const seen = new Map(); for (const e of EV) { const s = seen.get(e.u); if (s) s.n++; else seen.set(e.u, { t: e.t, n: 1 }); }
  let last = '', out = '';
  for (const e of list.slice(0, shown)) {
    const d = day(e.t);
    if (d !== last) { out += (last ? '</ol>' : '') + `<h2 class="day">${d}</h2><ol class="log">`; last = d; }
    out += `<li class="${e.top ? 'first' : ''}"><time datetime="${new Date(e.t).toISOString()}">${clock(e.t)}</time><div><button class="who" data-player="${esc(e.u)}">${esc(e.u)}</button> ` + (e.p
        ? `has achieved a new high score in <span class="lv">${esc(gName(e.g))} ${e.l + 1}</span> of <span class="v">${num(e.v)}</span>, previous best was ${num(e.p)}`
        : `beat <span class="lv">${esc(gName(e.g))} ${e.l + 1}</span> for the first time with a score of <span class="v">${num(e.v)}</span><p class="new1">First clear</p>`) +
      (e.top ? `<p class="top1">Katy #1${e.r ? (e.v > e.r ? `, beating ${num(e.r)}` : ', tying the record') : ''}</p>` : '') + `</div></li>`;
  }
  if (last) out += '</ol>';
  main.innerHTML = `<h1>Who's been playing</h1>
  <p class="mute">Last checked <span id="checked">${ago(ST.checked)}</span>. Watching ${plural(RANKED.length, 'player')} since ${day(D.since)}, ${clock(D.since)}.</p>
  ${seen.size ? `<div class="recent">${[...seen].slice(0, 15).map(([u, s]) => `<button data-player="${esc(u)}"><b>${esc(u)}</b><span>${ago(s.t)}, ${plural(s.n, 'score')}</span></button>`).join('')}</div>` : ''}
  <div class="row gap"><input id="logq" value="${esc(logQ)}" placeholder="Filter by player or game" aria-label="Filter by player or game">${seg('logtop', logTop, [['0', 'All'], ['2', 'First clears'], ['1', 'Katy #1s']])}</div>
  <div id="logout">${out || `<p class="empty">${EV.length ? 'No scores match that filter.' : 'No new scores yet. The first check saved everyone\'s current bests, so anything beaten from now on appears here.'}</p>`}
  ${list.length > shown ? `<button class="btn sub gap" data-act="more">Show older scores</button>` : ''}</div>`;
}

/* ---------- player ---------- */
function vPlayer() {
  const p = P(ui.player);
  if (!p) {
    main.innerHTML = `<h1>Find a player</h1><p class="mute">Type a username, or pick one from the board.</p><div class="row gap">${finder('player', 'Username', 'Show levels')}</div>
    <ol class="list">${RANKED.slice(0, 100).map((x, i) => { const t = tally(x); return `<li><button data-player="${esc(x.n)}"><span class="num">${i + 1}</span><b>${esc(x.n)}</b><small>${num(x.total)}<br>${t.c} cleared, ${t.g} gold</small></button></li>`; }).join('')}</ol>`;
    return;
  }
  const t = tally(p), f = ui.pf;
  main.innerHTML = `<div class="row">${finder('player', 'Another username', 'Show')}<button class="btn sub" data-act="allplayers">Top 100</button></div>
  <h1 class="gap">${esc(p.n)}</h1>
  <div class="stats"><div class="c"><b>${t.c} of ${LEVELS}</b>levels cleared</div><div><b>${LEVELS - t.c}</b>missing</div><div class="g"><b>${t.g}</b>Katy #1 scores</div><div><b>#${num(p.stand)}</b>at Katy, all time</div><div><b>${num(p.total)}</b>total score</div></div>
  ${seg('pf', f, [['all', 'All levels'], ['miss', 'Missing'], ['gold', 'Katy #1s']])}
  <p class="key"><span><i class="g"></i>Katy #1</span><span><i class="c"></i>Cleared</span><span><i></i>Missing</span><span>Tap a level for scores</span></p>` +
  board((g, l) => {
    const v = at(p, g.id, l), gold = isGold(p, g.id, l), hide = f === 'miss' ? v : f === 'gold' ? !gold : 0;
    return [(gold ? 'g' : v ? 'c' : '') + (hide ? ' dim' : ''), gold ? `Katy number 1 with ${v}` : v ? `cleared with ${v}` : 'missing'];
  }, gs => { let c = 0, n = 0; for (const g of gs) for (let l = 0; l < g.c; l++) { n++; if (at(p, g.id, l)) c++; } return `${c} of ${n}`; }, OLD.filter(g => p.s[g.id]?.some(Boolean))) +
  (OLD.some(g => p.s[g.id]?.some(Boolean)) ? `<p class="mute small">Old versions and retired games are shown for the record. They aren't counted in the ${LEVELS} levels, because Activate has taken them off its list.</p>` : '');
}

/* ---------- compare ---------- */
function vCompare() {
  const ps = ui.group.map(P).filter(Boolean);
  let h = `<h1>Levels to work on together</h1><p class="mute">Add two or more players to see which levels each of you still needs.</p><div class="row gap">${finder('group', 'Add a username', 'Add')}</div>
  <div class="chips">${ps.map(p => `<button data-drop="${esc(p.n)}" aria-label="Remove ${esc(p.n)}">${esc(p.n)} ×</button>`).join('')}</div>`;
  if (ps.length < 2) { main.innerHTML = h + `<p class="empty">${ps.length ? 'Add one more player to compare.' : 'No players added yet.'}</p>`; return; }
  const need = (g, l) => ps.filter(p => !at(p, g.id, l));
  const picks = []; for (const g of GAMES) for (let l = 0; l < g.c; l++) { const n = need(g, l); if (n.length) picks.push({ g, l, n }); }
  const all = picks.filter(x => x.n.length === ps.length).length;
  picks.sort((a, b) => b.n.length - a.n.length || a.l - b.l || a.g.id - b.g.id);
  const f = ui.cf;
  const shownPicks = picks.filter(x => f !== 'every' || x.n.length === ps.length);
  h += `<div class="stats"><div><b style="color:var(--hot)">${all}</b>${ps.length === 2 ? 'you both need' : 'everyone needs'}</div><div><b>${picks.length - all}</b>only some need</div><div class="c"><b>${LEVELS - picks.length}</b>cleared by all</div></div>
  ${seg('cf', f, [['all', 'All levels'], ['every', ps.length === 2 ? 'Both need' : 'Everyone needs'], ['some', 'Someone needs']])}
  <h2 class="gap">Start with these</h2><p class="mute small">Most shared first, then the lowest levels.</p>
  <ul class="picks">${shownPicks.slice(0, 12).map(x => `<li><button data-lv="${x.g.id}:${x.l}"><b>${esc(x.g.n)} ${x.l + 1}</b><span>${x.n.length === ps.length ? (ps.length === 2 ? 'You both need it' : 'Everyone needs it') : 'Needed by ' + x.n.map(p => esc(p.n)).join(', ')}</span></button></li>`).join('') || '<li class="empty">Nothing left on this list.</li>'}</ul>
  <p class="key gap"><span><i class="all"></i>${ps.length === 2 ? 'Both need' : 'Everyone needs'}</span><span><i class="some"></i>Some need, filled by share</span><span><i class="done"></i>All cleared</span></p>`;
  main.innerHTML = h + board((g, l) => {
    const n = need(g, l).length, hide = f === 'every' ? n < ps.length : f === 'some' ? !n : 0;
    return [(n === ps.length ? 'all' : n ? 'some' : 'done') + (hide ? ' dim' : ''), n ? `${n} of ${ps.length} need it` : 'all cleared', n && n < ps.length ? `--p:${Math.round(n / ps.length * 100)}%` : ''];
  }, gs => { let c = 0; for (const g of gs) for (let l = 0; l < g.c; l++) if (need(g, l).length === ps.length) c++; return plural(c, 'shared level') + ' to clear'; });
}

/* ---------- badges ---------- */
function vBadges() {
  const p = P(ui.player), k = p ? p.n.toLowerCase() : '_me', m = marks[k] || {};
  const list = D.badges || [], conf = new Set(p?.b || []);
  const has = b => conf.has(b.id) || m[b.id] === 'y';
  const got = list.filter(has).length, q = badgeQ.trim().toLowerCase(), f = ui.bf;
  const show = list.filter(b => (f === 'all' || (f === 'got' ? has(b) : f === 'work' ? m[b.id] === 'w' && !has(b) : !has(b))) && (!q || (b.n + ' ' + b.d).toLowerCase().includes(q)));
  main.innerHTML = `<h1>${p ? esc(p.n) + ' badges' : 'Badges'}</h1><p class="mute">${p ? 'Badges Activate has confirmed are filled in for you. Tick others by hand, and mark the ones you are working on.' : 'Enter your username to fill in what Activate has confirmed, or tick badges by hand.'}</p>
  <div class="row gap">${finder('player', p ? 'Another username' : 'Username', 'Show')}</div>
  <div class="stats" style="margin-bottom:0"><div class="c"><b>${got} of ${list.length}</b>earned</div><div><b>${list.length - got}</b>to get</div></div>
  <div class="bar"><i style="width:${list.length ? got / list.length * 100 : 0}%"></i></div>
  <div class="row">${seg('bf', f, [['need', 'Still need'], ['work', 'Working on'], ['got', 'Earned'], ['all', 'All']])}<input id="badgeq" value="${esc(badgeQ)}" placeholder="Search badges or games" aria-label="Search badges or games"></div>
  <ul class="badges">${show.map(b => { const c = conf.has(b.id), y = has(b), w = m[b.id] === 'w'; return `<li><button class="tick" data-tick="${b.id}" aria-pressed="${y}" ${c ? 'disabled' : ''} aria-label="${esc(b.n)} earned"><svg viewBox="0 0 24 24"><path d="M4 12l6 6L20 6" stroke-width="3"/></svg></button><div><h3>${esc(b.n)}</h3><p>${esc(b.d)}</p>${c ? '<em>Confirmed by Activate</em>' : y ? '<em>Ticked by you</em>' : ''}</div>${y ? '' : `<button class="work" data-work="${b.id}" aria-pressed="${w}">Working on it</button>`}</li>`; }).join('')}</ul>
  ${show.length ? '' : `<p class="empty">${f === 'work' ? 'Nothing marked yet. Open Still need and press Working on it.' : 'No badges here.'}</p>`}`;
}

/* ---------- briefings ---------- */
const PAL = { b: ['Blue', '#2f7bff'], r: ['Red', '#ff3b45'], g: ['Green', '#27d36b'], o: ['Orange', '#ff8a1f'], y: ['Yellow', '#ffe14a'], p: ['Purple', '#a45cff'], c: ['Cyan', '#3fe3ff'], w: ['White', '#ffffff'], '.': ['Off', '#121a3a'] };
const FACTS = ['Movement speed', 'Blink on for', 'Blink off for', 'Waves', 'Time limit', 'Lives'];
const blank = () => ({ w: 16, h: 12, ms: 500, frames: ['.'.repeat(192)], facts: FACTS.map(k => [k, '']), notes: '' });
// Anything pasted in or loaded from a file is cleaned here before it is drawn.
function tidy(x) {
  if (!x || typeof x !== 'object') return null;
  const cl = (v, a, b, d) => { v = Math.round(Number(v)); return v >= a && v <= b ? v : d; };
  const w = cl(x.w, 1, 40, 16), h = cl(x.h, 1, 40, 12);
  const frames = (Array.isArray(x.frames) ? x.frames : []).slice(0, 200).map(f => String(f).replace(/[^brgoypcw.]/g, '.').padEnd(w * h, '.').slice(0, w * h));
  return { w, h, ms: cl(x.ms, 50, 10000, 500), frames: frames.length ? frames : ['.'.repeat(w * h)], facts: (Array.isArray(x.facts) ? x.facts : []).filter(Array.isArray).slice(0, 40).map(f => [String(f[0] ?? ''), String(f[1] ?? '')]), notes: String(x.notes ?? '') };
}
const bKey = () => ui.lg + ':' + ui.ll;
const getB = k => tidy(briefs[k] || shared[k]);
function vLevels() {
  clearInterval(timer); timer = 0;
  if (!GAMES.some(g => g.id === ui.lg)) { ui.lg = (GAMES.find(g => g.n === 'Strategy') || GAMES[0]).id; ui.ll = 4; }
  const g = G.get(ui.lg); if (ui.ll >= g.c) ui.ll = 0;
  const l = ui.ll, k = bKey(), saved = getB(k), b = edit || saved;
  if (b && frame >= b.frames.length) frame = 0;
  const clears = RANKED.filter(p => at(p, g.id, l)), holder = RANKED.filter(p => isGold(p, g.id, l));
  main.innerHTML = `<h1>${esc(roomName(g.r))}, ${esc(g.n)} ${l + 1}</h1>
  <div class="row"><select id="game" aria-label="Game" ${edit ? 'disabled' : ''}>${D.rooms.map(r => `<optgroup label="${esc(r.n)}">${GAMES.filter(x => x.r === r.id).map(x => `<option value="${x.id}" ${x.id === g.id ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</optgroup>`).join('')}</select></div>
  <div class="lvrow">${Array.from({ length: g.c }, (_, i) => `<button class="t ${getB(g.id + ':' + i) ? 'b' : ''}" data-go="${i}" ${edit ? 'disabled' : ''} aria-current="${i === l}" aria-label="Level ${i + 1}${getB(g.id + ':' + i) ? ', has a briefing' : ''}">${i + 1}</button>`).join('')}</div>
  <p class="key"><span><i class="b"></i>Has a briefing</span></p>
  <div class="brief"><section>${b ? `
    <canvas id="grid" class="${edit ? 'paint' : ''}" role="img" aria-label="Floor pattern, frame ${frame + 1} of ${b.frames.length}"></canvas>
    ${edit ? `<div class="pal" role="group" aria-label="Tile color">${Object.entries(PAL).map(([c, [n, x]]) => `<button data-color="${c}" aria-label="${n}" title="${n}" aria-pressed="${c === color}" style="background:${x}"></button>`).join('')}</div>` : ''}
    <div class="frames seg">${b.frames.map((_, i) => `<button data-frame="${i}" aria-pressed="${i === frame}" aria-label="Frame ${i + 1}">${i + 1}</button>`).join('')}${b.frames.length > 1 ? `<button id="play" data-act="play">Play</button>` : ''}</div>
    ${edit ? `<div class="row"><button class="btn sub" data-act="fadd">Copy to new frame</button><button class="btn sub" data-act="fclear">Clear frame</button><button class="btn sub" data-act="fdel" ${b.frames.length < 2 ? 'disabled' : ''}>Delete frame</button></div>
    <div class="row gap"><label class="f">Tiles wide<input id="gw" type="number" min="1" max="40" value="${b.w}"></label><label class="f">Tiles deep<input id="gh" type="number" min="1" max="40" value="${b.h}"></label><label class="f">Frame time (ms)<input id="gms" type="number" min="50" max="10000" step="50" value="${b.ms}"></label></div>` : `<p class="mute small">${b.w} by ${b.h} tiles${b.frames.length > 1 ? `, ${b.ms} ms per frame` : ''}</p>`}` :
    `<p class="empty" style="padding-top:0">No briefing for this level yet. Paint the floor pattern, then add speeds, blink timing and your plan.</p><button class="btn" data-act="edit">Add briefing</button>`}
  </section><section>
    ${edit ? `<h2>Speeds and timing</h2><div class="facts gap">${b.facts.map((x, i) => `<div class="fact"><input data-fk="${i}" value="${esc(x[0])}" aria-label="Detail name" placeholder="What"><input data-fv="${i}" value="${esc(x[1])}" aria-label="${esc(x[0] || 'Detail')} value" placeholder="Not filled in"><button class="x" style="margin:0" data-fx="${i}" aria-label="Remove ${esc(x[0] || 'detail')}">×</button></div>`).join('')}</div>
      <button class="btn sub gap" data-act="factadd">Add a detail</button><h2 class="gap">Strategy notes</h2><textarea id="notes" class="gap" aria-label="Strategy notes">${esc(b.notes)}</textarea>
      <div class="row gap"><button class="btn" data-act="save">Save briefing</button><button class="btn sub" data-act="cancel">Cancel</button>${briefs[k] ? `<button class="link" data-act="del">Delete briefing</button>` : ''}</div>` :
    b ? `<h2>Speeds and timing</h2><table class="gap"><tbody>${b.facts.filter(x => x[1]).map(x => `<tr><td>${esc(x[0])}</td><td style="white-space:normal">${esc(x[1])}</td></tr>`).join('') || '<tr><td class="mute" style="font-weight:400;text-align:left">Not filled in yet</td></tr>'}</tbody></table>
      <h2 class="gap">Strategy notes</h2><p class="notes ${b.notes ? '' : 'mute'}">${esc(b.notes) || 'Not filled in yet'}</p><button class="btn gap" data-act="edit">Edit briefing</button>` : ''}
    ${edit ? '' : `<h2 class="${b ? 'gap' : ''}">Katy scores</h2><table class="gap"><tbody><tr><td>Katy #1${holder.length ? ', ' + holder.map(p => esc(p.n)).join(', ') : ''}</td><td class="gold">${rec(g.id, l) ? num(rec(g.id, l)) : 'No clear yet'}</td></tr><tr><td>Cleared by</td><td>${clears.length} of ${RANKED.length} players</td></tr></tbody></table><button class="link" data-lv="${g.id}:${l}">See top scores</button>`}
  </section></div>`;
  if (b) { paint(); }
}
function paint() {
  const cv = $('#grid'), b = edit || getB(bKey()); if (!cv || !b) return;
  const W = cv.clientWidth, dpr = Math.min(devicePixelRatio || 1, 3), s = W / b.w, H = s * b.h;
  cv.style.height = H + 'px'; cv.width = W * dpr; cv.height = H * dpr;
  const x = cv.getContext('2d'); x.scale(dpr, dpr);
  const pad = Math.max(.5, s * .05), f = b.frames[frame] || '';
  for (let i = 0; i < b.w * b.h; i++) { x.fillStyle = (PAL[f[i]] || PAL['.'])[1]; x.fillRect(i % b.w * s + pad, Math.floor(i / b.w) * s + pad, s - 2 * pad, s - 2 * pad); }
}
function put(e) {
  const cv = $('#grid'), r = cv.getBoundingClientRect(), s = r.width / edit.w;
  const c = Math.floor((e.clientX - r.left) / s), y = Math.floor((e.clientY - r.top) / s);
  if (c < 0 || y < 0 || c >= edit.w || y >= edit.h) return;
  const i = y * edit.w + c, f = edit.frames[frame];
  if (f[i] !== color) { edit.frames[frame] = f.slice(0, i) + color + f.slice(i + 1); paint(); }
}
function resize(w, h) {
  edit.frames = edit.frames.map(f => { let o = ''; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o += x < edit.w && y < edit.h ? f[y * edit.w + x] : '.'; return o; });
  edit.w = w; edit.h = h;
}
let down = false;
main.addEventListener('pointerdown', e => { if (edit && e.target.id === 'grid') { down = true; e.target.setPointerCapture(e.pointerId); put(e); } });
main.addEventListener('pointermove', e => { if (down && edit && e.target.id === 'grid') put(e); });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { down = false; });

/* ---------- sheet ---------- */
function openSheet(html) { sheetIn.innerHTML = html; if (!sheet.open) sheet.showModal(); }
function levelSheet(g, l) {
  const tab = location.hash.slice(1), game = G.get(g), r = rec(g, l);
  const focus = tab === 'compare' ? ui.group.map(P).filter(Boolean) : tab === 'player' && P(ui.player) ? [P(ui.player)] : [];
  const top = RANKED.filter(p => at(p, g, l)).sort((a, b) => at(b, g, l) - at(a, g, l));
  // Teammates share a score, so players on the same score share one place.
  const tiers = []; for (const p of top) { const v = at(p, g, l), t = tiers[tiers.length - 1]; if (t && t.v === v) t.ps.push(p); else tiers.push({ v, ps: [p] }); }
  const line = p => { const v = at(p, g, l); return `<tr><td>${esc(p.n)}${v && v < r ? `<br><span class="mute small">${num(r - v)} behind #1</span>` : ''}</td><td class="${isGold(p, g, l) ? 'gold' : ''}">${v ? num(v) : 'Missing'}</td></tr>`; };
  openSheet(`<div class="sheethead"><div><h2>${esc(game.n)} ${l + 1}</h2><p class="mute">${esc(roomName(game.r))}</p></div><button class="x" data-act="close" aria-label="Close">×</button></div>
  <table><tbody>${focus.map(line).join('')}<tr><td>Katy #1${r && !top.some(p => isGold(p, g, l)) ? '<br><span class="mute small">Held by someone outside the tracked players</span>' : ''}</td><td class="gold">${r ? num(r) : 'No clear yet'}</td></tr></tbody></table>
  <h3 class="gap">Best tracked scores</h3><table class="ranks"><tbody>${tiers.slice(0, 5).map((t, i) => `<tr><td><b>#${i + 1}</b>${t.ps.length > 1 ? ` <span class="mute small">${t.ps.length} tied</span>` : ''}<br>${t.ps.map(p => esc(p.n)).join(', ')}</td><td class="${t.v >= r ? 'gold' : ''}">${num(t.v)}${i ? `<br><span class="mute small">${num(tiers[0].v - t.v)} behind</span>` : ''}</td></tr>`).join('') || '<tr><td class="mute">Nobody tracked has cleared this yet</td></tr>'}</tbody></table>
  <p class="mute small">${top.length} of ${RANKED.length} tracked players have cleared it.</p>
  ${tab === 'levels' || game.t === 9 ? '' : `<button class="btn gap" data-brief="${g}:${l}">${getB(g + ':' + l) ? 'Open level briefing' : 'Add level briefing'}</button>`}`);
}
function moveSheet() {
  openSheet(`<div class="sheethead"><h2>Move your badges and briefings</h2><button class="x" data-act="close" aria-label="Close">×</button></div>
  <p class="mute">Copy this text, open the site on your other device, paste it here and press Load.</p><textarea id="blob" class="gap" aria-label="Your saved badges and briefings">${esc(JSON.stringify({ katy: 1, marks, briefs }))}</textarea>
  <div class="row gap"><button class="btn" data-act="copy">Copy</button><button class="btn sub" data-act="loadblob">Load</button></div><p id="blobmsg" class="gap" role="status"></p>`);
}
function loadBlob() {
  const msg = $('#blobmsg');
  try {
    const x = JSON.parse($('#blob').value); if (x.katy !== 1) throw 0;
    const nm = { ...marks }, nb = { ...briefs };
    for (const k in x.marks || {}) { nm[k] = { ...nm[k] }; for (const id in x.marks[k]) if (/^\d+$/.test(id) && /^[yw]$/.test(x.marks[k][id])) nm[k][id] = x.marks[k][id]; }
    for (const k in x.briefs || {}) if (/^\d+:\d+$/.test(k)) { const b = tidy(x.briefs[k]); if (b) nb[k] = b; }
    if (!store.set('marks', nm) || !store.set('briefs', nb)) return;
    marks = nm; briefs = nb; msg.textContent = 'Loaded. Your badges and briefings are on this device now.'; if (!edit) draw();
  } catch { msg.textContent = "That text isn't a copy from this site. Copy all of it and try again."; }
}
let tt; function toast(s) { $('.toast')?.remove(); const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = s; document.body.append(d); clearTimeout(tt); tt = setTimeout(() => d.remove(), 2600); }

/* ---------- wiring ---------- */
const VIEWS = { log: vLog, player: vPlayer, compare: vCompare, badges: vBadges, levels: vLevels };
function draw(top) {
  if (!D) return;
  const v = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'log';
  if (v !== 'levels') { clearInterval(timer); timer = 0; }
  document.querySelectorAll('#nav a').forEach(a => { const on = a.hash === '#' + v; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  VIEWS[v](); if (top) scrollTo(0, 0);
}
const go = v => { if (location.hash === '#' + v) draw(true); else location.hash = v; };
addEventListener('hashchange', () => { if (sheet.open) sheet.close(); draw(true); });
function mark(id, v) { const p = P(ui.player), k = p ? p.n.toLowerCase() : '_me', m = { ...marks[k] }; if (m[id] === v) delete m[id]; else m[id] = v; marks = { ...marks, [k]: m }; store.set('marks', marks); vBadges(); }
const readEdit = () => { if (edit && $('#notes')) edit.notes = $('#notes').value; };

const ACT = {
  more() { shown += 100; vLog(); }, allplayers() { ui.player = ''; saveUi(); draw(true); }, close() { sheet.close(); },
  edit() { edit = structuredClone(getB(bKey()) || blank()); if (!edit.facts.length) edit.facts = FACTS.map(k => [k, '']); vLevels(); },
  cancel() { edit = null; vLevels(); },
  save() { readEdit(); edit.facts = edit.facts.filter(f => f[0].trim() || f[1].trim()); const n = { ...briefs, [bKey()]: edit }; if (store.set('briefs', n)) { briefs = n; edit = null; frame = 0; vLevels(); toast('Briefing saved'); } },
  del(b) { if (b.dataset.sure) { const n = { ...briefs }; delete n[bKey()]; briefs = n; store.set('briefs', n); edit = null; vLevels(); toast('Briefing deleted'); } else { b.dataset.sure = 1; b.textContent = 'Press again to delete for good'; } },
  fadd() { readEdit(); edit.frames.splice(frame + 1, 0, edit.frames[frame]); frame++; vLevels(); },
  fclear() { edit.frames[frame] = '.'.repeat(edit.w * edit.h); paint(); },
  fdel() { readEdit(); if (edit.frames.length > 1) { edit.frames.splice(frame, 1); frame = Math.max(0, frame - 1); vLevels(); } },
  factadd() { readEdit(); edit.facts.push(['', '']); vLevels(); },
  play() { const b = edit || getB(bKey()), bt = $('#play'); if (timer) { clearInterval(timer); timer = 0; bt.textContent = 'Play'; return; } bt.textContent = 'Stop'; timer = setInterval(() => { frame = (frame + 1) % b.frames.length; paint(); document.querySelectorAll('[data-frame]').forEach((x, i) => x.setAttribute('aria-pressed', i === frame)); }, b.ms); },
  async copy() { const t = $('#blob'); try { await navigator.clipboard.writeText(t.value); $('#blobmsg').textContent = 'Copied.'; } catch { t.select(); $('#blobmsg').textContent = 'Select all of the text above and copy it.'; } },
  loadblob: loadBlob,
};
document.addEventListener('click', e => {
  if (e.target === sheet) { sheet.close(); return; }
  const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
  if (b.id === 'move') { readEdit(); moveSheet(); }
  else if (d.act) ACT[d.act](b);
  else if (d.player !== undefined) { ui.player = d.player; saveUi(); go('player'); }
  else if (d.lv) { const [g, l] = d.lv.split(':').map(Number); levelSheet(g, l); }
  else if (d.brief) { const [g, l] = d.brief.split(':').map(Number); edit = null; ui.lg = g; ui.ll = l; frame = 0; saveUi(); sheet.close(); go('levels'); }
  else if (d.seg) { if (d.seg === 'logtop') { logTop = d.v; shown = 60; } else { ui[d.seg] = d.v; saveUi(); } draw(); }
  else if (d.drop) { ui.group = ui.group.filter(n => n !== d.drop); saveUi(); vCompare(); }
  else if (d.tick) mark(d.tick, 'y'); else if (d.work) mark(d.work, 'w');
  else if (d.go) { ui.ll = +d.go; frame = 0; saveUi(); vLevels(); }
  else if (d.color) { color = d.color; document.querySelectorAll('[data-color]').forEach(x => x.setAttribute('aria-pressed', x === b)); }
  else if (d.frame) { frame = +d.frame; paint(); document.querySelectorAll('[data-frame]').forEach(x => x.setAttribute('aria-pressed', x === b)); }
  else if (d.fx) { readEdit(); edit.facts.splice(+d.fx, 1); vLevels(); }
});
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target.dataset.find, i = $('input', e.target), n = i.value.trim(); if (!n) return;
  const p = P(n); if (!p) { toast(`${n} isn't one of the tracked Katy players`); return; }
  if (f === 'group') { if (!ui.group.includes(p.n)) ui.group.push(p.n); saveUi(); vCompare(); $('#f-group')?.focus(); }
  else { ui.player = p.n; saveUi(); draw(true); }
});
document.addEventListener('input', e => {
  const t = e.target;
  const again = (fn) => { const at = t.selectionStart, id = t.id; fn(); const n = document.getElementById(id); n.focus(); n.setSelectionRange(at, at); };
  if (t.id === 'logq') { logQ = t.value; shown = 60; again(vLog); }
  else if (t.id === 'badgeq') { badgeQ = t.value; again(vBadges); }
  else if (edit && t.dataset.fk) edit.facts[+t.dataset.fk][0] = t.value;
  else if (edit && t.dataset.fv) edit.facts[+t.dataset.fv][1] = t.value;
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'game') { ui.lg = +t.value; frame = 0; saveUi(); vLevels(); }
  else if (edit && (t.id === 'gw' || t.id === 'gh')) { readEdit(); const v = Math.min(40, Math.max(1, Math.round(+t.value) || 1)); t.id === 'gw' ? resize(v, edit.h) : resize(edit.w, v); t.value = v; paint(); }
  else if (edit && t.id === 'gms') edit.ms = t.value = Math.min(10000, Math.max(50, Math.round(+t.value) || 500));
});
addEventListener('resize', paint);
load(true);
setInterval(() => { if (!document.hidden) load(false); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && D) load(false); });
}
