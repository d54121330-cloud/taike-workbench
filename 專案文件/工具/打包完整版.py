"""打包下載小包與程式更新檔（需要 git 工作區乾淨且 HEAD 對應版本 tag）。

輸出：
- 交付\\taike-workbench-v<版本>.zip ＋ .sha256（程式、文件、模擬資料、可攜版 Python，不含 AI 模型）
- 交付\\taike-update-v<版本>.zip ＋ .sha256（只含程式與文件，給「檢查並更新程式」用）

用法（在專案資料夾，先 commit 並建立 tag v<版本> 再打包）：
    python -B "專案文件\工具\打包完整版.py"
    python -B "專案文件\工具\打包完整版.py" --dry-run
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


def git(*args, text=False):
    result = subprocess.run([git_binary(), "-C", str(ROOT), "-c", "safe.directory=*", *args],
                            capture_output=True)
    return result.returncode, result.stdout.decode("utf-8", "replace")


def verify_git_state(ver):
    code, status = git("status", "--porcelain")
    if code != 0:
        raise SystemExit("無法讀取 git 狀態。")
    if status.strip():
        raise SystemExit("git 工作區還有未 commit 的修改，請先 commit 再打包（避免包到和 tag 不同的內容）。")
    tag = f"v{ver}"
    code, head = git("rev-parse", "HEAD")
    code2, tagged = git("rev-parse", f"{tag}^{{commit}}")
    if code2 != 0 or head.strip() != tagged.strip():
        raise SystemExit(f"目前 HEAD 不是 tag {tag}；請先建立 tag：git tag {tag}（或切到正確的 commit）。")


def write_archive(output, files, compress=True):
    temp = output.with_suffix(".zip.tmp")
    with zipfile.ZipFile(temp, "w", zipfile.ZIP_DEFLATED if compress else zipfile.ZIP_STORED, compresslevel=6) as archive:
        for index, path in enumerate(files, 1):
            rel = path.relative_to(ROOT).as_posix()
            archive.write(path, f"{TOP}/{rel}")
            if index % 400 == 0:
                print(f"  已加入 {index}/{len(files)} …", flush=True)
    temp.replace(output)
    digest = sha256_of(output)
    output.with_name(output.name + ".sha256").write_text(f"{digest}  {output.name}\n", encoding="utf-8")
    return digest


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
    tracked = tracked_files()
    files = tracked + extra_files()
    total = sum(p.stat().st_size for p in files)
    print(f"版本：v{ver}")
    print(f"檔案數：{len(files)}，原始大小：{total / 1024**3:.2f} GB")
    if not (ROOT / "python" / "python.exe").is_file():
        print("警告：找不到 python\\python.exe（可攜版 Python），下載包會無法免安裝啟動。", file=sys.stderr)
    if not (ROOT / "ai" / "model.gguf").is_file():
        print("提醒：本機沒有 ai\\model.gguf；小包不需要它（第一次啟動會問要不要下載）。")
    if args.dry_run:
        return
    verify_git_state(ver)
    output.parent.mkdir(parents=True, exist_ok=True)
    digest = write_archive(output, files)
    size = output.stat().st_size
    print(f"完成：{output}（{size / 1024**2:.0f} MB）")
    print(f"SHA256：{digest}（另存 {output.name}.sha256）")
    if size >= LIMIT:
        print("警告：超過 2 GB，GitHub Releases 會拒收。", file=sys.stderr)
        sys.exit(2)
    update_zip = ROOT / "交付" / f"taike-update-v{ver}.zip"
    update_digest = write_archive(update_zip, tracked)
    print(f"完成更新檔：{update_zip}（{update_zip.stat().st_size / 1024**2:.1f} MB）")
    print(f"更新檔 SHA256：{update_digest}（另存 {update_zip.name}.sha256）")
    print("下一步：上傳 ZIP、ZIP.sha256、更新 ZIP 與 .sha256 到 GitHub Releases，再執行發佈前檢查。")


if __name__ == "__main__":
    main()
