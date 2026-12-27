"""把本機 AI 元件打包成 ai.zip，方便上傳到 GitHub Releases。

用法：
    python -B "專案文件\工具\打包AI元件.py"              # 產生 交付\ai.zip（不含舊版 asr 與 base 模型）
    python -B "專案文件\工具\打包AI元件.py" --include-legacy  # 連舊版 asr、whisper base 一起打包
    python -B "專案文件\工具\打包AI元件.py" --dry-run     # 只列出會打包的檔案與大小

預設排除：ai\\asr（Python 3.12 舊套件）、ai\\whisper（Whisper base 備援）、__pycache__、*.pyc
打包完成請確認 zip 小於 2 GB（GitHub Release 單檔上限）。
"""
import argparse
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AI_DIR = ROOT / "ai"
DEFAULT_OUTPUT = ROOT / "交付" / "ai.zip"
EXCLUDE_DEFAULT = {"asr", "whisper", "__pycache__"}
LIMIT = 2 * 1024**3


def collect(include_legacy):
    if not AI_DIR.is_dir():
        raise SystemExit(f"找不到 {AI_DIR}，請確認 ai 資料夾存在。")
    items = []
    for path in sorted(AI_DIR.rglob("*")):
        if not path.is_file() or path.name.endswith(".pyc"):
            continue
        rel = path.relative_to(AI_DIR)
        if not include_legacy and rel.parts[0] in EXCLUDE_DEFAULT:
            continue
        if "__pycache__" in rel.parts:
            continue
        items.append((path, Path("ai") / rel))
    return items


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--include-legacy", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    items = collect(args.include_legacy)
    total = sum(path.stat().st_size for path, _ in items)
    print(f"檔案數：{len(items)}，原始大小：{total / 1024**3:.2f} GB")
    print("最大檔案前 5 個：")
    for path, arc in sorted(items, key=lambda pair: pair[0].stat().st_size, reverse=True)[:5]:
        print(f"  {path.stat().st_size / 1024**2:8.1f} MB  {arc}")
    if args.dry_run:
        return
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temp = args.output.with_suffix(".zip.tmp")
    with zipfile.ZipFile(temp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for index, (path, arc) in enumerate(items, 1):
            archive.write(path, arc.as_posix())
            if index % 200 == 0:
                print(f"  已加入 {index}/{len(items)} …", flush=True)
    temp.replace(args.output)
    size = args.output.stat().st_size
    print(f"完成：{args.output}（{size / 1024**3:.2f} GB）")
    if size >= LIMIT:
        print("警告：超過 2 GB，GitHub Releases 會拒收。請拿掉 --include-legacy 或減少檔案。", file=sys.stderr)
        sys.exit(2)
    print("下一步：到 GitHub 儲存庫的 Releases 新增版本，把這個 zip 當附件上傳。")


if __name__ == "__main__":
    main()
