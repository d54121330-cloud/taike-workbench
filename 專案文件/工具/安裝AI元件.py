"""下載並安裝 GitHub Releases 上的 ai.zip 到專案根目錄。

用法：
    python -B "專案文件\工具\安裝AI元件.py" --url <Release 附件網址>
    python -B "專案文件\工具\安裝AI元件.py" --zip <本機 ai.zip 路徑>
    python -B "專案文件\工具\安裝AI元件.py" --check

私有儲存庫的 Release 附件可用 GitHub Desktop／瀏覽器登入後下載，或用
gh release download <tag> -R <帳號>/<repo> -p ai.zip 下載後再用 --zip 安裝。
"""
import argparse
import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CHECKS = [
    "ai/llama-completion.exe",
    "ai/model.gguf",
    "ai/whisper-small/model.bin",
    "ai/asr313/faster_whisper",
]


def check():
    ok = True
    for item in CHECKS:
        exists = (ROOT / item).exists()
        print(("[OK] " if exists else "[缺少] ") + item)
        ok = ok and exists
    if ok:
        print("AI 元件檢查通過。接著執行：python -B start_workbench.py")
    else:
        print("AI 元件不完整：沒有 ai 仍可開工作台與走表單流程，只是 AI 功能不能使用。")
    return ok


def download(url, target):
    print("開始下載：", url)
    request = urllib.request.Request(url, headers={"User-Agent": "taike-workbench-setup"})
    with urllib.request.urlopen(request, timeout=60) as response, target.open("wb") as output:
        total = int(response.headers.get("Content-Length", 0))
        done = 0
        while True:
            block = response.read(1024 * 1024)
            if not block:
                break
            output.write(block)
            done += len(block)
            if total:
                print(f"\r  下載 {done / 1024**2:.1f} / {total / 1024**2:.1f} MB", end="", flush=True)
    print()


def extract(archive_path):
    with zipfile.ZipFile(archive_path) as archive:
        for member in archive.namelist():
            target = (ROOT / member).resolve()
            if not str(target).startswith(str(ROOT.resolve())):
                raise SystemExit(f"壓縮檔含有不安全路徑：{member}")
        archive.extractall(ROOT)
    print("已解壓到：", ROOT)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url")
    parser.add_argument("--zip", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.check or (not args.url and not args.zip):
        ok = check()
        raise SystemExit(0 if ok else 1)
    if args.zip:
        extract(args.zip)
    else:
        with tempfile.TemporaryDirectory(prefix="taike-ai-") as folder:
            temp = Path(folder) / "ai.zip"
            download(args.url, temp)
            extract(temp)
    check()


if __name__ == "__main__":
    main()
