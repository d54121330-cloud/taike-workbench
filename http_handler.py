"""本機工作台 HTTP 路由：靜態檔、資料存取、AI 與 OCR 端點。"""
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request
import uuid
import zipfile
from datetime import datetime
from contextlib import closing
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import quote

from local_store import MAX_AUDIO, ATTACHMENT_ID, Conflict, LocalStore, MAX_SNAPSHOT
from ai_service import generate_reply, meeting_draft, progress, recognize, recording_draft, translate_note
from taike_config import REPO, VERSION
import report_pdf

ROOT = Path(__file__).resolve().parent
MAX_IMAGE = 10 * 1024 * 1024
STATIC = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/model_seed.js": ("model_seed.js", "text/javascript; charset=utf-8"),
    "/model.js": ("model.js", "text/javascript; charset=utf-8"),
    "/view_kit.js": ("view_kit.js", "text/javascript; charset=utf-8"),
    "/view.js": ("view.js", "text/javascript; charset=utf-8"),
    "/controller.js": ("controller.js", "text/javascript; charset=utf-8"),
    "/guard.js": ("guard.js", "text/javascript; charset=utf-8"),
}
ocr_slot = threading.BoundedSemaphore(1)
ai_slot = threading.BoundedSemaphore(1)
_release_cache = {"at": 0.0, "data": None}
_release_lock = threading.Lock()


def ai_components():
    """文字模型（摘要、翻譯、起草）與語音（錄音轉文字）是否各自備妥。"""
    ai = ROOT / "ai"
    text_ready = (ai / "model.gguf").is_file() and (
        (ai / "llama-server.exe").is_file() or (ai / "llama-completion.exe").is_file())
    speech_ready = any((ai / name / "model.bin").is_file() for name in ("whisper-small", "whisper"))
    return text_ready, speech_ready


def _version_tuple(value):
    parts = str(value or "").strip().lstrip("vV").split(".")
    return tuple(int(part) if part.isdigit() else 0 for part in parts)


def latest_release(max_age=600):
    """查 GitHub Releases（忽略 ai-v* 元件包），挑版本號最大的 vX.Y；有快取。"""
    now = time.time()
    with _release_lock:
        cached = _release_cache["data"]
        if cached is not None and now - _release_cache["at"] < max_age:
            return cached
    request = urllib.request.Request(
        f"https://api.github.com/repos/{REPO}/releases?per_page=30",
        headers={"User-Agent": "taike-workbench", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(request, timeout=6) as response:
        items = json.load(response)
    tags = [item.get("tag_name", "") for item in items
            if isinstance(item, dict) and re.fullmatch(r"v\d+(?:\.\d+)*", item.get("tag_name", ""))]
    tag = max(tags, key=_version_tuple) if tags else ""
    data = {
        "current": VERSION,
        "latest": tag.lstrip("v") if tag else "",
        "tag": tag,
        "release_url": f"https://github.com/{REPO}/releases/tag/{tag}" if tag else "",
        "newer": bool(tag) and _version_tuple(tag) > _version_tuple(VERSION),
    }
    with _release_lock:
        _release_cache["at"] = now
        _release_cache["data"] = data
    return data


class Handler(BaseHTTPRequestHandler):
    timeout = 30

    def storage_folders(self):
        store = self.server.workbench
        return {"database": store.directory, "attachments": store.attachments, "samples":ROOT / "模擬資料",
                "backups": store.directory / "備份", "notices": store.directory / "通知PDF"}

    def send(self,status,mime,body,headers=None):
        self.send_response(status)
        self.send_header("Content-Type",mime)
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("X-Frame-Options","DENY")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("Content-Security-Policy","default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; connect-src 'self'")
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def send_json(self,status,body):
        self.send(status,"application/json; charset=utf-8",json.dumps(body,ensure_ascii=False).encode())

    def valid_origin(self):
        port = self.server.server_port
        host = self.headers.get("Host")
        if host not in (f"127.0.0.1:{port}", f"localhost:{port}", f"[::1]:{port}"):
            return False
        origin = self.headers.get("Origin")
        return origin in (None, f"http://{host}")

    def do_GET(self):
        if not self.valid_origin():
            return self.send_json(403,{"error":"請從本機工作台開啟。"})
        if self.path.startswith("/api/progress/"):
            return self.send_json(200,progress.get(self.path.split("/")[-1],{}))
        if self.path.startswith("/api/audio/"):
            digest = self.path.removeprefix("/api/audio/")
            if not ATTACHMENT_ID.fullmatch(digest):
                return self.send_error(404)
            path = self.server.workbench.attachments / digest
            if not path.is_file():
                return self.send_error(404)
            with path.open("rb") as handle:
                self.send_response(200)
                self.send_header("Content-Type","application/octet-stream")
                self.send_header("Content-Disposition","attachment")
                self.send_header("Content-Length",str(path.stat().st_size))
                self.send_header("Cache-Control","no-store")
                self.send_header("X-Content-Type-Options","nosniff")
                self.end_headers()
                shutil.copyfileobj(handle,self.wfile)
            return
        if self.path == "/api/status":
            text_ready, speech_ready = ai_components()
            idle = ai_slot.acquire(blocking=False)
            if idle:
                ai_slot.release()
            return self.send_json(200, {
                "ocr": os.name == "nt",
                "ai": "ready" if idle and text_ready else "busy" if not idle else "missing",
                "speech": "ready" if speech_ready else "missing",
                "version": VERSION,
                "started": getattr(self.server, "started_at", 0),
            })
        if self.path == "/api/program/check":
            try:
                info = latest_release()
            except Exception:
                info = {"current": VERSION, "latest": "", "tag": "", "release_url": "", "newer": False, "offline": True}
            return self.send_json(200, info)
        if self.path == "/api/storage/export":
            try:
                return self.storage_export()
            except (OSError, sqlite3.Error, zipfile.BadZipFile):
                return self.send_json(503, {"error":"無法建立完整備份 ZIP，請檢查磁碟空間。"})
        if self.path == "/api/storage":
            store = self.server.workbench
            database = store.directory / "workbench.sqlite3"
            text_ready, speech_ready = ai_components()
            with _release_lock:
                cached = _release_cache["data"] or {}
            def display_path(path):
                try:
                    return str(Path(path).resolve().relative_to(ROOT))
                except ValueError:
                    return str(Path(path).resolve().name)
            return self.send_json(200, {
                "root":"本機資料" if store.directory.name == "本機資料" else display_path(store.directory),
                "database":f"本機資料\\{database.name}" if store.directory.name == "本機資料" else display_path(database),
                "attachments":display_path(store.attachments),
                "samples":display_path(self.storage_folders()["samples"]),
                "backups":display_path(self.storage_folders()["backups"]),
                "history":store.history(10),
                "version": VERSION,
                "latest": cached.get("latest", ""),
                "newer": bool(cached.get("newer")),
                "ai_text": text_ready,
                "ai_speech": speech_ready,
            })
        if self.path == "/api/workbench":
            try:
                return self.send_json(200, self.server.workbench.load())
            except (OSError, sqlite3.Error, ValueError):
                return self.send_json(503, {"error":"無法讀取本機資料庫或附件。請檢查資料目錄。"})
        asset = STATIC.get(self.path)
        if not asset:
            return self.send_json(404,{"error":"找不到資料。"})
        name,mime = asset
        self.send(200,mime,(ROOT / name).read_bytes())

    def do_POST(self):
        if self.path == "/api/meeting":
            if not self.valid_origin() or self.headers.get("X-Taike-Local") != "meeting":
                return self.send_json(403,{"error":"請從工作台匯入。"})
            if not ai_slot.acquire(blocking=False):
                return self.send_json(429,{"error":"模型正在處理其他資料，請稍後重新選檔。"})
            job = self.headers.get("X-Job","")
            streaming = False
            done = threading.Event()
            def heartbeat():
                while not done.wait(20):
                    try:
                        self.wfile.write(b"\n")
                    except OSError:
                        return
            def report(value,label):
                progress[job] = {"value":value,"label":label}
            temp = None
            try:
                self.connection.settimeout(60)
                length = int(self.headers.get("Content-Length","0"))
                kind = self.headers.get("X-Source")
                audio = {"wav":"wav","mp3":"mp3","m4a":"mov"}.get(kind)
                if not 0 < length <= (MAX_AUDIO if audio else MAX_IMAGE) or not (audio or kind in ("txt","md")):
                    raise ValueError
                if audio:
                    folder = self.server.workbench.attachments
                    digest = hashlib.sha256()
                    remaining = length
                    with tempfile.NamedTemporaryFile(dir=folder,delete=False) as output:
                        temp = Path(output.name)
                        while remaining:
                            block = self.rfile.read(min(1048576,remaining))
                            if not block:
                                raise ValueError
                            output.write(block)
                            digest.update(block)
                            remaining -= len(block)
                            report(int(5*(length-remaining)/length),"正在存入本機錄音")
                    self.send_response(200)
                    self.send_header("Content-Type","application/json; charset=utf-8")
                    self.send_header("Cache-Control","no-store")
                    self.send_header("Connection","close")
                    self.end_headers()
                    streaming = True
                    threading.Thread(target=heartbeat,daemon=True).start()
                    result = recording_draft(temp,audio,report)
                    temp.replace(folder/digest.hexdigest())
                    result["recording"] = digest.hexdigest()
                else:
                    result = meeting_draft(self.rfile.read(length).decode("utf-8-sig").strip(),
                        lambda step,label:report(5+step*23,label))
                if streaming:
                    done.set()
                    return self.wfile.write(json.dumps(result,ensure_ascii=False).encode())
                return self.send_json(200,result)
            except (ImportError,RuntimeError,ValueError,OSError,subprocess.SubprocessError):
                if streaming:
                    done.set()
                    return self.wfile.write(json.dumps({"error":"錄音辨識未完成，請檢查音訊格式、語音或磁碟空間。"}).encode())
                return self.send_json(422,{"error":"無法完成辨識或翻譯。請確認錄音有清晰語音、磁碟空間充足，或重新選檔。"})
            finally:
                done.set()
                progress.pop(job,None)
                if temp:
                    temp.unlink(missing_ok=True)
                ai_slot.release()
        if self.path == "/api/draft":
            if not self.valid_origin() or self.headers.get("X-Taike-Local") != "draft":
                return self.send_json(403,{"error":"請使用本機工作台。"})
            if not ai_slot.acquire(blocking=False):
                return self.send_json(429,{"error":"本機模型忙碌中，請稍後再試。"})
            try:
                self.connection.settimeout(10)
                length = int(self.headers.get("Content-Length","0"))
                if not 0 < length <= 65536:
                    raise ValueError
                data = json.loads(self.rfile.read(length))
                return self.send_json(200,generate_reply(self.server.workbench.load(),data))
            except (ValueError,KeyError,TypeError,StopIteration,OSError,sqlite3.Error,subprocess.SubprocessError):
                return self.send_json(422,{"error":"本機 AI 無法產生草稿，請重新整理或檢查模型檔。"})
            finally:
                ai_slot.release()
        if self.path == "/api/translate":
            if not self.valid_origin() or self.headers.get("X-Taike-Local") != "translate":
                return self.send_json(403,{"error":"請使用本機工作台。"})
            if not ai_slot.acquire(blocking=False):
                return self.send_json(429,{"error":"本機模型忙碌中，請稍後再試。"})
            try:
                length = int(self.headers.get("Content-Length","0"))
                if not 0 < length <= 65536:
                    raise ValueError
                data = json.loads(self.rfile.read(length))
                text = data.get("text") if isinstance(data, dict) else None
                return self.send_json(200,translate_note(text))
            except (ValueError,KeyError,TypeError,OSError,subprocess.SubprocessError):
                return self.send_json(422,{"error":"本機 AI 無法翻譯，請確認內容不超過 3,500 字或稍後再試。"})
            finally:
                ai_slot.release()
        if self.path == "/api/meeting/pdf":
            return self.meeting_pdf()
        if self.path == "/api/meeting/minutes":
            return self.meeting_minutes()
        if self.path == "/api/program/update":
            if not self.valid_origin() or self.headers.get("X-Taike-Local") != "update":
                return self.send_json(403, {"error": "請從本機工作台執行更新。"})
            try:
                import program_updater
                result = program_updater.update_program()
            except RuntimeError as error:
                return self.send_json(503, {"error": str(error)})
            except Exception:
                return self.send_json(503, {"error": "無法連線到 GitHub 更新程式；目前版本未變更，請稍後再試。"})
            self.send_json(200, result)
            if result.get("count"):
                with _release_lock:
                    _release_cache["at"] = 0.0
                    _release_cache["data"] = None
                restart = getattr(self.server, "request_restart", None)
                if restart:
                    threading.Thread(target=restart, daemon=True).start()
            return
        if self.path in ("/api/storage/backup", "/api/storage/history/restore") or self.path.startswith("/api/storage/open/"):
            return self.storage_action()
        if self.path == "/api/workbench":
            return self.save_workbench()
        if self.path != "/api/ocr":
            return self.send_json(404,{"error":"找不到操作。"})
        if not self.valid_origin() or self.headers.get("X-Taike-Local") != "scan":
            return self.send_json(403,{"error":"請從本機工作台執行辨識。"})
        if self.headers.get("Content-Type") != "application/octet-stream":
            return self.send_json(415,{"error":"來源需要是圖片檔。"})
        try:
            length = int(self.headers.get("Content-Length","0"))
        except ValueError:
            length = 0
        if not 0 < length <= MAX_IMAGE:
            return self.send_json(413,{"error":"掃描檔大小必須在 10 MB 內。"})
        if not ocr_slot.acquire(blocking=False):
            return self.send_json(429,{"error":"另一筆辨識正在處理。"})
        try:
            self.connection.settimeout(5)
            contents = self.rfile.read(length)
            if len(contents) != length:
                raise ValueError("沒有讀到完整的本機圖片。")
            self.send_json(200,{"text":recognize(contents)})
        except (ValueError,RuntimeError) as exc:
            self.send_json(422,{"error":str(exc)})
        except (OSError,subprocess.TimeoutExpired):
            self.send_json(503,{"error":"本機 OCR 暫時無法完成。"})
        finally:
            ocr_slot.release()

    def meeting_pdf(self):
        if not self.valid_origin() or self.headers.get("X-Taike-Local") != "pdf":
            return self.send_json(403, {"error": "請從本機工作台產生通知 PDF。"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if not 0 < length <= 4096:
            return self.send_json(422, {"error": "無法讀取會議編號。"})
        try:
            payload = json.loads(self.rfile.read(length))
            meeting_id = str(payload.get("id") or "")
            snapshot = self.server.workbench.load()
            state = snapshot.get("state") or {}
            meeting = next((m for m in state.get("meetings", []) if m.get("id") == meeting_id), None)
            if not meeting:
                return self.send_json(404, {"error": "找不到這筆會議。"})
            if meeting.get("status") not in ("active", "closed"):
                return self.send_json(409, {"error": "只有已核准（執行中或已歸檔）的會議可以產生通知 PDF。"})
            result = report_pdf.generate_meeting_pdfs(state, meeting, self.server.workbench.directory / "通知PDF")
            return self.send_json(200, result)
        except (ValueError, KeyError, TypeError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
            return self.send_json(503, {"error": str(exc) if isinstance(exc, RuntimeError) else "無法產生通知 PDF，請檢查資料夾權限與 Edge。"})

    def meeting_minutes(self):
        if not self.valid_origin() or self.headers.get("X-Taike-Local") != "minutes":
            return self.send_json(403, {"error": "請從本機工作台下載會議紀錄 PDF。"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if not 0 < length <= 4096:
            return self.send_json(422, {"error": "無法讀取會議編號。"})
        try:
            payload = json.loads(self.rfile.read(length))
            meeting_id = str(payload.get("id") or "")
            lang = payload.get("lang") if payload.get("lang") in ("zh", "en", "ja") else "zh"
            snapshot = self.server.workbench.load()
            state = snapshot.get("state") or {}
            meeting = next((m for m in state.get("meetings", []) if m.get("id") == meeting_id), None)
            if not meeting:
                return self.send_json(404, {"error": "找不到這筆會議。"})
            if not str(meeting.get("note") or "").strip():
                return self.send_json(409, {"error": "這場會議還沒有會議紀要，無法產生會議紀錄 PDF。"})
            if lang in ("en", "ja") and not all((meeting.get("translations") or {}).get(key) for key in ("zh", "en", "ja")):
                return self.send_json(409, {"error": "請先完成三語版本，再下載英文或日文版 PDF。"})
            cache_dir = self.server.workbench.directory / "翻譯快取"
            result = report_pdf.minutes_pdf(meeting, lang, cache_dir)
            from urllib.parse import quote
            disposition = "attachment; filename=\"minutes.pdf\"; filename*=UTF-8''" + quote(result["name"])
            return self.send(200, "application/pdf", result["data"], {"Content-Disposition": disposition})
        except (ValueError, KeyError, TypeError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
            return self.send_json(503, {"error": str(exc) if isinstance(exc, RuntimeError) else "無法產生會議紀錄 PDF，請稍後再試或檢查網路與 Edge。"})

    def storage_export(self):
        if not self.valid_origin():
            return self.send_json(403, {"error":"請從本機工作台下載備份。"})
        store = self.server.workbench
        database = store.directory / "workbench.sqlite3"
        if not database.is_file():
            return self.send_json(409, {"error":"目前沒有可備份的資料庫。"})
        name = f"台科電工作台-完整備份-{datetime.now():%Y%m%d-%H%M%S}.zip"
        with tempfile.TemporaryDirectory() as folder:
            temp = Path(folder)
            copy = temp / "workbench.sqlite3"
            with closing(sqlite3.connect(database)) as source, closing(sqlite3.connect(copy)) as target:
                source.backup(target)
            output = temp / "backup.zip"
            with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
                archive.write(copy, "workbench.sqlite3")
                if store.attachments.is_dir():
                    for item in sorted(store.attachments.iterdir()):
                        if item.is_file() and ATTACHMENT_ID.fullmatch(item.name):
                            archive.write(item, f"attachments/{item.name}")
                archive.writestr("還原說明.txt", "解壓後把 workbench.sqlite3 與 attachments 資料夾放回「本機資料」資料夾，再重新啟動工作台。\n")
            data = output.read_bytes()
        disposition = 'attachment; filename="taike-backup.zip"; filename*=UTF-8\'\'' + quote(name)
        self.send(200, "application/zip", data, {"Content-Disposition": disposition})

    def storage_action(self):
        if not self.valid_origin() or self.headers.get("X-Taike-Local") != "storage":
            return self.send_json(403, {"error":"請從本機工作台執行操作。"})
        folders = self.storage_folders()
        try:
            if self.path == "/api/storage/backup":
                snapshot = self.server.workbench.load()
                if snapshot["state"] is None:
                    return self.send_json(409, {"error":"目前沒有已儲存的工作台資料。"})
                folder = folders["backups"]
                folder.mkdir(exist_ok=True)
                from datetime import datetime
                name = f"台科電工作台-完整備份-{datetime.now():%Y%m%d-%H%M%S}-{uuid.uuid4().hex[:8]}.json"
                with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=folder, delete=False) as output:
                    temporary = Path(output.name)
                    try:
                        json.dump({"format":"taike-workbench","version":1,"state":snapshot["state"]}, output, ensure_ascii=False)
                        output.close()
                        temporary.replace(folder / name)
                    finally:
                        output.close()
                        temporary.unlink(missing_ok=True)
                return self.send_json(200, {"name":name})
            if self.path == "/api/storage/history/restore":
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                except ValueError:
                    length = 0
                if not 0 < length <= 65536:
                    return self.send_json(422, {"error":"還原資料格式不正確。"})
                payload = json.loads(self.rfile.read(length))
                try:
                    new_revision = self.server.workbench.restore(payload.get("revision"))
                except ValueError as error:
                    return self.send_json(422, {"error":str(error)})
                return self.send_json(200, {"revision":new_revision})
            folder = folders.get(self.path.removeprefix("/api/storage/open/"))
            if folder is None:
                return self.send_json(404, {"error":"找不到指定的資料夾。"})
            folder.mkdir(exist_ok=True)
            os.startfile(str(folder.resolve()))
            return self.send_json(200, {"opened":True})
        except (OSError, sqlite3.Error, ValueError, AttributeError):
            return self.send_json(503, {"error":"無法完成本機檔案操作，請檢查資料夾權限。"})

    def save_workbench(self):
        if not self.valid_origin() or self.headers.get("X-Taike-Local") != "save":
            return self.send_json(403, {"error":"請從本機工作台儲存。"})
        if self.headers.get("Content-Type") != "application/json":
            return self.send_json(415, {"error":"儲存資料需要 JSON 格式。"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if not 0 < length <= MAX_SNAPSHOT:
            return self.send_json(413, {"error":"工作台資料超過 64 MB 的儲存上限。"})
        try:
            self.connection.settimeout(10)
            body = self.rfile.read(length)
            if len(body) != length:
                raise ValueError("未收到完整的儲存資料。")
            payload = json.loads(body)
            if not isinstance(payload, dict):
                raise ValueError("無法讀取儲存資料。")
            revision = self.server.workbench.save(payload.get("revision"), payload.get("state"))
        except Conflict as error:
            return self.send_json(409, {"error":str(error)})
        except ValueError as error:
            return self.send_json(422, {"error":str(error) if str(error) else "工作台資料或附件格式不正確。"})
        except RecursionError:
            return self.send_json(422, {"error":"工作台資料或附件格式不正確。"})
        except (OSError, sqlite3.Error):
            return self.send_json(503, {"error":"無法寫入本機資料，請檢查資料目錄後再試。"})
        self.send_json(200, {"revision":revision})


def is_workbench_alive(port):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/status", timeout=2) as response:
            data = json.load(response)
        return response.status == 200 and isinstance(data, dict) and "ocr" in data and "started" in data and "version" in data
    except (OSError, ValueError, urllib.error.URLError):
        return False

