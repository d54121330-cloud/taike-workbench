"""第一次啟動用：詢問要不要下載本機 AI 元件，支援續傳、顯示剩餘時間，也可只下載文字模型。

用法：
    雙擊「啟動離線工作台.cmd」時會自動呼叫（第一次沒有 AI 時）。
    雙擊「下載AI元件.cmd」可之後補裝。
    python -B first_setup.py --components all|text|speech|skip   # 不詢問，直接選
    python -B first_setup.py --ask                               # 一定詢問（下載AI元件.cmd 用）
"""
import argparse
import hashlib
import shutil
import sys
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RELEASE = "ai-v2"
BASE_URL = f"https://github.com/d54121330-cloud/taike-workbench/releases/download/{RELEASE}"
ASSETS = {
    "text": {"file": "ai-text.zip", "label": "文字模型（摘要、翻譯、起草）", "size": "約 1.05 GB",
             "sha256": "6df6fca0d61189c6febab8ad7139a56844a987493364f2e6e11295fb634a3414"},
    "speech": {"file": "ai-speech.zip", "label": "語音元件（錄音轉文字）", "size": "約 0.5 GB",
               "sha256": "c66dee3053fd75170ba1c40637aa5a3fab79427a4f59a7c9d291feb4de483056"},
}
MARKER = Path("本機資料") / "略過AI下載.txt"


def has_text(root=ROOT):
    ai = Path(root) / "ai"
    return (ai / "model.gguf").is_file() and (
        (ai / "llama-server.exe").is_file() or (ai / "llama-completion.exe").is_file())


def has_speech(root=ROOT):
    ai = Path(root) / "ai"
    return any((ai / name / "model.bin").is_file() for name in ("whisper-small", "whisper"))


def _human_time(seconds):
    seconds = max(0, int(seconds))
    minutes, secs = divmod(seconds, 60)
    if minutes >= 60:
        hours, minutes = divmod(minutes, 60)
        return f"{hours} 小時 {minutes} 分"
    return f"{minutes} 分 {secs:02d} 秒" if minutes else f"{secs} 秒"


def _sha256(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for block in iter(lambda: handle.read(4 * 1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def download(url, target, label, timeout=60):
    """下載到 target；已有部分檔就從中斷處續傳（HTTP Range），每秒顯示速度與剩餘時間。"""
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    existing = target.stat().st_size if target.is_file() else 0
    headers = {"User-Agent": "taike-setup"}
    if existing:
        headers["Range"] = f"bytes={existing}-"
    request = urllib.request.Request(url, headers=headers)
    try:
        response = urllib.request.urlopen(request, timeout=timeout)
    except urllib.error.HTTPError as error:
        if error.code == 416 and existing:  # 部分檔已滿或伺服器不支援，重新下載
            target.unlink(missing_ok=True)
            return download(url, target, label, timeout)
        raise
    with response:
        status = getattr(response, "status", 200)
        length = int(response.headers.get("Content-Length", 0) or 0)
        total = existing + length if status == 206 else length
        mode = "ab" if status == 206 and existing else "wb"
        if mode == "wb":
            existing = 0
        if existing:
            print(f"  接續上次下載：已有 {existing / 1024**2:.1f} / {total / 1024**2:.0f} MB", flush=True)
        start, done, last_print = time.monotonic(), existing, 0.0
        with target.open(mode) as output:
            while True:
                block = response.read(1024 * 1024)
                if not block:
                    break
                output.write(block)
                done += len(block)
                now = time.monotonic()
                if now - last_print >= 1.0 or (total and done >= total):
                    last_print = now
                    speed = (done - existing) / max(now - start, 0.001) / 1024**2
                    if total:
                        remain = (total - done) / 1024**2
                        eta = _human_time(remain / speed) if speed > 0.01 else "計算中"
                        print(f"  {label}：{done / 1024**2:.0f} / {total / 1024**2:.0f} MB"
                              f"（{done / total * 100:.0f}%）・{speed:.1f} MB/s・預估還要 {eta}", flush=True)
                    else:
                        print(f"  {label}：已下載 {done / 1024**2:.0f} MB・{speed:.1f} MB/s", flush=True)
    if total and target.stat().st_size != total:
        raise RuntimeError("下載不完整，已保留部分檔案；下次會接續下載。")
    return target


def verify(archive_path, asset):
    expected = str(asset.get("sha256", "")).strip().lower()
    if not expected:
        raise RuntimeError(f"缺少 {asset.get('file', '下載檔')} 的檢查碼，已停止安裝。")
    actual = _sha256(archive_path)
    if actual.lower() != expected:
        Path(archive_path).unlink(missing_ok=True)
        raise RuntimeError(f"檔案檢查碼不符（{asset['file']}），已刪除下載檔，請再試一次。")


def extract(archive_path, root=ROOT):
    """只解壓 ai/ 開頭的檔案，並擋掉不安全路徑與過大的檔案。"""
    root = Path(root).resolve()
    ai_root = (root / "ai").resolve()
    total = 0
    with zipfile.ZipFile(archive_path) as archive:
        for info in archive.infolist():
            if info.is_dir() or not info.filename.startswith("ai/"):
                continue
            target = (ai_root / Path(info.filename).relative_to("ai")).resolve()
            if ai_root not in target.parents:
                raise RuntimeError("壓縮檔含有不安全路徑")
            total += info.file_size
            if total > 4 * 1024**3:
                raise RuntimeError("壓縮檔內容過大，已停止安裝。")
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(info) as source, target.open("wb") as output:
                shutil.copyfileobj(source, output)


def install(component, root=ROOT, base_url=BASE_URL):
    asset = ASSETS[component]
    root = Path(root)
    downloads = root / "ai" / ".downloads"
    partial = downloads / (asset["file"] + ".part")
    print(f"正在下載{asset['label']}（{asset['size']}）…", flush=True)
    download(f"{base_url}/{asset['file']}", partial, asset["label"])
    print("下載完成，正在檢查檔案並解壓縮…", flush=True)
    verify(partial, asset)
    extract(partial, root)
    partial.unlink(missing_ok=True)
    try:
        downloads.rmdir()
    except OSError:
        pass
    print(f"{asset['label']} 安裝完成。", flush=True)


def ask_components(root=ROOT):
    text, speech = has_text(root), has_speech(root)
    if text and speech:
        print("本機 AI 元件已齊全。", flush=True)
        return None
    if text and not speech:
        print("文字模型已安裝；錄音轉文字（語音元件）尚未安裝。", flush=True)
        answer = input("要下載語音元件嗎（約 0.5 GB）？[y/N] ").strip().lower()
        return "speech" if answer in ("y", "yes", "是", "1") else "skip"
    print("第一次使用：要不要下載本機 AI 元件？（不下載也能開工作台，AI 整理／翻譯／錄音辨識先不能用）", flush=True)
    print("  1 = 完整：文字模型＋語音（約 1.55 GB）", flush=True)
    print("  2 = 只下載文字模型（約 1.05 GB；摘要、翻譯、起草可用）", flush=True)
    print("  3 = 先不下載（之後可雙擊「下載AI元件.cmd」補裝）", flush=True)
    answer = input("請輸入 1、2 或 3 [1]：").strip() or "1"
    if answer == "2":
        return "text"
    if answer == "3":
        return "skip"
    return "all"


def ensure_ai(root=ROOT, components="all", ask=False, base_url=BASE_URL):
    """安裝指定的 AI 元件；回傳實際安裝的元件清單（空清單＝略過或已齊全）。"""
    root = Path(root)
    if ask:
        components = ask_components(root) or "skip"
    if components == "skip":
        (root / MARKER).parent.mkdir(exist_ok=True)
        (root / MARKER).write_text("已選擇先不下載 AI 元件。之後雙擊「下載AI元件.cmd」即可補裝。\n", encoding="utf-8")
        print("已略過 AI 下載；工作台的基本表單與流程仍可使用。", flush=True)
        return []
    wanted = [name for name in ("text", "speech") if components == "all" or components == name]
    installed = []
    for component in wanted:
        if component == "text" and has_text(root):
            continue
        if component == "speech" and has_speech(root):
            continue
        install(component, root, base_url)
        installed.append(component)
    (root / MARKER).unlink(missing_ok=True)
    if wanted and has_text(root) and not has_speech(root):
        print("提醒：只裝了文字模型；錄音轉文字可再雙擊「下載AI元件.cmd」補裝。", flush=True)
    return installed


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--components", choices=["all", "text", "speech", "skip"], default=None)
    parser.add_argument("--ask", action="store_true")
    args = parser.parse_args()
    try:
        if args.ask or args.components is None:
            ensure_ai(ROOT, ask=True)
        else:
            ensure_ai(ROOT, components=args.components)
    except KeyboardInterrupt:
        print("\n已取消；下載到一半的檔案會保留，下次接續下載。", file=sys.stderr)
        return 1
    except Exception as error:
        print(f"AI 元件下載失敗：{error}", file=sys.stderr)
        print("請確認網路連線後，再雙擊「下載AI元件.cmd」或「啟動離線工作台.cmd」一次；會從中斷處接續下載。", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
