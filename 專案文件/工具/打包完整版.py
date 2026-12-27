"""打包「完整版」zip：程式＋文件＋AI 元件＋可攜版 Python，下載解壓後雙擊即可用。

用法（在專案資料夾）：
    python -B "專案文件\工具\打包完整版.py"            # 產生 交付\taike-workbench.zip
    python -B "專案文件\工具\打包完整版.py" --dry-run   # 只列出會打包的內容與大小

打包內容：
- Git 已追蹤的程式、文件與模擬資料（不含 本機資料、.git、交付、舊報告與舊影片）
- ai\\（排除舊版 asr、whisper base、__pycache__、*.pyc）
- python\\（可攜版 Python 3.13 + pymupdf）
解壓後會有一個 taike-workbench 資料夾；裡面雙擊「啟動離線工作台.cmd」即可。
"""
import argparse
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUTPUT = ROOT / "交付" / "taike-workbench.zip"
TOP = "taike-workbench"
AI_EXCLUDE = {"asr", "whisper", "__pycache__"}
LIMIT = 2 * 1024**3


def git_binary():
    candidates = [ROOT.parents[2] / "系統與工作" / "工具" / "github" / "git" / "cmd" / "git.exe",
                  ROOT.parents[1] / "系統與工作" / "工具" / "github" / "git" / "cmd" / "git.exe"]
    for path in candidates:
        if path.is_file():
            return str(path)
    return "git"


def tracked_files():
    result = subprocess.run([git_binary(), "-C", str(ROOT), "ls-files", "-z"], capture_output=True)
    if result.returncode != 0:
        raise SystemExit("無法讀取 git 檔案清單；請在專案資料夾執行。")
    return [ROOT / rel for rel in result.stdout.decode("utf-8", "replace").split("\0") if rel]


def extra_files():
    files = []
    for folder in ("ai", "python"):
        base = ROOT / folder
        if not base.is_dir():
            continue
        for path in sorted(base.rglob("*")):
            if not path.is_file() or path.name.endswith(".pyc") or "__pycache__" in path.parts:
                continue
            rel = path.relative_to(base)
            if folder == "ai" and rel.parts[0] in AI_EXCLUDE:
                continue
            files.append(path)
    return files


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    files = tracked_files() + extra_files()
    total = sum(p.stat().st_size for p in files)
    print(f"檔案數：{len(files)}，原始大小：{total / 1024**3:.2f} GB")
    if not (ROOT / "python" / "python.exe").is_file():
        print("警告：找不到 python\\python.exe（可攜版 Python），完整包會無法免安裝啟動。", file=sys.stderr)
    for folder in ("ai", "python"):
        if not (ROOT / folder).is_dir():
            print(f"警告：找不到 {folder}\\ 資料夾。", file=sys.stderr)
    if args.dry_run:
        return
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temp = args.output.with_suffix(".zip.tmp")
    with zipfile.ZipFile(temp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for index, path in enumerate(files, 1):
            rel = path.relative_to(ROOT).as_posix()
            archive.write(path, f"{TOP}/{rel}")
            if index % 400 == 0:
                print(f"  已加入 {index}/{len(files)} …", flush=True)
    temp.replace(args.output)
    size = args.output.stat().st_size
    print(f"完成：{args.output}（{size / 1024**3:.2f} GB）")
    if size >= LIMIT:
        print("警告：超過 2 GB，GitHub Releases 會拒收。", file=sys.stderr)
        sys.exit(2)
    print("下一步：把這個 zip 上傳到 GitHub Releases；朋友下載→解壓→雙擊 taike-workbench\\啟動離線工作台.cmd")


if __name__ == "__main__":
    main()
