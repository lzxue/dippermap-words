/* 小学英语背单词 · 闪应用一比一还原版（vanilla JS） */
(function () {
  'use strict';

  var VOLUMES = window.VOLUMES || [];
  var GRADES = window.GRADES || [];
  var TABS = window.TABS || [{ key: 'learn', label: '学习', icon: 'menu_book' }, { key: 'quiz', label: '测验', icon: 'fact_check' }, { key: 'mine', label: '我的', icon: 'person' }];
  var dictFor = window.dictFor || function () { return null; };

  /* ---------- 工具 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function shuffle(arr) {
    var m = arr.slice();
    for (var i = m.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = m[i]; m[i] = m[j]; m[j] = t;
    }
    return m;
  }
  function uid() {
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }
  function getVolume(id) { for (var i = 0; i < VOLUMES.length; i++) if (VOLUMES[i].id === id) return VOLUMES[i]; return null; }
  function getUnit(vid, uid_) {
    var v = getVolume(vid);
    if (!v) return null;
    for (var i = 0; i < v.units.length; i++) if (v.units[i].id === uid_) return v.units[i];
    return null;
  }

  /* ---------- 发音 ---------- */
  function speakFallback(word) {
    try {
      if (!window.speechSynthesis) return;
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(word);
      u.lang = 'en-US';
      u.rate = 0.9;
      window.speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }
  function speak(word) {
    var key = String(word || '').toLowerCase();
    var ref = window.WORD_AUDIO ? window.WORD_AUDIO[key] : null;
    if (!ref) { speakFallback(word); return; }
    var file = Array.isArray(ref) ? ref[0] : ref;
    var start = Array.isArray(ref) && typeof ref[1] === 'number' ? ref[1] : 0;
    try {
      var a = new Audio('assets/audio/' + file);
      if (start > 0) {
        a.addEventListener('loadedmetadata', function () { try { a.currentTime = start; } catch (e) { /* ignore */ } });
      }
      var played = false;
      a.addEventListener('canplay', function () { if (!played) { played = true; a.play().catch(function () { speakFallback(word); }); } });
      a.addEventListener('error', function () { speakFallback(word); });
      a.load();
    } catch (e) { speakFallback(word); }
  }

  /* ---------- 存储 ---------- */
  var K_WRONG = 'ww_wrong_words';
  var K_PROGRESS = 'ww_learning_progress';
  var K_RECORDS = 'ww_quiz_records';
  var K_ROUND = 'dictation-round-size';
  function lsGet(key, def) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : def; } catch (e) { return def; }
  }
  function lsSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* ignore */ } }

  /* 错词本 */
  function allWrong() { return lsGet(K_WRONG, []); }
  function getWrong(volumeId) {
    return allWrong().filter(function (w) { return w.volumeId === volumeId; })
      .sort(function (a, b) { return b.updatedAt - a.updatedAt; });
  }
  function recordWrong(volumeId, unitId, word, zh, correct) {
    var list = allWrong();
    var now = Date.now();
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      if (w.volumeId === volumeId && w.unitId === unitId && w.word === word) {
        if (correct) {
          w.correctCount += 1;
          if (w.correctCount >= 2) { list.splice(i, 1); lsSet(K_WRONG, list); return 'removed'; }
          w.updatedAt = now; lsSet(K_WRONG, list); return 'updated';
        }
        w.wrongCount += 1; w.updatedAt = now; lsSet(K_WRONG, list); return 'updated';
      }
    }
    if (correct) return 'skipped';
    list.push({ id: uid(), volumeId: volumeId, unitId: unitId, word: word, zh: zh, wrongCount: 1, correctCount: 0, updatedAt: now });
    lsSet(K_WRONG, list);
    return 'added';
  }
  function removeWrong(id) {
    var list = allWrong().filter(function (w) { return w.id !== id; });
    lsSet(K_WRONG, list);
    return true;
  }

  /* 学习进度 */
  function allProgress() { return lsGet(K_PROGRESS, []); }
  function getProgress(volumeId) { return allProgress().filter(function (p) { return p.volumeId === volumeId; }); }
  function findProg(volumeId, unitId, word) {
    var list = allProgress();
    for (var i = 0; i < list.length; i++) {
      if (list[i].volumeId === volumeId && list[i].unitId === unitId && list[i].word === word) return list[i];
    }
    return null;
  }
  function markStudied(volumeId, unitId, word) {
    var list = allProgress();
    var now = Date.now();
    for (var i = 0; i < list.length; i++) {
      if (list[i].volumeId === volumeId && list[i].unitId === unitId && list[i].word === word) {
        list[i].studied = 1; list[i].updatedAt = now; lsSet(K_PROGRESS, list); return;
      }
    }
    list.push({ id: uid(), volumeId: volumeId, unitId: unitId, word: word, studied: 1, quizCorrect: 0, quizWrong: 0, updatedAt: now });
    lsSet(K_PROGRESS, list);
  }
  function recordQuizResult(volumeId, unitId, word, correct) {
    var list = allProgress();
    var now = Date.now();
    for (var i = 0; i < list.length; i++) {
      if (list[i].volumeId === volumeId && list[i].unitId === unitId && list[i].word === word) {
        if (correct) list[i].quizCorrect += 1; else list[i].quizWrong += 1;
        list[i].studied = 1; list[i].updatedAt = now; lsSet(K_PROGRESS, list); return;
      }
    }
    list.push({ id: uid(), volumeId: volumeId, unitId: unitId, word: word, studied: 1, quizCorrect: correct ? 1 : 0, quizWrong: correct ? 0 : 1, updatedAt: now });
    lsSet(K_PROGRESS, list);
  }

  /* 测验记录 */
  function allRecords() { return lsGet(K_RECORDS, []).sort(function (a, b) { return b.createdAt - a.createdAt; }); }
  function getRecords(volumeId) { return allRecords().filter(function (r) { return r.volumeId === volumeId; }); }
  function addRecord(rec) {
    var list = allRecords();
    var rate = rec.total > 0 ? Math.round(rec.correct / rec.total * 100) : 0;
    list.push({ id: uid(), volumeId: rec.volumeId, unitId: rec.unitId, source: rec.source, title: rec.title, total: rec.total, correct: rec.correct, rate: rate, createdAt: Date.now() });
    lsSet(K_RECORDS, list);
  }
  function deleteRecord(id) {
    lsSet(K_RECORDS, allRecords().filter(function (r) { return r.id !== id; }));
    return true;
  }

  /* ---------- 应用状态 ---------- */
  var state = {
    tab: 'learn',
    learn: { name: 'home' },
    quiz: { name: 'hub', volumeId: null, unitId: null, words: null, unitIds: null },
    mine: { name: 'hub', volumeId: null }
  };
  var learnState = null;   /* 单词卡页局部状态 */
  var quizState = null;    /* 测验页局部状态 */
  var dictState = null;    /* 听写页局部状态 */
  var histState = null;    /* 历史页局部状态 */
  var dictTimers = [];

  function clearDictTimers() {
    for (var i = 0; i < dictTimers.length; i++) clearTimeout(dictTimers[i]);
    dictTimers = [];
  }

  var app = document.getElementById('app');

  /* ---------- 公共片段 ---------- */
  function btnBack(act) {
    return '<button type="button" data-act="' + act + '" class="flex h-9 w-9 items-center justify-center rounded-full border border-[#E7E2DA] bg-white text-[#1F2933] transition active:scale-95" aria-label="返回"><span class="material-icons text-[20px]">arrow_back</span></button>';
  }
  function progressTrack(pct, cls) {
    return '<div class="h-full rounded-full bg-[#4A7C6F] transition-all duration-500" style="width:' + pct + '%"></div>';
  }

  /* ---------- 学习 · 首页 ---------- */
  function renderHome() {
    var h = '<div class="px-5 pt-4 pb-10">';
    h += '<div class="pt-2"><p class="text-xs font-medium tracking-widest text-[#8A8378]">人教版 PEP · 三年级起点</p>';
    h += '<h1 class="mt-1 text-[26px] font-bold leading-tight text-[#1F2933]">小学英语背单词</h1>';
    h += '<p class="mt-1.5 text-sm text-[#6B7280]">选好年级分册，先学卡片，再用测验检验掌握情况</p></div>';
    h += '<div class="mt-6 grid grid-cols-2 gap-3">';
    GRADES.forEach(function (g) {
      var vols = VOLUMES.filter(function (v) { return v.grade === g.grade; });
      h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-4 shadow-[0_1px_2px_rgba(31,41,51,0.04)]">';
      h += '<div class="flex items-center gap-2"><span class="material-icons text-[22px] text-[#4A7C6F]">' + g.icon + '</span><div><p class="text-[15px] font-bold text-[#1F2933]">' + esc(g.label) + '</p><p class="text-[11px] text-[#9A9386]">' + esc(g.desc) + '</p></div></div>';
      h += '<div class="mt-3 flex flex-col gap-2">';
      vols.forEach(function (v) {
        h += '<button type="button" data-act="sel-volume" data-id="' + esc(v.id) + '" class="flex items-center justify-between rounded-xl bg-[#F4F1EA] px-3 py-2.5 text-left transition active:scale-[0.98] active:bg-[#ECE7DC]"><span class="text-[13px] font-semibold text-[#1F2933]">' + esc(v.term) + '</span><span class="material-icons text-[16px] text-[#8A8378]">chevron_right</span></button>';
      });
      h += '</div></div>';
    });
    h += '</div>';
    h += '<div class="mt-6 rounded-2xl border border-[#E7E2DA] bg-white p-4">';
    h += '<p class="text-[13px] font-semibold text-[#1F2933]">使用小贴士</p>';
    h += '<ul class="mt-2 space-y-1.5 text-[12px] leading-relaxed text-[#6B7280]">';
    h += '<li>· 单词卡片：先看英文回想中文，点卡片查看释义，可点喇叭听发音</li>';
    h += '<li>· 单元测验：中英互译选择题，答错的词自动进错词本</li>';
    h += '<li>· 错词本：连续答对 2 次自动移出，也可手动移除</li>';
    h += '</ul>';
    h += '<p class="mt-3 border-t border-[#F0EDE6] pt-2.5 text-[11px] leading-relaxed text-[#9A9386]">词表按人教版教材整理，个别版本差异以课本为准。</p>';
    h += '</div></div>';
    return h;
  }

  /* ---------- 学习 · 分册页 ---------- */
  function renderVolume(v) {
    var prog = getProgress(v.id);
    var wrong = getWrong(v.id);
    var allWords = v.units.reduce(function (a, u) { return a.concat(u.words); }, []);
    var total = allWords.length;
    var learned = prog.filter(function (p) { return p.studied === 1; }).length;
    var quizzed = prog.filter(function (p) { return (p.quizCorrect + p.quizWrong) > 0; }).length;
    var correct = prog.reduce(function (a, p) { return a + p.quizCorrect; }, 0);
    var wrongN = prog.reduce(function (a, p) { return a + p.quizWrong; }, 0);
    var rate = (correct + wrongN) > 0 ? Math.round(correct / (correct + wrongN) * 100) : 0;

    var h = '<div class="px-5 pt-4 pb-12">';
    h += '<div class="flex items-center gap-2">' + btnBack('vol-back') + '<div><p class="text-[15px] font-bold text-[#1F2933]">' + esc(v.label) + '</p><p class="text-[11px] text-[#9A9386]">' + esc(v.version) + ' · ' + esc(v.note) + '</p></div></div>';
    h += '<div class="mt-4 rounded-2xl border border-[#E7E2DA] bg-white p-4">';
    h += '<div class="flex items-end justify-between"><div><p class="text-[12px] text-[#8A8378]">本册进度</p><p class="mt-1 text-[26px] font-bold leading-none text-[#1F2933]">' + learned + '<span class="text-[14px] font-medium text-[#9A9386]"> / ' + total + ' 词</span></p></div>';
    h += '<div class="text-right"><p class="text-[12px] text-[#8A8378]">测验正确率</p><p class="mt-1 text-[22px] font-bold leading-none text-[#4A7C6F]">' + rate + '%</p></div></div>';
    h += '<div class="mt-3 h-2 overflow-hidden rounded-full bg-[#F0EDE6]">' + progressTrack(total > 0 ? learned / total * 100 : 0) + '</div>';
    h += '<p class="mt-2 text-[11px] text-[#9A9386]">已测验 ' + quizzed + ' 个 · 已掌握（测验答对）' + correct + ' 个</p></div>';
    h += '<button type="button" data-act="vol-quiz" class="mt-4 flex w-full items-center gap-3 rounded-2xl bg-[#1F2933] p-4 text-left transition active:scale-[0.99]"><span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#F5E9D7]"><span class="material-icons text-[24px]">fact_check</span></span><span class="min-w-0 flex-1"><span class="block text-[14px] font-bold text-white">全册单词总测验</span><span class="mt-0.5 block text-[11px] text-white/70">本册 ' + total + ' 个单词混在一起测一遍，检验整册掌握情况</span></span><span class="material-icons shrink-0 text-[20px] text-white/70">chevron_right</span></button>';
    h += '<button type="button" data-act="vol-dictation" class="mt-3 flex w-full items-center gap-3 rounded-2xl border border-[#B9D8C9] bg-[#EFF7F2] p-4 text-left transition active:scale-[0.99]"><span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#4A7C6F] text-white"><span class="material-icons text-[24px]">hearing</span></span><span class="min-w-0 flex-1"><span class="block text-[14px] font-bold text-[#1F2933]">全册单词听写</span><span class="mt-0.5 block text-[11px] text-[#4A7C6F]">听发音写单词，检验整册拼写掌握情况</span></span><span class="material-icons shrink-0 text-[20px] text-[#4A7C6F]">chevron_right</span></button>';
    h += '<p class="mt-6 text-[13px] font-semibold text-[#1F2933]">单元列表</p>';
    h += '<div class="mt-2.5 flex flex-col gap-2.5">';
    v.units.forEach(function (u) {
      var uTotal = u.words.length;
      var uLearned = prog.filter(function (p) { return p.unitId === u.id && p.studied === 1; }).length;
      var pct = uTotal > 0 ? Math.round(uLearned / uTotal * 100) : 0;
      h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-3.5">';
      h += '<div class="flex items-center justify-between"><div class="min-w-0"><p class="truncate text-[14px] font-semibold text-[#1F2933]">' + esc(u.name) + '</p><p class="mt-0.5 text-[11px] text-[#9A9386]">' + uTotal + ' 个单词</p></div><p class="text-[12px] font-medium text-[#4A7C6F]">' + uLearned + '/' + uTotal + '</p></div>';
      h += '<div class="mt-2 h-1.5 overflow-hidden rounded-full bg-[#F0EDE6]"><div class="h-full rounded-full bg-[#4A7C6F]/70 transition-all duration-300" style="width:' + pct + '%"></div></div>';
      h += '<div class="mt-3 flex gap-2">';
      h += '<button type="button" data-act="unit-learn" data-unit="' + esc(u.id) + '" class="flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#1F2933] py-2.5 text-[12px] font-semibold text-white transition active:scale-[0.98]"><span class="material-icons text-[15px]">style</span>学单词</button>';
      h += '<button type="button" data-act="unit-dictation" data-unit="' + esc(u.id) + '" class="flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#B9D8C9] bg-[#EFF7F2] py-2.5 text-[12px] font-semibold text-[#4A7C6F] transition active:scale-[0.98]"><span class="material-icons text-[15px]">hearing</span>听写</button>';
      h += '<button type="button" data-act="unit-quiz" data-unit="' + esc(u.id) + '" class="flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#D8D2C6] bg-[#F7F5F1] py-2.5 text-[12px] font-semibold text-[#1F2933] transition active:scale-[0.98]"><span class="material-icons text-[15px]">quiz</span>测验</button>';
      h += '</div></div>';
    });
    h += '</div>';
    h += '<button type="button" data-act="vol-wrong" class="mt-4 flex w-full items-center justify-between rounded-2xl border border-[#E7E2DA] bg-white p-4 transition active:scale-[0.99]"><div class="flex items-center gap-3"><span class="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F4F1EA] text-[#C2703D]"><span class="material-icons text-[22px]">bookmark</span></span><div class="text-left"><p class="text-[14px] font-semibold text-[#1F2933]">错词本</p><p class="text-[11px] text-[#9A9386]">集中复习答错的单词，连续答对 2 次自动移出</p></div></div><div class="flex items-center gap-1.5">' + (wrong.length > 0 ? '<span class="rounded-full bg-[#C2703D] px-2 py-0.5 text-[11px] font-bold text-white">' + wrong.length + '</span>' : '') + '<span class="material-icons text-[18px] text-[#8A8378]">chevron_right</span></div></button>';
    h += '<button type="button" data-act="vol-history" class="mt-3 flex w-full items-center justify-between rounded-2xl border border-[#E7E2DA] bg-white p-4 transition active:scale-[0.99]"><div class="flex items-center gap-3"><span class="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F0EC] text-[#4A7C6F]"><span class="material-icons text-[22px]">insights</span></span><div class="text-left"><p class="text-[14px] font-semibold text-[#1F2933]">测验历史成绩</p><p class="text-[11px] text-[#9A9386]">每次测验的正确率与次数统计，可查看和删除</p></div></div><span class="material-icons text-[18px] text-[#8A8378]">chevron_right</span></button>';
    h += '</div>';
    return h;
  }

  /* ---------- 学习 · 单词卡 ---------- */
  function initLearnState(unit) {
    return { idx: 0, revealed: false, learned: 0, done: false };
  }
  function renderLearn(v, unit) {
    if (!learnState) learnState = initLearnState(unit);
    var s = learnState;
    var words = unit.words;
    var w = words[s.idx];
    if (s.done) {
      var h = '<div class="flex min-h-full flex-col items-center justify-center px-8 py-10">';
      h += '<span class="material-icons cute-pop text-[52px] text-[#4A7C6F]">celebration</span>';
      h += '<p class="mt-4 text-[20px] font-bold text-[#1F2933]">本单元已学完</p>';
      h += '<p class="mt-2 text-center text-[13px] leading-relaxed text-[#6B7280]">已学完 ' + esc(unit.name) + ' 的全部 ' + words.length + ' 个单词，去测验检验一下掌握情况吧</p>';
      h += '<div class="mt-7 flex w-full max-w-xs flex-col gap-2.5">';
      h += '<button type="button" data-act="card-quiz" class="w-full rounded-full bg-[#1F2933] py-3 text-[14px] font-semibold text-white transition active:scale-[0.98]">开始本单元测验</button>';
      h += '<button type="button" data-act="card-restart" class="w-full rounded-full border border-[#D8D2C6] bg-white py-3 text-[14px] font-semibold text-[#1F2933] transition active:scale-[0.98]">再学一遍</button>';
      h += '<button type="button" data-act="card-exit" class="w-full rounded-full py-3 text-[13px] font-medium text-[#8A8378] transition active:scale-[0.98]">返回单元列表</button>';
      h += '</div></div>';
      return h;
    }
    var d = dictFor(v.id, unit.id, w.en);
    var h = '<div class="flex min-h-full flex-col px-5 pt-4 pb-10">';
    h += '<div class="flex items-center justify-between">' + btnBack('card-back') + '<p class="text-[13px] font-semibold text-[#1F2933]">' + esc(unit.name) + '</p><p class="w-9 text-right text-[12px] text-[#9A9386]">' + (s.idx + 1) + '/' + words.length + '</p></div>';
    h += '<div class="mt-3 h-1.5 overflow-hidden rounded-full bg-[#F0EDE6]"><div class="h-full rounded-full bg-gradient-to-r from-[#FFB35C] to-[#4A7C6F] transition-all duration-300" style="width:' + ((s.idx + (s.revealed ? 0.5 : 0)) / words.length * 100) + '%"></div></div>';
    h += '<div class="mt-5 flex flex-1 flex-col">';
    h += '<div role="button" tabindex="0" data-act="card-toggle" class="relative flex min-h-[340px] cursor-pointer flex-col items-center overflow-hidden rounded-[32px] border-4 border-white bg-gradient-to-b from-[#FFF3DC] via-[#FFE9C7] to-[#FFDFB3] p-5 shadow-[0_10px_24px_rgba(199,142,74,0.22)] transition active:scale-[0.99] ' + (s.revealed ? '' : 'cute-pop') + '">';
    h += '<span class="cute-float pointer-events-none absolute left-3 top-3 text-[22px]" aria-hidden="true">⭐</span>';
    h += '<span class="cute-float-slow pointer-events-none absolute right-4 top-8 text-[18px]" aria-hidden="true">✨</span>';
    h += '<span class="cute-float-slow pointer-events-none absolute bottom-24 left-4 text-[20px]" aria-hidden="true">🍭</span>';
    h += '<span class="cute-float pointer-events-none absolute bottom-10 right-3 text-[18px]" aria-hidden="true">🎈</span>';
    h += '<span class="pointer-events-none absolute -right-3 -top-3 h-16 w-16 rounded-full bg-white/50 blur-sm" aria-hidden="true"></span>';
    h += '<div class="flex w-full items-center justify-between"><span class="rounded-full border-2 border-dashed px-2.5 py-1 text-[11px] font-bold ' + (s.revealed ? 'border-[#C2703D] bg-[#FBF3EC] text-[#C2703D]' : 'border-[#E0B36A] bg-white text-[#A67B2E]') + '">' + (s.revealed ? '🎉 单词讲解' : '🤔 先想一想') + '</span>' + (d ? '<span class="cute-wiggle rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#4A7C6F] shadow-sm">' + esc(d.pos) + '</span>' : '') + '</div>';
    if (d && d.emoji) {
      h += '<div class="cute-float-slow mt-5 flex h-28 w-28 items-center justify-center rounded-full border-[5px] border-white bg-gradient-to-b from-[#FFF9EC] to-[#FFE3B8] shadow-[0_6px_16px_rgba(199,142,74,0.28)]"><span class="text-[64px] leading-none drop-shadow-sm" aria-hidden="true">' + d.emoji + '</span></div>';
    } else {
      h += '<span class="mt-6 text-[64px] leading-none" aria-hidden="true">📖</span>';
    }
    h += '<p class="mt-4 text-center text-[34px] font-extrabold leading-tight tracking-wide text-[#1F2933]">' + esc(w.en) + '</p>';
    if (d) h += '<p class="mt-1.5 text-center text-[14px] font-semibold text-[#B08A3E]">' + esc(d.ipa) + (s.revealed ? ' · ' + esc(d.pos) : '') + '</p>';
    h += '<div class="w-full transition-all duration-300 ' + (s.revealed ? 'mt-4 opacity-100' : 'mt-0 max-h-0 overflow-hidden opacity-0') + '">';
    h += '<p class="cute-pop text-center text-[24px] font-extrabold text-[#4A7C6F]">' + esc(w.zh) + '</p>';
    if (d) {
      h += '<div class="mt-3 space-y-2.5 rounded-2xl border-2 border-dashed border-[#E8C98E] bg-white/85 p-4 text-left">';
      h += '<p class="text-[13px] font-semibold leading-relaxed text-[#1F2933]">' + esc(d.meaning) + '</p>';
      h += '<p class="text-[13px] leading-relaxed text-[#1F2933]"><span class="font-bold text-[#4A7C6F]">例：</span>' + esc(d.ex) + '</p>';
      h += '<p class="text-[12px] leading-relaxed text-[#8A8378]">' + esc(d.exZh) + '</p>';
      h += '<p class="border-t border-dashed border-[#E8C98E] pt-2.5 text-[12px] leading-relaxed text-[#6B7280]"><span class="font-bold text-[#C2703D]">💡 讲解：</span>' + esc(d.tip) + '</p>';
      h += '</div>';
    }
    h += '</div>';
    h += '<button type="button" data-act="speak" data-word="' + esc(w.en) + '" class="cute-wiggle mt-5 flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-[#4A7C6F] text-white shadow-[0_4px_10px_rgba(74,124,111,0.35)] transition active:scale-90" aria-label="播放发音"><span class="material-icons text-[24px]">volume_up</span></button>';
    h += '<span class="pointer-events-none absolute bottom-3 right-4 rotate-6 rounded-full border-2 border-white bg-[#4A7C6F]/90 px-2.5 py-1 text-[10px] font-bold text-white shadow-sm">第 ' + (s.idx + 1) + ' 张</span>';
    h += '</div>';
    h += '<p class="mt-4 text-center text-[12px] text-[#9A9386]">已学习 ' + s.learned + ' 个 · ' + (s.revealed ? '点击卡片收起讲解' : '点击卡片查看中文解释和讲解') + '</p>';
    h += '<div class="mt-5 flex gap-2.5">';
    h += '<button type="button" data-act="card-next" class="flex flex-1 items-center justify-center gap-1.5 rounded-full border-2 border-[#F2C4A8] bg-gradient-to-b from-[#FFF1E6] to-[#FBE0CC] py-3.5 text-[14px] font-bold text-[#C2703D] transition active:scale-[0.98]"><span class="material-icons text-[18px]">close</span>不认识</button>';
    h += '<button type="button" data-act="card-next" class="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-[#5E9B8B] to-[#3F6F62] py-3.5 text-[14px] font-bold text-white shadow-[0_4px_10px_rgba(74,124,111,0.3)] transition active:scale-[0.98]"><span class="material-icons text-[18px]">check</span>认识</button>';
    h += '</div></div></div>';
    return h;
  }

  /* ---------- 测验 · 中心 ---------- */
  function renderQuizHub() {
    var vid = state.quiz.volumeId || VOLUMES[0].id;
    var v = getVolume(vid) || VOLUMES[0];
    var wrong = getWrong(v.id);
    var h = '<div class="px-5 pt-4 pb-12">';
    h += '<p class="text-xs font-medium tracking-widest text-[#8A8378]">检验掌握情况</p>';
    h += '<h1 class="mt-1 text-[22px] font-bold text-[#1F2933]">测验中心</h1>';
    h += '<p class="mt-1 text-sm text-[#6B7280]">选好分册，做单元测验、全册总测验或错词复习</p>';
    h += '<div class="mt-4 grid grid-cols-2 gap-3">';
    GRADES.forEach(function (g) {
      var vols = VOLUMES.filter(function (vo) { return vo.grade === g.grade; });
      h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-4 shadow-[0_1px_2px_rgba(31,41,51,0.04)]">';
      h += '<div class="flex items-center gap-2"><span class="material-icons text-[22px] text-[#4A7C6F]">' + g.icon + '</span><div><p class="text-[15px] font-bold text-[#1F2933]">' + esc(g.label) + '</p><p class="text-[11px] text-[#9A9386]">' + esc(g.desc) + '</p></div></div>';
      h += '<div class="mt-3 flex flex-col gap-2">';
      vols.forEach(function (vo) {
        var sel = vo.id === v.id;
        h += '<button type="button" data-act="hub-volume" data-id="' + esc(vo.id) + '" class="flex items-center justify-between rounded-xl px-3 py-2.5 text-left transition active:scale-[0.98] ' + (sel ? 'border border-[#4A7C6F] bg-[#EFF7F2]' : 'bg-[#F4F1EA] active:bg-[#ECE7DC]') + '"><span class="text-[13px] font-semibold ' + (sel ? 'text-[#4A7C6F]' : 'text-[#1F2933]') + '">' + esc(vo.term) + '</span><span class="material-icons text-[16px] ' + (sel ? 'text-[#4A7C6F]' : 'text-[#8A8378]') + '">' + (sel ? 'check_circle' : 'chevron_right') + '</span></button>';
      });
      h += '</div></div>';
    });
    h += '</div>';
    h += '<div class="mt-4 rounded-2xl border border-[#E7E2DA] bg-white p-4"><div class="flex items-center justify-between"><div><p class="text-[15px] font-bold text-[#1F2933]">' + esc(v.label) + '</p><p class="mt-0.5 text-[11px] text-[#9A9386]">' + esc(v.version) + ' · ' + esc(v.note) + '</p></div><span class="material-icons text-[22px] text-[#8A8378]">quiz</span></div></div>';
    h += '<button type="button" data-act="hub-volumequiz" class="mt-4 flex w-full items-center gap-3 rounded-2xl bg-[#1F2933] p-4 text-left transition active:scale-[0.99]"><span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#F5E9D7]"><span class="material-icons text-[24px]">fact_check</span></span><span class="min-w-0 flex-1"><span class="block text-[14px] font-bold text-white">全册单词总测验</span><span class="mt-0.5 block text-[11px] text-white/70">整册单词混在一起测一遍，检验整册掌握情况</span></span><span class="material-icons shrink-0 text-[20px] text-white/70">chevron_right</span></button>';
    h += '<button type="button" data-act="hub-volumedictation" class="mt-3 flex w-full items-center gap-3 rounded-2xl border border-[#B9D8C9] bg-[#EFF7F2] p-4 text-left transition active:scale-[0.99]"><span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#4A7C6F] text-white"><span class="material-icons text-[24px]">hearing</span></span><span class="min-w-0 flex-1"><span class="block text-[14px] font-bold text-[#1F2933]">全册单词听写</span><span class="mt-0.5 block text-[11px] text-[#4A7C6F]">听发音写单词，整册单词逐一听写一遍</span></span><span class="material-icons shrink-0 text-[20px] text-[#4A7C6F]">chevron_right</span></button>';
    h += '<button type="button" data-act="hub-wrongreview"' + (wrong.length === 0 ? ' disabled' : '') + ' class="mt-3 flex w-full items-center gap-3 rounded-2xl border border-[#E7E2DA] bg-white p-4 text-left transition active:scale-[0.99] disabled:opacity-50"><span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FBF3EC] text-[#C2703D]"><span class="material-icons text-[24px]">replay</span></span><span class="min-w-0 flex-1"><span class="block text-[14px] font-semibold text-[#1F2933]">错词复习</span><span class="mt-0.5 block text-[11px] text-[#9A9386]">' + (wrong.length > 0 ? '本册有 ' + wrong.length + ' 个错词待复习' : '本册还没有错词') + '</span></span><span class="material-icons shrink-0 text-[18px] text-[#8A8378]">chevron_right</span></button>';
    h += '<p class="mt-6 text-[13px] font-semibold text-[#1F2933]">单元测验</p>';
    h += '<div class="mt-2.5 flex flex-col gap-2.5">';
    v.units.forEach(function (u) {
      h += '<div class="flex items-center justify-between rounded-2xl border border-[#E7E2DA] bg-white p-3.5"><div class="min-w-0"><p class="truncate text-[14px] font-semibold text-[#1F2933]">' + esc(u.name) + '</p><p class="mt-0.5 text-[11px] text-[#9A9386]">' + u.words.length + ' 个单词</p></div><div class="flex shrink-0 gap-1.5">';
      h += '<button type="button" data-act="hub-unit-dictation" data-unit="' + esc(u.id) + '" class="flex shrink-0 items-center gap-1 rounded-xl border border-[#B9D8C9] bg-[#EFF7F2] px-3 py-2 text-[13px] font-semibold text-[#4A7C6F] transition active:scale-[0.98]"><span class="material-icons text-[16px]">hearing</span>听写</button>';
      h += '<button type="button" data-act="hub-unit-quiz" data-unit="' + esc(u.id) + '" class="flex shrink-0 items-center gap-1 rounded-xl bg-[#1F2933] px-4 py-2 text-[13px] font-semibold text-white transition active:scale-[0.98]"><span class="material-icons text-[16px]">quiz</span>测验</button>';
      h += '</div></div>';
    });
    h += '</div></div>';
    return h;
  }

  /* ---------- 测验 · 选择题 ---------- */
  function buildQuiz(words, pool) {
    var qs = [];
    words.forEach(function (w) {
      var dir = Math.random() < 0.5 ? 'en2zh' : 'zh2en';
      var distr = shuffle(pool.filter(function (x) { return x.en !== w.en; })).slice(0, 3);
      var opts = [w].concat(distr).map(function (x) { return dir === 'en2zh' ? x.zh : x.en; });
      opts = shuffle(opts);
      qs.push({ word: w, direction: dir, options: opts, correctIndex: opts.indexOf(dir === 'en2zh' ? w.zh : w.en) });
    });
    return shuffle(qs);
  }
  function initQuizState(words, pool) { return { qs: buildQuiz(words, pool), idx: 0, picked: null, correct: 0, finished: false, saved: false }; }

  function renderQuiz(v, unit, words, source, title, unitIdMap) {
    if (!quizState) quizState = initQuizState(words, words.length >= 4 ? words : v.units.reduce(function (a, u) { return a.concat(u.words); }, []));
    var s = quizState;
    if (s.finished) {
      var rate = s.qs.length > 0 ? Math.round(s.correct / s.qs.length * 100) : 0;
      var h = '<div class="flex min-h-full flex-col items-center justify-center px-8 py-10">';
      h += '<div class="flex h-20 w-20 items-center justify-center rounded-full ' + (rate >= 80 ? 'bg-[#E8F0EC] text-[#4A7C6F]' : rate >= 60 ? 'bg-[#FBF3EC] text-[#C2703D]' : 'bg-[#F4F1EA] text-[#8A8378]') + '"><span class="material-icons text-[40px]">' + (rate >= 80 ? 'emoji_events' : rate >= 60 ? 'trending_up' : 'school') + '</span></div>';
      h += '<p class="mt-4 text-[20px] font-bold text-[#1F2933]">测验完成</p>';
      h += '<p class="mt-1 text-[13px] text-[#6B7280]">' + esc(title) + '</p>';
      h += '<div class="mt-6 flex w-full max-w-xs gap-3">';
      h += '<div class="flex-1 rounded-2xl border border-[#E7E2DA] bg-white p-3.5 text-center"><p class="text-[22px] font-bold text-[#1F2933]">' + s.correct + '/' + s.qs.length + '</p><p class="text-[11px] text-[#9A9386]">答对题数</p></div>';
      h += '<div class="flex-1 rounded-2xl border border-[#E7E2DA] bg-white p-3.5 text-center"><p class="text-[22px] font-bold text-[#4A7C6F]">' + rate + '%</p><p class="text-[11px] text-[#9A9386]">正确率</p></div>';
      h += '</div>';
      if (s.qs.length - s.correct > 0) h += '<p class="mt-4 text-center text-[12px] leading-relaxed text-[#8A8378]">有 ' + (s.qs.length - s.correct) + ' 个单词答错了，已加入错词本，去错词本复习吧</p>';
      h += '<div class="mt-7 flex w-full max-w-xs flex-col gap-2.5">';
      h += '<button type="button" data-act="quiz-again" class="w-full rounded-xl bg-[#1F2933] py-3 text-[14px] font-semibold text-white transition active:scale-[0.98]">再来一次</button>';
      h += '<button type="button" data-act="quiz-exit" class="w-full rounded-xl border border-[#D8D2C6] bg-white py-3 text-[14px] font-semibold text-[#1F2933] transition active:scale-[0.98]">返回</button>';
      h += '</div></div>';
      return h;
    }
    var q = s.qs[s.idx];
    var answered = s.picked !== null;
    var d = dictFor(v.id, unitIdMap ? (unitIdMap[q.word.en] || unit.id) : unit.id, q.word.en);
    var h = '<div class="flex min-h-full flex-col px-5 pt-4 pb-10">';
    h += '<div class="flex items-center justify-between">' + btnBack('quiz-back') + '<p class="text-[13px] font-semibold text-[#1F2933]">' + esc(title) + '</p><p class="w-9 text-right text-[12px] text-[#9A9386]">' + (s.idx + 1) + '/' + s.qs.length + '</p></div>';
    h += '<div class="mt-3 h-1.5 overflow-hidden rounded-full bg-[#F0EDE6]"><div class="h-full rounded-full bg-[#4A7C6F] transition-all duration-300" style="width:' + (s.idx / s.qs.length * 100) + '%"></div></div>';
    h += '<div class="mt-5 rounded-3xl border border-[#E7E2DA] bg-white p-6">';
    h += '<p class="text-[11px] font-medium tracking-widest text-[#9A9386]">' + (q.direction === 'en2zh' ? '选择正确的中文意思' : '选择正确的英文单词') + '</p>';
    if (d && d.emoji) h += '<div class="mt-2 flex justify-center"><span class="text-[40px] leading-none" aria-hidden="true">' + d.emoji + '</span></div>';
    h += '<div class="mt-3 flex items-center justify-center gap-2"><p class="text-center text-[30px] font-bold leading-tight text-[#1F2933]">' + esc(q.direction === 'en2zh' ? q.word.en : q.word.zh) + '</p>' + (q.direction === 'en2zh' ? '<button type="button" data-act="speak" data-word="' + esc(q.word.en) + '" class="flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F1EA] text-[#1F2933] transition active:scale-90" aria-label="播放发音"><span class="material-icons text-[20px]">volume_up</span></button>' : '') + '</div>';
    h += '</div>';
    h += '<div class="mt-4 flex flex-col gap-2.5">';
    q.options.forEach(function (opt, i) {
      var cls = 'border-[#E7E2DA] bg-white text-[#1F2933]';
      if (answered) {
        if (i === q.correctIndex) cls = 'border-[#4A7C6F] bg-[#E8F0EC] text-[#1F2933]';
        else if (i === s.picked) cls = 'border-[#D98E6A] bg-[#FBF3EC] text-[#C2703D]';
        else cls = 'border-[#F0EDE6] bg-[#FAF8F4] text-[#9A9386]';
      }
      h += '<button type="button" data-act="quiz-pick" data-i="' + i + '" class="flex items-center justify-between rounded-xl border px-4 py-3.5 text-left text-[15px] font-medium transition active:scale-[0.99] ' + cls + '"><span>' + esc(opt) + '</span>' + (answered && i === q.correctIndex ? '<span class="material-icons text-[18px] text-[#4A7C6F]">check_circle</span>' : '') + (answered && i === s.picked && i !== q.correctIndex ? '<span class="material-icons text-[18px] text-[#C2703D]">cancel</span>' : '') + '</button>';
    });
    h += '</div>';
    if (answered) {
      h += '<div class="mt-4 rounded-xl bg-[#F4F1EA] px-4 py-3">';
      h += '<p class="text-[13px] text-[#1F2933]">' + (s.picked === q.correctIndex ? '<span class="font-semibold text-[#4A7C6F]">答对了！</span>' : '<span class="font-semibold text-[#C2703D]">正确答案：' + esc(q.direction === 'en2zh' ? q.word.zh : q.word.en) + '</span>') + '</p>';
      h += '<button type="button" data-act="quiz-next" class="mt-2.5 w-full rounded-lg bg-[#1F2933] py-2.5 text-[13px] font-semibold text-white transition active:scale-[0.98]">' + (s.idx + 1 >= s.qs.length ? '查看结果' : '下一题') + '</button>';
      h += '</div>';
    }
    h += '</div>';
    return h;
  }

  /* ---------- 测验 · 听写 ---------- */
  function normInput(s) {
    return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/^['"\-]+|['"\-]+$/g, '');
  }
  function getRoundSize() {
    try { var u = localStorage.getItem(K_ROUND); return u ? Number(u) : null; } catch (e) { return null; }
  }
  function setRoundSize(n) { try { localStorage.setItem(K_ROUND, String(n)); } catch (e) { /* ignore */ } }
  function initDictState() { return { roundSize: getRoundSize(), words: null, idx: 0, input: '', submitted: false, correct: false, hintZh: false, hintLetter: 0, correctCount: 0, finished: false, saved: false }; }

  function renderDictation(v, unit, words, source, title, unitIdMap) {
    if (!dictState) dictState = initDictState();
    var s = dictState;
    var sizes = [];
    [5, 10, 15, 20].forEach(function (n) { if (n < words.length) sizes.push(n); });
    if (sizes.indexOf(words.length) < 0) sizes.push(words.length);
    var chosen = (s.roundSize !== null && sizes.indexOf(s.roundSize) >= 0) ? s.roundSize : words.length;

    /* 选轮数页 */
    if (s.words === null) {
      var h0 = '<div class="flex min-h-full flex-col px-5 pt-4 pb-10">';
      h0 += '<div class="flex items-center justify-between">' + btnBack('dict-back') + '<p class="text-[13px] font-semibold text-[#1F2933]">' + esc(title) + '</p><p class="w-9"></p></div>';
      h0 += '<div class="mt-8 rounded-3xl border border-[#E7E2DA] bg-white p-6">';
      h0 += '<div class="flex flex-col items-center"><span class="flex h-16 w-16 items-center justify-center rounded-full bg-[#FBF6E9] text-[#A67B2E]"><span class="material-icons text-[34px]">tune</span></span><p class="mt-3 text-[17px] font-bold text-[#1F2933]">每轮听写几个单词？</p><p class="mt-1 text-center text-[12px] leading-relaxed text-[#8A8378]">共 ' + words.length + ' 个单词，将从中随机抽取，答错的词会进错词本</p></div>';
      h0 += '<div class="mt-5 grid grid-cols-3 gap-2.5">';
      sizes.forEach(function (n) {
        var isAll = n === words.length;
        var active = chosen === n;
        h0 += '<button type="button" data-act="dict-round" data-n="' + n + '" class="flex flex-col items-center justify-center rounded-2xl border px-2 py-3 transition active:scale-[0.97] ' + (active ? 'border-[#4A7C6F] bg-[#EFF7F2] text-[#4A7C6F]' : 'border-[#E7E2DA] bg-[#FAF8F4] text-[#6B7280]') + '"><span class="text-[18px] font-bold">' + (isAll ? '全部' : n) + '</span><span class="mt-0.5 text-[10px] opacity-70">' + (isAll ? words.length + ' 词' : '词') + '</span></button>';
      });
      h0 += '</div></div>';
      h0 += '<button type="button" data-act="dict-start" class="mt-5 w-full rounded-xl bg-[#1F2933] py-3.5 text-[15px] font-semibold text-white transition active:scale-[0.98]">开始听写</button>';
      h0 += '<p class="mt-3 text-center text-[11px] text-[#9A9386]">下次会记住你选的每轮数量</p>';
      h0 += '</div>';
      return h0;
    }

    /* 结果页 */
    if (s.finished) {
      var rateF = s.words.length > 0 ? Math.round(s.correctCount / s.words.length * 100) : 0;
      var hf = '<div class="flex min-h-full flex-col items-center justify-center px-8 py-10">';
      hf += '<div class="flex h-20 w-20 items-center justify-center rounded-full ' + (rateF >= 80 ? 'bg-[#E8F0EC] text-[#4A7C6F]' : rateF >= 60 ? 'bg-[#FBF3EC] text-[#C2703D]' : 'bg-[#F4F1EA] text-[#8A8378]') + '"><span class="material-icons text-[40px]">' + (rateF >= 80 ? 'emoji_events' : rateF >= 60 ? 'trending_up' : 'school') + '</span></div>';
      hf += '<p class="mt-4 text-[20px] font-bold text-[#1F2933]">听写完成</p>';
      hf += '<p class="mt-1 text-[13px] text-[#6B7280]">' + esc(title) + '</p>';
      hf += '<div class="mt-6 flex w-full max-w-xs gap-3">';
      hf += '<div class="flex-1 rounded-2xl border border-[#E7E2DA] bg-white p-3.5 text-center"><p class="text-[22px] font-bold text-[#1F2933]">' + s.correctCount + '/' + s.words.length + '</p><p class="text-[11px] text-[#9A9386]">写对单词</p></div>';
      hf += '<div class="flex-1 rounded-2xl border border-[#E7E2DA] bg-white p-3.5 text-center"><p class="text-[22px] font-bold text-[#4A7C6F]">' + rateF + '%</p><p class="text-[11px] text-[#9A9386]">正确率</p></div>';
      hf += '</div>';
      if (s.words.length - s.correctCount > 0) hf += '<p class="mt-4 text-center text-[12px] leading-relaxed text-[#8A8378]">有 ' + (s.words.length - s.correctCount) + ' 个单词没写对，已加入错词本，去错词本复习吧</p>';
      hf += '<div class="mt-7 flex w-full max-w-xs flex-col gap-2.5">';
      hf += '<button type="button" data-act="dict-again" class="w-full rounded-xl bg-[#1F2933] py-3 text-[14px] font-semibold text-white transition active:scale-[0.98]">再来一次</button>';
      hf += '<button type="button" data-act="dict-exit" class="w-full rounded-xl border border-[#D8D2C6] bg-white py-3 text-[14px] font-semibold text-[#1F2933] transition active:scale-[0.98]">返回</button>';
      hf += '</div></div>';
      return hf;
    }

    var w = s.words[s.idx];
    var d = dictFor(v.id, unitIdMap ? (unitIdMap[w.en] || unit.id) : unit.id, w.en);
    var prefix = s.hintLetter > 0 ? w.en.slice(0, s.hintLetter) : '';
    var h = '<div class="flex min-h-full flex-col px-5 pt-4 pb-10">';
    h += '<div class="flex items-center justify-between">' + btnBack('dict-back') + '<p class="text-[13px] font-semibold text-[#1F2933]">' + esc(title) + '</p><p class="w-9 text-right text-[12px] text-[#9A9386]">' + (s.idx + 1) + '/' + s.words.length + '</p></div>';
    h += '<div class="mt-3 h-1.5 overflow-hidden rounded-full bg-[#F0EDE6]"><div class="h-full rounded-full bg-[#4A7C6F] transition-all duration-300" style="width:' + (s.idx / s.words.length * 100) + '%"></div></div>';
    h += '<div class="mt-5 rounded-3xl border border-[#E7E2DA] bg-white p-6">';
    h += '<p class="text-center text-[11px] font-medium tracking-widest text-[#9A9386]">听一听，写一写</p>';
    h += '<div class="mt-4 flex flex-col items-center">';
    h += '<button type="button" data-act="speak" data-word="' + esc(w.en) + '" class="flex h-20 w-20 items-center justify-center rounded-full bg-[#4A7C6F] text-white shadow-[0_6px_18px_rgba(74,124,111,0.35)] transition active:scale-90" aria-label="播放发音"><span class="material-icons text-[38px]">volume_up</span></button>';
    h += '<p class="mt-2 text-[12px] text-[#9A9386]">没听清？点一下再听一遍</p></div>';
    if (s.hintZh) {
      h += '<div class="mt-4 flex items-center justify-center gap-2 rounded-2xl bg-[#FBF3EC] px-4 py-3"><span class="text-[26px] leading-none" aria-hidden="true">' + ((d && d.emoji) ? d.emoji : '💡') + '</span><div class="text-center"><p class="text-[16px] font-bold text-[#C2703D]">' + esc(w.zh) + '</p>' + (d ? '<p class="text-[11px] text-[#9A9386]">' + esc(d.pos) + ' ' + esc(d.ipa) + '</p>' : '') + '</div></div>';
    }
    if (s.hintLetter > 0) {
      h += '<div class="mt-3 rounded-xl bg-[#F4F1EA] px-4 py-2 text-center"><p class="text-[12px] text-[#8A8378]">首字母提示：<span class="text-[15px] font-bold text-[#1F2933]">' + esc(prefix) + '</span></p></div>';
    }
    h += '</div>';
    h += '<div class="mt-4 flex gap-2">';
    h += '<button type="button" data-act="dict-hint-zh" class="flex flex-1 items-center justify-center gap-1 rounded-xl border px-3 py-2.5 text-[13px] font-semibold transition active:scale-[0.98] ' + (s.hintZh ? 'border-[#E5C9B5] bg-[#FBF3EC] text-[#C2703D]' : 'border-[#E7E2DA] bg-white text-[#6B7280]') + '"><span class="material-icons text-[16px]">translate</span>' + (s.hintZh ? '收起中文提示' : '中文提示') + '</button>';
    h += '<button type="button" data-act="dict-hint-letter" class="flex flex-1 items-center justify-center gap-1 rounded-xl border px-3 py-2.5 text-[13px] font-semibold transition active:scale-[0.98] ' + (s.hintLetter > 0 ? 'border-[#D8C9A8] bg-[#FBF6E9] text-[#A67B2E]' : 'border-[#E7E2DA] bg-white text-[#6B7280]') + '"><span class="material-icons text-[16px]">lightbulb</span>' + (s.hintLetter > 0 ? '收起字母提示' : '首字母提示') + '</button>';
    h += '</div>';
    h += '<div class="mt-3 rounded-2xl border-2 border-dashed border-[#D8D2C6] bg-white p-4">';
    h += '<input type="text" id="dict-input" value="' + esc(s.input) + '" placeholder="输入你听到的单词…" autocapitalize="off" autocorrect="off" spellcheck="false" class="w-full rounded-xl border border-[#E7E2DA] bg-[#FAF8F4] px-4 py-3 text-center text-[22px] font-bold tracking-wider text-[#1F2933] outline-none placeholder:text-[14px] placeholder:font-normal placeholder:text-[#C9C2B4] focus:border-[#4A7C6F]">';
    h += '</div>';
    if (!s.submitted) {
      h += '<button type="button" data-act="dict-submit"' + (s.input.trim() === '' ? ' disabled' : '') + ' class="mt-4 w-full rounded-xl bg-[#1F2933] py-3.5 text-[15px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-40">提交答案</button>';
    } else {
      h += '<div class="mt-4 rounded-xl px-4 py-3 ' + (s.correct ? 'bg-[#E8F0EC]' : 'bg-[#FBF3EC]') + '">';
      h += '<p class="text-[13px] text-[#1F2933]">' + (s.correct ? '<span class="font-semibold text-[#4A7C6F]">太棒了，写对了！🎉</span>' : '<span class="font-semibold text-[#C2703D]">没写对，正确答案是：</span>') + '</p>';
      if (!s.correct) {
        h += '<div class="mt-2 flex items-center justify-center gap-2 rounded-xl bg-white px-3 py-2.5"><p class="text-[22px] font-bold text-[#1F2933]">' + esc(w.en) + '</p><button type="button" data-act="speak" data-word="' + esc(w.en) + '" class="flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F1EA] text-[#1F2933] transition active:scale-90" aria-label="播放正确答案发音"><span class="material-icons text-[18px]">volume_up</span></button></div>';
        h += '<p class="mt-1.5 text-center text-[12px] text-[#8A8378]">' + esc(w.zh) + '</p>';
      }
      h += '<button type="button" data-act="dict-next" class="mt-2.5 w-full rounded-lg bg-[#1F2933] py-2.5 text-[13px] font-semibold text-white transition active:scale-[0.98]">' + (s.idx + 1 >= s.words.length ? '查看结果' : '下一题') + '</button>';
      h += '</div>';
    }
    h += '</div>';
    return h;
  }

  /* ---------- 我的 · 统计 ---------- */
  function renderMine() {
    var prog = allProgress();
    var wrong = allWrong();
    var records = allRecords();
    var totalWords = VOLUMES.reduce(function (a, v) { return a + v.units.reduce(function (b, u) { return b + u.words.length; }, 0); }, 0);
    var learned = prog.filter(function (p) { return p.studied === 1; }).length;
    var quizCount = records.length;
    var avgRate = records.length > 0 ? Math.round(records.reduce(function (a, r) { return a + r.rate; }, 0) / records.length) : 0;
    var h = '<div class="px-5 pt-4 pb-12">';
    h += '<p class="text-xs font-medium tracking-widest text-[#8A8378]">学习记录与统计</p>';
    h += '<h1 class="mt-1 text-[22px] font-bold text-[#1F2933]">我的</h1>';
    h += '<p class="mt-1 text-sm text-[#6B7280]">查看错词本、测验历史与各分册学习进度</p>';
    h += '<div class="mt-4 grid grid-cols-2 gap-2.5">';
    h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-4"><div class="flex items-center gap-1.5"><span class="material-icons text-[18px] text-[#4A7C6F]">check_circle</span><p class="text-[11px] text-[#8A8378]">已学单词</p></div><p class="mt-1.5 text-[24px] font-bold leading-none text-[#1F2933]">' + learned + '<span class="text-[13px] font-medium text-[#9A9386]"> / ' + totalWords + '</span></p></div>';
    h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-4"><div class="flex items-center gap-1.5"><span class="material-icons text-[18px] text-[#C2703D]">bookmark</span><p class="text-[11px] text-[#8A8378]">错词数</p></div><p class="mt-1.5 text-[24px] font-bold leading-none text-[#1F2933]">' + wrong.length + '</p></div>';
    h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-4"><div class="flex items-center gap-1.5"><span class="material-icons text-[18px] text-[#4A7C6F]">insights</span><p class="text-[11px] text-[#8A8378]">测验次数</p></div><p class="mt-1.5 text-[24px] font-bold leading-none text-[#1F2933]">' + quizCount + '</p></div>';
    h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-4"><div class="flex items-center gap-1.5"><span class="material-icons text-[18px] text-[#C2703D]">trending_up</span><p class="text-[11px] text-[#8A8378]">平均正确率</p></div><p class="mt-1.5 text-[24px] font-bold leading-none text-[#1F2933]">' + avgRate + '%</p></div>';
    h += '</div>';
    h += '<p class="mt-6 text-[13px] font-semibold text-[#1F2933]">分册进度</p>';
    h += '<div class="mt-2.5 flex flex-col gap-2.5">';
    VOLUMES.forEach(function (v) {
      var total = v.units.reduce(function (a, u) { return a + u.words.length; }, 0);
      var l = prog.filter(function (p) { return p.volumeId === v.id && p.studied === 1; }).length;
      var wn = wrong.filter(function (w) { return w.volumeId === v.id; }).length;
      var qn = records.filter(function (r) { return r.volumeId === v.id; }).length;
      h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-3.5">';
      h += '<div class="flex items-center justify-between"><div class="min-w-0"><p class="text-[14px] font-semibold text-[#1F2933]">' + esc(v.label) + '</p><p class="mt-0.5 text-[11px] text-[#9A9386]">已学 ' + l + '/' + total + ' · 错词 ' + wn + ' · 测验 ' + qn + ' 次</p></div><div class="flex shrink-0 gap-1.5">';
      h += '<button type="button" data-act="mine-wrong" data-id="' + esc(v.id) + '" class="flex items-center gap-0.5 rounded-lg bg-[#FBF3EC] px-2.5 py-1.5 text-[11px] font-semibold text-[#C2703D] transition active:scale-95"><span class="material-icons text-[14px]">bookmark</span>错词本</button>';
      h += '<button type="button" data-act="mine-history" data-id="' + esc(v.id) + '" class="flex items-center gap-0.5 rounded-lg bg-[#E8F0EC] px-2.5 py-1.5 text-[11px] font-semibold text-[#4A7C6F] transition active:scale-95"><span class="material-icons text-[14px]">insights</span>历史</button>';
      h += '</div></div>';
      h += '<div class="mt-2 h-1.5 overflow-hidden rounded-full bg-[#F0EDE6]"><div class="h-full rounded-full bg-[#4A7C6F] transition-all duration-500" style="width:' + (total > 0 ? l / total * 100 : 0) + '%"></div></div>';
      h += '</div>';
    });
    h += '</div></div>';
    return h;
  }

  /* ---------- 我的 · 错词本 ---------- */
  function renderWrong(v) {
    var list = getWrong(v.id);
    var h = '<div class="px-5 pt-4 pb-12">';
    h += '<div class="flex items-center gap-2">' + btnBack('wrong-back') + '<div><p class="text-[15px] font-bold text-[#1F2933]">错词本 · ' + esc(v.label) + '</p><p class="text-[11px] text-[#9A9386]">连续答对 2 次自动移出，也可手动移除</p></div></div>';
    if (list.length > 0) {
      h += '<button type="button" data-act="wrong-review" class="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1F2933] py-3 text-[14px] font-semibold text-white transition active:scale-[0.98]"><span class="material-icons text-[18px]">replay</span>开始错词复习（' + list.length + ' 个）</button>';
      var groups = [];
      list.forEach(function (w) {
        var u = null;
        for (var i = 0; i < v.units.length; i++) if (v.units[i].id === w.unitId) u = v.units[i];
        var g = null;
        for (var j = 0; j < groups.length; j++) if (groups[j].unitId === w.unitId) g = groups[j];
        if (!g) { g = { unitId: w.unitId, name: u ? u.name : '其他', items: [] }; groups.push(g); }
        g.items.push(w);
      });
      groups.forEach(function (g) {
        h += '<div class="mt-5"><p class="text-[13px] font-semibold text-[#1F2933]">' + esc(g.name) + '</p><div class="mt-2 flex flex-col gap-2">';
        g.items.forEach(function (w) {
          var d = dictFor(v.id, w.unitId, w.word);
          h += '<div class="flex items-center justify-between rounded-2xl border border-[#E7E2DA] bg-white px-4 py-3">';
          h += '<div class="min-w-0 flex-1"><div class="flex items-center gap-2">' + (d && d.emoji ? '<span class="text-[20px] leading-none" aria-hidden="true">' + d.emoji + '</span>' : '') + '<p class="truncate text-[15px] font-bold text-[#1F2933]">' + esc(w.word) + '</p>' + (w.wrongCount > 1 ? '<span class="rounded-full bg-[#FBF3EC] px-1.5 py-0.5 text-[10px] font-semibold text-[#C2703D]">错 ' + w.wrongCount + ' 次</span>' : '') + '</div>';
          h += '<p class="mt-0.5 truncate text-[12px] text-[#8A8378]">' + esc(w.zh) + '</p></div>';
          h += '<div class="flex shrink-0 items-center gap-1.5">';
          h += '<button type="button" data-act="speak" data-word="' + esc(w.word) + '" class="flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F1EA] text-[#1F2933] transition active:scale-90" aria-label="播放发音"><span class="material-icons text-[18px]">volume_up</span></button>';
          h += '<button type="button" data-act="wrong-remove" data-id="' + esc(w.id) + '" class="flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F1EA] text-[#8A8378] transition active:scale-90" aria-label="移出错词本"><span class="material-icons text-[18px]">delete_outline</span></button>';
          h += '</div></div>';
        });
        h += '</div></div>';
      });
    } else {
      h += '<div class="mt-16 flex flex-col items-center px-8">';
      h += '<span class="material-icons text-[52px] text-[#C9C2B4]">task_alt</span>';
      h += '<p class="mt-4 text-[16px] font-semibold text-[#1F2933]">错词本是空的</p>';
      h += '<p class="mt-1.5 text-center text-[13px] leading-relaxed text-[#6B7280]">完成单元测验后，答错的单词会自动出现在这里</p>';
      h += '<button type="button" data-act="wrong-back" class="mt-6 rounded-xl border border-[#D8D2C6] bg-white px-6 py-2.5 text-[13px] font-semibold text-[#1F2933] transition active:scale-[0.98]">返回分册主页</button>';
      h += '</div>';
    }
    h += '</div>';
    return h;
  }

  /* ---------- 我的 · 历史成绩 ---------- */
  var SOURCE_NAMES = { unit: '单元测验', volume: '全册总测验', dictation: '听写', wrong: '错词复习' };
  function fmtTime(ts) {
    var m = new Date(ts);
    function p(x) { return x < 10 ? '0' + x : '' + x; }
    return m.getFullYear() + '-' + p(m.getMonth() + 1) + '-' + p(m.getDate()) + ' ' + p(m.getHours()) + ':' + p(m.getMinutes());
  }
  function rateTextCls(r) { return r >= 80 ? 'text-[#4A7C6F]' : r >= 60 ? 'text-[#C2703D]' : 'text-[#B3544E]'; }
  function rateBgCls(r) { return r >= 80 ? 'bg-[#E8F0EC]' : r >= 60 ? 'bg-[#FBF3EC]' : 'bg-[#F6E9E7]'; }

  function renderHistory(v) {
    if (!histState) histState = { filter: 'all', confirmId: null };
    var records = getRecords(v.id);
    var s = histState;
    var filtered = s.filter === 'all' ? records : records.filter(function (r) { return r.source === s.filter; });
    var count = records.length;
    var avg = count > 0 ? Math.round(records.reduce(function (a, r) { return a + r.rate; }, 0) / count) : 0;
    var best = count > 0 ? Math.max.apply(null, records.map(function (r) { return r.rate; })) : 0;
    var h = '<div class="px-5 pt-4 pb-12">';
    h += '<div class="flex items-center gap-2">' + btnBack('history-back') + '<div class="min-w-0"><p class="text-[15px] font-bold text-[#1F2933]">测验历史成绩</p><p class="text-[11px] text-[#9A9386]">' + esc(v.label) + '</p></div><button type="button" data-act="history-refresh" class="ml-auto flex h-9 w-9 items-center justify-center rounded-full border border-[#E7E2DA] bg-white text-[#1F2933] transition active:scale-95" aria-label="刷新"><span class="material-icons text-[20px]">refresh</span></button></div>';
    if (count === 0) {
      h += '<div class="mt-14 flex flex-col items-center">';
      h += '<span class="flex h-16 w-16 items-center justify-center rounded-full bg-[#F4F1EA] text-[#C9C2B4]"><span class="material-icons text-[32px]">insights</span></span>';
      h += '<p class="mt-4 text-[14px] font-semibold text-[#1F2933]">还没有测验记录</p>';
      h += '<p class="mt-1 text-center text-[12px] text-[#9A9386]">完成一次单元测验、全册总测验或错词复习后，成绩会自动保存在这里</p>';
      h += '<button type="button" data-act="history-empty-back" class="mt-5 rounded-xl bg-[#1F2933] px-6 py-2.5 text-[13px] font-semibold text-white transition active:scale-[0.98]">去测验</button>';
      h += '</div></div>';
      return h;
    }
    h += '<div class="mt-4 grid grid-cols-3 gap-2.5">';
    h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-3 text-center"><p class="text-[20px] font-bold text-[#1F2933]">' + count + '</p><p class="mt-0.5 text-[10px] text-[#9A9386]">测验次数</p></div>';
    h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-3 text-center"><p class="text-[20px] font-bold text-[#4A7C6F]">' + avg + '%</p><p class="mt-0.5 text-[10px] text-[#9A9386]">平均正确率</p></div>';
    h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-3 text-center"><p class="text-[20px] font-bold text-[#C2703D]">' + best + '%</p><p class="mt-0.5 text-[10px] text-[#9A9386]">最高正确率</p></div>';
    h += '</div>';
    h += '<div class="mt-3 rounded-2xl border border-[#E7E2DA] bg-white p-3.5"><p class="text-[12px] font-semibold text-[#1F2933]">分项统计</p><div class="mt-2.5 flex flex-col gap-2">';
    ['unit', 'volume', 'dictation', 'wrong'].forEach(function (src) {
      var sub = records.filter(function (r) { return r.source === src; });
      var c = sub.length;
      var a = c > 0 ? Math.round(sub.reduce(function (x, r) { return x + r.rate; }, 0) / c) : 0;
      h += '<div class="flex items-center justify-between"><span class="text-[12px] text-[#6B7280]">' + SOURCE_NAMES[src] + '</span><span class="text-[12px] text-[#1F2933]">' + (c > 0 ? '<strong class="' + rateTextCls(a) + '">' + a + '%</strong><span class="text-[#9A9386]"> · ' + c + ' 次</span>' : '<span class="text-[#C9C2B4]">暂未进行</span>') + '</span></div>';
    });
    h += '</div></div>';
    h += '<div class="mt-5 flex gap-2 overflow-x-auto pb-1">';
    [['all', '全部'], ['unit', '单元测验'], ['volume', '全册总测验'], ['dictation', '听写'], ['wrong', '错词复习']].forEach(function (pair) {
      h += '<button type="button" data-act="history-filter" data-f="' + pair[0] + '" class="shrink-0 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition active:scale-95 ' + (s.filter === pair[0] ? 'bg-[#1F2933] text-white' : 'border border-[#E7E2DA] bg-white text-[#6B7280]') + '">' + pair[1] + '</button>';
    });
    h += '</div>';
    h += '<div class="mt-2.5 flex flex-col gap-2.5">';
    filtered.forEach(function (r) {
      h += '<div class="rounded-2xl border border-[#E7E2DA] bg-white p-3.5">';
      h += '<div class="flex items-start justify-between gap-2"><div class="min-w-0"><p class="truncate text-[13px] font-semibold text-[#1F2933]">' + esc(r.title) + '</p><p class="mt-0.5 text-[11px] text-[#9A9386]">' + fmtTime(r.createdAt) + ' · ' + (SOURCE_NAMES[r.source] || r.source) + '</p></div><span class="flex h-9 w-14 shrink-0 items-center justify-center rounded-lg text-[13px] font-bold ' + rateBgCls(r.rate) + ' ' + rateTextCls(r.rate) + '">' + r.rate + '%</span></div>';
      h += '<div class="mt-2 flex items-center justify-between"><p class="text-[11px] text-[#8A8378]">答对 ' + r.correct + '/' + r.total + ' 题</p>';
      if (s.confirmId === r.id) {
        h += '<div class="flex gap-1.5"><button type="button" data-act="history-confirm-delete" data-id="' + esc(r.id) + '" class="rounded-lg bg-[#B3544E] px-2.5 py-1 text-[11px] font-semibold text-white transition active:scale-95">确认删除</button><button type="button" data-act="history-cancel-delete" class="rounded-lg border border-[#D8D2C6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6B7280] transition active:scale-95">取消</button></div>';
      } else {
        h += '<button type="button" data-act="history-delete" data-id="' + esc(r.id) + '" class="flex items-center gap-0.5 rounded-lg px-2 py-1 text-[11px] text-[#9A9386] transition active:scale-95" aria-label="删除记录"><span class="material-icons text-[14px]">delete_outline</span>删除</button>';
      }
      h += '</div></div>';
    });
    h += '</div>';
    if (filtered.length === 0) h += '<p class="mt-8 text-center text-[12px] text-[#9A9386]">这个分类下还没有测验记录</p>';
    h += '</div>';
    return h;
  }

  /* ---------- 空状态 ---------- */
  function renderEmpty(backAct) {
    return '<div class="flex min-h-screen flex-col items-center justify-center px-8"><p class="text-[15px] font-semibold text-[#1F2933]">页面出了点问题</p><button type="button" data-act="' + (backAct || 'go-home') + '" class="mt-4 rounded-xl bg-[#1F2933] px-6 py-2.5 text-[13px] font-semibold text-white">返回</button></div>';
  }

  /* ---------- 底部导航 ---------- */
  function renderNav() {
    var h = '<header class="sticky top-0 z-20 border-b border-[#EFEAE1] bg-[#F7F5F1]/95 px-5 pb-3 pt-3 backdrop-blur">';
    h += '<p class="text-[15px] font-bold text-[#1F2933]">小学英语背单词</p>';
    h += '<p class="text-[11px] text-[#9A9386]">人教版 PEP · 三至六年级</p></header>';
    h += '<nav class="bottom-nav fixed bottom-0 left-0 right-0 z-30 border-t border-[#EFEAE1] bg-white/95 backdrop-blur"><div class="grid grid-cols-3">';
    TABS.forEach(function (t) {
      var active = state.tab === t.key;
      h += '<button type="button" data-act="tab" data-tab="' + esc(t.key) + '" class="flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-semibold transition active:scale-[0.97] ' + (active ? 'text-[#1F2933]' : 'text-[#9A9386]') + '"><span class="material-icons text-[22px] ' + (active ? 'text-[#F59E0B]' : 'text-[#B4AD9F]') + '">' + t.icon + '</span>' + t.label + '<span class="h-1 w-1 rounded-full transition ' + (active ? 'bg-[#F59E0B]' : 'bg-transparent') + '"></span></button>';
    });
    h += '</div></nav>';
    return h;
  }

  /* ---------- 总渲染 ---------- */
  function render() {
    clearDictTimers();
    var body = '';
    if (state.tab === 'learn') {
      if (state.learn.name === 'home') body = renderHome();
      else if (state.learn.name === 'volume') {
        var v = getVolume(state.learn.volumeId);
        body = v ? renderVolume(v) : renderEmpty('go-home');
      } else if (state.learn.name === 'learn') {
        var v2 = getVolume(state.learn.volumeId);
        var u2 = v2 ? getUnit(v2.id, state.learn.unitId) : null;
        body = (v2 && u2) ? renderLearn(v2, u2) : renderEmpty('go-volume');
      } else body = renderEmpty('go-home');
    } else if (state.tab === 'quiz') {
      var q = state.quiz;
      if (q.name === 'hub') body = renderQuizHub();
      else {
        var v3 = getVolume(q.volumeId);
        var first = v3 ? v3.units[0] : null;
        if (!v3 || !first) body = renderEmpty('go-hub');
        else if (q.name === 'unitDictation') {
          var u3 = getUnit(v3.id, q.unitId);
          body = u3 ? renderDictation(v3, u3, u3.words, 'unit', u3.name + ' 听写', null) : renderEmpty('go-hub');
        } else if (q.name === 'volumeDictation') {
          var words = v3.units.reduce(function (a, u) { return a.concat(u.words); }, []);
          body = words.length === 0 ? renderEmpty('go-hub') : renderDictation(v3, first, words, 'volume', '全册单词听写', unitIdMap(v3));
        } else if (q.name === 'unitQuiz') {
          var u4 = getUnit(v3.id, q.unitId);
          body = u4 ? renderQuiz(v3, u4, u4.words, 'unit', u4.name + ' 测验', null) : renderEmpty('go-hub');
        } else if (q.name === 'volumeQuiz') {
          var words2 = v3.units.reduce(function (a, u) { return a.concat(u.words); }, []);
          body = words2.length === 0 ? renderEmpty('go-hub') : renderQuiz(v3, first, words2, 'volume', '全册总测验', unitIdMap(v3));
        } else if (q.name === 'wrongQuiz') {
          body = (!q.words || q.words.length === 0) ? renderEmpty('go-hub') : renderQuiz(v3, first, q.words, 'wrong', '错词复习', q.unitIds || {});
        } else body = renderEmpty('go-hub');
      }
    } else if (state.tab === 'mine') {
      var mn = state.mine;
      if (mn.name === 'hub') body = renderMine();
      else if (mn.name === 'wrong') {
        var v5 = getVolume(mn.volumeId);
        body = v5 ? renderWrong(v5) : renderEmpty('go-hub');
      } else if (mn.name === 'wrongQuiz') {
        var v6 = getVolume(mn.volumeId);
        var first6 = v6 ? v6.units[0] : null;
        body = (!v6 || !first6 || !mn.words || mn.words.length === 0) ? renderEmpty('go-wrong') : renderQuiz(v6, first6, mn.words, 'wrong', '错词复习', mn.unitIds || {});
      } else if (mn.name === 'history') {
        var v7 = getVolume(mn.volumeId);
        body = v7 ? renderHistory(v7) : renderEmpty('go-hub');
      } else body = renderEmpty('go-hub');
    }
    app.innerHTML = '<div id="container">' + renderNav() + '<main class="pb-[92px]">' + body + '</main></div>';
    afterRender();
  }

  function unitIdMap(v) {
    var map = {};
    v.units.forEach(function (u) { u.words.forEach(function (w) { map[w.en] = u.id; }); });
    return map;
  }

  function afterRender() {
    /* 听写：自动播放 + 聚焦输入框 */
    if (state.tab === 'quiz' && (state.quiz.name === 'unitDictation' || state.quiz.name === 'volumeDictation')) {
      if (dictState && dictState.words && !dictState.finished) {
        var w = dictState.words[dictState.idx];
        dictTimers.push(setTimeout(function () { speak(w.en); }, 350));
        dictTimers.push(setTimeout(function () {
          var input = document.getElementById('dict-input');
          if (input) input.focus();
        }, 600));
        var input = document.getElementById('dict-input');
        if (input) {
          input.addEventListener('input', function () { dictState.input = input.value; var btn = app.querySelector('[data-act="dict-submit"]'); if (btn) btn.disabled = input.value.trim() === ''; });
          input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); dictSubmit(); } });
        }
      }
    }
  }

  /* ---------- 听写动作 ---------- */
  function dictSubmit() {
    var s = dictState;
    if (!s || !s.words || s.submitted || s.finished) return;
    var w = s.words[s.idx];
    if (s.input.trim() === '') return;
    var ok = normInput(s.input) === normInput(w.en);
    s.submitted = true;
    s.correct = ok;
    if (ok) s.correctCount += 1;
    var vid = state.quiz.volumeId;
    var v = getVolume(vid);
    var map = state.quiz.name === 'volumeDictation' ? unitIdMap(v) : null;
    var unitId = map ? (map[w.en] || v.units[0].id) : state.quiz.unitId;
    if (state.quiz.name === 'unitDictation' || state.quiz.name === 'volumeDictation') {
      recordQuizResult(vid, unitId, w.en, ok);
      recordWrong(vid, unitId, w.en, w.zh, ok);
    }
    render();
  }
  function dictNext() {
    var s = dictState;
    s.input = ''; s.submitted = false; s.correct = false; s.hintZh = false; s.hintLetter = 0;
    if (s.idx + 1 >= s.words.length) {
      s.finished = true;
      if (!s.saved) {
        s.saved = true;
        var vid = state.quiz.volumeId;
        var v = getVolume(vid);
        var map = state.quiz.name === 'volumeDictation' ? unitIdMap(v) : null;
        var firstWord = s.words[0];
        var unitId = map ? (map[firstWord.en] || v.units[0].id) : state.quiz.unitId;
        addRecord({ volumeId: vid, unitId: unitId, source: 'dictation', title: state.quiz.name === 'volumeDictation' ? '全册单词听写' : (getUnit(vid, unitId) ? getUnit(vid, unitId).name + ' 听写' : '听写'), total: s.words.length, correct: s.correctCount });
      }
    } else s.idx += 1;
    render();
  }

  /* ---------- 测验动作 ---------- */
  function quizPick(i) {
    var s = quizState;
    if (s.picked !== null || s.finished) return;
    s.picked = i;
    var q = s.qs[s.idx];
    var ok = i === q.correctIndex;
    if (ok) s.correct += 1;
    var fromMine = state.mine.name === 'wrongQuiz';
    var vid = fromMine ? state.mine.volumeId : state.quiz.volumeId;
    var v = getVolume(vid);
    var map = (state.quiz.name === 'volumeQuiz' || state.quiz.name === 'wrongQuiz') ? unitIdMap(v) : (fromMine ? (state.mine.unitIds || {}) : null);
    var unitId = map ? (map[q.word.en] || v.units[0].id) : state.quiz.unitId;
    if (state.quiz.name === 'unitQuiz' || state.quiz.name === 'volumeQuiz' || state.quiz.name === 'wrongQuiz' || fromMine) {
      recordQuizResult(vid, unitId, q.word.en, ok);
      recordWrong(vid, unitId, q.word.en, q.word.zh, ok);
    }
    render();
  }
  function quizNext() {
    var s = quizState;
    s.picked = null;
    if (s.idx + 1 >= s.qs.length) {
      s.finished = true;
      if (!s.saved) {
        s.saved = true;
        var fromMine = state.mine.name === 'wrongQuiz';
        var vid = fromMine ? state.mine.volumeId : state.quiz.volumeId;
        var v = getVolume(vid);
        var firstQ = s.qs[0];
        var map = (state.quiz.name === 'volumeQuiz' || state.quiz.name === 'wrongQuiz') ? unitIdMap(v) : (fromMine ? (state.mine.unitIds || {}) : null);
        var unitId = map ? (map[firstQ.word.en] || v.units[0].id) : state.quiz.unitId;
        var source = state.quiz.name === 'unitQuiz' ? 'unit' : state.quiz.name === 'volumeQuiz' ? 'volume' : 'wrong';
        var title = source === 'unit' ? (getUnit(vid, unitId) ? getUnit(vid, unitId).name + ' 测验' : '单元测验') : source === 'volume' ? '全册总测验' : '错词复习';
        addRecord({ volumeId: vid, unitId: unitId, source: source, title: title, total: s.qs.length, correct: s.correct });
      }
    } else s.idx += 1;
    render();
  }

  /* ---------- 事件处理 ---------- */
  function startUnitQuiz(vid, uid_) { state.quiz = { name: 'unitQuiz', volumeId: vid, unitId: uid_ }; quizState = null; state.tab = 'quiz'; render(); }
  function startUnitDictation(vid, uid_) { state.quiz = { name: 'unitDictation', volumeId: vid, unitId: uid_ }; dictState = null; state.tab = 'quiz'; render(); }
  function startVolumeQuiz(vid) { state.quiz = { name: 'volumeQuiz', volumeId: vid }; quizState = null; state.tab = 'quiz'; render(); }
  function startVolumeDictation(vid) { state.quiz = { name: 'volumeDictation', volumeId: vid }; dictState = null; state.tab = 'quiz'; render(); }
  function startWrongQuiz(vid, words, unitIds, from) {
    if (from === 'mine') { state.mine = { name: 'wrongQuiz', volumeId: vid, words: words, unitIds: unitIds }; }
    else { state.quiz = { name: 'wrongQuiz', volumeId: vid, words: words, unitIds: unitIds }; }
    quizState = null; state.tab = 'quiz'; render();
  }

  app.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    var vid, uid_, u, v;

    switch (act) {
      case 'tab':
        state.tab = el.getAttribute('data-tab');
        if (state.tab === 'learn') learnState = null;
        if (state.tab === 'quiz') { quizState = null; dictState = null; }
        if (state.tab === 'mine') histState = null;
        render();
        break;
      case 'sel-volume':
        state.learn = { name: 'volume', volumeId: el.getAttribute('data-id') };
        render();
        break;
      case 'vol-back':
        state.learn = { name: 'home' };
        render();
        break;
      case 'go-home':
        state.learn = { name: 'home' }; state.tab = 'learn';
        render();
        break;
      case 'go-volume':
        state.learn = { name: 'volume', volumeId: state.learn.volumeId }; state.tab = 'learn';
        render();
        break;
      case 'go-hub':
        state.quiz = { name: 'hub', volumeId: null }; state.tab = 'quiz';
        render();
        break;
      case 'go-wrong':
        state.mine = { name: 'wrong', volumeId: state.mine.volumeId }; state.tab = 'mine';
        render();
        break;
      case 'unit-learn':
        state.learn = { name: 'learn', volumeId: state.learn.volumeId, unitId: el.getAttribute('data-unit') };
        learnState = null;
        render();
        break;
      case 'unit-quiz':
        startUnitQuiz(state.learn.volumeId, el.getAttribute('data-unit'));
        break;
      case 'unit-dictation':
        startUnitDictation(state.learn.volumeId, el.getAttribute('data-unit'));
        break;
      case 'vol-quiz':
        startVolumeQuiz(state.learn.volumeId);
        break;
      case 'vol-dictation':
        startVolumeDictation(state.learn.volumeId);
        break;
      case 'vol-wrong':
        state.mine = { name: 'wrong', volumeId: state.learn.volumeId };
        state.tab = 'mine';
        render();
        break;
      case 'vol-history':
        state.mine = { name: 'history', volumeId: state.learn.volumeId };
        histState = null;
        state.tab = 'mine';
        render();
        break;
      /* 单词卡 */
      case 'card-back':
        state.learn = { name: 'volume', volumeId: state.learn.volumeId };
        learnState = null;
        render();
        break;
      case 'card-toggle':
        if (learnState) { learnState.revealed = !learnState.revealed; render(); }
        break;
      case 'card-next': {
        if (!learnState) break;
        vid = state.learn.volumeId; uid_ = state.learn.unitId;
        v = getVolume(vid); u = getUnit(vid, uid_);
        if (v && u) markStudied(vid, uid_, u.words[learnState.idx].en);
        learnState.learned += 1;
        learnState.revealed = false;
        if (learnState.idx + 1 >= u.words.length) { learnState.done = true; }
        else learnState.idx += 1;
        render();
        break;
      }
      case 'card-quiz':
        startUnitQuiz(state.learn.volumeId, state.learn.unitId);
        break;
      case 'card-restart':
        learnState = initLearnState(null);
        render();
        break;
      case 'card-exit':
        state.learn = { name: 'volume', volumeId: state.learn.volumeId };
        learnState = null;
        render();
        break;
      /* 测验中心 */
      case 'hub-volume':
        state.quiz = { name: 'hub', volumeId: el.getAttribute('data-id') };
        render();
        break;
      case 'hub-volumequiz':
        startVolumeQuiz(state.quiz.volumeId || VOLUMES[0].id);
        break;
      case 'hub-volumedictation':
        startVolumeDictation(state.quiz.volumeId || VOLUMES[0].id);
        break;
      case 'hub-wrongreview': {
        vid = state.quiz.volumeId || VOLUMES[0].id;
        v = getVolume(vid);
        var wl = getWrong(vid);
        if (wl.length === 0) break;
        var words = wl.map(function (w) { return { en: w.word, zh: w.zh }; });
        var map = {};
        wl.forEach(function (w) { map[w.word] = w.unitId; });
        startWrongQuiz(vid, words, map, 'quiz');
        break;
      }
      case 'hub-unit-quiz':
        startUnitQuiz(state.quiz.volumeId || VOLUMES[0].id, el.getAttribute('data-unit'));
        break;
      case 'hub-unit-dictation':
        startUnitDictation(state.quiz.volumeId || VOLUMES[0].id, el.getAttribute('data-unit'));
        break;
      /* 测验进行中 */
      case 'quiz-back':
        state.quiz = { name: 'hub', volumeId: state.quiz.volumeId };
        quizState = null;
        render();
        break;
      case 'quiz-pick':
        quizPick(Number(el.getAttribute('data-i')));
        break;
      case 'quiz-next':
        quizNext();
        break;
      case 'quiz-again':
        quizState = null;
        render();
        break;
      case 'quiz-exit':
        if (state.mine.name === 'wrongQuiz') { state.mine = { name: 'wrong', volumeId: state.mine.volumeId }; state.tab = 'mine'; }
        else state.quiz = { name: 'hub', volumeId: state.quiz.volumeId };
        quizState = null;
        render();
        break;
      /* 听写 */
      case 'dict-back':
        state.quiz = { name: 'hub', volumeId: state.quiz.volumeId };
        dictState = null;
        render();
        break;
      case 'dict-round':
        if (dictState) dictState.roundSize = Number(el.getAttribute('data-n'));
        render();
        break;
      case 'dict-start': {
        var s = dictState;
        var n = (s.roundSize !== null) ? s.roundSize : currentDictWords().length;
        setRoundSize(n);
        s.words = shuffle(currentDictWords()).slice(0, n);
        s.idx = 0; s.input = ''; s.submitted = false; s.correct = false; s.hintZh = false; s.hintLetter = 0; s.correctCount = 0; s.finished = false; s.saved = false;
        render();
        break;
      }
      case 'dict-hint-zh':
        if (dictState) { dictState.hintZh = !dictState.hintZh; render(); }
        break;
      case 'dict-hint-letter':
        if (dictState) { dictState.hintLetter = dictState.hintLetter > 0 ? 0 : 1; render(); }
        break;
      case 'dict-submit':
        dictSubmit();
        break;
      case 'dict-next':
        dictNext();
        break;
      case 'dict-again':
        dictState.words = shuffle(currentDictWords()).slice(0, dictState.words.length);
        dictState.idx = 0; dictState.input = ''; dictState.submitted = false; dictState.correct = false; dictState.hintZh = false; dictState.hintLetter = 0; dictState.correctCount = 0; dictState.finished = false; dictState.saved = false;
        render();
        break;
      case 'dict-exit':
        state.quiz = { name: 'hub', volumeId: state.quiz.volumeId };
        dictState = null;
        render();
        break;
      /* 我的 */
      case 'mine-wrong':
        state.mine = { name: 'wrong', volumeId: el.getAttribute('data-id') };
        render();
        break;
      case 'mine-history':
        state.mine = { name: 'history', volumeId: el.getAttribute('data-id') };
        histState = null;
        render();
        break;
      case 'wrong-back':
        state.mine = { name: 'hub' };
        render();
        break;
      case 'wrong-review': {
        vid = state.mine.volumeId;
        var wl2 = getWrong(vid);
        if (wl2.length === 0) break;
        var words2 = wl2.map(function (w) { return { en: w.word, zh: w.zh }; });
        var map2 = {};
        wl2.forEach(function (w) { map2[w.word] = w.unitId; });
        startWrongQuiz(vid, words2, map2, 'mine');
        break;
      }
      case 'wrong-remove':
        removeWrong(el.getAttribute('data-id'));
        render();
        break;
      case 'history-back':
        state.mine = { name: 'hub' };
        histState = null;
        render();
        break;
      case 'history-refresh':
        render();
        break;
      case 'history-empty-back':
        state.mine = { name: 'hub' };
        render();
        break;
      case 'history-filter':
        if (histState) histState.filter = el.getAttribute('data-f');
        render();
        break;
      case 'history-delete':
        if (histState) histState.confirmId = el.getAttribute('data-id');
        render();
        break;
      case 'history-confirm-delete':
        deleteRecord(el.getAttribute('data-id'));
        if (histState) histState.confirmId = null;
        render();
        break;
      case 'history-cancel-delete':
        if (histState) histState.confirmId = null;
        render();
        break;
      /* 发音 */
      case 'speak':
        e.stopPropagation();
        speak(el.getAttribute('data-word'));
        break;
    }
  });

  /* 当前听写词池 */
  function currentDictWords() {
    if (state.quiz.name === 'unitDictation') {
      var u = getUnit(state.quiz.volumeId, state.quiz.unitId);
      return u ? u.words : [];
    }
    var v = getVolume(state.quiz.volumeId);
    return v ? v.units.reduce(function (a, x) { return a.concat(x.words); }, []) : [];
  }

  /* 卡片点击不触发父级（发音按钮 stopPropagation 已处理） */

  render();
})();
