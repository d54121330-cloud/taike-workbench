"""工作台伺服器入口：解析參數、確認沒有重複執行、啟動 HTTP 伺服器。"""
import argparse
import os
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
import webbrowser
from contextlib import closing
from datetime import datetime
from http.server import ThreadingHTTPServer
from pathlib import Path

from local_store import LocalStore
from taike_config import PORT, VERSION
from http_handler import Handler, is_workbench_alive

ROOT = Path(__file__).resolve().parent


def auto_backup(store):
    """每天自動備份資料庫與附件一次，保留 14 天。"""
    folder = store.directory / "備份"
    def run():
        while True:
            try:
                folder.mkdir(exist_ok=True)
                day = datetime.now().strftime("%Y%m%d")
                target = folder / f"自動備份-{day}"
                if not target.exists():
                    database = store.directory / "workbench.sqlite3"
                    has_data = False
                    if database.is_file():
                        with closing(sqlite3.connect(database)) as check:
                            has_data = check.execute("SELECT COUNT(*) FROM workbench").fetchone()[0] > 0
                    if has_data:
                        temp = folder / f".tmp-自動備份-{day}"
                        if temp.exists():
                            shutil.rmtree(temp, ignore_errors=True)
                        temp.mkdir(parents=True, exist_ok=True)
                        with closing(sqlite3.connect(database)) as source, closing(sqlite3.connect(temp / "workbench.sqlite3")) as copy:
                            source.backup(copy)
                        if store.attachments.is_dir():
                            shutil.copytree(store.attachments, temp / "attachments", dirs_exist_ok=True)
                        temp.replace(target)
                cutoff = time.time() - 14 * 86400
                for old in folder.glob("自動備份-*"):
                    if old.is_dir() and old.stat().st_mtime < cutoff:
                        shutil.rmtree(old, ignore_errors=True)
            except (OSError, sqlite3.Error):
                pass
            time.sleep(10 * 60)
    threading.Thread(target=run, daemon=True, name="auto-backup").start()


def launch_replacement(port, data_dir):
    """更新程式後重新啟動自己：舊程序已關閉連接埠，再開一個新的 local_server。"""
    log_path = Path(data_dir) / "啟動紀錄.log"
    log_path.parent.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, PYTHONIOENCODING="utf-8")
    with log_path.open("ab") as log:
        log.write(f"\n[{time.strftime('%Y-%m-%d %H:%M:%S')}] 更新後重新啟動，連接埠 {port}\n".encode("utf-8"))
        log.flush()
        subprocess.Popen(
            [sys.executable, "-u", "-B", str(Path(__file__).resolve()),
             "--port", str(port), "--data-dir", str(data_dir)],
            cwd=str(ROOT), stdin=subprocess.DEVNULL, stdout=log, stderr=log, env=env,
            creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP,
            close_fds=True,
        )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--data-dir", type=Path, default=ROOT / "本機資料")
    args = parser.parse_args()
    url = f"http://127.0.0.1:{args.port}/"
    if is_workbench_alive(args.port):
        print(f"工作台已經在執行中：{url}", flush=True)
        print("直接為你開啟瀏覽器，這個視窗可以關掉。", flush=True)
        if args.open:
            webbrowser.open(url)
        return
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError:
        print(f"啟動失敗：連接埠 {args.port} 被其他程式占用，而且不是本工作台。", flush=True)
        print("請關閉佔用連接埠的程式後，再雙擊一次啟動程式；啟動程式會自動改用下一個連接埠。", flush=True)
        raise SystemExit(1)
    server.started_at = time.time()
    server.restart_requested = False

    def request_restart():
        time.sleep(1.0)  # 讓更新回應先送回瀏覽器
        server.restart_requested = True
        server.shutdown()

    server.request_restart = request_restart
    restart = False
    with server:
        server.workbench = LocalStore(args.data_dir)
        auto_backup(server.workbench)
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"台科電離線工作台 v{VERSION} {url}", flush=True)
        print("伺服器執行中，這個視窗請保持開著；關掉視窗工作台就會停止。", flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        restart = server.restart_requested
    if restart:
        launch_replacement(server.server_port, args.data_dir)


if __name__ == "__main__":
    main()
