"""桌面捷徑入口：確認本機工作台就緒後才開啟瀏覽器；預設埠被占用時自動改用下一個。"""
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
from taike_config import PORT, VERSION  # noqa: E402

DATA = ROOT / "本機資料"
LOG = DATA / "啟動紀錄.log"
LOG_MAX_BYTES = 2 * 1024 * 1024
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}))
PORT_TRIES = 10  # 8768 被占用時依序試 8769～8777


def rotate_log(path, limit=LOG_MAX_BYTES):
    """超過上限就保留一份舊檔（.log.1），再開新的，避免越寫越大。"""
    try:
        if path.is_file() and path.stat().st_size > limit:
            backup = path.with_name(path.name + ".1")
            backup.unlink(missing_ok=True)
            path.replace(backup)
    except OSError:
        pass


def url_for(port):
    return f"http://127.0.0.1:{port}/"


def ready(port=PORT):
    url = url_for(port)
    try:
        with HTTP.open(url + "api/status", timeout=2) as response:
            status = json.load(response)
        with HTTP.open(url + "api/workbench", timeout=2) as response:
            workbench = json.load(response)
        return "ocr" in status and "ai" in status and "revision" in workbench
    except (OSError, ValueError):
        return False


def port_free(port):
    """連接埠目前沒有程式在使用（可以綁定）就回傳 True。"""
    try:
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", port))
        return True
    except OSError:
        return False


def candidate_ports():
    return [port for port in range(PORT, min(PORT + PORT_TRIES, 65536))]


def choose_port():
    """優先沿用已在執行的工作台；否則找第一個空閒埠。"""
    for port in candidate_ports():
        if ready(port):
            return port, True
    for port in candidate_ports():
        if port_free(port):
            return port, False
    raise RuntimeError(
        f"連接埠 {PORT}～{PORT + PORT_TRIES - 1} 都被其他程式佔用。請關掉佔用的程式或重新開機後，再雙擊啟動。")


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
            port, already = choose_port()
            url = url_for(port)
            if not already:
                python = Path(sys.executable).with_name("python.exe")
                if not python.is_file():
                    python = Path(sys.executable)
                env = dict(os.environ, PYTHONIOENCODING="utf-8")
                rotate_log(LOG)
                with LOG.open("ab") as log:
                    log.write(f"\n[{time.strftime('%Y-%m-%d %H:%M:%S')}] 啟動 v{VERSION}，連接埠 {port}\n".encode("utf-8"))
                    log.flush()
                    process = subprocess.Popen(
                        [str(python), "-B", str(ROOT / "local_server.py"),
                         "--port", str(port), "--data-dir", str(DATA)],
                        cwd=str(ROOT), stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                        env=env, creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP,
                        close_fds=True,
                    )
                deadline = time.monotonic() + 20
                while not ready(port):
                    if process.poll() is not None:
                        raise RuntimeError("工作台啟動失敗，請查看本機資料內的啟動紀錄。")
                    if time.monotonic() >= deadline:
                        raise RuntimeError("啟動逾時。請查看本機資料內的啟動紀錄，不要連續重複開啟。")
                    time.sleep(0.3)
            webbrowser.open(url)
        finally:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        ctypes.windll.user32.MessageBoxW(None, str(error), "臺科電工作台無法啟動", 0x10)
        sys.exit(1)
