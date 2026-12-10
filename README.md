# OpenAI 版本部署

將本資料夾內容上傳到原本 GitHub 儲存庫覆蓋同名檔案。Vercel → Settings → Environment Variables 新增 OPENAI_API_KEY；OPENAI_MODEL 可選，預設 gpt-6.1-terra。設定 Production，之後重新部署（Redeploy）。不再需要 ANTHROPIC_API_KEY 或 ANTHROPIC_MODEL。金鑰不要上傳 GitHub。

# 信義區公所社會課 服務小幫手

給長輩用的社會課問答聊天機器人。使用者可以點分類，也可以直接打字發問；系統只會根據 `kb.json` 知識庫裡的資料，用 LLM 改寫成白話回答，並提供「看更詳細的說明」。

## 檔案說明

| 檔案 | 用途 |
|---|---|
| `index.html` | 網頁本體（前端，含檢索、畫面、數字檢查） |
| `kb.json` | 知識庫（由 `tools/make_kb.py` 產生） |
| `api/chat.js` | 後端：呼叫 OpenAI API（API 金鑰只放在這裡的環境變數） |
| `vercel.json`、`package.json` | Vercel 部署設定 |
| `data/` | 原始知識庫資料（knowledge_base.json、faq_seed.csv） |
| `tools/make_kb.py` | 把 `data/` 轉成 `kb.json` |

## 為什麼不能只用 GitHub Pages？

GitHub Pages 只能放靜態網頁，沒辦法安全地藏 API 金鑰（寫在網頁裡，任何人按 F12 都看得到）。
所以：**程式碼放 GitHub，網站用 Vercel 從 GitHub 自動部署**，Vercel 會同時跑 `api/chat.js` 這個小後端。

---

## 方案 A（推薦）：GitHub + Vercel，有 AI 白話回答

### 1. 上傳到 GitHub
**用網頁（不用打指令）：**
1. 到 https://github.com/new 建立新的 repository，例如 `xinyi-social-helper`（Public 或 Private 都可以）。
2. 在新 repo 頁面點「uploading an existing file」，把這個資料夾裡的**所有檔案和資料夾**拖進去（`api`、`data`、`tools` 資料夾也要），按「Commit changes」。

**或用 git 指令：**
```bash
cd xinyi-social-helper
git init
git add .
git commit -m "社會課服務小幫手 初版"
git branch -M main
git remote add origin https://github.com/你的帳號/xinyi-social-helper.git
git push -u origin main
```

### 2. 取得 OpenAI API 金鑰
到 https://platform.openai.com/api-keys 註冊 → API Keys → Create Key，複製下來（`你的 OpenAI API Key`）。
⚠ 金鑰**不要**寫進任何檔案、不要 commit 到 GitHub。

### 3. 用 Vercel 部署
1. 到 https://vercel.com/ 用 GitHub 帳號登入。
2. 「Add New… → Project」→ 選剛剛的 repo → Import。
3. Framework Preset 選 **Other**，Build Command 和 Output Directory 留空。
4. 展開 **Environment Variables**，新增：
   - `OPENAI_API_KEY` = 你的金鑰
   - （選填）`OPENAI_MODEL` = 要用的模型，預設 `gpt-6.1-terra`（可依帳號權限更換）
   - （選填）`RATE_PER_MIN` = 每個 IP 每分鐘最多問幾次，預設 15
5. 按 Deploy，完成後會得到網址，例如 `https://xinyi-social-helper.vercel.app`。

之後只要更新 GitHub 上的檔案，Vercel 會**自動重新部署**。

### 本機測試（選用）
```bash
npm i -g vercel
vercel dev        # 第一次會要你登入並連結專案；金鑰用 vercel env pull 或建立 .env.local
```

---

## 方案 B：只用 GitHub Pages（沒有 AI）

1. repo → Settings → Pages → Source 選「Deploy from a branch」→ Branch 選 `main`、資料夾 `/ (root)` → Save。
2. 約 1 分鐘後網址為 `https://你的帳號.github.io/xinyi-social-helper/`。

此時沒有後端，網頁會自動改成**直接顯示公所資料原文**（不經 AI 改寫），分類、常見問題、搜尋都能用。

**想要前端放 GitHub Pages、AI 後端放 Vercel：**
1. 照方案 A 部署到 Vercel，並多設一個環境變數 `ALLOW_ORIGIN` = `https://你的帳號.github.io`
2. 在 `index.html` 的 `<head>` 裡加一行：
   ```html
   <script>window.XY_API_URL='https://xinyi-social-helper.vercel.app/api/chat'</script>
   ```

---

## 更新知識庫
修改 `data/knowledge_base.json` 或 `data/faq_seed.csv` 後：
```bash
python3 tools/make_kb.py data kb.json
```
再把新的 `kb.json` 推上 GitHub 即可。

## 防止「憑空生成」的機制
1. 前端先從 `kb.json` 找出最相關的 1～3 個項目，只把它們的段落編號送到後端。
2. 後端用這些編號從 `kb.json` 重建資料內容，再交給 LLM，並要求只能照資料回答、標出段落編號。
3. 前端收到回答後檢查：必須有出處，回答裡每個數字都要在資料中出現；不通過就重問一次，仍不通過就直接顯示原文。

## 注意
- 知識庫目前標示為「草稿（待審核）」，正式上線前應由公所核對；部分數字為 115 年度。
- OpenAI API 依用量計費，請在 OpenAI Platform 設定用量預算與通知；預算通知不一定會自動停止請求。
- 語音輸入、朗讀功能只在 claude.ai 版可用，部署到外部網站時按鈕會自動隱藏。
