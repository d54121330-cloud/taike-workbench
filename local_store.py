import base64
import binascii
import hashlib
import json
import re
import sqlite3
import tempfile
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path


MAX_ATTACHMENT = 1024 * 1024
MAX_AUDIO = 2 * 1024**3
MAX_SNAPSHOT = 64 * 1024 * 1024
ATTACHMENT_ID = re.compile(r"[a-f0-9]{64}")
MIME = re.compile(r"[a-zA-Z0-9!#$&^_.+-]+/[a-zA-Z0-9!#$&^_.+-]+")


class Conflict(Exception):
    pass


class LocalStore:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.attachments = self.directory / "attachments"
        self.attachments.mkdir(parents=True, exist_ok=True)
        with closing(self.connect()) as db, db:
            db.execute("""
                CREATE TABLE IF NOT EXISTS workbench (
                    id INTEGER PRIMARY KEY CHECK(id = 1),
                    revision INTEGER NOT NULL,
                    snapshot TEXT NOT NULL
                )
            """)
            # 每次儲存前把上一版快照留一份，方便日後回溯或救回誤改的資料；只保留最近 50 版。
            db.execute("""
                CREATE TABLE IF NOT EXISTS workbench_history (
                    revision INTEGER PRIMARY KEY,
                    snapshot TEXT NOT NULL,
                    saved_at TEXT NOT NULL
                )
            """)

    def connect(self):
        return sqlite3.connect(self.directory / "workbench.sqlite3", timeout=5)

    def history(self, limit=20):
        with closing(self.connect()) as db:
            rows = db.execute(
                "SELECT revision, saved_at FROM workbench_history ORDER BY revision DESC LIMIT ?", (limit,)
            ).fetchall()
        return [{"revision": revision, "savedAt": saved_at} for revision, saved_at in rows]

    def restore(self, revision):
        """把資料還原成歷史上的某個版本；還原前會先把目前版本也存進歷史。"""
        if type(revision) is not int or revision < 0:
            raise ValueError("版本編號無效。")
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            current = db.execute("SELECT revision, snapshot FROM workbench WHERE id = 1").fetchone()
            old = db.execute("SELECT snapshot FROM workbench_history WHERE revision = ?", (revision,)).fetchone()
            if current is None or old is None:
                raise ValueError("找不到這個歷史版本。")
            current_revision, current_snapshot = current
            saved_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
            db.execute("INSERT OR IGNORE INTO workbench_history (revision, snapshot, saved_at) VALUES (?, ?, ?)",
                       (current_revision, current_snapshot, saved_at))
            new_revision = current_revision + 1
            db.execute("UPDATE workbench SET revision = ?, snapshot = ? WHERE id = 1", (new_revision, old[0]))
            db.execute("DELETE FROM workbench_history WHERE revision <= ?", (new_revision - 50,))
        return new_revision

    @staticmethod
    def records(state):
        for group in ("meetings", "policies"):
            yield from state[group]

    def load(self):
        with closing(self.connect()) as db:
            row = db.execute("SELECT revision, snapshot FROM workbench WHERE id = 1").fetchone()
        if row is None:
            return {"revision": 0, "state": None}
        revision, snapshot = row
        state = json.loads(snapshot)
        encoded_files = {}
        for record in self.records(state):
            attachment = record.get("attachment")
            if attachment:
                if attachment.get("recording"):
                    continue
                digest = attachment.pop("digest")
                if not ATTACHMENT_ID.fullmatch(digest):
                    raise ValueError("Invalid attachment reference")
                if digest not in encoded_files:
                    data = (self.attachments / digest).read_bytes()
                    if hashlib.sha256(data).hexdigest() != digest:
                        raise OSError("Attachment checksum mismatch")
                    encoded_files[digest] = base64.b64encode(data).decode("ascii")
                attachment["dataUrl"] = f'data:{attachment["type"]};base64,{encoded_files[digest]}'
        return {"revision": revision, "state": state}

    def store_attachment(self, item):
        if item.get("recording"):
            digest = item["recording"]
            if not isinstance(digest,str) or not ATTACHMENT_ID.fullmatch(digest):
                raise ValueError("無效錄音")
            path = self.attachments / digest
            if not path.is_file() or path.stat().st_size != item.get("size"):
                raise ValueError("找不到錄音")
            return {"recording":digest,"name":str(item["name"])[:255],"size":item["size"]}
        name, data_url = item.get("name"), item.get("dataUrl")
        if not isinstance(name, str) or not name or not isinstance(data_url, str):
            raise ValueError("附件格式無法讀取。")
        header, delimiter, encoded = data_url.partition(",")
        mime = header.removeprefix("data:").removesuffix(";base64")
        if not delimiter or not header.startswith("data:") or not header.endswith(";base64") or not MIME.fullmatch(mime):
            raise ValueError("附件格式無法讀取。")
        try:
            data = base64.b64decode(encoded, validate=True)
        except binascii.Error as exc:
            raise ValueError("附件內容無法讀取。") from exc
        if len(data) > MAX_ATTACHMENT or item.get("size") != len(data):
            raise ValueError("附件大小不符，或超過 1 MB。")
        digest = hashlib.sha256(data).hexdigest()
        path = self.attachments / digest
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            with tempfile.NamedTemporaryFile(dir=self.attachments, delete=False) as temporary:
                temp_path = Path(temporary.name)
            try:
                temp_path.write_bytes(data)
                temp_path.replace(path)
            finally:
                temp_path.unlink(missing_ok=True)
        return {"name": name, "type": mime, "size": len(data), "digest": digest}

    def save(self, expected_revision, state):
        if type(expected_revision) is not int or expected_revision < 0:
            raise ValueError("儲存版號無效。")
        if (not isinstance(state, dict) or type(state.get("id")) is not int or
                any(not isinstance(state.get(key), list) or
                    any(not isinstance(item, dict) for item in state[key])
                    for key in ("meetings", "policies", "questions", "notices"))):
            raise ValueError("工作台資料格式無法讀取。")
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT revision, snapshot FROM workbench WHERE id = 1").fetchone()
            current_revision = row[0] if row else 0
            if current_revision != expected_revision:
                raise Conflict("另一個分頁已更新資料。請重新整理後再試。")
            for record in self.records(state):
                attachment = record.get("attachment")
                if attachment is not None:
                    if not isinstance(attachment, dict):
                        raise ValueError("附件格式無法讀取。")
                    record["attachment"] = self.store_attachment(attachment)
            if row is not None:
                saved_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
                db.execute("INSERT OR IGNORE INTO workbench_history (revision, snapshot, saved_at) VALUES (?, ?, ?)",
                           (current_revision, row[1], saved_at))
                db.execute("DELETE FROM workbench_history WHERE revision <= ?", (current_revision - 50,))
            revision = current_revision + 1
            db.execute("""
                INSERT INTO workbench (id, revision, snapshot) VALUES (1, ?, ?)
                ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, snapshot=excluded.snapshot
            """, (revision, json.dumps(state, ensure_ascii=False, separators=(",", ":"))))
        return revision
