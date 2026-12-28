# 本機 AI 元件與版本清單

整理日期：2026-12-25（2026-12-29 更新：拆成文字／語音兩個 Release 附件）。`ai\` 資料夾約 2.37 GB，**不放在 GitHub**；Release `ai-v2` 有兩個附件：`ai-text.zip`（文字模型、llama.cpp 執行檔與 DLL，解壓後約 1.14 GB）與 `ai-speech.zip`（`whisper-small` + `asr313`，解壓後約 0.74 GB）。第一次啟動 `啟動離線工作台.cmd` 會詢問要完整下載、只下載文字或先跳過，之後可雙擊 `下載AI元件.cmd` 補裝；`first_setup.py` 會驗 SHA256、支援續傳。舊的 `交付\ai.zip`（1.55 GB）與 `ai-v1` 仍可用 `安裝AI元件.py --zip ai.zip` 解壓。沒有 `ai\` 時，工作台的基本表單、流程、規則仍可操作，只是 AI 摘要／錄音轉錄／AI 起草會顯示模型未備妥。

## 目錄應有的東西

```
ai/
  llama-server.exe / llama-completion.exe   文字模型執行檔（llama.cpp build）
  *.dll                                     llama.cpp 的 DLL（ggml-vulkan.dll 等）
  model.gguf                                Qwen2.5-1.5B-Instruct，Q4_K_M，約 1.07 GB
  whisper/                                  原本的 Whisper base（145 MB，可選，不打包）
  whisper-small/                            Whisper small（486 MB，優先使用，ai-speech.zip）
  asr313/                                   Python 3.13 用的 faster-whisper、onnxruntime、av、opencc 套件（ai-speech.zip）
  元件與版本說明.md
```

## 文字模型（規範問答、摘要、翻譯）

| 項目 | 內容 |
| --- | --- |
| 引擎 | llama.cpp `llama-server.exe`（常駐，1.2.0-dev build 13559，Windows x64、Vulkan 支援；常駐啟動失敗時才退回 `llama-completion.exe` 每次重載） |
| 模型檔 | `ai/model.gguf` = `qwen2.5-1.5b-instruct` GGUF 4-bit Q4_K_M，約 1.07 GB，SHA-256 前 16 碼 `6a1a2eb6d15622bf` |
| 固定參數 | `llama-server --offline -c 8192 -ngl 99 --no-webui` + `/completion`（temperature 0）；模型只載入一次，之後每句約 0.2 秒；沒有顯卡會自動退回 CPU |
| 顯卡需求 | 有 Vulkan、約 2 GB 可用顯存可順跑；內顯或沒顯卡也能用 CPU（較慢，記憶體約需 2 GB） |

取得方式：到 Hugging Face 搜尋 `Qwen2.5-1.5B-Instruct GGUF`（bartowski 等提供），下載 Q4_K_M 檔改名為 `model.gguf`；到 llama.cpp GitHub Releases 下載 Windows Vulkan 版解壓到 `ai\`，確認和原本 `元件與版本說明.md` 相同版本。

## 語音辨識（錄音轉文字）

| 項目 | 內容 |
| --- | --- |
| 模型 | 優先 `ai/whisper-small/model.bin`（Systran/faster-whisper-small，約 486 MB）；沒有時退回 `ai/whisper` 的 base |
| 套件 | `ai/asr313/`：faster-whisper 1.2.1、ctranslate2 4.9.5、onnxruntime 1.31.1、av 19.0.2、numpy 2.5.4、opencc-python-reimplemented |
| 執行方式 | `ai_service.transcribe()`：CPU、int8、`HF_HUB_OFFLINE=1`；逐字稿會自動轉繁體中文 |
| 注意 | 舊的 `ai/asr/` 是 Python 3.12 套件，Python 3.13 會出錯，請用 `ai/asr313/` |

### 沒有 `ai/asr313` 時怎麼裝（Python 3.13）

```
python -m pip install --target ai\asr313 faster-whisper==1.2.1 onnxruntime==1.31.1 av==19.0.2 opencc-python-reimplemented
python -m pip install --target ai\asr313 numpy
```

## Whisper small 模型下載

```
python -m pip install huggingface_hub
python -c "import sys; sys.path.insert(0,'ai/asr313'); import os; os.environ.pop('HF_HUB_OFFLINE',None); from huggingface_hub import snapshot_download; snapshot_download('Systran/faster-whisper-small', local_dir='ai/whisper-small')"
```

## OCR（紙本規範）

- PNG／JPG：使用 Windows 內建繁體中文 OCR，需要在 Windows 設定安裝「繁體中文」語言與 OCR 功能。
- PDF：先由 Python 套件 PyMuPDF 轉圖（最多 10 頁）再送 Windows OCR，已列在根目錄 `requirements.txt`。

## 檢查與重裝

1. 顯卡：在 `ai` 資料夾執行 `llama-completion.exe --list-devices`，有 `Vulkan0` 就能用顯卡。
2. 模型版本：比對上面兩個 SHA-256 開頭。
3. 重裝時整個 `ai` 資料夾複製回去，不要只搬執行檔。
4. 更新後執行 `專案文件\開發與驗收\自我測試.py` 確認基本功能。
