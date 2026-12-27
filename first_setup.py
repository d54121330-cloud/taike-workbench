"""第一次啟動用：如果沒有 ai\\model.gguf，自動從 GitHub Releases 下載 ai.zip（約 1.55 GB）並解壓。

用法：雙擊「啟動離線工作台.cmd」時會自動呼叫；也可以手動執行 python -B first_setup.py。
下載完成後會在專案根目錄產生 ai\\ 資料夾；之後啟動就不用再下載。
"""
import shutil
import sys
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
AI_URL = "https://github.com/d54121330-cloud/taike-workbench/releases/download/ai-v1/ai.zip"


def ensure_ai(root=ROOT, url=AI_URL, timeout=3600):
    root = Path(root)
    if (root / "ai" / "model.gguf").is_file():
        return False
    print("第一次使用：正在下載 AI 元件（約 1.55 GB），請保持網路連線…", flush=True)
    request = urllib.request.Request(url, headers={"User-Agent": "taike-setup"})
    start = time.time()
    with tempfile.TemporaryDirectory(prefix="taike-ai-") as folder:
        archive_path = Path(folder) / "ai.zip"
        with urllib.request.urlopen(request, timeout=timeout) as response, archive_path.open("wb") as output:
            total = int(response.headers.get("Content-Length", 0))
            done = 0
            last = 0
            while True:
                block = response.read(1024 * 1024)
                if not block:
                    break
                output.write(block)
                done += len(block)
                if total and done - last >= total // 20:
                    last = done
                    print(f"  已下載 {done / 1024**2:.0f} / {total / 1024**2:.0f} MB（{done / total * 100:.0f}%）", flush=True)
        print("下載完成，正在解壓縮…", flush=True)
        with zipfile.ZipFile(archive_path) as archive:
            base = root.resolve()
            for member in archive.namelist():
                target = (root / member).resolve()
                if base not in target.parents and target != base:
                    raise ValueError("壓縮檔含有不安全路徑")
                if not member.startswith("ai/"):
                    continue
            archive.extractall(root)
    print(f"AI 元件安裝完成（{time.time() - start:.0f} 秒）。", flush=True)
    return True


if __name__ == "__main__":
    try:
        ensure_ai()
    except Exception as error:
        print(f"AI 元件下載失敗：{error}", file=sys.stderr)
        print("請確認網路連線後，再雙擊「啟動離線工作台.cmd」一次。", file=sys.stderr)
        sys.exit(1)
