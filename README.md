# Claude Community | 掌聲煙火

純前端 HTML / CSS / JavaScript、Web Audio API、Canvas 2D。無須 API Key、後端或外部套件。音訊在瀏覽器記憶體即時分析，沒有錄音與上傳程式。

## 在自己的電腦執行

解壓縮後，進入專案資料夾。需要 Python 3：

```bash
python3 -m http.server 8000 --directory dist
```

Windows 若沒有 python3 指令，可改用：

```powershell
py -m http.server 8000 --directory dist
```

使用 Chrome / Edge 開啟 http://localhost:8000 ，按啟用麥克風，允許權限。請勿直接雙擊 HTML 檔，ES Module 及麥克風權限需要適合的瀏覽器環境。正式網站應使用 HTTPS。

## 部署

將 dist 資料夾內的全部檔案發布至任一 HTTPS 靜態網站服務。無需 Build Command，也無需安裝依賴。

## 操作

1. 啟用麥克風並在現場安靜時校正環境音。
2. 測試主持人說話和觀眾鼓掌，調整偵測靈敏度。
3. 啟用掌聲自動施放。每次識別到掌聲（無論強弱）都會一波接一波鋪滿畫面。
4. 全螢幕投影。掌聲停止約 2.6 秒後，自動模式停止發射新煙火，畫面上的粒子自然消失。

| 快捷鍵 | 用途 |
| --- | --- |
| Space | 手動施放四束煙火 |
| 1 / 2 / 3 | 單束／四束／盛大煙火（3 的結尾有吉祥物壓軸） |
| F | 全螢幕投影 |
| A | 切換掌聲自動施放 |
| Esc | 離開全螢幕 |

停止並清除煙火按鈕會關閉自動施放，並立即清除畫面。

## 專案結構

- dist/index.html：舞台與控制台
- dist/style.css：畫面設計與全螢幕
- dist/app.js：麥克風、控制項
- dist/fireworks.js：Canvas 煙火樣式與繪製
- dist/glow.js：WebGL2 光暈 shader，不支援時自動改用 Canvas 2D
- dist/detection.js：音量與頻譜特徵辨識
- dist/show.js：連續施放排程與掌聲收尾
- tests/：Node.js 測試

```bash
node tests/detection.test.mjs
node tests/show.test.mjs
node --test tests/volley.test.mjs tests/speech.test.mjs
```

請注意：掌聲辨識採啟發式特徵分析，現場講話、音樂、麥克風與環境音可能影響結果。務必先彩排；保留手動施放備援。

## 1.3.0 測試版：單人掌聲與 macOS App

- 單人：短促脈衝三次、相隔 120–750ms，與持續群體掌聲分開偵測。
- 以音訊週期性輔助排除語音；仍需用實際麥克風與場地校準，並非語音／掌聲完美分類器。
- 預設靈敏度 60%。偵測診斷可查看門檻、脈衝數、週期性、群體分數、人聲及降噪狀態。
- 本機開發：Node 24、`npm ci`、`npm test`、`npm run app`。
- Apple Silicon：在 macOS 執行 `npm run package:mac`，輸出於 build/。GitHub Actions 的 macOS Apple Silicon App 工作流程會建立、ad-hoc 簽署、驗證並壓縮測試版 .app；不是 Developer ID 公證發行版。
- 實機驗收：靜音校正 3 秒，單人正常連拍、輕拍、慢拍各 10 組；正常說話 60 秒並多次說「方向不對」；鍵盤與單次撞擊不應觸發；測試講者仍在說話時群體鼓掌。保留手動施放。合成特徵測試及打包驗證不代表實際收音已驗收。
