"""上傳 GitHub 前檢查：哪些檔案會上傳、有沒有太大或像金鑰的內容。

用法：
    python -B "專案文件\工具\上傳前檢查.py"

規則依 .gitignore 的主要排除項目模擬；有錯（單檔 >= 100 MB 或疑似金鑰）時結束碼為 1。
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKIP_DIRS = {"ai", "python", "本機資料", "備份", "__pycache__", ".opencode", ".git", "交付", "node_modules", ".vscode", ".idea"}
SKIP_FILES = {"剛剛做了什麼.html", ".env", "今日檢查結果.pdf", "馬邦德操作示範.mp4"}
SKIP_SUFFIX = (".pyc", ".log", ".lock", ".sqlite3", ".sqlite3-journal", ".sqlite3-wal", ".sqlite3-shm")
SECRET_PATTERNS = [
    re.compile(r"sk-or-[A-Za-z0-9]{16,}"),
    re.compile(r"ghp_[A-Za-z0-9]{20,}"),
    re.compile(r"github_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"(?i)(api[_-]?key|password|secret)\s*[:=]\s*['\"][^'\"]{8,}['\"]"),
]
LIMIT = 100 * 1024 * 1024


def main():
    files = []
    for path in ROOT.rglob("*"):
        if not path.is_file():
            continue
        rel = path.relative_to(ROOT)
        if any(part in SKIP_DIRS for part in rel.parts):
            continue
        if path.name in SKIP_FILES or path.name.endswith(SKIP_SUFFIX):
            continue
        files.append((path, rel))
    total = sum(path.stat().st_size for path, _ in files)
    print(f"會上傳：{len(files)} 個檔案，共 {total / 1024**2:.2f} MB")
    problems = 0
    for path, rel in sorted(files, key=lambda pair: pair[0].stat().st_size, reverse=True)[:8]:
        size = path.stat().st_size
        flag = "  <-- 超過 100 MB！" if size >= LIMIT else ""
        print(f"  {size / 1024**2:8.2f} MB  {rel}{flag}")
        if size >= LIMIT:
            problems += 1
    text_ext = {".py", ".js", ".json", ".md", ".txt", ".html", ".css", ".yml", ".yaml", ".ps1", ".cjs", ".mjs", ".cmd", ".gitignore"}
    for path, rel in files:
        if path.suffix.lower() not in text_ext and path.name != ".gitignore":
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        for pattern in SECRET_PATTERNS:
            found = pattern.search(text)
            if found:
                sample = found.group(0).lower()
                if any(word in sample for word in ("simulation", "test", "example", "dummy", "your_")):
                    continue
                print(f"  疑似金鑰或密碼：{rel}")
                problems += 1
                break
    for blocked in ("ai", "本機資料", ".opencode"):
        if (ROOT / blocked).exists():
            print(f"確認排除：{blocked}\\")
    if problems:
        print(f"發現 {problems} 個問題，請先處理再上傳。")
        sys.exit(1)
    print("檢查通過，可以上傳（請仍確認 GitHub 儲存庫設為 Private）。")


if __name__ == "__main__":
    main()
