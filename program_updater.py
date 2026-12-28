"""更新程式：只從 GitHub 下載最新的程式與文件（約 14 MB），不會動到本機資料、AI 元件與可攜版 Python。

用法：
    python -B -c "import program_updater; print(program_updater.update_program())"
或在程式庫按「檢查並更新程式」按鈕（更新完會自動重新啟動工作台）。
"""
import io
import re
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
URL = "https://github.com/d54121330-cloud/taike-workbench/archive/refs/heads/main.zip"
SKIP_TOP = {"本機資料", "ai", "python", ".git", ".opencode", "交付", "備份", "__pycache__",
            "node_modules", ".vscode", ".idea"}
SKIP_NAMES = {"剛剛做了什麼.html", "今日檢查結果.pdf", "馬邦德操作示範.mp4", ".env"}
SKIP_SUFFIX = (".sqlite3", ".sqlite3-journal", ".sqlite3-wal", ".sqlite3-shm", ".pyc", ".log", ".lock")
TEXT_SUFFIX = (".py", ".js", ".css", ".html", ".md", ".txt", ".json", ".cmd", ".ps1", ".csv", ".yml", ".yaml")


def _same_file(target, content):
    """同一份檔案就略過；文字檔忽略 Windows／Unix 換行差異，避免每次更新都重寫。"""
    if not target.is_file():
        return False
    current = target.read_bytes()
    if current == content:
        return True
    if target.suffix.lower() in TEXT_SUFFIX or target.name in (".gitignore", "LICENSE"):
        return current.replace(b"\r\n", b"\n") == content.replace(b"\r\n", b"\n")
    return False


def _read_version(root):
    """讀更新後 taike_config.py 的 VERSION，讓畫面知道重新啟動後會變成哪一版。"""
    try:
        text = (Path(root) / "taike_config.py").read_text(encoding="utf-8")
        match = re.search(r'VERSION\s*=\s*"([^"]+)"', text)
        return match.group(1) if match else ""
    except OSError:
        return ""


def update_program(root=ROOT, url=URL, timeout=90):
    """下載 main 分支的程式壓縮檔，只覆蓋有變動的程式／文件；回傳更新清單與新版本。"""
    root = Path(root).resolve()
    request = urllib.request.Request(url, headers={"User-Agent": "taike-updater"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        data = response.read(64 * 1024 * 1024)
    changed = []
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for item in archive.infolist():
            if item.is_dir():
                continue
            parts = Path(item.filename).parts
            if len(parts) < 2:
                continue
            rel = Path(*parts[1:])
            if any(part in SKIP_TOP for part in rel.parts):
                continue
            if rel.name in SKIP_NAMES or rel.name.startswith(".env") or rel.name.endswith(SKIP_SUFFIX):
                continue
            target = (root / rel).resolve()
            if root not in target.parents:
                continue
            content = archive.read(item)
            if _same_file(target, content):
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)
            changed.append(rel.as_posix())
    return {"changed": changed, "count": len(changed), "version": _read_version(root), "url": url}
