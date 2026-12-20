# 十萬個為什麼（100Kwhys）

一款極簡、專為閱讀與快速檢索設計的個人百科 PWA（漸進式網頁應用），支援電腦與手機使用。
**所有筆記文字與圖片皆直接儲存在你自己的 Google 雲端硬碟資料夾中，完全不經過任何第三方資料庫。**

## 核心特色

- **VS Code 檔案樹風格的主題／副主題階層**：
  - 可在任何主題下方像 VS Code 建立檔案一樣，點一下「`+ 副主題`」直接展開輸入列新增延伸追問（支援多層巢狀）
  - 支援點擊 `▾` / `▸` 單獨展開收合、頂部一鍵「全部展開／全部收合」，以及閱讀頁內的麵包屑路徑與延伸副主題清單
  - 刪除上層主題時會自動將副主題安全移至上一層，不會遺失資料
- **雙狀態記錄模式（已解開 / 待查清單）**：列表上方可直接輸入標題按 Enter，快速將靈感加入「待查清單」，之後有空再補齊答案、圖片與來源連結並切換為「已解開」。
- **極速全文搜尋與多維度分類**：
  - 單選主分類（可自訂新增、重新命名、刪除）與複選跨領域 `#標籤`
  - 即時搜尋標題、內文、分類、標籤與圖片說明，自動以黃色高亮符合關鍵字（按 `/` 快速聚焦搜尋框）
- **無痛圖文編輯器**：
  - 電腦版支援 `Ctrl + V` 直接貼上截圖，手機版支援從相簿選取，亦支援拖曳上傳
  - 前端自動縮放並壓縮為 WebP（控制在 200KB 以內），省空間且同步快
  - 支援輕量 Markdown 排版（粗體、斜體、小標題、條列／編號清單、引言、分隔線）與即時預覽
  - 獨立「資料來源連結」欄位與全螢幕圖片檢視（Lightbox）
- **直接儲存至自己的 Google 雲端硬碟**：
  - 本機優先（IndexedDB 離線可用），連線後透過 Google Drive API v3（最小權限 `drive.file`）雙向同步
  - 雲端硬碟資料夾結構清晰可見：
    ```text
    Google 雲端硬碟 /
    └── 十萬個為什麼/
        ├── data.json          # 所有筆記文字、分類、標籤與來源
        └── images/
            └── img_xxx.webp   # 自動壓縮後的實體圖片檔
    ```
- **深色／淺色模式 & PWA**：手機瀏覽器開啟後點「加入主畫面」即可像原生 App 一樣使用。

## 本機啟動

```bash
npm install
npm run dev
```

開啟瀏覽器前往 `http://localhost:5173`。

## 設定個人 Google 雲端硬碟同步（完全免費、不經過第三方伺服器）

1. 前往 [Google Cloud Console](https://console.cloud.google.com/) 建立一個新專案（例如 `100Kwhys`）。
2. 在「API 和服務 → 程式庫」搜尋並啟用 **Google Drive API**。
3. 前往「Google Auth Platform / OAuth 同意畫面」，選擇 **外部（External）**，在 **測試使用者（Test users）** 加入你自己的 Gmail。
4. 前往「憑證 → 建立憑證 → OAuth 用戶端 ID」，選擇 **網頁應用程式**：
   - 在「已授權的 JavaScript 來源」填入你會開啟這個網頁的網址，例如：
     - 本機測試：`http://localhost:5173`
     - GitHub Pages：`https://你的帳號.github.io`
5. 複製產生的 **用戶端 ID**（`xxx.apps.googleusercontent.com`），貼到 App 右下角「設定 → Google 雲端硬碟」欄位中，按 **連結並同步 Google 雲端硬碟** 即可！

## 部署到 GitHub Pages（重要：避免出現全白畫面）

因為本專案使用 Vite + React + TypeScript，必須經過編譯打包（`dist/`）才能在瀏覽器執行：

1. 將程式碼推送至 GitHub 的 `main` 分支。
2. 前往 GitHub 專案的 **Settings → Pages**。
3. 在 **Build and deployment → Source** 的下拉選單，務必選擇 **GitHub Actions**（**不要**選 `Deploy from a branch`，否則會直接顯示未編譯的 `index.html` 導致全白畫面）。
4. 切換為 **GitHub Actions** 後，前往 **Actions** 分頁點選 **Deploy 100Kwhys PWA to GitHub Pages → Run workflow**（或再 push 一次程式碼），約 30 秒完成部署後即可在電腦與手機正常開啟！
