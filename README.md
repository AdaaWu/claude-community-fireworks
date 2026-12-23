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
