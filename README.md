# KenKen單字大冒險 (Grade 3 Vocabulary Adventure)

專為國小三年級（Grade 3）英文學習設計的互動式網頁單字闖關遊戲，完整收錄 **Unit 1 至 Unit 6（每單元 Lesson 1 ~ 6）** 全部核心單字與英文釋義。

## 專案檔案結構

```text
kenken-vocab-adventure/
├── index.html   # 主網頁結構與四大遊戲視圖
├── style.css    # 響應式介面樣式、3D 翻轉單字卡與動畫效果
├── app.js       # 遊戲核心邏輯（單字神射手、拼字魔法師、記憶配對、語音朗讀與存檔）
├── words.js     # Grade 3 Unit 1~6 完整單字資料庫（日後擴充單字只需編輯此檔）
└── README.md    # 專案說明文件
```

## 如何擴充單字庫

開啟 `words.js`，依照以下格式在 `window.VOCAB_DATA` 陣列中新增物件即可，系統會自動偵測新的 Unit 與 Lesson 並加入下拉選單：

```javascript
{
  "id": "g3-u7-l1-01",
  "unit": 7,
  "lesson": 1,
  "word": "example",
  "pos": "n.",
  "definition": "something that serves to illustrate or explain a rule."
}
```
