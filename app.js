(function () {
  'use strict';

  var CATEGORIES = [
    'ネットワーク基礎',
    '遅延・効率の計算',
    'アプリケーション層・ソケット',
    'UDP・チェックサム',
    '信頼性のあるデータ転送（SW/GBN/SR）',
    'TCP',
    'IP・ネットワーク層',
    'サブネット・CIDR'
  ];
  var TF_FILTER = '__truefalse__';
  var KEY_WRONG = 'cnquiz.wrongIds';
  var KEY_SHUFFLE = 'cnquiz.shuffle';

  // ---------- localStorage（使えない環境でも止まらないように） ----------
  var storageOk = true;
  function load(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) {
      storageOk = false;
      return fallback;
    }
  }
  function save(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      storageOk = false;
      return false;
    }
  }
  function remove(key) {
    try { window.localStorage.removeItem(key); } catch (e) { storageOk = false; }
  }

  // メモリ上にも保持（ストレージが使えなくても同じセッション内では動く）
  var wrongIds = sanitizeIds(load(KEY_WRONG, []));
  function sanitizeIds(v) {
    if (!Array.isArray(v)) return [];
    return v.filter(function (x) { return typeof x === 'number'; });
  }
  function markWrong(id) {
    if (wrongIds.indexOf(id) === -1) wrongIds.push(id);
    wrongIds.sort(function (a, b) { return a - b; });
    save(KEY_WRONG, wrongIds);
  }
  function markRight(id) {
    var i = wrongIds.indexOf(id);
    if (i !== -1) { wrongIds.splice(i, 1); save(KEY_WRONG, wrongIds); }
  }

  // ---------- 状態 ----------
  var questions = [];
  var byId = {};
  var session = null; // { list, index, results: [{q, chosen, correct}], answered, label }

  // ---------- DOM ----------
  function $(id) { return document.getElementById(id); }
  var screens = { home: $('screen-home'), quiz: $('screen-quiz'), result: $('screen-result') };
  function show(name) {
    Object.keys(screens).forEach(function (k) { screens[k].hidden = k !== name; });
    window.scrollTo(0, 0);
  }

  // 英語（日本語）形式
  function bilingual(en, ja) {
    return ja ? en + '（' + ja + '）' : en;
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ---------- ホーム ----------
  function initHome() {
    var sel = $('categorySelect');
    CATEGORIES.forEach(function (c) {
      var n = questions.filter(function (q) { return q.category === c; }).length;
      var o = document.createElement('option');
      o.value = c; o.textContent = c + '（' + n + '問）';
      sel.appendChild(o);
    });
    var tfN = questions.filter(function (q) { return q.type === 'truefalse'; }).length;
    var o2 = document.createElement('option');
    o2.value = TF_FILTER; o2.textContent = '正誤問題のみ（' + tfN + '問）';
    sel.appendChild(o2);

    var tg = $('shuffleToggle');
    tg.checked = !!load(KEY_SHUFFLE, false);
    tg.addEventListener('change', function () { save(KEY_SHUFFLE, tg.checked); refreshHome(); });

    document.querySelectorAll('[data-mode]').forEach(function (b) {
      b.addEventListener('click', function () { startMode(b.getAttribute('data-mode'), b.getAttribute('data-count')); });
    });
    $('resetBtn').addEventListener('click', function () {
      if (!wrongIds.length) return;
      if (!window.confirm('間違えた問題の記録（' + wrongIds.length + '問）を削除しますか？')) return;
      wrongIds = [];
      remove(KEY_WRONG);
      refreshHome();
    });
    refreshHome();
  }

  function refreshHome() {
    var n = wrongIds.length;
    $('reviewInfo').textContent = n ? n + '問（' + wrongIds.map(function (i) { return 'Q' + i; }).join(', ') + '）' : '記録なし';
    $('reviewBtn').disabled = n === 0;
    $('resetBtn').disabled = n === 0;
    $('storageNote').textContent = storageOk ? '' : '※この環境ではブラウザ保存が使えないため、記録はページを閉じると消えます。';
    $('progress').textContent = '';
  }

  function startMode(mode, count) {
    var list, label;
    if (mode === 'all') {
      list = questions.slice(); label = '全問';
    } else if (mode === 'category') {
      var c = $('categorySelect').value;
      list = c === TF_FILTER
        ? questions.filter(function (q) { return q.type === 'truefalse'; })
        : questions.filter(function (q) { return q.category === c; });
      label = c === TF_FILTER ? '正誤問題のみ' : c;
    } else if (mode === 'random') {
      list = shuffle(questions);
      if (count !== 'all') list = list.slice(0, parseInt(count, 10));
      label = 'ランダム ' + list.length + '問';
    } else if (mode === 'review') {
      list = wrongIds.map(function (id) { return byId[id]; }).filter(Boolean);
      label = '復習';
    }
    startSession(list, label);
  }

  function startSession(list, label) {
    if (!list || !list.length) return;
    session = { list: list, index: 0, results: [], answered: false, label: label };
    show('quiz');
    renderQuestion();
  }

  // ---------- 出題 ----------
  function renderQuestion() {
    var q = session.list[session.index];
    session.answered = false;
    $('progress').textContent = (session.index + 1) + ' / ' + session.list.length;
    $('qNumber').textContent = 'Q' + q.id + (q.type === 'truefalse' ? '（正誤）' : '');
    $('qCategory').textContent = q.category;
    $('qEn').textContent = q.question_en;
    $('qJa').textContent = '（' + q.question_ja + '）';
    $('feedback').hidden = true;

    var opts = q.options.slice();
    var doShuffle = $('shuffleToggle').checked && q.type !== 'truefalse';
    if (doShuffle) opts = shuffle(opts);

    var box = $('options');
    box.innerHTML = '';
    opts.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'opt';
      b.setAttribute('data-key', o.key);
      var k = document.createElement('span'); k.className = 'key'; k.textContent = o.key;
      var t = document.createElement('span'); t.className = 'txt';
      var en = document.createElement('span'); en.textContent = o.en;
      t.appendChild(en);
      if (o.ja) {
        var ja = document.createElement('span'); ja.className = 'ja'; ja.textContent = '（' + o.ja + '）';
        t.appendChild(ja);
      }
      b.appendChild(k); b.appendChild(t);
      b.addEventListener('click', function () { answer(o.key); });
      box.appendChild(b);
    });
    var first = box.querySelector('.opt');
    if (first) first.focus({ preventScroll: true });
  }

  function answer(key) {
    if (session.answered) return;
    session.answered = true;
    var q = session.list[session.index];
    var correct = key === q.answer;
    session.results.push({ q: q, chosen: key, correct: correct });
    if (correct) markRight(q.id); else markWrong(q.id);

    document.querySelectorAll('#options .opt').forEach(function (b) {
      var k = b.getAttribute('data-key');
      b.disabled = true;
      var tag = null;
      if (k === q.answer) { b.classList.add('correct'); tag = k === key ? '正解・あなたの回答' : '正解'; }
      else if (k === key) { b.classList.add('wrong'); tag = 'あなたの回答'; }
      else b.classList.add('dim');
      if (tag) { var s = document.createElement('span'); s.className = 'tag'; s.textContent = tag; b.appendChild(s); }
    });

    var v = $('verdict');
    v.textContent = correct ? '○ 正解！' : '× 不正解';
    v.className = 'verdict ' + (correct ? 'ok' : 'ng');
    var ans = optionOf(q, q.answer), mine = optionOf(q, key);
    $('answerLine').textContent = correct
      ? '正解：' + q.answer + '. ' + bilingual(ans.en, ans.ja)
      : '正解：' + q.answer + '. ' + bilingual(ans.en, ans.ja) + '　／　あなたの回答：' + key + '. ' + bilingual(mine.en, mine.ja);
    $('explanation').textContent = q.explanation_ja;
    var hasNote = !!(q.note_ja && q.note_ja.trim());
    $('noteBox').hidden = !hasNote;
    $('note').textContent = hasNote ? q.note_ja : '';
    var last = session.index === session.list.length - 1;
    $('nextBtn').textContent = last ? '結果を見る' : '次の問題へ';
    $('feedback').hidden = false;
    $('nextBtn').focus({ preventScroll: true });
    $('feedback').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function optionOf(q, key) {
    for (var i = 0; i < q.options.length; i++) if (q.options[i].key === key) return q.options[i];
    return { en: key, ja: '' };
  }

  function next() {
    if (!session || !session.answered) return;
    if (session.index < session.list.length - 1) {
      session.index++;
      renderQuestion();
      window.scrollTo(0, 0);
    } else {
      showResult();
    }
  }

  // ---------- 結果 ----------
  function showResult() {
    var r = session.results;
    var total = r.length;
    var ok = r.filter(function (x) { return x.correct; }).length;
    var pct = total ? Math.round(ok / total * 1000) / 10 : 0;
    $('progress').textContent = '';
    $('scoreBig').textContent = total ? pct + '%' : '—';
    $('scoreSub').textContent = session.label + '：' + total + '問中 ' + ok + '問正解' +
      (total < session.list.length ? '（全' + session.list.length + '問中 ' + total + '問で中断）' : '');

    var tb = $('catTable');
    tb.innerHTML = '';
    CATEGORIES.forEach(function (c) {
      var items = r.filter(function (x) { return x.q.category === c; });
      if (!items.length) return;
      var n = items.filter(function (x) { return x.correct; }).length;
      var p = Math.round(n / items.length * 100);
      var tr = document.createElement('tr');
      var td1 = document.createElement('td');
      td1.textContent = c;
      var bar = document.createElement('span'); bar.className = 'bar';
      var fill = document.createElement('i'); fill.style.width = p + '%';
      bar.appendChild(fill); td1.appendChild(bar);
      var td2 = document.createElement('td'); td2.textContent = n + ' / ' + items.length;
      var td3 = document.createElement('td'); td3.textContent = p + '%';
      tr.appendChild(td1); tr.appendChild(td2); tr.appendChild(td3);
      tb.appendChild(tr);
    });

    var wl = $('wrongList');
    wl.innerHTML = '';
    var wrong = r.filter(function (x) { return !x.correct; });
    if (!wrong.length) {
      var li0 = document.createElement('li'); li0.textContent = total ? '全問正解です！' : '回答した問題がありません。';
      wl.appendChild(li0);
    }
    wrong.forEach(function (x) {
      var li = document.createElement('li');
      var qq = document.createElement('div'); qq.className = 'wq';
      qq.textContent = 'Q' + x.q.id + '. ' + x.q.question_en.split('\n')[0];
      var jj = document.createElement('div'); jj.className = 'wa';
      jj.textContent = '（' + x.q.question_ja + '）';
      var aa = document.createElement('div'); aa.className = 'wa';
      var a1 = optionOf(x.q, x.q.answer), a2 = optionOf(x.q, x.chosen);
      var s1 = document.createElement('span'); s1.className = 'ok'; s1.textContent = '正解 ' + x.q.answer + '. ' + bilingual(a1.en, a1.ja);
      var s2 = document.createElement('span'); s2.className = 'ng'; s2.textContent = 'あなた ' + x.chosen + '. ' + bilingual(a2.en, a2.ja);
      aa.appendChild(s1); aa.appendChild(document.createTextNode('　／　')); aa.appendChild(s2);
      li.appendChild(qq); li.appendChild(jj); li.appendChild(aa);
      wl.appendChild(li);
    });
    $('retryWrongBtn').hidden = wrong.length === 0;
    session.wrongThisTime = wrong.map(function (x) { return x.q; });
    show('result');
  }

  // ---------- イベント ----------
  $('nextBtn').addEventListener('click', next);
  $('quitBtn').addEventListener('click', function () {
    if (session && session.results.length) showResult();
    else goHome();
  });
  $('backHomeBtn').addEventListener('click', goHome);
  $('homeBtn').addEventListener('click', function () {
    if (!screens.quiz.hidden && session && session.results.length &&
        !window.confirm('出題を中断してホームに戻りますか？')) return;
    goHome();
  });
  $('retryWrongBtn').addEventListener('click', function () {
    if (session && session.wrongThisTime && session.wrongThisTime.length) {
      startSession(session.wrongThisTime.slice(), '今回の間違い');
    }
  });
  function goHome() { session = null; refreshHome(); show('home'); }

  // キーボード：1〜5 / A〜E / T・F で回答、Enter で次へ
  document.addEventListener('keydown', function (e) {
    if (screens.quiz.hidden || !session || e.ctrlKey || e.metaKey || e.altKey) return;
    if (session.answered) {
      if (e.key === 'Enter' && document.activeElement !== $('nextBtn')) { e.preventDefault(); next(); }
      return;
    }
    var btns = Array.prototype.slice.call(document.querySelectorAll('#options .opt'));
    var k = e.key.toUpperCase();
    var target = null;
    if (/^[1-9]$/.test(k)) target = btns[parseInt(k, 10) - 1];
    else btns.forEach(function (b) { if (b.getAttribute('data-key') === k) target = b; });
    if (target) { e.preventDefault(); target.click(); }
  });

  // ---------- 読み込み ----------
  fetch('questions.json', { cache: 'no-cache' })
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function (data) {
      questions = data.slice().sort(function (a, b) { return a.id - b.id; });
      questions.forEach(function (q) { byId[q.id] = q; });
      wrongIds = wrongIds.filter(function (id) { return byId[id]; });
      initHome();
    })
    .catch(function (err) {
      var el = $('loadError');
      el.hidden = false;
      el.textContent = 'questions.json を読み込めませんでした（' + err.message + '）。' +
        'ファイルを直接開いた場合は、このフォルダで「python3 -m http.server」を実行し http://localhost:8000/ を開いてください。';
      document.querySelectorAll('[data-mode]').forEach(function (b) { b.disabled = true; });
    });
})();
