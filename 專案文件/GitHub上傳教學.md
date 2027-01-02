# 上傳到 GitHub 的準備與教學（給第一次用的人）

這份說明分成三部分：**上傳前準備**、**上傳步驟（用 GitHub Desktop）**、**找別人一起改**。

> 2027-01-04 現況：專案在 <https://github.com/d54121330-cloud/taike-workbench>（Public，已清掉個人信箱與本機路徑）。想直接使用的人：到 Releases 下載 `taike-workbench-v1.4.zip` → 解壓 → 雙擊 `啟動離線工作台.cmd`（第一次會問要不要下載 AI 元件，Release `ai-v2` 有 `ai-text.zip`／`ai-speech.zip`）。要一起改的人：按 **Fork** → 修改 → **Contribute → Open pull request**。更新程式：系統設定 →「檢查並更新程式」或雙擊 `更新程式.cmd`（會下載 Release 的 `taike-update-v1.4.zip` 並驗 SHA256）。

---

## 一、上傳前準備（已完成／你要確認的事）

1. **這一包已經幫你準備好**
   - `README.md`：專案介紹、怎麼跑、怎麼改。
   - `.gitignore`：把不該上傳的東西排除掉。
   - `requirements.txt`：Python 安裝清單（PDF OCR 用）。
   - `專案文件\AI元件說明.md`：AI 模型與套件怎麼另外放。
2. **不會上傳的東西（很重要）**
   - `ai\`：約 2.37 GB（模型、AI 執行檔、語音套件），GitHub 單檔上限 100 MB，放上去會失敗；改用 Release `ai-v2` 的 `ai-text.zip`（約 1.05 GB）與 `ai-speech.zip`（約 0.5 GB），第一次啟動可選下載。
   - `本機資料\`：SQLite 資料庫、附件、啟動紀錄、備份（含你的測試紀錄）。
   - `.opencode\`、`__pycache__\`、`*.log`、`*.lock`、`備份\`、`交付\`、`ai.zip`、`剛剛做了什麼.html`。
   - 如果之後有 `.env`、API 金鑰、密碼，也在排除清單內。
   - 最新檢查結果請執行 `python -B "專案文件\工具\上傳前檢查.py"`（會掃描 git 追蹤檔案、PDF 文字與個資）。
3. **你要先確認**
   - 決定 GitHub 存放庫名稱，例如 `taike-workbench`。
   - 目前設為 **Public**（已清掉個資）；若之後要放公司真實資料再改回 Private。
   - 確認要一起改的人有 GitHub 帳號（把帳號名稱記下來）。
4. **建議先檢查**
   - 確定 `README.md` 沒有你的私人資訊。
   - 確定 `模擬資料\` 裡是人造的模擬資料（目前是）。
   - 不要把真實員工個資、薪資、公司內部掃描檔放進這個資料夾。

---

## 二、上傳步驟（用 GitHub Desktop，不用背指令）

### 第 1 步：安裝

1. 到 <https://desktop.github.com/> 下載 **GitHub Desktop**（Windows 版）並安裝；它會順便安裝 Git。
2. 到 <https://github.com/> 註冊帳號（免費）並登入 GitHub Desktop。

### 第 2 步：把資料夾變成一個 Git 存放庫

1. 打開 GitHub Desktop → 選 **File → Add local repository**。
2. 選這個資料夾（你 clone 下來的 `taike-workbench` 資料夾）。
3. 它會說資料夾還不是 Git 存放庫 → 點 **create a repository**（建立存放庫）。
4. 名稱填 `taike-workbench`；分支用 `main`；按 **Create repository**。
5. 回到 GitHub Desktop，左邊會看到一堆「Changes」— 這些就是會上傳的檔案。**先檢查清單裡沒有 `ai\` 或 `本機資料\`**。

### 第 3 步：第一次提交並上傳

1. 左下角 Summary 填「第一次上傳」→ 按 **Commit to main**。
2. 按上方 **Publish repository**。
3. 要不要勾 **Keep this code private** 依需求決定（目前專案為 Public）→ 按 **Publish repository**。
4. 完成後，到 GitHub 網頁看你的帳號下就會出現 `taike-workbench`。

### 第 4 步：之後你有修改時

1. 改完檔案，GitHub Desktop 左邊會出現變更。
2. 寫一句 Summary（例如「修好搜尋框」）→ **Commit to main** → **Push origin**。

---

## 三、找別人一起改

1. 在 GitHub 網頁你的存放庫 → **Settings → Collaborators → Add people** → 輸入對方 GitHub 帳號 → 邀請。
2. 對方接受邀請後，用 GitHub Desktop 選 **Clone repository** 下載一份到自己電腦。
3. 對方改完 → Commit → Push；你在 GitHub Desktop 按 **Pull origin** 就會拿到最新版。
4. 兩個人同時改同一個檔案可能衝突：每次開工前先 **Pull**，一次改一個小東西並馬上 Push。
5. 重要改動建議開分支：GitHub Desktop 上方分支 → **New branch**（例如 `feature/search`）→ 改完 Commit → **Publish branch** → 到 GitHub 網頁開 **Pull request** 給對方確認再合併。

---

## 三之二、哪些模擬資料會上傳？本機 AI 怎麼給別人？

### 會上傳的（放在 GitHub 上，別人 Clone 就有）

- `模擬資料\`：全部都會上傳（約 3.6 MB），包含：
  - `00_公司套版\`：公司固定會議套版、上傳對照說明。
  - `01_會議與待辦\`：會議筆記 `.md`、會議錄音 `.wav`、講稿與輸出範例。
  - `02_規範與問答\`：紙本掃描 `.png`、規範知識庫 `.json`、問答模擬 `.csv`。
- `專案文件\`、`README.md`、程式碼與 `model_seed.js` 預設資料。

### 不會上傳的（每人電腦自己的）

- `本機資料\`：執行後產生的資料庫、附件、日誌、備份（不是模擬輸入檔）。
- `ai\`：AI 模型與執行檔（太大）。

### 本機 AI 怎麼給別人（三選一）

| 方法 | 做法 | 適合 |
| --- | --- | --- |
| ① 雲端硬碟（最簡單） | 把整個 `ai\` 資料夾壓縮成 zip（約 2 GB），上傳到 Google Drive／OneDrive／公司 NAS，給對方下載後解壓到專案根目錄，變成 `臺科電工作台\ai\` | 公司同事、一次給幾個人 |
| ② GitHub Releases | 在 GitHub 儲存庫右側 Releases → Create a new release，把 `ai-text.zip`、`ai-speech.zip` 當附件上傳（單檔上限 2 GB）；對方從 Releases 下載後解壓到專案根目錄 | 想跟程式碼放同一個地方 |
| ③ 各自下載（最小） | 不上傳模型，照 `專案文件\AI元件說明.md` 自行下載 Qwen2.5-1.5B 模型、llama.cpp 與 Whisper small 放進 `ai\` | 對方有網路、想自己裝 |

注意：
- `ai\` 目前約 2.37 GB（含文字模型 1.07 GB、Whisper small 486 MB、語音套件 274 MB、舊版 asr 與 llama 工具檔）。`打包AI元件.py` 預設已排除舊 `ai\asr`（Python 3.12 版）與 whisper base，原始大小 1.81 GB；壓縮後請確認小於 2 GB 再上傳。
- 沒有 `ai\` 也能開工作台、走表單與規則流程，只是 AI 摘要／錄音轉錄／AI 答覆草稿不能用。
- 模型檔不要放進 Git 本身；GitHub 單檔上限 100 MB，會被拒絕。
- 就算照 `AI交接手冊` 四步做完，仍有三件事不會和原維護者的電腦一樣：① Gmail 寄信要自己寄（工作台可產生 PDF 與帶入收件人的 Gmail 連結，附件由人自行加入）② `本機資料\` 各自獨立，不會同步 ③ 角色是下拉選單切換、沒有帳號權限。GitHub 是「一起改程式」，不是「一起用同一份資料」。

---

## 四、注意事項（最容易出錯的地方）

- **超過 100 MB 的檔案**：GitHub 會拒絕；所以 `ai\` 與資料庫都不要上傳（已用 `.gitignore` 排除）。真的要用 Git LFS，也請另外規劃，不建議把 2 GB 模型放上去。
- **金鑰、密碼、個資**：不要放進任何會提交的檔案；放錯要馬上去 GitHub 刪除並更換金鑰。
- **不要直接上傳 `本機資料`**：那是你電腦的測試結果，別人看不到你的測試，也不需要互相同步。
- **AI 模型怎麼給別人**：把 `專案文件\AI元件說明.md` 傳給對方，請對方自己把模型檔放到 `ai\`；或用公司雲端空間分享模型檔。
- **上傳後才發現錯了**：在 GitHub Desktop 修改或刪檔再 Commit/Push；若含密鑰，請立刻作廢金鑰。
- **Push 失敗顯示 rejected**：代表有人先推新版了；先 Pull，再 Push。
- **想公開展示**：先把 `專案文件\` 與 `模擬資料\` 內公司名稱、流程圖移除或去識別化，再改成 Public。

---

## 五、還沒做、但上線前要補

- 帳號登入與角色權限（目前下拉選單就能切主管）。
- 外部 Gmail／信箱通知與逾期催辦。
- SQLite 改 PostgreSQL（多人同時使用）。
- 自動化流程測試。
- 詳細見 `專案文件\流程對照檢查.md`。
