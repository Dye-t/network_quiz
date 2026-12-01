// ブラウザでの動作確認（Playwright）。
// 事前に別ターミナルでサーバを起動：  python3 -m http.server 8000
// 実行：  node verify/browser_test.js [http://localhost:8000/]
const { chromium } = require('playwright');
const path = require('path');

const URL = process.argv[2] || 'http://localhost:8000/';
const SHOTS = process.env.SHOT_DIR || null;
let failures = 0;
function ok(cond, msg) {
  console.log((cond ? '  [OK] ' : '  [NG] ') + msg);
  if (!cond) failures++;
}

async function answerCurrent(page, pickCorrect) {
  // 正解キーは questions.json から取得（画面上の Q番号で照合）
  const id = parseInt((await page.textContent('#qNumber')).replace(/\D/g, ''), 10);
  const q = page.__qs.find((x) => x.id === id);
  const keys = await page.$$eval('#options .opt', (bs) => bs.map((b) => b.dataset.key));
  const key = pickCorrect ? q.answer : keys.find((k) => k !== q.answer);
  await page.click(`#options .opt[data-key="${key}"]`);
  return { id, key, q };
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());

  await page.goto(URL);
  page.__qs = await (await page.request.get(URL + 'questions.json')).json();

  console.log('ホーム画面');
  await page.waitForSelector('#categorySelect option', { state: 'attached' });
  const optCount = await page.$$eval('#categorySelect option', (o) => o.length);
  ok(optCount === 9, `カテゴリ選択肢が9個（8カテゴリ＋正誤のみ）: ${optCount}`);
  ok(await page.isDisabled('#reviewBtn'), '初期状態では復習ボタンが無効');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '1-home.png'), fullPage: true });

  console.log('全問モード：Q1 の表示と回答');
  await page.click('[data-mode="all"]');
  ok((await page.textContent('#progress')) === '1 / 90', '進捗が 1 / 90');
  ok((await page.textContent('#qNumber')).startsWith('Q1'), 'Q1 から始まる');
  ok((await page.textContent('#qJa')).startsWith('（'), '日本語訳が（ ）付きで表示');
  ok(await page.isHidden('#feedback'), '回答前は解説が非表示');
  const optText = await page.textContent('#options .opt[data-key="C"]');
  ok(/network（.+）/.test(optText), `選択肢が「英語（日本語）」形式: ${optText.trim()}`);
  // 不正解を選ぶ
  const r1 = await answerCurrent(page, false);
  ok(await page.isVisible('#feedback'), '回答後に解説が表示');
  ok((await page.textContent('#verdict')).includes('不正解'), '不正解と表示');
  ok(await page.$eval(`#options .opt[data-key="${r1.q.answer}"]`, (b) => b.classList.contains('correct')), '正解の選択肢が緑で強調');
  ok(await page.$eval(`#options .opt[data-key="${r1.key}"]`, (b) => b.classList.contains('wrong')), '自分の選択肢が赤で強調');
  ok((await page.textContent('#explanation')).length > 10, '解説テキストあり');
  const stored = await page.evaluate(() => localStorage.getItem('cnquiz.wrongIds'));
  ok(stored === '[1]', `localStorage に間違いが保存: ${stored}`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '2-wrong.png'), fullPage: true });
  await page.click('#nextBtn');
  ok((await page.textContent('#progress')) === '2 / 90', '次の問題へで 2 / 90');
  // Q2 正解
  await answerCurrent(page, true);
  ok((await page.textContent('#verdict')).includes('正解'), '正解と表示');
  // Q3 → Q4 （注記の表示確認）
  await page.click('#nextBtn'); await answerCurrent(page, true);
  await page.click('#nextBtn'); await answerCurrent(page, false);
  ok(await page.isVisible('#noteBox'), 'Q4 で注記が表示');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '3-note.png'), fullPage: true });
  await page.click('#quitBtn');
  ok(await page.isVisible('#screen-result'), '中断すると結果画面');
  ok((await page.textContent('#scoreBig')) === '50%', `正答率 50%: ${await page.textContent('#scoreBig')}`);
  ok((await page.$$('#wrongList li')).length === 2, '間違えた問題が2件表示');
  ok((await page.$$('#catTable tr')).length >= 2, 'カテゴリ別正答率の表が表示');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '4-result.png'), fullPage: true });

  console.log('リロード後も記録が残る → 復習モード');
  await page.reload();
  await page.waitForSelector('#categorySelect option', { state: 'attached' });
  ok(!(await page.isDisabled('#reviewBtn')), '復習ボタンが有効');
  ok((await page.textContent('#reviewInfo')).includes('Q1, Q4'), `復習対象 Q1, Q4: ${await page.textContent('#reviewInfo')}`);
  await page.click('#reviewBtn');
  ok((await page.textContent('#progress')) === '1 / 2', '復習は 1 / 2');
  await answerCurrent(page, true); await page.click('#nextBtn');
  await answerCurrent(page, true); await page.click('#nextBtn');
  ok((await page.textContent('#scoreBig')) === '100%', '復習で全問正解 100%');
  const after = await page.evaluate(() => localStorage.getItem('cnquiz.wrongIds'));
  ok(after === '[]', `正解した問題は記録から消える: ${after}`);

  console.log('カテゴリ別・正誤のみ・ランダム');
  await page.click('#backHomeBtn');
  await page.selectOption('#categorySelect', 'TCP');
  await page.click('[data-mode="category"]');
  ok((await page.textContent('#progress')) === '1 / 12', 'TCP は 12問');
  ok((await page.textContent('#qCategory')) === 'TCP', 'カテゴリ表示が TCP');
  await page.click('#homeBtn');
  await page.selectOption('#categorySelect', '__truefalse__');
  await page.click('[data-mode="category"]');
  ok((await page.textContent('#progress')) === '1 / 16', '正誤のみは 16問');
  const tfKeys = await page.$$eval('#options .opt', (bs) => bs.map((b) => b.dataset.key).join(''));
  ok(tfKeys === 'TF', '正誤問題は True / False の2択');
  ok((await page.textContent('#options')).includes('True（正しい）'), 'True（正しい）と表示');
  await page.click('#homeBtn');
  for (const [cnt, n] of [['10', 10], ['20', 20], ['all', 90]]) {
    await page.click(`[data-mode="random"][data-count="${cnt}"]`);
    ok((await page.textContent('#progress')) === `1 / ${n}`, `ランダム ${cnt} → ${n}問`);
    await page.click('#homeBtn');
  }

  console.log('シャッフル ON');
  await page.check('#shuffleToggle', { force: true });
  ok(await page.evaluate(() => localStorage.getItem('cnquiz.shuffle')) === 'true', 'シャッフル設定が保存');
  let shuffled = false;
  for (let t = 0; t < 10 && !shuffled; t++) {
    await page.click('[data-mode="all"]');
    const keys = await page.$$eval('#options .opt', (bs) => bs.map((b) => b.dataset.key).join(''));
    if (keys !== 'ABCD') shuffled = true;
    await page.click('#homeBtn');
  }
  ok(shuffled, '選択肢の順番が入れ替わる');
  await page.selectOption('#categorySelect', '__truefalse__');
  let tfStable = true;
  for (let t = 0; t < 8; t++) {
    await page.click('[data-mode="category"]');
    const keys = await page.$$eval('#options .opt', (bs) => bs.map((b) => b.dataset.key).join(''));
    if (keys !== 'TF') tfStable = false;
    await answerCurrent(page, true); // 回答してからホームへ（中断確認ダイアログは自動OK）
    await page.click('#homeBtn');
  }
  ok(tfStable, 'シャッフルONでも正誤問題は T, F の順のまま');

  console.log('リセット');
  await page.click('[data-mode="all"]');
  await answerCurrent(page, false);
  await page.click('#homeBtn');
  ok(!(await page.isDisabled('#resetBtn')), 'リセットボタンが有効');
  await page.click('#resetBtn');
  ok(await page.isDisabled('#reviewBtn'), 'リセット後、復習ボタンが無効');
  ok(await page.evaluate(() => localStorage.getItem('cnquiz.wrongIds')) === null, 'localStorage から削除');

  console.log('全90問を通しで解く（全問正解）');
  await page.check('#shuffleToggle', { force: true });
  await page.click('[data-mode="all"]');
  for (let n = 1; n <= 90; n++) {
    await answerCurrent(page, true);
    if (n === 90) ok((await page.textContent('#nextBtn')) === '結果を見る', '最後の問題でボタンが「結果を見る」');
    await page.click('#nextBtn');
  }
  ok((await page.textContent('#scoreBig')) === '100%', '90問全問正解で 100%');
  ok((await page.$$('#catTable tr')).length === 8, 'カテゴリ別表が8行');

  console.log('localStorage が使えない環境');
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx2.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError'); } });
  });
  const p2 = await ctx2.newPage();
  const err2 = [];
  p2.on('pageerror', (e) => err2.push(e.message));
  p2.on('dialog', (d) => d.accept());
  p2.__qs = page.__qs;
  await p2.goto(URL);
  await p2.waitForSelector('#categorySelect option', { state: 'attached' });
  await p2.click('[data-mode="all"]');
  await answerCurrent(p2, false);
  await p2.click('#homeBtn');
  ok(err2.length === 0, `例外で止まらない: ${err2.join(' / ') || 'エラーなし'}`);
  ok((await p2.textContent('#reviewInfo')).includes('Q1'), 'メモリ上で間違いを保持');
  ok((await p2.textContent('#storageNote')).length > 0, '保存不可の注意書きを表示');
  await ctx2.close();

  ok(errors.length === 0, `コンソールエラーなし ${errors.join(' / ')}`);
  await browser.close();
  console.log(failures ? `\nNG: ${failures} 件` : '\nOK: ブラウザテストすべて合格');
  process.exit(failures ? 1 : 0);
})();
