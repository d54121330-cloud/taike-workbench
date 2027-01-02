# 第三方元件與授權

本專案自行撰寫的程式碼與文件採 MIT License（見 `LICENSE`）。下載包另外包含下列第三方元件，各自依其授權條款散布；正式對外散布前請確認各授權義務。

## 可攜版 Python（`python\`）

| 元件 | 版本 | 授權 |
| --- | --- | --- |
| Python（Windows embeddable） | 3.13 | PSF License |
| PyMuPDF（`pymupdf`、`pymupdf4llm`、`pymupdf_layout`） | 2.3 | **AGPL-3.0 或 Artifex 商業授權（雙授權）** |
| numpy | 2.5.5 | BSD-3-Clause（含 0BSD、MIT、Zlib、CC0 元件） |
| onnxruntime | 1.32.0 | MIT |
| protobuf | 7.37.1 | BSD-3-Clause |
| flatbuffers | 26.12.11 | Apache-2.0 |
| networkx | 3.7 | BSD-3-Clause |
| psutil | 7.2.2 | BSD-3-Clause |
| packaging | 26.4 | Apache-2.0 或 BSD-2-Clause |
| PyYAML | 6.0.5 | MIT |
| tabulate | 0.10.0 | MIT |

**注意：** PyMuPDF 是 AGPL-3.0／商業授權雙授權。若對外散布包含 PyMuPDF 的下載包，需遵守 AGPL-3.0 的義務（提供對應原始碼與授權條款），或改用 Artifex 商業授權、或替換成寬鬆授權的 PDF 套件。各套件原始授權檔在 `python\Lib\site-packages\*.dist-info\` 內。

## 本機 AI 元件（`ai\`，由 `ai-text.zip`／`ai-speech.zip` 下載）

| 元件 | 版本 | 授權 |
| --- | --- | --- |
| llama.cpp（`llama-server.exe` 等） | build 13559 系列 | MIT |
| Qwen2.5 1.5B Instruct（GGUF 量化） | 1.5B Q4_K_M | 依模型卡（Qwen2.5 1.5B 為 Apache-2.0） |
| Whisper small（faster-whisper 模型） | small | MIT（OpenAI Whisper） |
| faster-whisper | 1.2.1 | MIT |
| CTranslate2 | 4.9.5 | MIT |
| onnxruntime | 1.31.1 | MIT |
| PyAV（`av`）與 FFmpeg 程式庫 | 19.0.2 | PyAV BSD-3-Clause；FFmpeg 依編譯選項為 LGPL／GPL |
| opencc-python-reimplemented | 0.1.7 | Apache-2.0 |
| tokenizers | 0.23.3 | Apache-2.0 |
| huggingface_hub | 2.8.0 | Apache-2.0 |
| numpy | 2.5.4 | BSD-3-Clause |
| protobuf | 7.37.1 | BSD-3-Clause |
| PyYAML、flatbuffers、packaging、tqdm、h11、click、colorama、anyio、fsspec、filelock、httpcore2、httpx2、hf-xet、idna、truststore、typing_extensions | 見 `ai\asr313\*.dist-info` | MIT／BSD／Apache-2.0／MPL-2.0 等，詳見各套件 |

## 系統需求

- Microsoft Edge（PDF 列印）與 Windows 中文 OCR 為 Windows 內建元件，未隨本專案散布。
- 本清單整理於 2027-01-02，依 `python\Lib\site-packages` 與 `ai\asr313` 的 dist-info 為準；實際散布前建議再核對一次授權檔。
