# Our Little Christmas

私人聖誕電子卡片。整個網站就是一個 `index.html`（原生 HTML / CSS / JavaScript），部署於 GitHub Pages，不需要打包或安裝任何東西。

網站：https://zucker710.github.io/christmas-for-two/

## 常改的內容

都在 `index.html` 的 `CONFIG`（`<script>` 開頭的「1 設定」區）。

| 欄位 | 內容 |
|---|---|
| `fromName`、`rewardTitle` | 署名、兌換券標題 |
| `rewards` | 三張兌換券；`total: null` 代表無限次 |
| `photos` | 照片路徑、寬高、說明、日期 |
| `questions` | 題目、選項、`answer`（從 0 起算）、提示、答錯回饋 |
| `eggs` | 雪夜場景的三句悄悄話 |

情書內文直接寫在 HTML 的情書區塊。

### 換照片

1. 把網頁版照片放進 `photos/web/`（建議 WebP，長邊 1600px 以內）。
2. 更新 `CONFIG.photos` 的 `src`、`width`、`height`。
3. 這個專案與網站都是公開的，只放願意公開的照片。

## 程式分區

在 `index.html` 搜尋「===== 編號」即可跳到該區。

| 編號 | 區塊 |
|---|---|
| 1 | 設定 `CONFIG` |
| 2 | 共用工具：`storage`、`safeText`、`createDialog`、`showToast` |
| 3 | 飄雪與省電（看不到的動畫會暫停） |
| 4 | 相簿與放大檢視 |
| 5 | 問答與聖誕樹 |
| 6 | 獎勵視窗與慶祝特效 |
| 7 | 開場拆信與點擊雪花（節奏改 `INTRO_TIMELINE`） |
| 8 | 兌換券 |
| 9 | 測試模式 |
| 10 | 情書、雪夜彩蛋、視差 |
| 11 | 音樂盒（Web Audio 合成） |

## 儲存紀錄

紀錄存在使用者自己的瀏覽器（`localStorage`），不會上傳到任何地方。

| 鍵名 | 內容 |
|---|---|
| `ourLittleChristmas.unlocked.v1` | 問答是否已解鎖 |
| `ourLittleChristmas.coupons.v1` | 兌換券使用次數與最後日期 |
| `ourLittleChristmas.muted` | 是否靜音 |

改鍵名會讓已經存下的紀錄消失。

## 測試

- 手動：網址加上 `?test`，使用獨立紀錄，可直接跳到全部答對或重置。
- 自動（需要 Node.js 18 以上）：

```bash
npm install
npx playwright install chromium
npm test
```

改了題目答案時，記得同步修改 `test/site.test.js` 的 `ANSWERS`。

## 修改原則

- 以 GitHub `main` 分支的最新版本為準。多人或多個 AI 協作時，改之前先讀最新檔案。
- 一次只改一組，改完跑測試，並在 320px 寬度檢查。
- 優先使用原生寫法；不隨意加入框架或拆分 `index.html`。

## 聖誕鈴噹（語音）

鈴噹的功能都在，但目前在畫面上收起來了。要啟用：

1. 把錄好的語音存成 `voice/message.mp3`（建議 30～60 秒），放進 repo 的 `voice/` 資料夾。
2. 在 `index.html` 搜尋 `.bell-box { display:none; }`，把那一行刪掉。

## 翻頁書

整個網站是一本 7 頁的翻頁書（封面、小小時光、問答、聖誕樹、信上／下、心願卡），用左右滑動、箭頭、圓點或鍵盤方向鍵翻頁。每頁都會依螢幕高度自動縮放，不需要上下捲動。
