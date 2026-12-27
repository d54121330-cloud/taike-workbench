"""桌面捷徑入口：確認本機工作台就緒後才開啟瀏覽器。"""
import ctypes
import json
import msvcrt
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from taike_config import PORT  # noqa: E402

URL = f"http://127.0.0.1:{PORT}/"
DATA = ROOT / "本機資料"
LOG = DATA / "啟動紀錄.log"
LOG_MAX_BYTES = 2 * 1024 * 1024
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def rotate_log(path, limit=LOG_MAX_BYTES):
    """超過上限就保留一份舊檔（.log.1），再開新的，避免越寫越大。"""
    try:
        if path.is_file() and path.stat().st_size > limit:
            backup = path.with_name(path.name + ".1")
            backup.unlink(missing_ok=True)
            path.replace(backup)
    except OSError:
        pass


def ready():
    try:
        with HTTP.open(URL + "api/status", timeout=2) as response:
            status = json.load(response)
        with HTTP.open(URL + "api/workbench", timeout=2) as response:
            workbench = json.load(response)
        return "ocr" in status and "ai" in status and "revision" in workbench
    except (OSError, ValueError):
        return False


def main():
    DATA.mkdir(exist_ok=True)
    # 序列化重複雙擊，避免同時開出兩個伺服器。
    with (DATA / "啟動鎖.lock").open("a+b") as lock:
        lock.seek(0, 2)
        if lock.tell() == 0:
            lock.write(b"0")
            lock.flush()
        lock.seek(0)
        deadline = time.monotonic() + 30
        while True:
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
                break
            except OSError:
                if time.monotonic() >= deadline:
                    raise RuntimeError("另一個啟動程序尚未完成，請稍後再試。")
                time.sleep(0.3)
        try:
            if not ready():
                with socket.socket() as probe:
                    probe.settimeout(1)
                    if probe.connect_ex(("127.0.0.1", PORT)) == 0:
                        raise RuntimeError("工作台連接埠已被占用，或資料無法讀取。請查看本機資料內的啟動紀錄。")
                python = Path(sys.executable).with_name("python.exe")
                if not python.is_file():
                    python = Path(sys.executable)
                env = dict(os.environ, PYTHONIOENCODING="utf-8")
                rotate_log(LOG)
                with LOG.open("ab") as log:
                    process = subprocess.Popen(
                        [str(python), "-B", str(ROOT / "local_server.py"), "--data-dir", str(DATA)],
                        cwd=str(ROOT), stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                        env=env, creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP,
                        close_fds=True,
                    )
                deadline = time.monotonic() + 20
                while not ready():
                    if process.poll() is not None:
                        raise RuntimeError("工作台啟動失敗，請查看本機資料內的啟動紀錄。")
                    if time.monotonic() >= deadline:
                        raise RuntimeError("啟動逾時。請查看本機資料內的啟動紀錄，不要連續重複開啟。")
                    time.sleep(0.3)
            webbrowser.open(URL)
        finally:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        ctypes.windll.user32.MessageBoxW(None, str(error), "臺科電工作台無法啟動", 0x10)
        sys.exit(1)
