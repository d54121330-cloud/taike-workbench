"""上傳 GitHub 前檢查：實際會上傳的檔案（git ls-files）、大小、金鑰與個資（含 PDF 文字）。

用法：
    python -B "專案文件\工具\發佈前檢查.py"      # 建議用這個（含版本與資產檢查）
    python -B "專案文件\工具\上傳前檢查.py"
"""
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKIP_TOP = {"ai", "python", "本機資料", "備份", "__pycache__", ".opencode", ".git", "交付", "node_modules", ".vscode", ".idea"}
SKIP_NAMES = {"剛剛做了什麼.html", ".env", "今日檢查結果.pdf", "馬邦德操作示範.mp4"}
SKIP_SUFFIX = (".pyc", ".log", ".lock", ".sqlite3", ".sqlite3-journal", ".sqlite3-wal", ".sqlite3-shm")
SECRET_PATTERNS = [
    re.compile(r"sk-or-[A-Za-z0-9]{16,}"),
    re.compile(r"ghp_[A-Za-z0-9]{20,}"),
    re.compile(r"github_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"(?i)(api[_-]?key|password|secret)\s*[:=]\s*['\"][^'\"]{8,}['\"]"),
]
PERSONAL_PATTERNS = [re.compile(r"允中"), re.compile(r"D54121330@", re.I), re.compile(r"ncku\.edu\.tw", re.I)]
LIMIT = 100 * 1024 * 1024
TEXT_EXT = {".py", ".js", ".json", ".md", ".txt", ".html", ".css", ".yml", ".yaml", ".ps1", ".cjs", ".mjs", ".cmd", ".gitignore"}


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
        return None
    files = []
    for rel in result.stdout.decode("utf-8", "replace").split("\0"):
        if not rel:
            continue
        path = ROOT / rel
        parts = Path(rel).parts
        if not path.is_file() or any(part in SKIP_TOP for part in parts):
            continue
        if path.name in SKIP_NAMES or path.name.endswith(SKIP_SUFFIX):
            continue
        files.append((path, Path(rel)))
    return files


def files_to_upload():
    files = tracked_files()
    if files is not None:
        return files
    files = []
    for path in ROOT.rglob("*"):
        if not path.is_file():
            continue
        rel = path.relative_to(ROOT)
        if any(part in SKIP_TOP for part in rel.parts):
            continue
        if path.name in SKIP_NAMES or path.name.endswith(SKIP_SUFFIX):
            continue
        files.append((path, rel))
    return files


def pdf_text(path):
    try:
        import pymupdf
        with pymupdf.open(path) as document:
            return "\n".join(page.get_text() for page in document)
    except Exception:
        return None


def main():
    files = files_to_upload()
    total = sum(path.stat().st_size for path, _ in files)
    print(f"會上傳：{len(files)} 個檔案，共 {total / 1024**2:.2f} MB")
    problems = 0
    for path, rel in sorted(files, key=lambda pair: pair[0].stat().st_size, reverse=True)[:8]:
        size = path.stat().st_size
        flag = "  <-- 超過 100 MB！" if size >= LIMIT else ""
        print(f"  {size / 1024**2:8.2f} MB  {rel}{flag}")
        if size >= LIMIT:
            problems += 1
    for path, rel in files:
        if path.name == "上傳前檢查.py" and path.parent.name == "工具":
            continue
        suffix = path.suffix.lower()
        if suffix == ".pdf":
            text = pdf_text(path)
            if text is None:
                print(f"  無法讀取 PDF 文字，請人工確認：{rel}")
                continue
        elif suffix in TEXT_EXT or path.name == ".gitignore":
            try:
                text = path.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue
        else:
            continue
        for pattern in SECRET_PATTERNS:
            if pattern.search(text):
                print(f"  疑似金鑰或密碼：{rel}")
                problems += 1
                break
        for pattern in PERSONAL_PATTERNS:
            match = pattern.search(text)
            if match:
                print(f"  疑似個人資料「{match.group(0)}」：{rel}")
                problems += 1
                break
    for blocked in ("ai", "本機資料", ".opencode"):
        if (ROOT / blocked).exists():
            print(f"確認排除：{blocked}\\")
    if problems:
        print(f"發現 {problems} 個問題，請先處理再上傳。")
        sys.exit(1)
    print("檢查通過，可以上傳（上傳前請確認模擬資料沒有真實個資）。")


if __name__ == "__main__":
    main()
