"""打包「下載小包」zip：程式＋文件＋可攜版 Python（不含 AI 模型，約 107 MB）。

檔名自動帶版本號：交付\\taike-workbench-v1.1.zip；同時產生同名 .sha256 檢查碼檔。
第一次雙擊「啟動離線工作台.cmd」時會詢問要不要下載 AI 元件（可只下載文字模型或先跳過）；
之後更新程式只需按「檢查並更新程式」或雙擊「更新程式.cmd」，不用重新下載大檔。

用法（在專案資料夾，先 git add／commit 新檔案再打包）：
    python -B "專案文件\工具\打包完整版.py"            # 產生 交付\taike-workbench-v<版本>.zip
    python -B "專案文件\工具\打包完整版.py" --dry-run   # 只列出會打包的內容與大小

打包內容：
- Git 已追蹤的程式、文件與模擬資料（不含 本機資料、.git、交付、舊報告與舊影片）
- python\\（可攜版 Python 3.13 + pymupdf）
解壓後會有一個 taike-workbench 資料夾；裡面雙擊「啟動離線工作台.cmd」即可。
"""
import argparse
import hashlib
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TOP = "taike-workbench"
LIMIT = 2 * 1024**3


def version():
    text = (ROOT / "taike_config.py").read_text(encoding="utf-8")
    match = re.search(r'VERSION\s*=\s*"([^"]+)"', text)
    if not match:
        raise SystemExit("讀不到 taike_config.py 的 VERSION。")
    return match.group(1)


def git_binary():
    candidates = [ROOT.parents[2] / "系統與工作" / "工具" / "github" / "git" / "cmd" / "git.exe",
                  ROOT.parents[1] / "系統與工作" / "工具" / "github" / "git" / "cmd" / "git.exe"]
    for path in candidates:
        if path.is_file():
            return str(path)
    return "git"


def tracked_files():
    result = subprocess.run([git_binary(), "-C", str(ROOT), "-c", "safe.directory=*", "ls-files", "-z"],
                            capture_output=True)
    if result.returncode != 0:
        raise SystemExit("無法讀取 git 檔案清單；請在專案資料夾執行。")
    return [ROOT / rel for rel in result.stdout.decode("utf-8", "replace").split("\0") if rel]


def extra_files():
    files = []
    base = ROOT / "python"
    if base.is_dir():
        for path in sorted(base.rglob("*")):
            if not path.is_file() or path.name.endswith(".pyc") or "__pycache__" in path.parts:
                continue
            files.append(path)
    return files


def sha256_of(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for block in iter(lambda: handle.read(4 * 1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    ver = version()
    output = args.output or ROOT / "交付" / f"taike-workbench-v{ver}.zip"
    files = tracked_files() + extra_files()
    total = sum(p.stat().st_size for p in files)
    print(f"版本：v{ver}")
    print(f"檔案數：{len(files)}，原始大小：{total / 1024**3:.2f} GB")
    if not (ROOT / "python" / "python.exe").is_file():
        print("警告：找不到 python\\python.exe（可攜版 Python），下載包會無法免安裝啟動。", file=sys.stderr)
    if not (ROOT / "ai" / "model.gguf").is_file():
        print("提醒：本機沒有 ai\\model.gguf；小包不需要它（第一次啟動會問要不要下載）。")
    if args.dry_run:
        return
    output.parent.mkdir(parents=True, exist_ok=True)
    temp = output.with_suffix(".zip.tmp")
    with zipfile.ZipFile(temp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for index, path in enumerate(files, 1):
            rel = path.relative_to(ROOT).as_posix()
            archive.write(path, f"{TOP}/{rel}")
            if index % 400 == 0:
                print(f"  已加入 {index}/{len(files)} …", flush=True)
    temp.replace(output)
    size = output.stat().st_size
    digest = sha256_of(output)
    output.with_name(output.name + ".sha256").write_text(f"{digest}  {output.name}\n", encoding="utf-8")
    print(f"完成：{output}（{size / 1024**2:.0f} MB）")
    print(f"SHA256：{digest}（另存 {output.name}.sha256）")
    if size >= LIMIT:
        print("警告：超過 2 GB，GitHub Releases 會拒收。", file=sys.stderr)
        sys.exit(2)
    print("下一步：上傳到 GitHub Releases（與版本號相同的 tag）。")


if __name__ == "__main__":
    main()
