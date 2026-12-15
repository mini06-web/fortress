/* 실시간 대결 — 타자 레이스(개인전) · 협동 보스 레이드(팀전)
 * Firebase Realtime Database + 익명 로그인. 선생님이 방을 만들어야만 학생이 들어올 수 있어요.
 *
 * 데이터 구조
 *   current                  지금 열린 방 {code, host, mode, at}  — 학생 시작 화면이 이걸 보고 [참가] 버튼을 띄움
 *   rooms/{code}/info        방 정보 (선생님만 씀): mode, source, label, diff, minutes, count, teams, words[], status, startAt, endAt, ...
 *   rooms/{code}/players/{uid}  학생 기록 (본인 또는 선생님만 씀)
 *   rooms/{code}/events/{id}    팀전 방해 공격 기록
 * 보안 규칙은 firebase-rules.json 참고. */
'use strict';

const Live = (() => {
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const TEAMS = [
    { id: 'red', name: '빨강 팀', color: '#e5484d' }, { id: 'blue', name: '파랑 팀', color: '#2f6fd6' },
    { id: 'green', name: '초록 팀', color: '#3a9d3f' }, { id: 'yellow', name: '노랑 팀', color: '#d99a00' }
  ];
  const DIFF_NAME = { beginner: '왕초보', easy: '쉬움', normal: '보통', hard: '어려움' };
  const BOSS_HP_PER_MIN = { beginner: 45, easy: 60, normal: 80, hard: 100 };   // 팀원 1명이 1분에 깎을 만한 체력(자모 수)
  const COMBO_ATTACK = 8;          // 실수 없이 연속 8단어 → 상대 팀에 방해 공격
  const SHIELD_RATE = 0.04;        // 방패: 상대 보스 체력의 4% 회복
  const FOG_MS = 4000;             // 안개: 4초 동안 단어가 초성으로만 보임
  const ROOM_TTL = 3 * 3600 * 1000;
  const HOST_GRACE = 60 * 1000;   // 선생님 화면이 꺼진 뒤 학생 화면에서 방을 거두기까지
  const RULES_OLD_MSG = '파이어베이스 보안 규칙이 예전 것이에요. 선생님 메뉴 ⑥ [규칙 복사] → Realtime Database [규칙] 탭에 다시 붙여 넣고 [게시]해 주세요.';
  const MODE_NAME = { race: '타자 레이스', raid: '협동 보스 레이드' };

  let app = null, db = null, uid = null, offset = 0;
  const now = () => Date.now() + offset;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const jamoLen = s => Hangul.decompose(s).length;
  const teamOf = id => TEAMS.find(t => t.id === id) || null;
  const TS = () => firebase.database.ServerValue.TIMESTAMP;
  const safeName = () => { try { return (localStorage.getItem('typingGameName') || '').trim(); } catch (e) { return ''; } };

  /* ───────────── 연결 ───────────── */
  const config = () => {
    const c = (window.CLASS_WORDSETS.settings || {}).firebase;
    return c && c.apiKey && c.databaseURL ? c : null;
  };
  function loadScript(src) {
    return new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = src; s.onload = ok;
      s.onerror = () => no(new Error('실시간 대결 프로그램을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
      document.head.appendChild(s);
    });
  }
  async function loadSdk() {
    if (window.firebase && firebase.database && firebase.auth) return;
    if (!window.firebase) await loadScript(SDK + 'firebase-app-compat.js');
    await Promise.all([loadScript(SDK + 'firebase-auth-compat.js'), loadScript(SDK + 'firebase-database-compat.js')]);
  }
  async function connect(cfg = config(), name = 'live') {
    if (name === 'live' && db) return db;
    if (!cfg) throw new Error('실시간 대결 설정이 아직 없어요. 선생님 메뉴 ⑥에서 파이어베이스를 연결해 주세요.');
    await loadSdk();
    const a = firebase.apps.find(x => x.name === name) || firebase.initializeApp(cfg, name);
    const cred = await a.auth().signInAnonymously();
    if (name !== 'live') return { app: a, db: a.database(), uid: cred.user.uid };
    app = a; uid = cred.user.uid; db = a.database();
    db.ref('.info/serverTimeOffset').on('value', s => { offset = s.val() || 0; });
    return db;
  }
  // 선생님 메뉴 [연결 확인]: 붙여 넣은 설정으로 따로 접속해 읽기·쓰기 권한까지 확인
  async function testConfig(cfg) {
    const t = await connect(cfg, 'live-test-' + Date.now());
    try {
      await t.db.ref('current').once('value');
      await t.db.ref('rulesV2').once('value').catch(() => { throw new Error('RULES_OLD'); });
      const code = 'test' + Math.floor(Math.random() * 1e6);
      await t.db.ref(`rooms/${code}/info`).set({ host: t.uid, status: 'test', createdAt: firebase.database.ServerValue.TIMESTAMP });
      await t.db.ref(`rooms/${code}`).remove();
    } finally { t.app.delete().catch(() => {}); }
  }

  /* ───────────── 단어 목록: 같은 씨앗이면 모두 같은 단어 같은 순서 ───────────── */
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function sources() {
    const out = [['ko', '기본 한글 낱말'], ['en', '기본 영어 단어']];
    for (const st of window.CLASS_WORDSETS.sets || []) if (st && st.name && st.words) out.push(['set:' + st.name, `우리 반 단어장 · ${st.name}`]);
    return out;
  }
  function pools(source) {
    if (source === 'ko' || source === 'en') {
      const b = WordBank[source];
      return { short: [...b.short], long: [...b.long], sent: [] };
    }
    const set = (window.CLASS_WORDSETS.sets || []).find(st => 'set:' + st.name === source);
    const entries = String(set ? set.words : '').split(/[,\n]/).map(w => w.trim()).filter(Boolean)
      .map(w => (w.indexOf('=') > 0 ? w.slice(0, w.indexOf('=')).trim() : w)).filter(Boolean);
    const words = entries.filter(w => !w.includes(' '));
    const sent = entries.filter(w => w.includes(' '));
    return { short: words.filter(w => jamoLen(w) <= 6), long: words.filter(w => jamoLen(w) > 6), sent };
  }
  function buildWords(source, diff, count, seed) {
    const p = pools(source);
    let pool;
    if (diff === 'beginner') pool = p.short.length >= 5 ? p.short : [...p.short, ...p.long];
    else if (diff === 'easy') pool = [...p.short, ...p.long.slice(0, Math.ceil(p.long.length / 3))];
    else if (diff === 'normal') pool = [...p.short, ...p.long];
    else pool = [...p.short, ...p.long, ...p.sent];
    if (!pool.length) pool = [...p.short, ...p.long, ...p.sent];
    if (!pool.length) throw new Error('이 단어장에 단어가 없어요.');
    const r = rng(seed);
    const out = [];
    while (out.length < count) {
      const bag = [...pool];
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      for (const w of bag) { if (out.length >= count) break; if (out[out.length - 1] !== w) out.push(w); }
    }
    return out;
  }

  /* ───────────── 공통 계산 ───────────── */
  const arr = obj => Object.entries(obj || {}).map(([id, v]) => ({ id, ...v }));
  function raceRank(players) {
    return [...players].sort((a, b) =>
      (b.finishedAt ? 1 : 0) - (a.finishedAt ? 1 : 0) || (a.finishedAt || 0) - (b.finishedAt || 0) ||
      (b.jamo || 0) - (a.jamo || 0) || (a.joinedAt || 0) - (b.joinedAt || 0));
  }
  // 팀별 보스 상태: 최대 체력 + 받은 방패 − 팀원 피해 합
  function raidState(info, players, events) {
    const out = {};
    for (const t of TEAMS.slice(0, info.teams || 2)) {
      const max = (info.bossHp && info.bossHp[t.id]) || 1;
      const shield = arr(events).filter(e => e.type === 'shield' && e.to === t.id).length * Math.round(max * SHIELD_RATE);
      const members = players.filter(p => p.team === t.id);
      const dmg = members.reduce((s, p) => s + (p.dmg || 0), 0);
      const hp = Math.max(0, max + shield - dmg);
      out[t.id] = { team: t, max, shield, dmg, hp, total: max + shield, pct: hp / (max + shield), members };
    }
    return out;
  }
  const fmtTime = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  /* ================================================================
   * 선생님 화면 (교실 TV) — 방 만들기 → 대기실 → 3·2·1 → 경기 → 시상대
   * ================================================================ */
  const Host = {
    code: null, info: null, players: {}, events: {}, refs: [], tick: null, saved: false, drawQueued: false,

    async open() {
      const box = $('liveHost');
      try {
        await connect();
      } catch (e) { alert(e.message); return; }
      document.getElementById('wordEditor').classList.remove('open');
      document.getElementById('adminGate').classList.remove('open');
      startScreen.classList.add('hidden');
      box.classList.remove('hidden');
      await this.checkOpenRoom();
    },
    // 이미 열린 방이 있으면: 이 컴퓨터 것이면 바로 이어서, 다른 컴퓨터 것이면 이어받기/닫기 선택
    async checkOpenRoom() {
      const rulesOk = await db.ref('rulesV2').once('value').then(() => true, () => false);
      const cur = (await db.ref('current').once('value')).val();
      const info = cur && now() - (cur.at || 0) < ROOM_TTL ? (await db.ref(`rooms/${cur.code}/info`).once('value')).val() : null;
      if (!info) { this.showSetup(rulesOk ? '' : RULES_OLD_MSG); return; }
      if (cur.host === uid) { await this.claim(cur.code, info); this.watch(cur.code); return; }
      this.showOpenRoom(cur, info, rulesOk);
    },
    showOpenRoom(cur, info, rulesOk) {
      this.unwatch();
      const v = $('lhView'); this.lastKey = ''; this.body = null;
      v.textContent = '';
      v.className = 'lh-setup';
      const card = el('div', 'lh-card');
      card.append(el('h2', '', `이미 열려 있는 방이 있어요 (방 ${cur.code})`),
        el('p', 'lh-note', `${MODE_NAME[info.mode] || ''} · ${info.label || ''} · ${DIFF_NAME[info.diff] || ''} · ${info.minutes}분`));
      const msg = el('div', 'msg');
      const btns = el('div', 'btn-row');
      const add = (t, cls, fn) => { const b = el('button', 'btn ' + cls, t); b.addEventListener('click', fn); btns.appendChild(b); return b; };
      const busy = cur.online === true;
      if (busy) {
        card.appendChild(el('p', 'lh-note', '다른 컴퓨터의 선생님 화면이 아직 켜져 있어요. 그 화면에서 [방 닫기]를 누르거나 그 컴퓨터의 창을 닫으면, 1분쯤 뒤 여기서 이어받을 수 있어요.'));
        add('다시 확인', 'primary', () => this.checkOpenRoom());
      } else {
        card.appendChild(el('p', 'lh-note', '방을 만든 선생님 화면이 꺼져 있어요. 이 화면에서 이어서 진행하거나, 방을 닫고 새로 만들 수 있어요.'));
        const take = async (then) => {
          try { await this.claim(cur.code, info); await then(); }
          catch (e) { showMsg(msg, rulesOk ? '이어받지 못했어요: ' + e.message : RULES_OLD_MSG, 'err'); }
        };
        add('▶ 이 방 이어서 진행', 'primary', () => take(async () => this.watch(cur.code)));
        add('방 닫고 새로 만들기', 'sub', () => take(async () => { await this.removeRoom(cur.code); this.showSetup(); }));
      }
      add('닫기', 'sub', () => this.close());
      card.append(btns, msg);
      if (!rulesOk) showMsg(msg, RULES_OLD_MSG, 'err');
      v.appendChild(card);
    },
    // 이 컴퓨터를 방 주인으로: 창이 닫히거나 컴퓨터가 꺼지면 자동으로 '꺼짐' 표시 → 학생 화면은 잠시 뒤 원래대로
    async claim(code, info) {
      const ref = db.ref('current');
      await ref.set({ code, host: uid, mode: info.mode, at: TS(), online: true });
      ref.onDisconnect().update({ online: false, leftAt: TS() });
      if (info.host !== uid) await db.ref(`rooms/${code}/info/host`).set(uid);
    },
    async removeRoom(code) {
      db.ref('current').onDisconnect().cancel();
      await db.ref(`rooms/${code}`).remove().catch(() => {});
      await db.ref('current').remove().catch(() => {});
    },
    close() {
      this.unwatch();
      $('liveHost').classList.add('hidden');
      startScreen.classList.remove('hidden');
    },

    showSetup(warn) {
      this.unwatch();
      const v = $('lhView'); this.lastKey = ''; this.body = null;
      v.textContent = '';
      v.className = 'lh-setup';
      const last = (() => { try { return JSON.parse(localStorage.getItem('typingLiveLast')) || {}; } catch (e) { return {}; } })();
      const form = el('div', 'lh-card wide');
      form.append(el('h2', '', '실시간 대결 방 만들기'));
      const grid = el('div', 'lh-setup-grid');
      form.appendChild(grid);

      // 왼쪽: 경기 방식 (큰 카드 두 장)
      const left = el('div', 'lh-modes');
      left.appendChild(el('div', 'lh-opt-title', '경기 방식'));
      let mode = last.mode === 'raid' ? 'raid' : 'race';
      const modeCards = {};
      const card = (id, title, desc) => {
        const b = el('button', 'lh-mode');
        b.append(el('b', '', title), el('small', '', desc));
        b.addEventListener('click', () => { mode = id; syncMode(); });
        modeCards[id] = b; left.appendChild(b);
      };
      card('race', '🏁 타자 레이스 (개인전)', '모두 같은 단어를 같은 순서로 쳐서 먼저 결승선에 닿으면 이겨요. TV에 학생 이름과 진행이 보여요.');
      card('raid', '👾 협동 보스 레이드 (팀전)', '팀끼리 힘을 모아 보스 체력을 깎아요. 8콤보마다 다른 팀에 안개·방패 방해 공격!');
      grid.appendChild(left);

      // 오른쪽: 나머지 설정 (버튼으로 한눈에)
      const right = el('div', 'lh-opts');
      grid.appendChild(right);
      const group = (label) => { const g = el('div', 'lh-opt'); g.appendChild(el('div', 'lh-opt-title', label)); right.appendChild(g); return g; };
      const seg = (label, opts, val) => {
        const g = group(label); const row = el('div', 'lh-seg'); g.appendChild(row);
        const st = { value: String(val), g };
        const btns = opts.map(([k, t]) => {
          const b = el('button', '', t); b.type = 'button';
          b.addEventListener('click', () => { st.value = k; paint(); });
          row.appendChild(b); return [k, b];
        });
        const paint = () => btns.forEach(([k, b]) => b.classList.toggle('on', k === st.value));
        if (!opts.some(o => o[0] === st.value)) st.value = opts[0][0];
        paint();
        return st;
      };
      const srcs = sources();
      const sg = group('단어');
      const source = el('select');
      for (const [k, t] of srcs) { const o = el('option', '', t); o.value = k; source.appendChild(o); }
      source.value = srcs.some(x => x[0] === last.source) ? last.source : 'ko';
      sg.appendChild(source);
      const diff = seg('난이도 (모두 같게)', Object.entries(DIFF_NAME), last.diff || (window.CLASS_WORDSETS.settings || {}).diff || 'easy');
      const minutes = seg('경기 시간', [['2', '2분'], ['3', '3분'], ['5', '5분'], ['7', '7분']], last.minutes || 3);
      const count = seg('레이스 단어 수', [['15', '15개'], ['20', '20개'], ['30', '30개'], ['40', '40개']], last.count || 20);
      const teams = seg('팀 수', [['2', '2팀'], ['3', '3팀'], ['4', '4팀']], last.teams || 2);
      const syncMode = () => {
        for (const id in modeCards) modeCards[id].classList.toggle('on', id === mode);
        count.g.style.display = mode === 'race' ? '' : 'none';
        teams.g.style.display = mode === 'raid' ? '' : 'none';
      };
      syncMode();

      const msg = el('div', 'msg');
      if (warn) showMsg(msg, warn, 'err');
      const go = el('button', 'btn primary big', '방 만들기');
      go.addEventListener('click', async () => {
        const opt = { mode, source: source.value, diff: diff.value, minutes: Number(minutes.value), count: Number(count.value), teams: Number(teams.value) };
        try { localStorage.setItem('typingLiveLast', JSON.stringify(opt)); } catch (e) { /* 저장 불가 */ }
        go.disabled = true;
        showMsg(msg, '방을 만드는 중…');
        try { await this.create(opt); } catch (e) { showMsg(msg, /permission/i.test(e.message) ? RULES_OLD_MSG : e.message, 'err'); go.disabled = false; }
      });
      const back = el('button', 'btn sub', '닫기');
      back.addEventListener('click', () => this.close());
      const btns = el('div', 'btn-row'); btns.append(back, go);
      form.append(btns, msg,
        el('small', 'lh-note', '방을 만들면 학생 시작 화면에 [참가하기]만 보여요. 방을 닫거나 이 화면(컴퓨터)을 끄면 1분쯤 뒤 학생 화면이 원래대로 돌아가요.'));
      v.appendChild(form);
    },

    async create(opt) {
      let code;
      for (let i = 0; i < 8; i++) {
        code = String(1000 + Math.floor(Math.random() * 9000));
        if (!(await db.ref(`rooms/${code}/info`).once('value')).exists()) break;
      }
      const label = (sources().find(s => s[0] === opt.source) || [, opt.source])[1].replace(/^우리 반 단어장 · /, '');
      const seed = Math.floor(Math.random() * 2 ** 31);
      const info = {
        host: uid, mode: opt.mode, source: opt.source, label, diff: opt.diff, minutes: opt.minutes,
        count: opt.mode === 'race' ? opt.count : 0, teams: opt.mode === 'raid' ? opt.teams : 0,
        words: buildWords(opt.source, opt.diff, opt.mode === 'race' ? opt.count : 400, seed),
        status: 'lobby', round: 1, createdAt: TS()
      };
      await db.ref(`rooms/${code}/info`).set(info);
      await this.claim(code, info);
      this.watch(code);
    },

    watch(code) {
      this.unwatch();
      this.code = code; this.saved = false; this.lastKey = '';
      const on = (path, fn) => { const r = db.ref(`rooms/${code}/${path}`); const cb = s => { fn(s.val()); this.draw(); }; r.on('value', cb); this.refs.push([r, cb]); };
      on('info', v => { this.info = v; });
      on('players', v => {
        this.players = v || {};
        // 다른 기기로 다시 들어온 학생: 예전 기록은 지움
        for (const [id, p] of Object.entries(this.players)) {
          if (!p.replaces) continue;
          const upd = { [`${id}/replaces`]: null };
          if (this.players[p.replaces]) upd[p.replaces] = null;
          db.ref(`rooms/${code}/players`).update(upd).catch(() => {});
        }
      });
      on('events', v => { this.events = v || {}; });
      this.tick = setInterval(() => this.step(), 250);
    },
    unwatch() {
      for (const [r, cb] of this.refs) r.off('value', cb);
      this.refs = []; clearInterval(this.tick); this.tick = null;
    },

    // 경기 진행 판정은 선생님 화면이 맡음 (시간 종료 · 모두 완주 · 보스 처치)
    step() {
      const info = this.info;
      if (!info) return;
      if (info.status === 'countdown' && now() >= info.startAt) db.ref(`rooms/${this.code}/info/status`).set('playing');
      if (info.status === 'playing' || (info.status === 'countdown' && now() >= info.startAt)) {
        const ps = arr(this.players);
        if (info.mode === 'race') {
          if (now() >= info.endAt || (ps.length && ps.every(p => p.finishedAt))) this.finish();
        } else {
          const rs = raidState(info, ps, this.events);
          if (now() >= info.endAt || Object.values(rs).some(t => t.members.length && t.hp <= 0)) this.finish();
        }
      }
      this.draw();
    },

    async assignTeams(shuffle) {
      const ps = arr(this.players).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
      if (shuffle) for (let i = ps.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ps[i], ps[j]] = [ps[j], ps[i]]; }
      const n = this.info.teams || 2;
      const upd = {};
      const counts = {};
      if (!shuffle) for (const p of ps) if (p.team) counts[p.team] = (counts[p.team] || 0) + 1;
      ps.forEach((p, i) => {
        if (!shuffle && p.team && teamOf(p.team)) return;
        const t = shuffle ? TEAMS[i % n] : TEAMS.slice(0, n).sort((a, b) => (counts[a.id] || 0) - (counts[b.id] || 0))[0];
        counts[t.id] = (counts[t.id] || 0) + 1;
        upd[`${p.id}/team`] = t.id;
      });
      if (Object.keys(upd).length) await db.ref(`rooms/${this.code}/players`).update(upd);
    },
    async cycleTeam(p) {
      const n = this.info.teams || 2;
      const i = TEAMS.findIndex(t => t.id === p.team);
      await db.ref(`rooms/${this.code}/players/${p.id}/team`).set(TEAMS[(i + 1) % n].id);
    },

    async start() {
      const ps = arr(this.players);
      if (!ps.length) { alert('아직 들어온 학생이 없어요.'); return; }
      const upd = {};
      if (this.info.mode === 'raid') {
        await this.assignTeams(false);
        const fresh = arr((await db.ref(`rooms/${this.code}/players`).once('value')).val());
        const bossHp = {};
        for (const t of TEAMS.slice(0, this.info.teams)) {
          const size = fresh.filter(p => p.team === t.id).length;
          bossHp[t.id] = Math.max(1, size) * this.info.minutes * BOSS_HP_PER_MIN[this.info.diff];
        }
        upd.bossHp = bossHp;
      }
      const startAt = now() + 4000;
      Object.assign(upd, { status: 'countdown', startAt, endAt: startAt + this.info.minutes * 60000, results: null });
      await db.ref(`rooms/${this.code}/info`).update(upd);
    },

    async finish() {
      if (this.finishing || this.info.status === 'ended') return;
      this.finishing = true;
      const ps = arr(this.players);
      const info = this.info;
      let results;
      if (info.mode === 'race') {
        results = { ranking: raceRank(ps).map(p => p.id) };
      } else {
        const rs = Object.values(raidState(info, ps, this.events)).filter(t => t.members.length);
        rs.sort((a, b) => a.pct - b.pct || b.dmg - a.dmg);
        results = { teams: rs.map(t => t.team.id), mvp: [...ps].sort((a, b) => (b.dmg || 0) - (a.dmg || 0)).slice(0, 3).map(p => p.id) };
      }
      await db.ref(`rooms/${this.code}/info`).update({ status: 'ended', endedAt: now(), results });
      this.finishing = false;
      this.saveToSheet(results);
    },

    // 결과를 구글 시트에 기록 (점수 공유가 켜져 있을 때) — 선생님 화면 한 곳에서 차례로 보내 서버 부담을 줄임
    async saveToSheet(results) {
      if (this.saved || !Scores.url()) return;
      this.saved = true;
      const info = this.info;
      const ps = arr(this.players);
      const label = `${MODE_NAME[info.mode]} · ${info.label}`;
      const recs = [];
      if (info.mode === 'race') {
        results.ranking.forEach((id, i) => {
          const p = ps.find(x => x.id === id);
          if (!p || !p.name) return;
          const left = p.finishedAt ? Math.max(0, Math.round((info.endAt - p.finishedAt) / 1000)) : 0;
          recs.push({ set: label, name: p.name, score: (p.jamo || 0) + left * 10, cpm: p.cpm || 0, acc: p.acc ?? 100,
                      level: i + 1, title: `${i + 1}위${p.finishedAt ? ' · 완주' : ''}`, combo: p.best || 0,
                      time: Math.round(((p.finishedAt || info.endAt) - info.startAt) / 1000) });
        });
      } else {
        const winner = results.teams[0];
        for (const p of ps) {
          if (!p.name) continue;
          const t = teamOf(p.team);
          recs.push({ set: label, name: p.name, score: p.dmg || 0, cpm: p.cpm || 0, acc: p.acc ?? 100,
                      level: results.teams.indexOf(p.team) + 1, title: `${t ? t.name : ''}${p.team === winner ? ' 우승' : ''}`,
                      combo: p.best || 0, time: info.minutes * 60 });
        }
      }
      let ok = 0;
      for (const r of recs) {
        try { await Scores.call({ action: 'submit', ...r }); ok++; }
        catch (e) { Scores.setPending([...Scores.pending(), { action: 'submit', ...r }]); }
        this.saveMsg = `구글 시트에 기록 ${ok} / ${recs.length}`;
        this.draw();
      }
      this.saveMsg = ok === recs.length ? `✓ 구글 시트에 ${ok}명 기록 완료` : `기록 ${ok}/${recs.length} (나머지는 다음에 다시 보내요)`;
      this.draw();
    },

    async again() {
      const info = this.info;
      const seed = Math.floor(Math.random() * 2 ** 31);
      const words = buildWords(info.source, info.diff, info.mode === 'race' ? info.count : 400, seed);
      const upd = { 'info/status': 'lobby', 'info/words': words, 'info/round': (info.round || 1) + 1, 'info/results': null,
                    'info/startAt': null, 'info/endAt': null, 'info/bossHp': null, events: null };
      for (const p of arr(this.players)) {
        // 나간 학생은 통째로 정리 (같은 학생의 하위 칸을 함께 지우면 Firebase가 '상위·하위 경로 중복'으로 거부함)
        if (p.online === false) { upd[`players/${p.id}`] = null; continue; }
        for (const k of ['jamo', 'jamoDone', 'round', 'done', 'cpm', 'acc', 'errors', 'finishedAt', 'dmg', 'combo', 'best', 'attacks']) upd[`players/${p.id}/${k}`] = null;
      }
      this.saved = false;
      await db.ref(`rooms/${this.code}`).update(upd);
    },

    async closeRoom() {
      if (!confirm('방을 닫을까요? 학생 화면은 처음 화면으로 돌아가요.')) return;
      const code = this.code;
      this.unwatch();
      await this.removeRoom(code);
      this.code = null; this.info = null; this.players = {}; this.events = {};
      this.showSetup();
    },

    draw() {
      if (this.drawQueued) return;
      this.drawQueued = true;
      requestAnimationFrame(() => { this.drawQueued = false; this.render(); });
    },
    render() {
      const info = this.info;
      if (!info || !this.code) return;
      const root = $('lhView');
      const ps = arr(this.players);
      const playing = info.status === 'playing' || (info.status === 'countdown' && now() >= info.startAt);
      const phase = info.status === 'ended' ? 'ended' : playing ? 'play' : info.status;
      // 같은 내용이면 다시 그리지 않음 — 버튼이 계속 새로 만들어지면 클릭이 빗나감
      const key = JSON.stringify([phase, info, this.players, this.events, this.saveMsg,
        info.status === 'countdown' || playing ? Math.floor(now() / 500) : 0, innerHeight]);
      if (key === this.lastKey && root.childNodes.length) return;
      this.lastKey = key;
      root.className = 'lh-' + phase;
      if (!this.body || this.body.parentNode !== root) {
        root.textContent = '';
        this.body = el('div', 'lh-body'); this.bar = el('div', 'btn-row lh-bar'); this.barKey = '';
        root.append(this.body, this.bar);
      }
      const v = this.body;
      v.textContent = '';

      // 위쪽 띠: 방 코드 · 방식 · 시간
      const top = el('div', 'lh-top');
      const code = el('div', 'lh-code'); code.append(el('small', '', '방 번호'), el('b', '', this.code));
      const title = el('div', 'lh-title');
      title.append(el('b', '', `${info.mode === 'race' ? '🏁' : '👾'} ${MODE_NAME[info.mode]}`),
        el('span', '', `${info.label} · ${DIFF_NAME[info.diff]} · ${info.minutes}분${info.mode === 'race' ? ` · ${info.count}단어` : ` · ${info.teams}팀`}`));
      const clock = el('div', 'lh-clock', playing ? fmtTime(info.endAt - now()) : info.status === 'ended' ? '경기 끝' : `${ps.length}명 참가`);
      top.append(code, title, clock);
      v.appendChild(top);

      if (info.status === 'lobby') this.renderLobby(v, ps);
      else if (info.status === 'countdown' && now() < info.startAt) this.renderCountdown(v);
      else if (info.status === 'ended') this.renderPodium(v, ps);
      else if (info.mode === 'race') this.renderRace(v, ps);
      else this.renderRaid(v, ps);

      const barKey = phase + '|' + info.mode;
      if (barKey !== this.barKey) {
        this.barKey = barKey;
        const bar = this.bar; bar.textContent = '';
        const btn = (t, cls, fn) => { const b = el('button', 'btn ' + cls, t); b.addEventListener('click', fn); bar.appendChild(b); };
        if (info.status === 'lobby') {
          if (info.mode === 'raid') { btn('팀 자동으로 나누기', 'sub', () => this.assignTeams(true)); }
          btn('▶ 시작', 'primary big', () => this.start());
        }
        if (playing) btn('경기 끝내기', 'sub', () => { if (confirm('지금 경기를 끝낼까요?')) this.finish(); });
        if (info.status === 'ended') { btn('같은 설정으로 한 판 더', 'primary', () => this.again().catch(e => alert('다시 시작하지 못했어요: ' + e.message))); }
        btn('방 닫기', 'sub', () => this.closeRoom());
        btn('화면 닫기 (방은 유지)', 'sub', () => this.close());
      }
      if (this.saveMsg && info.status === 'ended') v.appendChild(el('div', 'lh-save', this.saveMsg));
    },

    renderLobby(v, ps) {
      const box = el('div', 'lh-lobby');
      box.append(el('div', 'lh-join', '학생 화면에서 [참가하기]를 누르세요'));
      const list = el('div', 'lh-chips');
      ps.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0)).forEach(p => {
        const t = teamOf(p.team);
        const c = el('button', 'lh-chip' + (p.online === false ? ' off' : ''), p.name || '(이름 없음)');
        if (this.info.mode === 'raid') {
          c.style.background = t ? t.color : '';
          c.style.color = t ? '#fff' : '';
          c.title = '누르면 팀이 바뀌어요';
          c.addEventListener('click', () => this.cycleTeam(p));
        }
        list.appendChild(c);
      });
      if (!ps.length) list.appendChild(el('div', 'lh-empty', '아직 아무도 들어오지 않았어요…'));
      box.appendChild(list);
      if (this.info.mode === 'raid') {
        const legend = el('div', 'lh-legend');
        for (const t of TEAMS.slice(0, this.info.teams)) {
          const n = ps.filter(p => p.team === t.id).length;
          const s = el('span', '', `${t.name} ${n}명`); s.style.color = t.color; legend.appendChild(s);
        }
        legend.appendChild(el('span', 'sub', '· 팀이 없는 학생은 시작할 때 자동으로 나눠요 · 이름을 누르면 팀 바꾸기'));
        box.appendChild(legend);
      }
      v.appendChild(box);
    },

    renderCountdown(v) {
      const n = Math.ceil((this.info.startAt - now()) / 1000);
      v.appendChild(el('div', 'lh-count', n > 3 ? '준비!' : n > 0 ? String(n) : '시작!'));
    },

    renderRace(v, ps) {
      const ranked = raceRank(ps);
      const order = [...ps].sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));   // 줄 순서는 고정, 순위는 숫자로
      const total = this.info.words.reduce((s, w) => s + jamoLen(w), 0);
      const lanes = el('div', 'lh-lanes');
      const h = Math.max(22, Math.min(54, Math.floor((innerHeight - 230) / Math.max(1, order.length))));
      lanes.style.setProperty('--lane', h + 'px');
      for (const p of order) {
        const rank = ranked.indexOf(p) + 1;
        const lane = el('div', 'lh-lane' + (rank <= 3 ? ' top' + rank : '') + (p.online === false ? ' off' : ''));
        lane.append(el('span', 'lh-rank', String(rank)), el('span', 'lh-name', p.name || ''));
        const track = el('div', 'lh-track');
        const pct = p.finishedAt ? 100 : Math.min(100, (p.jamo || 0) / total * 100);
        const runner = el('img', 'lh-runner'); runner.src = 'img/mascot.webp'; runner.alt = '';
        runner.style.left = `calc(${pct}% - ${pct / 100 * h}px)`;
        track.append(el('div', 'lh-fill'), runner, el('span', 'lh-flag', '🏁'));
        track.firstChild.style.width = pct + '%';
        lane.append(track, el('span', 'lh-cpm', p.finishedAt ? '완주!' : `${p.done || 0}/${this.info.count} · ${p.cpm || 0}타`));
        lanes.appendChild(lane);
      }
      if (!order.length) lanes.appendChild(el('div', 'lh-empty', '참가한 학생이 없어요.'));
      v.appendChild(lanes);
    },

    renderRaid(v, ps) {
      const rs = raidState(this.info, ps, this.events);
      const wrap = el('div', 'lh-raid');
      wrap.style.setProperty('--cols', String(this.info.teams));
      for (const t of Object.values(rs)) {
        const col = el('div', 'lh-team');
        col.style.setProperty('--tc', t.team.color);
        const head = el('div', 'lh-team-name', t.team.name);
        const boss = el('div', 'lh-boss' + (t.hp <= 0 ? ' dead' : ''), t.hp <= 0 ? '💥' : '👾');
        const bar = el('div', 'lh-hp');
        const fill = el('div', 'lh-hp-fill'); fill.style.width = (t.pct * 100) + '%';
        bar.append(fill, el('span', '', `${t.hp} / ${t.total}${t.shield ? ` (방패 +${t.shield})` : ''}`));
        const mem = el('ol', 'lh-members');
        [...t.members].sort((a, b) => (b.dmg || 0) - (a.dmg || 0)).forEach(p => {
          const li = el('li', p.online === false ? 'off' : '');
          li.append(el('span', '', p.name || ''), el('b', '', String(p.dmg || 0)));
          mem.appendChild(li);
        });
        col.append(head, boss, bar, mem);
        wrap.appendChild(col);
      }
      v.appendChild(wrap);
      const feed = el('div', 'lh-feed');
      arr(this.events).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 4).forEach(e => {
        const from = teamOf(e.fromTeam), to = teamOf(e.to);
        feed.appendChild(el('div', '', `⚡ ${e.fromName}(${from ? from.name : ''}) → ${to ? to.name : ''} ${e.type === 'fog' ? '🌫️ 안개' : '🛡️ 보스 방패'}`));
      });
      v.appendChild(feed);
    },

    // 시상대 아래: 모든 학생 기록을 항목별로 (각 항목 1등은 강조)
    resultTable(ps, res) {
      const info = this.info;
      const race = info.mode === 'race';
      const attacks = {};
      for (const e of arr(this.events)) attacks[e.from] = (attacks[e.from] || 0) + 1;
      let rows;
      if (race) {
        const order = res.ranking || raceRank(ps).map(p => p.id);
        rows = order.map(id => ps.find(p => p.id === id)).filter(Boolean);
        rows.push(...ps.filter(p => !order.includes(p.id)));
      } else {
        rows = [...ps].sort((a, b) => (b.dmg || 0) - (a.dmg || 0));
      }
      const cols = race
        ? [['단어', p => p.done || 0, v => `${v}/${info.count}`],
           ['완주 시간', p => p.finishedAt ? p.finishedAt - info.startAt : null, v => v == null ? '—' : fmtTime(v), 'min'],
           ['타수', p => p.cpm || 0, v => `${v}타`],
           ['정확도', p => p.acc != null ? p.acc : null, v => v == null ? '—' : `${v}%`],
           ['오타', p => p.errors || 0, v => `${v}번`, 'min'],
           ['최고 콤보', p => p.best || 0, v => String(v)]]
        : [['팀', p => p.team || '', v => { const t = teamOf(v); return t ? t.name : '—'; }, 'none'],
           ['공격', p => p.dmg || 0, v => String(v)],
           ['방해 공격', p => attacks[p.id] || 0, v => `${v}번`],
           ['타수', p => p.cpm || 0, v => `${v}타`],
           ['정확도', p => p.acc != null ? p.acc : null, v => v == null ? '—' : `${v}%`],
           ['오타', p => p.errors || 0, v => `${v}번`, 'min'],
           ['최고 콤보', p => p.best || 0, v => String(v)]];
      // 항목별 1등 값 (오타·완주 시간은 작을수록 좋음, 활동한 학생만 비교)
      const best = cols.map(([, get, , dir]) => {
        if (dir === 'none') return undefined;
        const vals = rows.filter(p => (p.done || 0) > 0).map(get).filter(v => v != null);
        if (vals.length < 2 || vals.every(v => v === vals[0])) return undefined;   // 모두 같으면 강조 안 함
        return dir === 'min' ? Math.min(...vals) : Math.max(...vals);
      });
      const wrap = el('div', 'lh-table-wrap');
      const makeTable = (list, offset) => {
        const table = el('table', 'lh-table');
        const head = el('tr');
        for (const t of ['순위', '이름', ...cols.map(c => c[0])]) head.appendChild(el('th', '', t));
        table.appendChild(head);
        list.forEach((p, j) => {
          const i = offset + j;
          const tr = el('tr', (i < 3 ? 'top' + (i + 1) : '') + (p.online === false ? ' off' : ''));
          const t = teamOf(p.team);
          const name = el('td', 'nm', p.name || '');
          if (!race && t) name.style.color = t.color;
          tr.append(el('td', 'rk', String(i + 1)), name);
          cols.forEach(([, get, fmt, dir], k) => {
            const v = get(p);
            const td = el('td', v != null && best[k] !== undefined && v === best[k] && (p.done || 0) > 0 ? 'best' : '', fmt(v));
            if (dir === 'none' && t) td.style.color = t.color;
            tr.appendChild(td);
          });
          table.appendChild(tr);
        });
        return table;
      };
      // 13명 이상이면 두 칸으로 나눠 한 화면에
      const half = rows.length > 12 ? Math.ceil(rows.length / 2) : rows.length;
      const grid = el('div', 'lh-tables' + (half < rows.length ? ' two' : ''));
      grid.appendChild(makeTable(rows.slice(0, half), 0));
      if (half < rows.length) grid.appendChild(makeTable(rows.slice(half), half));
      const table = grid;
      wrap.append(el('div', 'lh-sub', race ? '📋 모두의 기록' : '📋 모두의 기록 (공격 순)'), table);
      return wrap;
    },

    renderPodium(v, ps) {
      const res = this.info.results || {};
      const box = el('div', 'lh-podium' + (ps.length > 6 ? ' compact' : ''));
      const byId = id => ps.find(p => p.id === id);
      if (this.info.mode === 'race') {
        box.appendChild(el('div', 'lh-win', '🏆 타자 레이스 결과'));
        const ids = (res.ranking || []).slice(0, 3);
        const stand = el('div', 'lh-stand');
        for (const i of [1, 0, 2]) {
          const p = byId(ids[i]);
          const s = el('div', 'lh-step s' + (i + 1));
          if (p) {
            const img = el('img'); img.src = 'img/mascot.webp'; img.alt = '';
            s.append(img, el('b', '', p.name || ''), el('small', '', `${p.cpm || 0}타${p.finishedAt ? ' · 완주' : ''}`));
          }
          s.appendChild(el('div', 'lh-block', String(i + 1)));
          stand.appendChild(s);
        }
        box.appendChild(stand);
        box.appendChild(this.resultTable(ps, res));
      } else {
        const win = teamOf((res.teams || [])[0]);
        const w = el('div', 'lh-win', win ? `🏆 ${win.name} 우승!` : '경기 끝');
        if (win) w.style.color = win.color;
        box.appendChild(w);
        const order = el('div', 'lh-rest', (res.teams || []).map((id, i) => `${i + 1}위 ${teamOf(id).name}`).join('   '));
        box.appendChild(order);
        box.appendChild(el('div', 'lh-sub', '⭐ 가장 많이 공격한 학생 (MVP)'));
        const stand = el('div', 'lh-stand');
        for (const i of [1, 0, 2]) {
          const p = byId((res.mvp || [])[i]);
          const s = el('div', 'lh-step s' + (i + 1));
          if (p) {
            const t = teamOf(p.team);
            const img = el('img'); img.src = 'img/mascot.webp'; img.alt = '';
            const nm = el('b', '', p.name || ''); if (t) nm.style.color = t.color;
            s.append(img, nm, el('small', '', `피해 ${p.dmg || 0}`));
          }
          s.appendChild(el('div', 'lh-block', String(i + 1)));
          stand.appendChild(s);
        }
        box.appendChild(stand);
        box.appendChild(this.resultTable(ps, res));
      }
      v.appendChild(box);
    }
  };

  /* ================================================================
   * 학생 화면 — 참가 → 대기 → 3·2·1 → 경기 → 결과
   * ================================================================ */
  const Player = {
    code: null, info: null, me: null, players: {}, events: {}, refs: [], tick: null,
    idx: 0, jamo: 0, errors: 0, combo: 0, best: 0, dmg: 0, attacks: 0, finishedAt: 0, dirtyWord: false,
    fogUntil: 0, seen: new Set(), round: 0, lastPush: 0, pushTimer: null, current: null, curRef: null, curCb: null,

    // 시작 화면: 열린 방이 있으면 [참가하기]만 보이게
    watchCurrent() {
      if (!config() || this.curRef || this.connecting) return;
      this.connecting = true;
      connect().then(() => {
        this.curRef = db.ref('current');
        this.curCb = s => { this.rawCurrent = s.val(); this.evalCurrent(); };
        this.curRef.on('value', this.curCb);
        // 선생님 화면이 꺼진 방은 잠시 기다렸다가 거둠
        setInterval(() => { if (this.rawCurrent && this.rawCurrent.online === false) this.evalCurrent(); }, 5000);
      }).catch(e => console.warn('실시간 대결 연결 실패', e));
    },
    evalCurrent() {
      const c = this.rawCurrent;
      const alive = c && now() - (c.at || 0) < ROOM_TTL && !(c.online === false && now() - (c.leftAt || 0) > HOST_GRACE);
      const next = alive ? c : null;
      if (JSON.stringify(next) === JSON.stringify(this.current) && this.synced) return;
      this.current = next; this.synced = true;
      this.syncStart();
    },
    syncStart() {
      const c = this.current;
      startScreen.classList.toggle('live-open', !!c);
      const box = $('liveJoin');
      box.classList.toggle('show', !!c);
      if (c) $('liveJoinText').textContent = `${c.mode === 'raid' ? '👾' : '🏁'} 선생님이 '${MODE_NAME[c.mode] || '실시간 대결'}' 방을 열었어요 (방 ${c.code})`;
      // 이 방에 참가했다가 튕긴 학생은 새로고침하면 자동으로 다시 참가
      let joined = ''; try { joined = localStorage.getItem('typingLiveJoined') || ''; } catch (e) { /* 저장 불가 */ }
      if (c && joined === c.code && !this.code && c.host !== uid && $('liveHost').classList.contains('hidden')) this.join(true).catch(() => {});
      // 경기 중 방이 닫히면 처음 화면으로
      if (!c && this.code && !$('liveScreen').classList.contains('hidden')) this.leave('선생님이 방을 닫았거나 선생님 화면이 꺼졌어요.');
    },

    async join(auto) {
      const c = this.current;
      if (!c || this.joining) return;
      const name = safeName();
      if (!name) {
        if (auto) return;
        const inp = $('playerName');
        $('needNameMsg').classList.add('show'); inp.classList.add('need'); inp.focus();
        return;
      }
      this.joining = true;
      try {
        await connect();
        const roomRef = db.ref(`rooms/${c.code}`);
        const [ps, info] = await Promise.all([roomRef.child('players').once('value'), roomRef.child('info').once('value')]).then(r => r.map(x => x.val()));
        const all = ps || {};
        // 튕겼다 돌아온 학생: 같은 기기면 내 기록, 다른 기기면 같은 이름의 (연결 끊긴) 기록을 이어받음
        const prev = all[uid] || null;
        const oldId = prev ? null : Object.keys(all).find(id => all[id].name === name && all[id].online === false);
        const src = prev || (oldId ? all[oldId] : null);
        const upd = { name, online: true, joinedAt: (src && src.joinedAt) || TS() };
        if (src && src.team) upd.team = src.team;
        if (oldId) Object.assign(upd, { replaces: oldId, round: src.round || 0, done: src.done || 0, jamo: src.jamo || 0, jamoDone: src.jamoDone || 0,
          errors: src.errors || 0, dmg: src.dmg || 0, best: src.best || 0, combo: src.combo || 0, finishedAt: src.finishedAt || 0, cpm: src.cpm || 0 });
        // 레이드가 이미 시작됐는데 팀이 없으면 사람이 가장 적은 팀으로
        if (info && info.mode === 'raid' && !upd.team && info.status !== 'lobby') {
          const cnt = {}; for (const p of Object.values(all)) if (p.team) cnt[p.team] = (cnt[p.team] || 0) + 1;
          upd.team = TEAMS.slice(0, info.teams || 2).sort((a, b) => (cnt[a.id] || 0) - (cnt[b.id] || 0))[0].id;
        }
        const ref = roomRef.child(`players/${uid}`);
        await ref.update(upd);
        ref.child('online').onDisconnect().set(false);
        this.restore = src && info && src.round === info.round && info.status !== 'lobby' ? src : null;
        this.code = c.code; this.roundKey = '';
        try { localStorage.setItem('typingLiveJoined', c.code); } catch (e) { /* 저장 불가 */ }
        startScreen.classList.add('hidden');
        $('liveScreen').classList.remove('hidden');
        this.watch();
        if (this.restore) this.toast('다시 들어왔어요! 하던 곳부터 이어서 쳐요 💪');
      } finally { this.joining = false; }
    },
    watch() {
      this.unwatch();
      const on = (path, fn) => { const r = db.ref(`rooms/${this.code}/${path}`); const cb = s => fn(s.val()); r.on('value', cb); this.refs.push([r, cb]); };
      on('info', v => this.onInfo(v));
      on('players', v => { this.players = v || {}; this.me = this.players[uid] || null; this.render(); });
      on('events', v => this.onEvents(v || {}));
      this.tick = setInterval(() => this.render(), 200);
    },
    unwatch() { for (const [r, cb] of this.refs) r.off('value', cb); this.refs = []; clearInterval(this.tick); this.tick = null; },
    leave(msg) {
      this.unwatch();
      if (this.code && db) db.ref(`rooms/${this.code}/players/${uid}/online`).set(false).catch(() => {});
      this.code = null; this.info = null; this.round = 0; this.roundKey = '';
      try { localStorage.removeItem('typingLiveJoined'); } catch (e) { /* 저장 불가 */ }
      $('liveScreen').classList.add('hidden');
      startScreen.classList.remove('hidden');
      if (msg) alert(msg);
    },

    onInfo(info) {
      if (!info) { if (this.code) this.leave('방이 닫혔어요.'); return; }
      const roundKey = `${this.code}:${info.round}`;
      if (roundKey !== this.roundKey) {   // 새 방이나 새 판: 내 기록 초기화 (방 번호까지 함께 비교)
        this.roundKey = roundKey; this.round = info.round;
        Object.assign(this, { idx: 0, jamo: 0, errors: 0, combo: 0, best: 0, dmg: 0, attacks: 0, finishedAt: 0, dirtyWord: false, fogUntil: 0 });
        this.seen = new Set(Object.keys(this.events || {}));
        $('lsInput').value = '';
        const r = this.restore; this.restore = null;
        if (r && r.round === info.round) {
          Object.assign(this, { idx: Math.min(r.done || 0, (info.words || []).length), jamo: r.jamoDone != null ? r.jamoDone : (r.jamo || 0), errors: r.errors || 0, dmg: r.dmg || 0,
            best: r.best || 0, combo: r.combo || 0, finishedAt: r.finishedAt || 0, attacks: Math.floor((r.combo || 0) / COMBO_ATTACK) });
        }
      }
      // 안전장치: 단어 번호가 목록 끝을 넘으면 레이스는 완주 처리, 레이드는 처음으로
      const n = (info.words || []).length;
      if (n && this.idx >= n) {
        if (info.mode === 'race') { this.idx = n; if (!this.finishedAt) this.finishedAt = now(); }
        else this.idx %= n;
      }
      const was = this.info && this.info.status;
      this.info = info;
      if (info.status !== was && (info.status === 'countdown' || info.status === 'playing')) setTimeout(() => $('lsInput').focus(), 50);
      this.render();
    },
    onEvents(ev) {
      this.events = ev;
      for (const [id, e] of Object.entries(ev)) {
        if (this.seen.has(id)) continue;
        this.seen.add(id);
        if (!this.me || e.to !== this.me.team || now() - (e.at || 0) > 8000) continue;
        if (e.type === 'fog') { this.fogUntil = now() + FOG_MS; this.toast(`🌫️ ${e.fromName}의 안개 공격! 잠깐 초성만 보여요`); }
        else this.toast(`🛡️ ${e.fromName}이(가) 우리 보스에게 방패를 씌웠어요!`);
        if (typeof Sound !== 'undefined' && Sound.bossHit) Sound.bossHit();
      }
    },
    toast(text) {
      const t = $('lsToast');
      t.textContent = text; t.classList.add('show');
      clearTimeout(this.toastT); this.toastT = setTimeout(() => t.classList.remove('show'), 2600);
    },

    playing() { const i = this.info; return i && (i.status === 'playing' || i.status === 'countdown') && now() >= i.startAt && now() < i.endAt && !this.finishedAt; },
    word() { return this.info && this.info.words ? this.info.words[this.idx] : null; },

    onInput() {
      if (!this.playing()) { $('lsInput').value = ''; return; }
      const inp = $('lsInput');
      const w = this.word();
      if (!w) return;
      // 띄어쓰기 없는 단어는 Space로 넘어감 (한글 조합 중에도 동작하도록 input에서 처리)
      if (!w.includes(' ') && / $/.test(inp.value)) { this.submit(inp.value.trim()); return; }
      if (!Hangul.isPrefix(Hangul.decompose(inp.value), Hangul.decompose(w))) this.dirtyWord = true;
      this.render(); this.push();
    },
    submit(val) {
      const w = this.word();
      const inp = $('lsInput');
      if (!w || !val) { inp.value = ''; return; }
      if (val !== w) {
        this.errors++; this.combo = 0; this.dirtyWord = true;
        inp.value = val; inp.classList.remove('shake'); void inp.offsetWidth; inp.classList.add('shake');
        this.render(); this.push(); return;
      }
      const j = jamoLen(w);
      this.jamo += j; this.idx++;
      if (this.info.mode === 'raid') this.dmg += j;
      this.combo = this.dirtyWord ? 0 : this.combo + 1;
      this.best = Math.max(this.best, this.combo);
      this.dirtyWord = false;
      inp.value = '';
      if (this.info.mode === 'race' && this.idx >= this.info.words.length) { this.finishedAt = now(); if (typeof Sound !== 'undefined' && Sound.levelUp) Sound.levelUp(); }
      if (this.info.mode === 'raid' && this.idx >= this.info.words.length) this.idx = 0;
      if (this.info.mode === 'raid' && this.combo > 0 && this.combo % COMBO_ATTACK === 0) this.attack();
      this.render(); this.push(true);
    },
    attack() {
      const ps = arr(this.players);
      const rs = raidState(this.info, ps, this.events);
      const mine = this.me && this.me.team;
      const others = Object.values(rs).filter(t => t.team.id !== mine && t.members.length && t.hp > 0);
      if (!others.length) return;
      const target = others.sort((a, b) => a.pct - b.pct)[0];   // 우리 팀을 가장 위협하는(이기고 있는) 팀
      const type = this.attacks % 2 === 0 ? 'fog' : 'shield';
      this.attacks++;
      db.ref(`rooms/${this.code}/events`).push({ type, to: target.team.id, from: uid, fromName: this.me.name, fromTeam: mine, at: TS() });
      this.toast(`⚡ 콤보 ${this.combo}! ${target.team.name}에 ${type === 'fog' ? '🌫️ 안개' : '🛡️ 보스 방패'} 공격!`);
    },
    cpm() {
      const i = this.info;
      if (!i || !i.startAt || now() < i.startAt) return 0;
      const ms = (this.finishedAt || Math.min(now(), i.endAt)) - i.startAt;
      return ms > 1000 ? Math.round(this.jamo / (ms / 60000)) : 0;
    },
    partial() {
      const w = this.word(); if (!w) return 0;
      const a = Hangul.decompose($('lsInput').value), b = Hangul.decompose(w);
      let k = 0; while (k < a.length && a[k] === b[k]) k++;
      return k;
    },
    push(force) {
      if (!this.code) return;
      const go = () => {
        this.lastPush = Date.now();
        db.ref(`rooms/${this.code}/players/${uid}`).update({
          jamo: this.jamo + (this.finishedAt ? 0 : this.partial()), done: this.idx,
          cpm: this.cpm(), errors: this.errors, acc: Math.round(this.idx / Math.max(1, this.idx + this.errors) * 100),
          finishedAt: this.finishedAt || 0, dmg: this.dmg, combo: this.combo, best: this.best, online: true,
          round: this.round, jamoDone: this.jamo
        }).catch(() => {});
      };
      clearTimeout(this.pushTimer);
      if (force || Date.now() - this.lastPush > 400) go();
      else this.pushTimer = setTimeout(go, 400);
    },

    render() {
      const info = this.info;
      if (!info || !this.code) return;
      const st = info.status;
      const ps = arr(this.players);
      const myTeam = this.me && teamOf(this.me.team);
      $('lsHead').textContent = `방 ${this.code} · ${MODE_NAME[info.mode]} · ${info.label} · ${DIFF_NAME[info.diff]}`;
      const who = $('lsWho');
      who.textContent = `${(this.me && this.me.name) || safeName()}${myTeam ? ' · ' + myTeam.name : ''}`;
      who.style.color = myTeam ? myTeam.color : '';
      const show = id => ['lsWait', 'lsCount', 'lsPlay', 'lsEnd'].forEach(x => $(x).classList.toggle('hidden', x !== id));
      if (st === 'lobby') {
        show('lsWait');
        $('lsWaitText').textContent = `참가 완료! 선생님이 시작하기를 기다려요 · 지금 ${ps.length}명`;
        const key = JSON.stringify(ps.map(p => [p.id, p.name, p.team]));
        if (key !== this.lobbyKey) {
          this.lobbyKey = key;
          let chips = $('lsWait').querySelector('.ls-chips');
          if (!chips) { chips = el('div', 'ls-chips'); $('lsWait').appendChild(chips); }
          chips.textContent = '';
          ps.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0)).forEach(p => {
            const t = teamOf(p.team);
            const c = el('span', 'ls-chip' + (p.id === uid ? ' me' : ''), p.name || '');
            if (t) { c.style.background = t.color; c.style.color = '#fff'; c.style.borderColor = t.color; }
            chips.appendChild(c);
          });
        }
        return;
      }
      if ((st === 'countdown' || st === 'playing') && now() < info.startAt) {
        show('lsCount');
        const n = Math.ceil((info.startAt - now()) / 1000);
        $('lsCount').textContent = n > 3 ? '준비!' : String(n);
        return;
      }
      if (st === 'ended' || now() >= info.endAt || this.finishedAt) {
        if (st !== 'ended' && this.finishedAt) { show('lsEnd'); this.renderEnd(ps, true); return; }
        if (st === 'ended') { show('lsEnd'); this.renderEnd(ps, false); return; }
        show('lsEnd'); $('lsEnd').textContent = '시간 끝! 결과를 기다려요…'; return;
      }
      show('lsPlay');
      $('lsClock').textContent = fmtTime(info.endAt - now());
      // 단어 표시 (안개면 초성만)
      const w = this.word() || '';
      const box = $('lsWord');
      box.textContent = '';
      const fog = now() < this.fogUntil;
      box.classList.toggle('fog', fog);
      const typed = $('lsInput').value;
      const shown = fog ? hintOf(w, 0) : w;
      const ta = Hangul.decompose(typed), wa = Hangul.decompose(w);
      let ok = 0; while (ok < ta.length && ta[ok] === wa[ok]) ok++;
      const okChars = Hangul.charsCovered(w, ok);
      [...shown].forEach((ch, i) => { const s = el('span', i < okChars ? 'ok' : '', ch); box.appendChild(s); });
      $('lsInput').classList.toggle('bad', ok < ta.length);
      $('lsNext').textContent = (info.words || []).slice(this.idx + 1, this.idx + 4).join('   ');
      $('lsStat').textContent = `${this.cpm()}타 · 콤보 ${this.combo}`;
      const side = $('lsSide');
      side.textContent = '';
      if (info.mode === 'race') this.renderRaceSide(side, info, ps);
      else this.renderRaidSide(side, info, ps, myTeam);
    },
    // 레이스: 친구들과 함께 달리는 작은 트랙 (1~3위 + 내 앞뒤 친구)
    renderRaceSide(side, info, ps) {
      const total = info.words.reduce((s, x) => s + jamoLen(x), 0) || 1;
      const mine = this.jamo + this.partial();
      const list = ps.map(p => p.id === uid ? { ...p, jamo: mine, done: this.idx } : p);
      const ranked = raceRank(list);
      const meIdx = ranked.findIndex(p => p.id === uid);
      side.append(el('div', 'ls-big', `${meIdx + 1 || '-'}위 / ${ps.length}명`));
      const ahead = meIdx > 0 ? ranked[meIdx - 1] : null;
      if (ahead) {
        const gap = Math.max(1, (ahead.done || 0) - this.idx);
        side.append(el('div', 'ls-sub', `앞의 ${ahead.name || '친구'}까지 ${(ahead.done || 0) > this.idx ? gap + '단어' : '조금만 더!'} 💨`));
      } else if (ps.length > 1) side.append(el('div', 'ls-sub', '내가 1등! 계속 달려요 🔥'));
      const show = new Set([0, 1, 2, meIdx - 1, meIdx, meIdx + 1].filter(i => i >= 0 && i < ranked.length));
      const track = el('div', 'ls-track');
      let prev = -1;
      for (const i of [...show].sort((a, b) => a - b)) {
        if (prev >= 0 && i > prev + 1) track.appendChild(el('div', 'ls-gap', '⋮'));
        prev = i;
        const p = ranked[i];
        const pct = p.finishedAt ? 100 : Math.min(100, (p.jamo || 0) / total * 100);
        const row = el('div', 'ls-lane' + (p.id === uid ? ' me' : '') + (i < 3 ? ' top' + (i + 1) : ''));
        const lane = el('div', 'ls-lane-track');
        const fill = el('div', 'ls-lane-fill'); fill.style.width = pct + '%';
        const dot = el('img', 'ls-runner'); dot.src = 'img/mascot.webp'; dot.alt = ''; dot.style.left = `calc(${pct}% - ${pct * 0.26}px)`;
        lane.append(fill, dot);
        row.append(el('span', 'ls-rank', String(i + 1)), el('span', 'ls-name', p.id === uid ? `${p.name || '나'} (나)` : p.name || ''), lane,
          el('span', 'ls-done', p.finishedAt ? '🏁' : `${p.done || 0}/${info.words.length}`));
        track.appendChild(row);
      }
      side.appendChild(track);
    },
    // 레이드: 팀별 보스 체력 + 우리 팀 공격 순위 + 최근 방해 공격
    renderRaidSide(side, info, ps, myTeam) {
      const rs = raidState(info, ps, this.events);
      const teams = Object.values(rs).sort((a, b) => a.pct - b.pct);
      teams.forEach((t, i) => {
        const isMine = myTeam && t.team.id === myTeam.id;
        const r = el('div', 'ls-team' + (isMine ? ' mine' : ''));
        r.style.setProperty('--tc', t.team.color);
        const bar = el('div', 'ls-bar'); const f = el('div', 'ls-bar-fill'); f.style.width = (t.pct * 100) + '%'; bar.appendChild(f);
        bar.appendChild(el('span', 'ls-bar-text', t.hp <= 0 ? '처치! 💥' : `👾 보스 체력 ${t.hp}${t.shield ? ` (🛡️+${t.shield})` : ''}`));
        r.append(el('span', '', `${i + 1}. ${t.team.name}${isMine ? ' (우리)' : ''}`), bar);
        side.appendChild(r);
      });
      const g = el('div', 'ls-gauge'); const gf = el('div', 'ls-gauge-fill'); gf.style.width = (this.combo % COMBO_ATTACK) / COMBO_ATTACK * 100 + '%'; g.appendChild(gf);
      side.append(el('div', 'ls-sub', `내 공격 ${this.dmg} · 방해 공격까지 ${COMBO_ATTACK - (this.combo % COMBO_ATTACK)}단어`), g);
      const cols = el('div', 'ls-cols');
      if (myTeam && rs[myTeam.id]) {
        const box = el('div', 'ls-mini'); box.style.setProperty('--tc', myTeam.color);
        box.appendChild(el('b', '', `⚔️ 우리 팀 공격 순위`));
        const ol = el('ol');
        [...rs[myTeam.id].members].map(p => p.id === uid ? { ...p, dmg: this.dmg } : p)
          .sort((a, b) => (b.dmg || 0) - (a.dmg || 0)).slice(0, 6).forEach(p => {
            const li = el('li', p.id === uid ? 'me' : ''); li.append(el('span', '', p.name || ''), el('b', '', String(p.dmg || 0))); ol.appendChild(li);
          });
        box.appendChild(ol); cols.appendChild(box);
      }
      const feed = el('div', 'ls-mini');
      feed.appendChild(el('b', '', '⚡ 최근 방해 공격'));
      const evs = arr(this.events).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 4);
      if (!evs.length) feed.appendChild(el('div', 'ls-sub', '아직 없어요'));
      evs.forEach(e => {
        const from = teamOf(e.fromTeam), to = teamOf(e.to);
        const hit = myTeam && e.to === myTeam.id;
        feed.appendChild(el('div', 'ls-ev' + (hit ? ' hit' : ''), `${e.fromName}(${from ? from.name.replace(' 팀', '') : ''}) → ${to ? to.name : ''} ${e.type === 'fog' ? '🌫️' : '🛡️'}`));
      });
      cols.appendChild(feed);
      side.appendChild(cols);
    },
    renderEnd(ps, waiting) {
      const box = $('lsEnd');
      box.textContent = '';
      const info = this.info;
      if (info.mode === 'race') {
        const ranked = info.status === 'ended' && info.results ? info.results.ranking : raceRank(ps).map(p => p.id);
        const r = ranked.indexOf(uid) + 1;
        box.append(el('div', 'ls-big', waiting ? '🏁 완주!' : `${r}위 / ${ranked.length}명`),
          el('div', '', `${this.cpm()}타 · ${this.idx}단어 · 오타 ${this.errors}번`));
      } else {
        const res = info.results || {};
        const myTeam = this.me && teamOf(this.me.team);
        const win = teamOf((res.teams || [])[0]);
        box.append(el('div', 'ls-big', win ? (myTeam && win.id === myTeam.id ? `🏆 우리 ${win.name} 우승!` : `${win.name} 우승`) : '경기 끝'),
          el('div', '', `내 공격 ${this.dmg} · 최고 콤보 ${this.best} · 방해 공격 ${this.attacks}번`));
      }
      box.appendChild(el('div', 'ls-sub', waiting ? '다른 친구들을 기다려요…' : '📺 선생님 화면(TV)에서 시상대를 보세요!'));
    }
  };

  /* ───────────── 화면 연결 ───────────── */
  function bind() {
    $('liveJoinBtn').addEventListener('click', () => Player.join().catch(e => alert(e.message)));
    const inp = $('lsInput');
    let pendingEnter = false;
    inp.addEventListener('input', () => Player.onInput());
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (e.isComposing || e.keyCode === 229) { pendingEnter = true; return; }
      Player.submit(inp.value.trim());
    });
    inp.addEventListener('compositionend', () => { if (pendingEnter) { pendingEnter = false; setTimeout(() => Player.submit(inp.value.trim()), 0); } });
    inp.addEventListener('paste', e => e.preventDefault());
    $('liveScreen').addEventListener('click', () => { if (Player.playing()) inp.focus(); });
    $('lsLeave').addEventListener('click', () => { if (confirm('대결에서 나갈까요?')) Player.leave(); });
  }
  bind();
  Player.watchCurrent();   // 배포 설정(class-wordsets.js)이 먼저 불러와졌으면 바로 연결 (늦게 오면 index.html에서 다시 부름)

  return {
    TEAMS, config, connect, testConfig, buildWords, raceRank, raidState,
    openHost: () => Host.open(), watchCurrent: () => Player.watchCurrent(),
    Host, Player, get uid() { return uid; }
  };
})();
