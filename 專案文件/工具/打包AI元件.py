"""把本機 AI 元件打包成 Release 附件（可整包，也可拆成文字／語音分開下載）。

用法（在專案資料夾）：
    python -B "專案文件\工具\打包AI元件.py"                 # 產生 交付\ai-text.zip 與 交付\ai-speech.zip
    python -B "專案文件\工具\打包AI元件.py" --part text     # 只產生文字模型（約 1.05 GB）
    python -B "專案文件\工具\打包AI元件.py" --part speech   # 只產生語音元件（約 0.5 GB）
    python -B "專案文件\工具\打包AI元件.py" --include-legacy --part all   # 舊版整包 ai.zip（含舊 asr、whisper base）
    python -B "專案文件\工具\打包AI元件.py" --dry-run       # 只列出會打包的檔案與大小

預設排除：ai\\asr（Python 3.12 舊套件）、ai\\whisper（Whisper base 備援）、ai\\.downloads、__pycache__、*.pyc
打包完成會印出 SHA256 並寫一份同名 .sha256 檔，記到 first_setup.py 的 ASSETS 裡。
"""
import argparse
import hashlib
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AI_DIR = ROOT / "ai"
DEFAULT_OUTPUT = {
    "text": ROOT / "交付" / "ai-text.zip",
    "speech": ROOT / "交付" / "ai-speech.zip",
    "all": ROOT / "交付" / "ai.zip",
}
TEXT_EXCLUDE = {"asr", "asr313", "whisper", "whisper-small", "__pycache__", ".downloads"}
SPEECH_INCLUDE = {"whisper-small", "asr313"}
EXCLUDE_LEGACY = {"asr", "whisper", "__pycache__", ".downloads"}
LIMIT = 2 * 1024**3


def collect(part, include_legacy=False):
    if not AI_DIR.is_dir():
        raise SystemExit(f"找不到 {AI_DIR}，請確認 ai 資料夾存在。")
    items = []
    for path in sorted(AI_DIR.rglob("*")):
        if not path.is_file() or path.name.endswith((".pyc", ".part")):
            continue
        rel = path.relative_to(AI_DIR)
        top = rel.parts[0]
        if part == "text":
            if top in TEXT_EXCLUDE:
                continue
        elif part == "speech":
            if top not in SPEECH_INCLUDE:
                continue
        else:
            excluded = EXCLUDE_LEGACY if not include_legacy else {"__pycache__", ".downloads"}
            if top in excluded:
                continue
        if "__pycache__" in rel.parts:
            continue
        items.append((path, Path("ai") / rel))
    return items


def sha256_of(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for block in iter(lambda: handle.read(4 * 1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def build(part, output, include_legacy=False, dry_run=False):
    items = collect(part, include_legacy)
    total = sum(path.stat().st_size for path, _ in items)
    print(f"[{part}] 檔案數：{len(items)}，原始大小：{total / 1024**3:.2f} GB")
    for path, arc in sorted(items, key=lambda pair: pair[0].stat().st_size, reverse=True)[:3]:
        print(f"  {path.stat().st_size / 1024**2:8.1f} MB  {arc}")
    if dry_run:
        return
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    temp = output.with_suffix(".zip.tmp")
    with zipfile.ZipFile(temp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for index, (path, arc) in enumerate(items, 1):
            archive.write(path, arc.as_posix())
            if index % 400 == 0:
                print(f"  [{part}] 已加入 {index}/{len(items)} …", flush=True)
    temp.replace(output)
    size = output.stat().st_size
    digest = sha256_of(output)
    output.with_name(output.name + ".sha256").write_text(f"{digest}  {output.name}\n", encoding="utf-8")
    print(f"[{part}] 完成：{output}（{size / 1024**3:.2f} GB）")
    print(f"[{part}] SHA256：{digest}")
    if size >= LIMIT:
        print("警告：超過 2 GB，GitHub Releases 會拒收。", file=sys.stderr)
        sys.exit(2)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--part", choices=["text", "speech", "all", "both"], default="both")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--include-legacy", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    parts = ["text", "speech"] if args.part == "both" else [args.part]
    for part in parts:
        output = args.output if args.output and len(parts) == 1 else DEFAULT_OUTPUT[part]
        build(part, output, args.include_legacy, args.dry_run)
        print()


if __name__ == "__main__":
    main()
