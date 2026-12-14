/* 타자 연습 — 과학 문장으로 기본 실력 키우기 (분당 타수·정확도)
 * index.html의 본 스크립트(Hangul, Scores, Board, startScreen) 뒤에 불러옵니다. */
'use strict';

const PRACTICE_SENTENCES = {
  ko: [
    '지구는 하루에 한 바퀴씩 스스로 돌아요.',
    '지구가 자전하기 때문에 낮과 밤이 생깁니다.',
    '지구는 일 년에 한 바퀴 태양 주위를 공전합니다.',
    '달은 스스로 빛을 내지 못하고 햇빛을 반사합니다.',
    '달의 모양은 약 한 달을 주기로 바뀝니다.',
    '식물은 빛을 받아 광합성으로 양분을 만듭니다.',
    '광합성은 주로 잎의 엽록체에서 일어납니다.',
    '뿌리에서 흡수한 물은 물관을 통해 이동합니다.',
    '잎의 기공을 통해 물이 수증기로 빠져나갑니다.',
    '모든 생물은 세포로 이루어져 있습니다.',
    '산소는 다른 물질이 타는 것을 도와줍니다.',
    '이산화탄소는 불을 끄는 소화기에 쓰입니다.',
    '공기는 질소와 산소 등 여러 기체의 혼합물입니다.',
    '기체에 압력을 가하면 부피가 작아집니다.',
    '온도가 높아지면 기체의 부피는 커집니다.',
    '물은 얼음, 물, 수증기의 세 가지 상태로 존재합니다.',
    '물이 끓으면 수증기가 되어 공기 중으로 날아갑니다.',
    '화산이 폭발하면 용암과 화산재가 나옵니다.',
    '마그마가 식어서 굳으면 화성암이 됩니다.',
    '지진이 나면 책상 아래로 들어가 머리를 보호해요.',
    '퇴적암에서는 옛날 생물의 화석을 볼 수 있습니다.',
    '자석의 같은 극끼리는 서로 밀어냅니다.',
    '자석의 다른 극끼리는 서로 끌어당깁니다.',
    '전기 회로에서 전지를 직렬로 연결하면 전구가 더 밝아요.',
    '전자석은 전류가 흐를 때만 자석의 성질을 띱니다.',
    '빛은 공기에서 물로 들어갈 때 꺾여서 나아갑니다.',
    '볼록 렌즈는 햇빛을 한 곳으로 모을 수 있습니다.',
    '소리는 물체가 떨릴 때 생겨납니다.',
    '소리는 공기뿐 아니라 물과 고체를 통해서도 전달됩니다.',
    '용액의 진하기는 물에 녹은 용질의 양에 따라 달라요.',
    '산성 용액은 푸른색 리트머스 종이를 붉게 바꿉니다.',
    '염기성 용액에 페놀프탈레인을 넣으면 붉게 변합니다.',
    '물체가 탈 때에는 탈 물질, 산소, 발화점 이상의 온도가 필요해요.',
    '우리 몸의 심장은 혈액을 온몸으로 보냅니다.',
    '폐에서는 산소를 받아들이고 이산화탄소를 내보냅니다.',
    '음식물은 소화 기관을 거치며 잘게 분해됩니다.',
    '생태계에서 생산자는 스스로 양분을 만듭니다.',
    '먹이 사슬은 생물 사이의 먹고 먹히는 관계입니다.',
    '구름은 작은 물방울이나 얼음 알갱이가 모인 것입니다.',
    '계절이 바뀌는 까닭은 지구가 자전축이 기울어진 채 공전하기 때문이에요.',
    '태양계에서 가장 큰 행성은 목성입니다.',
    '별자리는 밤하늘의 별들을 이어 이름을 붙인 것입니다.'
  ],
  en: [
    'The Earth spins around once every day.',
    'Day and night happen because the Earth rotates.',
    'The Earth travels around the Sun once a year.',
    'The Moon does not make its own light.',
    'The shape of the Moon changes about every month.',
    'Plants use sunlight to make their own food.',
    'Leaves take in carbon dioxide from the air.',
    'Roots take in water from the soil.',
    'All living things are made of cells.',
    'Oxygen helps things burn.',
    'We breathe in oxygen and breathe out carbon dioxide.',
    'Water can be a solid, a liquid, or a gas.',
    'Ice melts into water when it gets warm.',
    'Water boils and turns into steam.',
    'Clouds are made of tiny drops of water.',
    'Rain, snow, and hail fall from clouds.',
    'A volcano can send out hot lava and ash.',
    'An earthquake makes the ground shake.',
    'Fossils show us plants and animals from long ago.',
    'Magnets pull on things made of iron.',
    'Opposite poles of a magnet attract each other.',
    'Like poles of a magnet push each other away.',
    'Electricity flows through a closed circuit.',
    'A switch can open or close a circuit.',
    'Light travels in straight lines.',
    'A mirror reflects light.',
    'A lens can bend light and make things look bigger.',
    'Sound is made when something vibrates.',
    'Sound travels through air, water, and solids.',
    'Gravity pulls everything toward the ground.',
    'A force is a push or a pull.',
    'Friction slows down moving objects.',
    'The heart pumps blood around the body.',
    'Our lungs help us breathe.',
    'Bones help hold up our body.',
    'Food is broken down in the stomach.',
    'A food chain shows who eats whom.',
    'Bees carry pollen from flower to flower.',
    'Seeds need water, air, and warmth to grow.',
    'Jupiter is the largest planet in our solar system.',
    'The Sun is a star at the center of our solar system.',
    'Scientists ask questions and test their ideas.'
  ]
};

// ── 연습용 키보드 안내: 다음에 눌러야 할 키와 손가락을 자판·양손 그림으로 보여 줌 (한컴 타자연습처럼) ──
const PracticeKeys = (() => {
  const { ROWS, KO, KO_SHIFT, FINGER, NAMES, REV } = Keyboard.maps;
  const EXTRA = { ',': 5, '.': 6, '/': 7 };            // 셋째 줄 오른쪽 문장부호
  const FING = { ...FINGER, ...EXTRA, space: 8, bksp: 7, enter: 7 };
  const FILL = ['#eadbd6', '#e9e2cf', '#dfe6d3', '#d6e3e3', '#d9dfec', '#e3dbea', '#ecdbe4', '#e6e2dc', '#f1ece2'];
  const board = document.getElementById('prBoard');
  const keyEls = {};
  let lang = 'ko';

  const mk = (cls, key, text) => {
    const d = document.createElement('div');
    d.className = `pk-key ${cls}`;
    if (text) d.textContent = text;
    if (key) keyEls[key] = d;
    return d;
  };
  function build() {
    board.textContent = '';
    ROWS.forEach((row, ri) => {
      const r = document.createElement('div');
      r.className = 'pk-row';
      if (ri === 2) r.appendChild(mk('wide f0', 'shiftL', 'Shift'));
      for (const k of row) r.appendChild(mk(`f${FINGER[k]}` + (k === 'f' || k === 'j' ? ' home' : ''), k));
      if (ri === 0) r.appendChild(mk('wide f7', 'bksp', '← 지우기'));
      if (ri === 1) r.appendChild(mk('wide f7', 'enter', 'Enter'));
      if (ri === 2) { for (const k in EXTRA) r.appendChild(mk(`f${EXTRA[k]}`, k, k)); r.appendChild(mk('wide f7', 'shiftR', 'Shift')); }
      board.appendChild(r);
    });
    const r = document.createElement('div');
    r.className = 'pk-row';
    r.appendChild(mk('space f8', 'space', '스페이스 (엄지)'));
    board.appendChild(r);
    label();
  }
  function label() {
    for (const row of ROWS) for (const k of row) {
      const d = keyEls[k];
      d.textContent = '';
      d.append(lang === 'ko' ? KO[k] : k.toUpperCase());
      const sub = lang === 'ko' ? (KO_SHIFT[k] ? `${KO_SHIFT[k]} ${k.toUpperCase()}` : k.toUpperCase()) : '';
      if (sub) { const sm = document.createElement('small'); sm.textContent = sub; d.appendChild(sm); }
    }
  }

  // 손 그림: 왼손 기준 좌표, 오른손은 좌우 뒤집기. ids = [새끼, 약, 가운뎃, 집게, 엄지]
  const FINGERS = [[12, 46], [37, 22], [62, 12], [87, 24]];   // [x, top]
  function drawHand(svg, ids, mirror) {
    const ns = 'http://www.w3.org/2000/svg';
    svg.textContent = '';
    const g = document.createElementNS(ns, 'g');
    if (mirror) g.setAttribute('transform', 'translate(150 0) scale(-1 1)');
    const add = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const a in attrs) e.setAttribute(a, attrs[a]); g.appendChild(e); return e; };
    FINGERS.forEach(([x, top], i) => add('rect', { x, y: top, width: 22, height: 96 - top, rx: 11, class: 'fg', 'data-f': ids[i], fill: FILL[ids[i]] }));
    add('rect', { x: 108, y: 78, width: 22, height: 54, rx: 11, class: 'fg', 'data-f': ids[4], fill: FILL[8], transform: 'rotate(-38 119 105)' });
    add('rect', { x: 10, y: 78, width: 104, height: 58, rx: 20, class: 'palm' });
    svg.appendChild(g);
    const t = document.createElementNS(ns, 'text');
    t.setAttribute('x', 75); t.setAttribute('y', 114);
    t.textContent = mirror ? '오른손' : '왼손';
    svg.appendChild(t);
  }
  build();
  drawHand(document.getElementById('prHandL'), [0, 1, 2, 3, 8], false);
  drawHand(document.getElementById('prHandR'), [7, 6, 5, 4, 8], true);

  // 글자 → 누를 키 정보
  function lookup(c) {
    if (c === ' ') return { key: 'space', shift: false, show: '띄어쓰기' };
    if (c === '\n') return { key: 'enter', shift: false, show: 'Enter' };
    if (c === '\b') return { key: 'bksp', shift: false, show: '지우기' };
    if (EXTRA[c] !== undefined) return { key: c, shift: false, show: c };
    if (c === '?') return { key: '/', shift: true, show: '?' };
    if (/^[A-Z]$/.test(c)) return { key: c.toLowerCase(), shift: true, show: c };
    const r = REV[c];
    return r ? { key: r.key, shift: r.shift, show: c } : null;
  }
  const fingerName = f => f === 8 ? '엄지손가락' : NAMES[f];

  // 목표 문장 / 입력을 자모(영문은 글자) 단위로 — 대소문자는 살려 둠
  const seq = str => [...str].flatMap(ch => /[가-힣ㄱ-ㅣ]/.test(ch) ? Hangul.decompose(ch) : [ch]);

  function show(target, typed, done) {
    const tg = seq(target), ty = seq(typed);
    let i = 0;
    while (i < ty.length && ty[i] === tg[i]) i++;
    const wrong = i < ty.length;
    const c = done ? null : wrong ? '\b' : (i < tg.length ? tg[i] : '\n');
    const info = c && lookup(c);
    const want = c && /[a-zA-Z]/.test(c) ? 'en' : c && /[ㄱ-ㅣ]/.test(c) ? 'ko' : lang;
    if (want !== lang) { lang = want; label(); }
    for (const k in keyEls) keyEls[k].classList.remove('on', 'shift-on', 'err');
    document.querySelectorAll('#prKbd .fg').forEach(f => f.classList.remove('on', 'shift'));
    const tip = document.getElementById('prTip');
    tip.textContent = '';
    if (!info) return;
    const f = FING[info.key];
    keyEls[info.key].classList.add(wrong ? 'err' : 'on');
    if (wrong) keyEls.bksp.classList.add('on');
    document.querySelectorAll(`#prKbd .fg[data-f="${f}"]`).forEach(e => e.classList.add('on'));
    let extra = '';
    if (info.shift) {
      const left = f <= 3;
      keyEls[left ? 'shiftR' : 'shiftL'].classList.add('shift-on');
      document.querySelectorAll(`#prKbd .fg[data-f="${left ? 7 : 0}"]`).forEach(e => e.classList.add('shift'));
      extra = ` + ${left ? '오른손' : '왼손'} 새끼손가락으로 Shift 누르기`;
    }
    const b = document.createElement('b');
    b.textContent = wrong ? '틀린 글자가 있어요!' : info.show;
    if (wrong) tip.append(b, ` ← 지우기(Backspace)를 ${fingerName(7)}으로 눌러 고쳐요`);
    else if (c === '\n') tip.append('문장 끝! ', b, ` 키를 ${fingerName(7)}으로`);
    else tip.append('다음 ', b, ` · ${fingerName(f)}${extra}`);
  }

  const KEY = 'typingPracticeKbd';
  const btn = document.getElementById('prKbdBtn');
  const on = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } };
  const sync = () => {
    btn.textContent = `키보드 안내: ${on() ? '켬' : '끔'}`;
    document.getElementById('prKbd').classList.toggle('off', !on());
  };
  btn.addEventListener('click', () => {
    try { localStorage.setItem(KEY, on() ? 'off' : 'on'); } catch (e) { /* 저장 불가 */ }
    sync();
  });
  sync();
  return { show, seq };
})();

const Practice = (() => {
  const ROUND = 10;   // 한 판에 치는 문장 수
  const LABEL = { ko: '한글 문장', en: '영어 문장' };
  const $ = id => document.getElementById(id);
  const screen = $('practiceScreen');
  const input = $('prInput');
  const jamoLen = s => Hangul.decompose(s).length;
  const safeGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const safeSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 저장 불가 */ } };

  const st = { lang: 'ko', list: [], idx: 0, start: 0, done: [], pendingEnter: false, lastFinish: 0, timer: null };

  function shuffle(a) {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
    return b;
  }

  // 입력과 목표 문장 비교 → 글자별 상태(ok/bad/now)와 맞게 친 자모 수
  function compare(typed, target) {
    const marks = [];
    let okJamo = 0, okChars = 0;
    for (let i = 0; i < typed.length; i++) {
      const t = typed[i], g = target[i];
      if (t === g) { marks.push('ok'); okJamo += jamoLen(g); okChars++; continue; }
      // 마지막 글자가 한글 조합 중이면(예: '가나'를 치다 '간') 아직 틀린 게 아님
      if (i === typed.length - 1 && g !== undefined &&
          Hangul.isPrefix(Hangul.decompose(t), Hangul.decompose(target.slice(i, i + 2)))) {
        marks.push('now'); okJamo += jamoLen(t); continue;
      }
      marks.push('bad');
    }
    return { marks, okJamo, okChars, wrong: marks.filter(m => m === 'bad').length };
  }

  const cpmOf = (jamo, ms) => ms > 300 ? Math.round(jamo / (ms / 60000)) : 0;

  function totals() {
    let jamo = 0, ms = 0, ok = 0, all = 0, best = 0;
    for (const d of st.done) { jamo += d.jamo; ms += d.ms; ok += d.ok; all += d.all; best = Math.max(best, d.cpm); }
    return { avg: cpmOf(jamo, ms), best, acc: all ? Math.round(ok / all * 100) : 100, ms };
  }

  function renderTarget() {
    const target = st.list[st.idx] || '';
    const { marks } = compare(input.value, target);
    const box = $('prTarget');
    box.textContent = '';
    [...target].forEach((ch, i) => {
      const s = document.createElement('span');
      s.textContent = ch;
      if (marks[i]) s.className = marks[i];
      else if (i === input.value.length) s.className = 'cursor';
      box.appendChild(s);
    });
    $('prNext').textContent = st.list[st.idx + 1] ? `다음: ${st.list[st.idx + 1]}` : '마지막 문장이에요!';
    PracticeKeys.show(target, input.value, !target);
  }

  function renderStats() {
    const target = st.list[st.idx] || '';
    const now = st.start ? cpmOf(compare(input.value, target).okJamo, performance.now() - st.start) : 0;
    const t = totals();
    $('prNow').textContent = now;
    $('prAvg').textContent = t.avg;
    $('prBest').textContent = t.best;
    $('prAcc').textContent = `${t.acc}%`;
    $('prProg').textContent = `${Math.min(st.idx + 1, ROUND)} / ${ROUND}`;
    $('prRecord').textContent = safeGet(`typingPracticeBest_${st.lang}`) || '-';
  }

  function begin(lang = st.lang) {
    st.lang = lang;
    st.list = shuffle(PRACTICE_SENTENCES[lang]).slice(0, ROUND);
    st.idx = 0; st.start = 0; st.done = []; st.pendingEnter = false;
    document.querySelectorAll('#prLangRow .btn').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    $('prPlay').style.display = '';
    $('prResult').style.display = 'none';
    $('prKbd').classList.remove('fin');
    input.value = '';
    input.lang = lang === 'ko' ? 'ko' : 'en';
    renderTarget(); renderStats();
    input.focus();
  }

  function finishSentence() {
    const nowT = performance.now();
    if (nowT - st.lastFinish < 200 || !input.value.trim() || !st.start) return;
    st.lastFinish = nowT;
    const target = st.list[st.idx];
    const ms = nowT - st.start;
    const c = compare(input.value, target);
    // 정확도: 맞게 친 글자 / (문장 길이와 친 길이 중 긴 쪽) — 덜 친 글자, 더 친 글자 모두 감점
    const all = Math.max(target.length, input.value.length);
    st.done.push({ jamo: c.okJamo, ms, ok: c.okChars, all, cpm: cpmOf(c.okJamo, ms) });
    st.idx++; st.start = 0;
    input.value = '';
    if (st.idx >= st.list.length) return showResult();
    renderTarget(); renderStats();
  }

  function showResult() {
    const t = totals();
    $('prPlay').style.display = 'none';
    $('prResult').style.display = '';
    PracticeKeys.show('', '', true);
    $('prKbd').classList.add('fin');
    $('prResAvg').textContent = t.avg;
    $('prResBest').textContent = t.best;
    $('prResAcc').textContent = `${t.acc}%`;
    $('prResTime').textContent = `${Math.round(t.ms / 1000)}초`;
    const key = `typingPracticeBest_${st.lang}`;
    const prev = Number(safeGet(key)) || 0;
    const msg = $('prResMsg');
    if (t.acc < 90) msg.textContent = '정확도가 90%보다 낮으면 최고 기록에 넣지 않아요. 빠르기보다 정확하게 쳐 보세요!';
    else if (t.avg > prev) { safeSet(key, String(t.avg)); msg.textContent = prev ? `🎉 내 최고 기록 경신! (이전 ${prev}타)` : '🎉 첫 기록이 저장됐어요!'; }
    else msg.textContent = `내 최고 기록은 ${prev}타예요. 조금만 더 힘내요!`;
    renderStats();
    submitOnline(t);
    $('prAgain').focus();
  }

  // 점수 공유가 켜져 있으면 '타자 연습 · 한글 문장' 순위판에 평균 타수로 기록
  function submitOnline(t) {
    const line = $('prRank');
    const boardBtn = $('prBoardBtn');
    line.textContent = '';
    boardBtn.style.display = 'none';
    if (!Scores.url() || t.avg <= 0) return;
    const set = `타자 연습 · ${LABEL[st.lang]}`;
    boardBtn.dataset.set = set;
    const rec = { action: 'submit', set, score: t.avg, cpm: t.avg, acc: t.acc, level: 0,
                  title: `연습 최고 ${t.best}타`, combo: 0, time: Math.round(t.ms / 1000) };
    const name = Scores.name();
    if (name) return Scores.submit({ ...rec, name }, line, boardBtn);
    line.textContent = '이름을 넣으면 우리 반 순위에 기록돼요. ';
    const inp = document.createElement('input');
    inp.className = 'ed-input';
    inp.maxLength = 12;
    inp.placeholder = '예: 3번 김민지';
    inp.style.cssText = 'width:150px; margin:6px 6px 0 0;';
    const btn = document.createElement('button');
    btn.className = 'btn primary mini';
    btn.textContent = '기록하기';
    const go = () => {
      const v = inp.value.trim().slice(0, 12);
      if (!v) { inp.focus(); return; }
      safeSet('typingGameName', v);
      $('playerName').value = v;
      Scores.submit({ ...rec, name: v }, line, boardBtn);
    };
    btn.addEventListener('click', go);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    line.append(document.createElement('br'), inp, btn);
  }

  function open() {
    if (!requireName()) return;
    // 오늘의 수업에서 한쪽 언어만 허용했으면 그 언어로 시작
    const plan = TodayPlan.active();
    if (plan && !plan.modes.includes('pr-' + st.lang)) st.lang = st.lang === 'ko' ? 'en' : 'ko';
    startScreen.classList.add('hidden');
    screen.classList.remove('hidden');
    clearInterval(st.timer);
    st.timer = setInterval(() => { if (st.start) renderStats(); }, 250);
    begin(st.lang);
  }
  function close() {
    clearInterval(st.timer);
    screen.classList.add('hidden');
    startScreen.classList.remove('hidden');
  }

  input.addEventListener('input', () => {
    if (!st.start && input.value) st.start = performance.now();
    if (!input.value) st.start = 0;   // 다 지우면 그 문장 시간을 처음부터
    renderTarget(); renderStats();
  });
  // 한글 조합 중 Enter는 조합이 끝난 뒤에 처리
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.isComposing || e.keyCode === 229) { st.pendingEnter = true; return; }
    finishSentence();
  });
  input.addEventListener('compositionend', () => {
    if (!st.pendingEnter) return;
    st.pendingEnter = false;
    setTimeout(finishSentence, 0);
  });
  input.addEventListener('paste', e => e.preventDefault());
  $('prTarget').addEventListener('click', () => input.focus());

  document.querySelectorAll('#prLangRow .btn').forEach(b => b.addEventListener('click', () => { if (TodayPlan.allowed('pr-' + b.dataset.lang)) begin(b.dataset.lang); }));
  $('practiceBtn').addEventListener('click', open);
  $('prRestart').addEventListener('click', () => begin());
  $('prAgain').addEventListener('click', () => begin());
  $('prExit').addEventListener('click', close);
  $('prExit2').addEventListener('click', close);
  $('prBoardBtn').addEventListener('click', e => Board.open(e.currentTarget.dataset.set));

  return { open, close, begin, compare };
})();
