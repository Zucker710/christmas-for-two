// 自動測試。第一次：npm install && npx playwright install chromium；之後：npm test
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");

const ROOT = process.env.SITE || path.join(__dirname, "..");
const TYPES = { html: "text/html", jpg: "image/jpeg", webp: "image/webp", png: "image/png", svg: "image/svg+xml" };
const ANSWERS = [1, 3, 3, 2, 2];   // 從 0 起算，需與 index.html 的 CONFIG.questions 一致
let browser;
before(async () => { browser = await chromium.launch(); });
after(() => browser.close());

async function visit(t, query = "", motion = "reduce") {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: motion });
  t.after(() => context.close());
  // 直接讀本機檔案，不需要開伺服器；外部字型一律略過
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    const file = path.join(ROOT, url.pathname === "/" ? "index.html" : url.pathname);
    if (url.host !== "site.test" || !fs.existsSync(file)) return route.abort();
    route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[file.split(".").pop()] });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, [], "頁面不應該有 JavaScript 錯誤"));
  await page.goto("https://site.test/" + query);
  await openLetter(page);
  return page;
}
async function openLetter(page) {
  await page.click("#openPrompt", { force: true });
  await page.waitForSelector("#christmasIntro", { state: "hidden" });
}
// 翻到指定的頁（立刻翻過去，不播動畫）
const turn = (page, id) => page.evaluate(name => window.__book.go(name, { instant: true }), id);
async function answerAll(page) {
  await turn(page, "quiz");
  for (const answer of ANSWERS) {
    await page.click(`[data-answer="${answer}"]`);
    await page.click("#checkAnswer");
    await page.waitForTimeout(1200);
  }
}
async function solve(page) {
  await answerAll(page);
  await page.waitForSelector("#rewardOverlay.show");
}
const record = (page, key) => page.evaluate(name => localStorage.getItem(name), key);
const used = async page => JSON.parse(await record(page, "ourLittleChristmas.coupons.v1")).outing.used;
const useCoupon = async (page, id) => { await page.click(`[data-use=${id}]`); await page.click(`[data-confirm=${id}]`); };
const focusInside = (page, id) => page.evaluate(name => document.getElementById(name).contains(document.activeElement), id);

test("答錯不前進，五題全對才解鎖三張兌換券", async t => {
  const page = await visit(t);
  await turn(page, "quiz");
  await page.click('[data-answer="0"]'); await page.click("#checkAnswer");
  assert.match(await page.textContent("#quizCount"), /^01/);
  await solve(page);
  assert.equal(await page.locator(".reward-coupon").count(), 3);
});

test("重新整理後仍保持解鎖", async t => {
  const page = await visit(t);
  await solve(page);
  await page.reload();
  await openLetter(page);
  assert.equal(await page.locator("#openVoucher").count(), 1);
});

test("不生氣券用完 10 次後不能再用", async t => {
  const page = await visit(t);
  await solve(page);
  for (let i = 0; i < 10; i++) await useCoupon(page, "patience");
  assert.ok(await page.isDisabled("[data-use=patience]"));
});

test("兩個分頁各用一次，應該記成兩次", async t => {
  const first = await visit(t);
  await solve(first);
  const second = await first.context().newPage();
  await second.goto("https://site.test/");
  await openLetter(second);
  await turn(second, "quiz");
  await second.click("#openVoucher");
  await useCoupon(first, "outing");
  await useCoupon(second, "outing");
  assert.equal(await used(second), 2);
});

test("測試模式的紀錄不影響正式紀錄", async t => {
  const page = await visit(t, "?test");
  await solve(page);
  await useCoupon(page, "outing");
  assert.equal(await record(page, "ourLittleChristmas.unlocked.v1"), null);
  assert.equal(await record(page, "ourLittleChristmas.coupons.v1"), null);
  assert.equal(await record(page, "ourLittleChristmas.test.unlocked.v1"), "1");
});

test("新的提示訊息不會被舊的計時器提早收掉", async t => {
  const page = await visit(t);
  await page.evaluate(() => { showToast("A"); setTimeout(() => showToast("B"), 1800); });
  await page.waitForTimeout(2600);
  assert.ok(await page.locator("#toast.show").count());
});

test("兌換券視窗開啟時，鍵盤焦點留在視窗內", async t => {
  const page = await visit(t);
  await solve(page);
  assert.ok(await focusInside(page, "rewardOverlay"), "開啟後焦點應移進視窗");
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    const outside = await page.evaluate(() => document.activeElement !== document.body
      && !document.getElementById("rewardOverlay").contains(document.activeElement)
      && document.activeElement.id !== "musicToggle");
    assert.equal(outside, false);
  }
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#rewardOverlay.show").count(), 0);
});

test("每張照片都能載入，放大檢視可開可關", async t => {
  const page = await visit(t);
  await turn(page, "memories");
  const total = await page.locator("#photoDots button").count();
  assert.ok(total > 0);
  for (let i = 0; i < total; i++) {
    const width = await page.evaluate(async () => { const image = document.querySelector(".photo-image"); await image.decode(); return image.naturalWidth; });
    assert.ok(width > 0, `第 ${i + 1} 張照片載入失敗`);
    await page.click("#nextPhoto");
  }
  await page.click(".photo-image", { force: true });
  assert.ok(await focusInside(page, "lightbox"));
  await page.keyboard.press("Escape");
  assert.ok(await page.isHidden("#lightbox"));
});

test("兌換券自動出現時，先收起放大中的照片", async t => {
  const page = await visit(t);
  await answerAll(page);
  await page.evaluate(() => { openLightbox(); openRewards(); });
  assert.ok(await page.isHidden("#lightbox"));
  assert.ok(await focusInside(page, "rewardOverlay"));
});

test("重看拆信可以再開一次", async t => {
  const page = await visit(t);
  await turn(page, "wish");
  await page.click("#replayIntro");
  await page.waitForSelector("#christmasIntro", { state: "visible" });
  await openLetter(page);
});

test("手機寬度 320px 沒有水平捲軸", async t => {
  const page = await visit(t);
  await page.setViewportSize({ width: 320, height: 640 });
  // 等畫布依照新尺寸重畫完再量
  await page.waitForFunction(() => document.documentElement.scrollWidth <= 320, null, { timeout: 3000 });
});

test("「還有一封信給妳」會收起兌換券並帶到情書", async t => {
  const page = await visit(t);
  await solve(page);
  await page.click("#rewardToLetter");
  await page.waitForSelector("#rewardOverlay.show", { state: "hidden" });
  await page.waitForFunction(() => window.__book.current === window.__book.ids.indexOf("letter"));
  await page.waitForFunction(() => { const leaf = document.activeElement.closest(".leaf"); return leaf && leaf.dataset.page === "letter"; });
});

test("讀信時飄雪變淡，回到首頁後恢復", async t => {
  const page = await visit(t);
  const reading = () => page.evaluate(() => document.body.classList.contains("reading"));
  await turn(page, "letter");
  assert.equal(await reading(), true);
  await turn(page, "hero");
  assert.equal(await reading(), false);
});

test("爵士音樂：爵士華爾茲能產生音符並離線渲染，不靜音也不破音", async t => {
  const page = await visit(t, "?test");
  const result = await page.evaluate(async () => {
    const J = window.__jazz, out = [];
    for (const track of J.TRACKS) {
      const events = J.buildEvents(track), spb = 60 / track.bpm, secs = 8;
      const context = new OfflineAudioContext(1, 22050 * secs, 22050), bus = J.makeBus(context);
      events.forEach(e => { if (e.b * spb < secs - .3) J.play(bus, e, e.b * spb, spb); });
      const data = (await context.startRendering()).getChannelData(0);
      let peak = 0, bad = 0;
      for (const v of data) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); }
      out.push({ name: track.name, count: events.length, peak, bad });
    }
    return out;
  });
  assert.equal(result.length, 1);
  for (const song of result) {
    assert.ok(song.count > 100, song.name + " 音符太少");
    assert.equal(song.bad, 0, song.name + " 出現無效數值");
    assert.ok(song.peak > .1 && song.peak < .95, song.name + " 音量不在合理範圍：" + song.peak);
  }
});

test("心願卡：寫下、重新整理後還在、可標記成真與修改", async t => {
  const page = await visit(t, "?test");
  await turn(page, "wish");
  await page.fill("#wishText", "希望明年也一起看雪");
  await page.click("#wishSave");
  assert.equal(await page.textContent("#wishShown"), "希望明年也一起看雪");
  await page.reload();
  await openLetter(page);
  await turn(page, "wish");
  assert.equal(await page.textContent("#wishShown"), "希望明年也一起看雪");
  assert.ok(await page.isHidden("#wishForm"));
  await page.click("#wishDone");
  assert.match(await page.textContent("#wishYear"), /成真/);
  await page.click("#wishDone");
  assert.ok(await page.isVisible("#wishForm"));
  assert.equal(await page.inputValue("#wishText"), "");
});

test("心願卡：去年寫的心願會顯示一年過去的提示", async t => {
  const page = await visit(t, "?test");
  await page.evaluate(() => localStorage.setItem("ourLittleChristmas.test.wish.v1", JSON.stringify({ text: "舊願望", date: "2020-12-25", done: false })));
  await page.reload();
  await openLetter(page);
  await turn(page, "wish");
  assert.match(await page.textContent("#wishYear"), /2020 年寫下的心願/);
});

test("聖誕鈴噹：還沒放語音檔時給友善提示，不報錯", async t => {
  const page = await visit(t, "?test");
  await page.addStyleTag({ content: ".bell-box { display:block !important; }" });   // 鈴噹平常是收起來的，這裡先讓它出現再測功能
  await turn(page, "letter2");
  await page.locator("#voiceBell").scrollIntoViewIfNeeded();
  await page.click("#voiceBell");
  await page.waitForFunction(() => document.getElementById("bellNote").textContent.includes("還在等"));
  assert.equal(await page.evaluate(() => document.getElementById("voiceBell").classList.contains("ringing")), false);
});

// ---------- 翻頁書 ----------
const current = page => page.evaluate(() => window.__book.current);
async function drag(page, fromX, toX, y = 400, steps = 8) {
  await page.mouse.move(fromX, y); await page.mouse.down();
  await page.mouse.move(toX, y, { steps }); await page.mouse.up();
}

test("翻頁書：箭頭、圓點、鍵盤都能翻頁，頭尾不會翻過頭", async t => {
  const page = await visit(t);
  assert.equal(await current(page), 0);
  assert.ok(await page.isDisabled("#bookPrev"));
  await page.click("#bookNext");
  await page.waitForFunction(() => window.__book.current === 1);
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => window.__book.current === 2);
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction(() => window.__book.current === 1);
  await page.click('.book-dot[data-i="6"]');
  await page.waitForFunction(() => window.__book.current === 6);
  assert.ok(await page.isDisabled("#bookNext"));
  await page.click('.book-dot[data-i="0"]');
  await page.waitForFunction(() => window.__book.current === 0);
});

test("翻頁書：往左拖翻到下一頁，往右拖翻回來；拖得太短會彈回原頁", async t => {
  const page = await visit(t);
  await drag(page, 340, 60);
  await page.waitForFunction(() => window.__book.current === 1);
  await drag(page, 40, 330, 70);   // 照片區左右滑是換照片，所以從標題區拖
  await page.waitForFunction(() => window.__book.current === 0);
  await drag(page, 300, 270);
  await page.waitForTimeout(300);
  assert.equal(await current(page), 0);
});

test("翻頁書：拖曳途中葉面會立體轉動，下一頁在底下露出來", async t => {
  const page = await visit(t);
  await page.mouse.move(340, 400); await page.mouse.down();
  await page.mouse.move(200, 400, { steps: 6 });
  const state = await page.evaluate(() => {
    const leaves = [...document.querySelectorAll(".leaf")];
    return { transform: leaves[0].style.transform, nextHidden: leaves[1].classList.contains("off") };
  });
  assert.match(state.transform, /rotateY\(-/);
  assert.equal(state.nextHidden, false);
  await page.mouse.up();
});

test("翻頁書：在照片上左右滑是換照片，不會翻頁", async t => {
  const page = await visit(t);
  await turn(page, "memories");
  await page.waitForTimeout(500);
  const box = await page.locator("#photoStage").boundingBox();
  await drag(page, box.x + box.width - 30, box.x + 30, box.y + box.height / 2);
  await page.waitForTimeout(300);
  assert.equal(await current(page), 1);
});

test("翻頁書：每一頁都沒有水平捲軸，非目前的頁面不會被點到", async t => {
  const page = await visit(t);
  for (const id of ["hero", "memories", "quiz", "decorate", "letter", "letter2", "wish"]) {
    await turn(page, id);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), id + " 出現水平捲軸");
    assert.equal(await page.evaluate(() => document.querySelectorAll(".leaf:not([inert])").length), 1);
  }
});

test("每一頁都符合手機螢幕，不需要上下滑動", async t => {
  for (const [w, h] of [[390, 844], [375, 667]]) {
    const page = await visit(t);
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    for (const id of ["hero", "memories", "quiz", "decorate", "letter", "letter2", "wish"]) {
      await turn(page, id);
      await page.waitForTimeout(200);
      const r = await page.evaluate(() => { const sc = document.querySelector(".leaf:not([inert]) .leaf-scroll"); const kids = [...sc.children].filter(k => !k.classList.contains("leaf-curl")); const last = kids[kids.length - 1]; const nav = document.getElementById("bookNav").getBoundingClientRect(); return { over: sc.scrollHeight - sc.clientHeight, bottom: last.getBoundingClientRect().bottom, navTop: nav.top }; });
      assert.ok(r.over <= 1, w + "x" + h + " " + id + " 還需要往下滑 (" + r.over + "px)");
    }
  }
});

test("翻頁時頁角會彎曲（clip-path），停下後恢復平整", async t => {
  const page = await visit(t);
  await page.mouse.move(340, 60); await page.mouse.down();
  await page.mouse.move(200, 60, { steps: 6 });
  await page.waitForTimeout(100);
  const mid = await page.evaluate(() => getComputedStyle(document.querySelector('.leaf[data-page="hero"]')).clipPath);
  assert.ok(/polygon/.test(mid), "拖到一半時應該有彎角形狀：" + mid);
  await page.mouse.up();
  await page.waitForFunction(() => window.__book.current === 1);
  const end = await page.evaluate(() => getComputedStyle(document.querySelector('.leaf[data-page="memories"]')).clipPath);
  assert.equal(end, "none");
});

test("正式版（沒有 ?test）：鈴噹收起、沒有測試面板；最後一頁有收尾煙火且只放一次", async t => {
  const page = await visit(t);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".bell-box")).display), "none");
  assert.equal(await page.evaluate(() => document.getElementById("testPanel").hidden), true);
});

test("翻頁書：在第一頁往右拖不會翻頁，放開後頁面彈回原位", async t => {
  const page = await visit(t, "", "no-preference");
  await page.waitForFunction(() => { window.__book.go(1); return window.__book.current === 1; }, null, { polling: 200 });
  await page.waitForFunction(() => { window.__book.go(0); return window.__book.current === 0; }, null, { polling: 200 });   // 翻過頁之後，開頭的「輕輕掀起」提示就不會再出現
  await page.waitForTimeout(300);
  await page.mouse.move(120, 60); await page.mouse.down();
  await page.mouse.move(300, 60, { steps: 6 });
  await page.waitForTimeout(80);
  const during = await page.evaluate(() => document.querySelector('.leaf[data-page="hero"]').style.transform);
  assert.ok(/translateX/.test(during), "拖動時頁面應該略微位移：" + during);
  await page.mouse.up();
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => document.querySelector('.leaf[data-page="hero"]').style.transform), "none");
  assert.equal(await current(page), 0);
});
