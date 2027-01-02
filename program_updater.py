"""更新程式：只從 GitHub Releases 下載「已發佈版本」的程式更新檔，驗 SHA256 後才覆蓋。

更新檔命名：taike-update-v<版本>.zip 與 taike-update-v<版本>.zip.sha256（附在 Release 上）。
只會換程式與文件，不動 本機資料、ai、python。更新前會備份舊程式與資料庫，失敗自動還原。
"""
import hashlib
import io
import json
import re
import shutil
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

from taike_config import REPO

ROOT = Path(__file__).resolve().parent
API_URL = f"https://api.github.com/repos/{REPO}/releases?per_page=30"
SKIP_TOP = {"本機資料", "ai", "python", ".git", ".opencode", "交付", "備份", "__pycache__",
            "node_modules", ".vscode", ".idea"}
SKIP_NAMES = {"剛剛做了什麼.html", "今日檢查結果.pdf", "馬邦德操作示範.mp4", ".env"}
SKIP_SUFFIX = (".sqlite3", ".sqlite3-journal", ".sqlite3-wal", ".sqlite3-shm", ".pyc", ".log", ".lock")
TEXT_SUFFIX = (".py", ".js", ".css", ".html", ".md", ".txt", ".json", ".cmd", ".ps1", ".csv", ".yml", ".yaml")
REQUIRED = ("taike_config.py", "local_server.py", "http_handler.py", "index.html", "model.js", "view.js", "controller.js")
MAX_UPDATE_BYTES = 64 * 1024 * 1024


def _version_tuple(value):
    parts = str(value or "").strip().lstrip("vV").split(".")
    return tuple(int(part) if part.isdigit() else 0 for part in parts)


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


def _fetch(url, limit, timeout=90):
    request = urllib.request.Request(url, headers={"User-Agent": "taike-updater"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read(limit + 1)[:limit + 1]


def latest_release(api_url=API_URL, timeout=15):
    """從 GitHub Releases 找版本號最大的 vX.Y（忽略 ai-v* 元件包）。"""
    data = json.loads(_fetch(api_url, 2 * 1024 * 1024, timeout=timeout).decode("utf-8"))
    tags = [item.get("tag_name", "") for item in data
            if isinstance(item, dict) and re.fullmatch(r"v\d+(?:\.\d+)*", item.get("tag_name", ""))]
    return max(tags, key=_version_tuple) if tags else ""


def _download_asset(release, name, timeout):
    for asset in release.get("assets") or []:
        if asset.get("name") == name:
            return _fetch(asset.get("browser_download_url", ""), MAX_UPDATE_BYTES, timeout=timeout)
    raise RuntimeError(f"找不到更新檔 {name}，請確認 Release 已上傳完整。")


def update_program(root=ROOT, api_url=API_URL, timeout=90):
    """下載最新 Release 的程式更新檔，驗 SHA256、備份、套用；任何錯誤自動還原。"""
    root = Path(root).resolve()
    current = _read_version(root)
    releases = json.loads(_fetch(api_url, 2 * 1024 * 1024, timeout=timeout).decode("utf-8"))
    releases = [item for item in releases if isinstance(item, dict)
                and re.fullmatch(r"v\d+(?:\.\d+)*", item.get("tag_name", ""))
                and _version_tuple(item["tag_name"]) > _version_tuple(current)]
    if not releases:
        return {"changed": [], "count": 0, "version": current, "url": ""}
    release = max(releases, key=lambda item: _version_tuple(item["tag_name"]))
    version = release["tag_name"].lstrip("v")
    zip_name = f"taike-update-v{version}.zip"
    data = _download_asset(release, zip_name, timeout)
    sha_text = _download_asset(release, zip_name + ".sha256", timeout).decode("utf-8", "replace")
    expected = (sha_text.strip().split() or [""])[0].lower()
    actual = hashlib.sha256(data).hexdigest()
    if not expected or actual != expected:
        raise RuntimeError("更新檔檢查碼不符，已取消更新（程式未變更）。")

    backup_folder = root / "本機資料" / "程式備份" / f"更新前-v{current}-{time.strftime('%Y%m%d-%H%M%S')}"
    database = root / "本機資料" / "workbench.sqlite3"
    if database.is_file():
        try:
            backups = root / "本機資料" / "備份"
            backups.mkdir(parents=True, exist_ok=True)
            shutil.copy2(database, backups / f"更新前-{time.strftime('%Y%m%d-%H%M%S')}.sqlite3")
        except OSError:
            pass

    changed, backups = [], []
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            members = []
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
                if rel.suffix.lower() == ".py":
                    compile(content.decode("utf-8-sig"), str(rel), "exec", dont_inherit=True)
                members.append((rel, target, content))
        for required in REQUIRED:
            if not any(rel.as_posix() == required for rel, _, _ in members):
                raise RuntimeError(f"更新檔缺少 {required}，已取消更新。")
        for rel, target, content in members:
            if _same_file(target, content):
                continue
            if target.is_file():
                saved = backup_folder / rel
                saved.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(target, saved)
                backups.append((target, saved))
            else:
                backups.append((target, None))
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)
            changed.append(rel.as_posix())
    except Exception as exc:
        for target, saved in reversed(backups):
            try:
                if saved is None:
                    target.unlink(missing_ok=True)
                else:
                    shutil.copy2(saved, target)
            except OSError:
                pass
        message = str(exc) if isinstance(exc, RuntimeError) else "更新檔無法套用"
        raise RuntimeError(message + "，已還原舊程式。") from exc
    return {"changed": changed, "count": len(changed), "version": _read_version(root), "url": release.get("html_url", "")}
