/* 小学英语背单词 · 小工具版（离线运行，数据内嵌） */
(function () {
  'use strict';

  var BOOKS = window.WORD_BOOKS || [];
  var view = document.getElementById('view');
  var tabbar = document.getElementById('tabbar');

  /* ---------- 存储：优先容器 Storage，不可用时仅内存保留 ---------- */
  var storeOk = false;
  var memStore = {};
  function detectStore() {
    try {
      var mt = window.xhs && window.xhs.miniTool;
      if (mt && typeof mt.setStorage === 'function' && typeof mt.getStorage === 'function') {
        storeOk = true;
      }
    } catch (e) { storeOk = false; }
  }
  function saveState() {
    var data = JSON.stringify(state);
    if (!storeOk) { memStore['wordapp-state'] = data; return Promise.resolve(false); }
    try {
      return Promise.resolve(window.xhs.miniTool.setStorage({ key: 'wordapp-state', data: data }))
        .then(function (res) { return !!res && res.errMsg === 'setStorage:ok'; })
        .catch(function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  }
  function loadState() {
    if (storeOk) {
      try {
        return Promise.resolve(window.xhs.miniTool.getStorage({ key: 'wordapp-state' }))
          .then(function (res) {
            if (res && res.data) { try { return JSON.parse(res.data); } catch (e) { return null; } }
            return null;
          })
          .catch(function () { return null; });
      } catch (e) { return Promise.resolve(null); }
    }
    var raw = memStore['wordapp-state'];
    return Promise.resolve(raw ? safeParse(raw) : null);
  }
  function safeParse(s) { try { return JSON.parse(s); } catch (e) { return null; } }

  /* ---------- 状态 ---------- */
  function emptyTotals() {
    return { learn: 0, qT: 0, qC: 0, dT: 0, dC: 0, sT: 0, sC: 0, sessions: 0 };
  }
  var state = {
    learned: {},
    favs: [],
    wrong: [],
    days: {},
    totals: emptyTotals(),
    sound: true
  };

  function todayKey() {
    var d = new Date();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }
  function dayBucket() {
    var k = todayKey();
    if (!state.days[k]) state.days[k] = { learn: 0, qT: 0, qC: 0, dT: 0, dC: 0, sT: 0, sC: 0 };
    return state.days[k];
  }
  function recordAnswer(kind, correct) {
    var d = dayBucket();
    var t = state.totals;
    if (kind === 'quiz') { d.qT++; d.qC += correct ? 1 : 0; t.qT++; t.qC += correct ? 1 : 0; }
    else if (kind === 'dict') { d.dT++; d.dC += correct ? 1 : 0; t.dT++; t.dC += correct ? 1 : 0; }
    else if (kind === 'spell') { d.sT++; d.sC += correct ? 1 : 0; t.sT++; t.sC += correct ? 1 : 0; }
    saveState();
  }
  function recordLearned(delta) {
    if (delta <= 0) return;
    dayBucket().learn += delta;
    state.totals.learn += delta;
    saveState();
  }
  function recordSession() {
    state.totals.sessions++;
    saveState();
  }

  /* ---------- 发音：播放包内合并音频（按起始秒定位），无对应音频时隐藏入口 ---------- */
  var AUDIO = window.WORD_AUDIO || {};
  var voiceEl = null;
  function hasVoice(word) { return !!AUDIO[String(word || '').toLowerCase()]; }
  function speak(word) {
    var ref = AUDIO[String(word || '').toLowerCase()];
    if (!ref) return false;
    var fileName = Array.isArray(ref) ? ref[0] : ref;
    if (!fileName) return false;
    try {
      if (!voiceEl) voiceEl = new Audio();
      var file = './assets/audio/' + fileName;
      var start = Array.isArray(ref) ? (ref[1] || 0) : 0;
      var doPlay = function () {
        try { voiceEl.currentTime = start; } catch (e) { /* 忽略定位失败 */ }
        var p = voiceEl.play();
        if (p && typeof p.catch === 'function') p.catch(function () { /* 播放失败静默 */ });
      };
      if (voiceEl.src.indexOf(fileName) === -1) {
        voiceEl.src = file;
        voiceEl.addEventListener('loadedmetadata', function h() {
          voiceEl.removeEventListener('loadedmetadata', h);
          doPlay();
        });
      } else if (voiceEl.readyState >= 1) {
        doPlay();
      } else {
        voiceEl.addEventListener('loadedmetadata', function h() {
          voiceEl.removeEventListener('loadedmetadata', h);
          doPlay();
        });
      }
      return true;
    } catch (e) { return false; }
  }

  /* ---------- 音效：Web Audio 现场合成，不可用时静默降级 ---------- */
  var audioCtx = null;
  function detectAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = typeof AC === 'function' ? new AC() : null;
    } catch (e) { audioCtx = null; }
  }
  function resumeAudio() {
    if (audioCtx && audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      try { audioCtx.resume(); } catch (e) { /* 忽略 */ }
    }
  }
  function tone(freq, start, dur, type, vol) {
    if (!audioCtx || !state.sound) return;
    try {
      resumeAudio();
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(vol || 0.12, audioCtx.currentTime + start);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + start + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + start);
      osc.stop(audioCtx.currentTime + start + dur + 0.02);
    } catch (e) { /* 音效失败不影响功能 */ }
  }
  function playFlip() { tone(520, 0, 0.07, 'triangle', 0.08); }
  function playRight() { tone(660, 0, 0.1, 'sine', 0.12); tone(880, 0.1, 0.16, 'sine', 0.12); }
  function playWrong() { tone(220, 0, 0.2, 'square', 0.08); }

  /* ---------- 收藏与错词 ---------- */
  function sameWord(a, b) { return a.en === b.en && a.cn === b.cn && a.book === b.book; }
  function isFav(item) {
    for (var i = 0; i < state.favs.length; i++) { if (sameWord(state.favs[i], item)) return true; }
    return false;
  }
  function toggleFav(item) {
    for (var i = 0; i < state.favs.length; i++) {
      if (sameWord(state.favs[i], item)) { state.favs.splice(i, 1); saveState(); return false; }
    }
    state.favs.unshift({ book: item.book, unit: item.unit, en: item.en, cn: item.cn });
    if (state.favs.length > 300) state.favs.length = 300;
    saveState();
    return true;
  }
  function addToWrong(item) {
    for (var i = 0; i < state.wrong.length; i++) {
      if (sameWord(state.wrong[i], item)) return;
    }
    state.wrong.unshift({ book: item.book, unit: item.unit, en: item.en, cn: item.cn });
    if (state.wrong.length > 200) state.wrong.length = 200;
    saveState();
  }
  function removeFromWrong(item) {
    for (var i = 0; i < state.wrong.length; i++) {
      if (sameWord(state.wrong[i], item)) { state.wrong.splice(i, 1); saveState(); return; }
    }
  }

  /* ---------- 工具 ---------- */
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function bookWordCount(b) {
    var n = 0;
    for (var i = 0; i < b.units.length; i++) n += b.units[i].words.length;
    return n;
  }
  function gradeOf(title) { return title.charAt(0) + title.charAt(1) + title.charAt(2); }
  function normAnswer(s) {
    return String(s || '').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
  }
  function bookIndexByTitle(title) {
    for (var i = 0; i < BOOKS.length; i++) { if (BOOKS[i].title === title) return i; }
    return -1;
  }
  function allWordsOfBook(bi) {
    var out = [];
    var b = BOOKS[bi];
    if (!b) return out;
    b.units.forEach(function (u) {
      u.words.forEach(function (w) { out.push({ w: w, u: u, bi: bi }); });
    });
    return out;
  }
  function itemFromPool(p) {
    return { book: BOOKS[p.bi].title, unit: p.u.en, en: p.w.en, cn: p.w.cn };
  }

  /* ---------- 学习页：选年级分册 ---------- */
  function renderHome() {
    clear(view);
    var grades = [];
    BOOKS.forEach(function (b) {
      var g = gradeOf(b.title);
      if (grades.indexOf(g) === -1) grades.push(g);
    });
    grades.forEach(function (g) {
      var block = el('div', 'grade-block');
      block.appendChild(el('div', 'grade-name', g));
      var grid = el('div', 'book-grid');
      BOOKS.forEach(function (b, bi) {
        if (gradeOf(b.title) !== g) return;
        var card = el('button', 'book-card');
        card.type = 'button';
        var t = el('div', 'bc-title', b.title);
        var badge = el('span', 'badge ' + (b.ver === 'new' ? 'new' : 'old'), b.ver === 'new' ? '新版' : '旧版');
        t.appendChild(badge);
        card.appendChild(t);
        var seen = state.learned[bi] || 0;
        card.appendChild(el('div', 'bc-meta', bookWordCount(b) + ' 词 · 已学 ' + seen + ' 词'));
        card.addEventListener('click', function () { renderBook(bi); });
        grid.appendChild(card);
      });
      block.appendChild(grid);
      view.appendChild(block);
    });
    view.appendChild(el('p', 'hint', '词表依据公开教材词汇表整理，四至六年级为旧版词表，具体以学校课本为准。'));
  }

  /* ---------- 学习页：分册单元列表 ---------- */
  function renderBook(bi) {
    clear(view);
    var b = BOOKS[bi];
    var nav = el('div', 'nav-row');
    var back = el('button', 'btn ghost', '← 返回');
    back.type = 'button';
    back.addEventListener('click', renderHome);
    nav.appendChild(back);
    view.appendChild(nav);

    var head = el('div', 'card');
    var ht = el('div', 'bc-title', b.title);
    var badge = el('span', 'badge ' + (b.ver === 'new' ? 'new' : 'old'), b.ver === 'new' ? '新版教材' : '旧版词表');
    ht.appendChild(badge);
    head.appendChild(ht);
    head.appendChild(el('div', 'bc-meta', '共 ' + b.units.length + ' 个单元 · ' + bookWordCount(b) + ' 词'));
    view.appendChild(head);

    view.appendChild(el('div', 'sec-title', '单元列表'));
    b.units.forEach(function (u, ui) {
      var row = el('button', 'unit-row');
      row.type = 'button';
      var left = el('div');
      left.appendChild(el('div', 'ur-en', u.en));
      left.appendChild(el('div', 'ur-cn', u.cn));
      row.appendChild(left);
      row.appendChild(el('span', 'ur-count', u.words.length + ' 词'));
      row.addEventListener('click', function () { renderCards(bi, ui); });
      view.appendChild(row);
    });
  }

  /* ---------- 学习页：单词卡片 ---------- */
  function renderCards(bi, ui) {
    clear(view);
    var b = BOOKS[bi];
    var u = b.units[ui];
    var idx = 0;

    var nav = el('div', 'nav-row');
    var back = el('button', 'btn ghost', '← 单元列表');
    back.type = 'button';
    back.addEventListener('click', function () { renderBook(bi); });
    nav.appendChild(back);
    view.appendChild(nav);

    var stage = el('div', 'word-stage');
    view.appendChild(stage);

    function markLearned() {
      var seen = state.learned[bi] || 0;
      var total = bookWordCount(b);
      var done = 0;
      for (var k = 0; k < ui; k++) done += b.units[k].words.length;
      var cur = Math.min(total, done + idx + 1);
      if (cur > seen) {
        recordLearned(cur - seen);
        state.learned[bi] = cur;
        saveState();
      }
    }

    function draw() {
      clear(stage);
      var w = u.words[idx];
      var item = { book: b.title, unit: u.en, en: w.en, cn: w.cn };
      var card = el('div', 'word-card');
      var deco = el('span', 'float-deco floaty', '🎈');
      deco.style.top = '40px';
      deco.style.right = '18px';
      card.appendChild(deco);

      var favBtn = el('button', 'fav-btn' + (isFav(item) ? ' on' : ''), isFav(item) ? '★' : '☆');
      favBtn.type = 'button';
      favBtn.setAttribute('aria-label', '收藏');
      favBtn.addEventListener('click', function () {
        var on = toggleFav(item);
        favBtn.textContent = on ? '★' : '☆';
        favBtn.className = 'fav-btn' + (on ? ' on' : '');
        playFlip();
      });
      card.appendChild(favBtn);

      card.appendChild(el('div', 'wc-en', w.en));
      card.appendChild(el('div', 'wc-cn', w.cn));
      card.appendChild(el('div', 'wc-unit', u.en + ' · ' + u.cn));
      var actions = el('div', 'wc-actions');
      if (hasVoice(w.en)) {
        var spk = el('button', 'btn blue', '🔊 发音');
        spk.type = 'button';
        spk.addEventListener('click', function () { speak(w.en); });
        actions.appendChild(spk);
      }
      if (idx > 0) {
        var prev = el('button', 'btn', '← 上一个');
        prev.type = 'button';
        prev.addEventListener('click', function () { idx--; draw(); playFlip(); });
        actions.appendChild(prev);
      }
      if (idx < u.words.length - 1) {
        var next = el('button', 'btn primary', '下一个 →');
        next.type = 'button';
        next.addEventListener('click', function () { idx++; draw(); markLearned(); playFlip(); });
        actions.appendChild(next);
      } else {
        var quizBtn = el('button', 'btn green', '去测验本单元');
        quizBtn.type = 'button';
        quizBtn.addEventListener('click', function () { startQuiz('quiz', bi, ui); });
        actions.appendChild(quizBtn);
      }
      card.appendChild(actions);
      card.appendChild(el('div', 'wc-progress', '第 ' + (idx + 1) + ' / ' + u.words.length + ' 词'));
      stage.appendChild(card);
    }
    draw();
  }

  /* ---------- 测验页：模式选择 ---------- */
  var MODES = [
    { key: 'quiz', icon: '🎯', name: '选择测验', desc: '看单词选意思，看意思选单词' },
    { key: 'dict', icon: '👂', name: '听写', desc: '听发音，写出你听到的单词' },
    { key: 'spell', icon: '🔤', name: '拼写', desc: '看中文释义，拼出英文单词' }
  ];
  function renderQuizHome() {
    clear(view);
    view.appendChild(el('div', 'sec-title', '选一种玩法'));
    MODES.forEach(function (m) {
      var card = el('button', 'mode-card');
      card.type = 'button';
      card.appendChild(el('div', 'mode-icon', m.icon));
      var box = el('div', 'mode-body');
      box.appendChild(el('div', 'mode-name', m.name));
      box.appendChild(el('div', 'mode-desc', m.desc));
      card.appendChild(box);
      card.addEventListener('click', function () { renderQuizBooks(m.key); });
      view.appendChild(card);
    });
    view.appendChild(el('p', 'hint', '每次 10 题，答错的词会自动收进错词本。'));
  }

  /* ---------- 测验页：选分册与单元 ---------- */
  function renderQuizBooks(mode) {
    clear(view);
    var nav = el('div', 'nav-row');
    var back = el('button', 'btn ghost', '← 换玩法');
    back.type = 'button';
    back.addEventListener('click', renderQuizHome);
    nav.appendChild(back);
    view.appendChild(nav);

    var modeName = '';
    MODES.forEach(function (m) { if (m.key === mode) modeName = m.name; });
    view.appendChild(el('div', 'sec-title', modeName + ' · 选范围'));

    var allRow = el('button', 'unit-row');
    allRow.type = 'button';
    allRow.appendChild(el('div', 'ur-en', '全部词书 · 混合出题'));
    allRow.appendChild(el('span', 'ur-count', '随机'));
    allRow.addEventListener('click', function () { startQuiz(mode, -1, -1); });
    view.appendChild(allRow);

    BOOKS.forEach(function (b, bi) {
      var row = el('button', 'unit-row');
      row.type = 'button';
      var left = el('div');
      var t = el('div', 'ur-en', b.title);
      var badge = el('span', 'badge ' + (b.ver === 'new' ? 'new' : 'old'), b.ver === 'new' ? '新版' : '旧版');
      t.appendChild(badge);
      left.appendChild(t);
      left.appendChild(el('div', 'ur-cn', bookWordCount(b) + ' 词'));
      row.appendChild(left);
      row.appendChild(el('span', 'ur-count', '全册'));
      row.addEventListener('click', function () { startQuiz(mode, bi, -1); });
      view.appendChild(row);

      b.units.forEach(function (u, ui) {
        var uRow = el('button', 'unit-row unit-sub');
        uRow.type = 'button';
        var uLeft = el('div');
        uLeft.appendChild(el('div', 'ur-en', u.en));
        uLeft.appendChild(el('div', 'ur-cn', u.cn));
        uRow.appendChild(uLeft);
        uRow.appendChild(el('span', 'ur-count', u.words.length + ' 词'));
        uRow.addEventListener('click', function () { startQuiz(mode, bi, ui); });
        view.appendChild(uRow);
      });
    });
  }

  /* ---------- 测验运行 ---------- */
  function buildQuestions(mode, pool) {
    return shuffle(pool).slice(0, Math.min(10, pool.length));
  }
  function startQuiz(mode, bi, ui) {
    var pool = [];
    if (bi === -1) {
      BOOKS.forEach(function (b, i) {
        allWordsOfBook(i).forEach(function (p) { pool.push(p); });
      });
    } else if (ui === -1) {
      pool = allWordsOfBook(bi);
    } else {
      BOOKS[bi].units[ui].words.forEach(function (w) { pool.push({ w: w, u: BOOKS[bi].units[ui], bi: bi }); });
    }
    if (!pool.length) return;
    runQuiz(mode, pool, bi, ui);
  }
  function startWrongDrill() {
    var pool = [];
    state.wrong.forEach(function (item) {
      var bi = bookIndexByTitle(item.book);
      var u = { en: item.unit, cn: '' };
      pool.push({ w: { en: item.en, cn: item.cn }, u: u, bi: bi >= 0 ? bi : 0 });
    });
    if (!pool.length) return;
    runQuiz('drill', pool, -1, -1);
  }
  function startFavReview() {
    var pool = [];
    state.favs.forEach(function (item) {
      var bi = bookIndexByTitle(item.book);
      pool.push({ w: { en: item.en, cn: item.cn }, u: { en: item.unit, cn: '' }, bi: bi >= 0 ? bi : 0 });
    });
    if (!pool.length) return;
    runQuiz('fav', pool, -1, -1);
  }

  function runQuiz(mode, pool, bi, ui) {
    var questions = buildQuestions(mode, pool);
    var qIndex = 0;
    var correctCount = 0;
    var picked = false;
    var scopeName = mode === 'drill' ? '错词重刷' : mode === 'fav' ? '收藏复习'
      : (bi === -1 ? '全部词书' : BOOKS[bi].title + (ui === -1 ? ' · 全册' : ''));

    function distractorsFor(q) {
      var same = pool.filter(function (p) { return p.w.en !== q.w.en; });
      if (same.length >= 3) return shuffle(same).slice(0, 3).map(function (p) { return p.w; });
      var extra = [];
      BOOKS.forEach(function (b, i) { allWordsOfBook(i).forEach(function (p) { extra.push(p); }); });
      extra = extra.filter(function (p) { return p.w.en !== q.w.en; });
      var chosen = same.map(function (p) { return p.w; });
      shuffle(extra).forEach(function (p) {
        if (chosen.length < 3) chosen.push(p.w);
      });
      return chosen.slice(0, 3);
    }

    function finish() {
      recordSession();
      clear(view);
      var card = el('div', 'card result-card');
      card.appendChild(el('div', 'result-emoji', correctCount === questions.length ? '🎉' : '💪'));
      card.appendChild(el('div', 'result-score', correctCount + ' / ' + questions.length));
      var rate = questions.length ? Math.round(correctCount * 100 / questions.length) : 0;
      card.appendChild(el('div', 'result-sub', '正确率 ' + rate + '%，答错的词已收进错词本'));
      var again = el('button', 'btn primary block', '再来一次');
      again.type = 'button';
      again.addEventListener('click', function () { runQuiz(mode, pool, bi, ui); });
      card.appendChild(again);
      var back = el('button', 'btn block back-gap');
      back.type = 'button';
      back.textContent = mode === 'drill' ? '← 返回我的' : '← 返回测验';
      back.addEventListener('click', function () {
        if (mode === 'drill') renderMine();
        else renderQuizHome();
      });
      card.appendChild(back);
      view.appendChild(card);
    }

    function next() {
      qIndex++;
      picked = false;
      if (qIndex >= questions.length) finish();
      else draw();
    }

    function recordResult(item, isRight) {
      if (mode !== 'fav') recordAnswer(mode === 'drill' ? 'quiz' : mode, isRight);
      if (isRight) {
        if (mode === 'drill') removeFromWrong(item);
      } else {
        addToWrong(item);
      }
    }

    function drawChoice() {
      clear(view);
      var q = questions[qIndex];
      var item = { book: BOOKS[q.bi].title, unit: q.u.en, en: q.w.en, cn: q.w.cn };
      var meta = el('div', 'quiz-meta');
      meta.appendChild(el('span', null, scopeName + ' · 选择测验'));
      meta.appendChild(el('span', null, (qIndex + 1) + ' / ' + questions.length));
      view.appendChild(meta);

      var card = el('div', 'card');
      var dir = qIndex % 2 === 0 ? 'en2cn' : 'cn2en';
      var qBox = el('div', 'quiz-q');
      if (dir === 'en2cn') {
        qBox.appendChild(document.createTextNode(q.w.en));
        qBox.appendChild(el('span', 'q-cn', '选出正确的中文意思'));
      } else {
        qBox.appendChild(document.createTextNode(q.w.cn));
        qBox.appendChild(el('span', 'q-cn', '选出对应的英文单词'));
      }
      card.appendChild(qBox);

      var opts = shuffle(distractorsFor(q).concat([q.w]));
      var optBox = el('div', 'quiz-opts');
      opts.forEach(function (ow) {
        var btn = el('button', 'quiz-opt', dir === 'en2cn' ? ow.cn : ow.en);
        btn.type = 'button';
        btn.addEventListener('click', function () {
          if (picked) return;
          picked = true;
          var isRight = ow.en === q.w.en;
          if (isRight) {
            correctCount++;
            btn.className = 'quiz-opt correct';
            playRight();
          } else {
            btn.className = 'quiz-opt wrong-pick';
            playWrong();
            var optNodes = optBox.children;
            for (var i = 0; i < optNodes.length; i++) {
              var label = optNodes[i].textContent;
              if (label === (dir === 'en2cn' ? q.w.cn : q.w.en)) optNodes[i].className = 'quiz-opt correct';
            }
          }
          recordResult(item, isRight);
          if (dir === 'en2cn') speak(q.w.en);
          setTimeout(next, 700);
        });
        optBox.appendChild(btn);
      });
      card.appendChild(optBox);
      view.appendChild(card);
    }

    function drawTyped(kind) {
      clear(view);
      var q = questions[qIndex];
      var item = { book: BOOKS[q.bi].title, unit: q.u.en, en: q.w.en, cn: q.w.cn };
      var meta = el('div', 'quiz-meta');
      meta.appendChild(el('span', null, scopeName + ' · ' + (kind === 'dict' ? '听写' : '拼写')));
      meta.appendChild(el('span', null, (qIndex + 1) + ' / ' + questions.length));
      view.appendChild(meta);

      var card = el('div', 'card');
      if (kind === 'dict') {
        var spkRow = el('div', 'dict-speak-row');
        var spk = el('button', 'btn blue', '🔊 再听一遍');
        spk.type = 'button';
        spk.addEventListener('click', function () { speak(q.w.en); });
        spkRow.appendChild(spk);
        card.appendChild(spkRow);
        card.appendChild(el('div', 'typed-hint', '听发音，写出这个单词'));
      } else {
        card.appendChild(el('div', 'quiz-q', q.w.cn));
        card.appendChild(el('div', 'typed-hint', '拼出对应的英文单词'));
      }

      var input = document.createElement('input');
      input.type = 'text';
      input.className = 'typed-input';
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('autocapitalize', 'off');
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('spellcheck', 'false');
      input.placeholder = kind === 'dict' ? '输入听到的单词' : '输入英文单词';
      card.appendChild(input);

      var fb = el('div', 'typed-feedback');
      card.appendChild(fb);

      function submit() {
        if (picked) return;
        var val = normAnswer(input.value);
        if (!val) { input.className = 'typed-input shake'; setTimeout(function () { input.className = 'typed-input'; }, 300); return; }
        picked = true;
        var isRight = val === normAnswer(q.w.en);
        if (isRight) {
          correctCount++;
          fb.className = 'typed-feedback ok';
          fb.textContent = '✅ 答对啦：' + q.w.en;
          playRight();
        } else {
          fb.className = 'typed-feedback no';
          fb.textContent = '❌ 正确答案是：' + q.w.en;
          playWrong();
        }
        recordResult(item, isRight);
        var okBtn = el('button', 'btn primary block back-gap', '下一题 →');
        okBtn.type = 'button';
        okBtn.addEventListener('click', next);
        card.appendChild(okBtn);
      }

      var go = el('button', 'btn primary block', '提交');
      go.type = 'button';
      go.addEventListener('click', submit);
      card.appendChild(go);
      input.addEventListener('keydown', function (ev) {
        if (ev && (ev.key === 'Enter' || ev.keyCode === 13)) {
          if (typeof ev.preventDefault === 'function') ev.preventDefault();
          if (picked) next(); else submit();
        }
      });
      view.appendChild(card);

      if (kind === 'dict') setTimeout(function () { speak(q.w.en); }, 250);
      setTimeout(function () { try { input.focus(); } catch (e) { /* 忽略 */ } }, 100);
    }

    function draw() {
      if (mode === 'quiz' || mode === 'drill' || mode === 'fav') drawChoice();
      else if (mode === 'dict') drawTyped('dict');
      else if (mode === 'spell') drawTyped('spell');
    }
    draw();
  }

  /* ---------- 我的 ---------- */
  function renderMine() {
    clear(view);
    view.appendChild(el('div', 'sec-title', '学习统计'));

    var totalWords = 0;
    BOOKS.forEach(function (b) { totalWords += bookWordCount(b); });
    var learned = 0;
    BOOKS.forEach(function (b, bi) { learned += (state.learned[bi] || 0); });
    var t = state.totals;
    var allT = t.qT + t.dT + t.sT;
    var allC = t.qC + t.dC + t.sC;
    var today = state.days[todayKey()] || { learn: 0 };

    var grid = el('div', 'stat-grid');
    var c1 = el('div', 'stat-card');
    c1.appendChild(el('div', 'stat-num', learned + ''));
    c1.appendChild(el('div', 'stat-label', '已学单词 / 共 ' + totalWords));
    var bar = el('div', 'bar-track');
    var fill = el('div', 'bar-fill');
    fill.style.width = Math.min(100, totalWords ? learned * 100 / totalWords : 0) + '%';
    bar.appendChild(fill);
    c1.appendChild(bar);
    grid.appendChild(c1);

    var c2 = el('div', 'stat-card');
    c2.appendChild(el('div', 'stat-num', today.learn + ''));
    c2.appendChild(el('div', 'stat-label', '今天学了几个词'));
    grid.appendChild(c2);

    var c3 = el('div', 'stat-card');
    c3.appendChild(el('div', 'stat-num', (allT ? Math.round(allC * 100 / allT) : 0) + '%'));
    c3.appendChild(el('div', 'stat-label', '累计正确率（' + allT + ' 题）'));
    grid.appendChild(c3);

    var c4 = el('div', 'stat-card');
    c4.appendChild(el('div', 'stat-num', t.sessions + ''));
    c4.appendChild(el('div', 'stat-label', '完成练习次数'));
    grid.appendChild(c4);
    view.appendChild(grid);

    var rows = el('div', 'card mode-stats');
    [['选择测验', t.qT, t.qC], ['听写', t.dT, t.dC], ['拼写', t.sT, t.sC]].forEach(function (r) {
      var row = el('div', 'ms-row');
      row.appendChild(el('span', 'ms-name', r[0]));
      row.appendChild(el('span', 'ms-val', r[1] ? (r[2] + '/' + r[1] + ' · ' + Math.round(r[2] * 100 / r[1]) + '%') : '还没练过'));
      rows.appendChild(row);
    });
    view.appendChild(rows);

    /* 收藏 */
    view.appendChild(el('div', 'sec-title', '收藏单词（' + state.favs.length + '）'));
    if (state.favs.length) {
      var reviewBtn = el('button', 'btn green block', '复习收藏（选择测验）');
      reviewBtn.type = 'button';
      reviewBtn.addEventListener('click', startFavReview);
      view.appendChild(reviewBtn);
      state.favs.forEach(function (w) {
        var row = el('div', 'wrong-item');
        var left = el('div');
        left.appendChild(el('div', 'wi-en', w.en));
        left.appendChild(el('div', 'wi-cn', w.cn + ' · ' + w.book + ' ' + w.unit));
        row.appendChild(left);
        var btns = el('div', 'wi-btns');
        if (hasVoice(w.en)) {
          var spk = el('button', 'mini-btn', '发音');
          spk.type = 'button';
          spk.addEventListener('click', function () { speak(w.en); });
          btns.appendChild(spk);
        }
        var unfav = el('button', 'mini-btn plain', '取消收藏');
        unfav.type = 'button';
        unfav.addEventListener('click', function () { toggleFav(w); renderMine(); });
        btns.appendChild(unfav);
        row.appendChild(btns);
        view.appendChild(row);
      });
    } else {
      view.appendChild(el('div', 'empty-tip', '在学习的卡片上点 ☆ 就能收藏喜欢的词'));
    }

    /* 错词本 */
    view.appendChild(el('div', 'sec-title', '错词本（' + state.wrong.length + '）'));
    if (state.wrong.length) {
      var drillBtn = el('button', 'btn primary block', '重刷错词（答对自动移出）');
      drillBtn.type = 'button';
      drillBtn.addEventListener('click', startWrongDrill);
      view.appendChild(drillBtn);
      state.wrong.forEach(function (w) {
        var row = el('div', 'wrong-item');
        var left = el('div');
        left.appendChild(el('div', 'wi-en', w.en));
        left.appendChild(el('div', 'wi-cn', w.cn + ' · ' + w.book + ' ' + w.unit));
        row.appendChild(left);
        var btns = el('div', 'wi-btns');
        if (hasVoice(w.en)) {
          var spk = el('button', 'mini-btn', '发音');
          spk.type = 'button';
          spk.addEventListener('click', function () { speak(w.en); });
          btns.appendChild(spk);
        }
        var rm = el('button', 'mini-btn plain', '移出');
        rm.type = 'button';
        rm.addEventListener('click', function () { removeFromWrong(w); renderMine(); });
        btns.appendChild(rm);
        row.appendChild(btns);
        view.appendChild(row);
      });
      var gap = el('div'); gap.style.height = '12px'; view.appendChild(gap);
      var clearBtn = el('button', 'btn ghost block', '清空错词本');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', function () {
        state.wrong = [];
        saveState();
        renderMine();
      });
      view.appendChild(clearBtn);
    } else {
      view.appendChild(el('div', 'empty-tip', '还没有错词，去测验里试试身手吧！'));
    }

    /* 设置 */
    view.appendChild(el('div', 'sec-title', '设置'));
    var soundRow = el('div', 'card sound-row');
    soundRow.appendChild(el('span', 'sound-label', '🔊 音效（翻页 / 对错提示）'));
    var sw = el('button', 'switch' + (state.sound ? ' on' : ''));
    sw.type = 'button';
    sw.setAttribute('aria-label', '音效开关');
    sw.addEventListener('click', function () {
      state.sound = !state.sound;
      saveState();
      if (state.sound) playFlip();
      renderMine();
    });
    soundRow.appendChild(sw);
    view.appendChild(soundRow);

    view.appendChild(el('p', 'hint', storeOk
      ? '学习记录保存在本机浏览器中。'
      : '当前环境暂无可用存储，学习记录仅在本次打开期间保留。'));

    /* 署名 */
    var foot = el('div', 'site-foot');
    var footLink = document.createElement('a');
    footLink.href = 'https://dippermap.com';
    footLink.target = '_blank';
    footLink.rel = 'noopener';
    footLink.textContent = '星图汇 · DipperMap';
    foot.appendChild(footLink);
    view.appendChild(foot);
  }

  /* ---------- 底部导航 ---------- */
  var activeTab = 'study';
  function switchTab(name) {
    activeTab = name;
    var tabs = tabbar.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].className = 'tab' + (tabs[i].getAttribute('data-tab') === name ? ' active' : '');
    }
    if (name === 'study') renderHome();
    else if (name === 'quiz') renderQuizHome();
    else if (name === 'mine') renderMine();
  }
  function bindTabs() {
    var tabs = tabbar.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          if (btn.getAttribute('data-tab') !== activeTab) playFlip();
          switchTab(btn.getAttribute('data-tab'));
        });
      })(tabs[i]);
    }
  }

  /* ---------- 旧数据迁移 ---------- */
  function migrate(saved) {
    if (saved && typeof saved === 'object') {
      state.learned = saved.learned || {};
      state.favs = saved.favs || [];
      state.wrong = saved.wrong || [];
      state.days = saved.days || {};
      state.sound = saved.sound !== false;
      if (saved.totals) {
        var t = emptyTotals();
        ['learn', 'qT', 'qC', 'dT', 'dC', 'sT', 'sC', 'sessions'].forEach(function (k) {
          if (typeof saved.totals[k] === 'number') t[k] = saved.totals[k];
        });
        state.totals = t;
      } else if (saved.quiz && typeof saved.quiz.total === 'number') {
        state.totals.qT = saved.quiz.total || 0;
        state.totals.qC = saved.quiz.correct || 0;
        state.totals.sessions = saved.quiz.count || 0;
      }
    }
  }

  /* ---------- 启动 ---------- */
  function boot() {
    detectStore();
    detectAudio();
    bindTabs();
    loadState().then(function (saved) {
      migrate(saved);
      renderHome();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
