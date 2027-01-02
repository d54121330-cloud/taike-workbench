"""發佈前檢查：版本字串一致、git 狀態與 tag、上傳檔案（含 PDF 個資）、交付檔案 SHA256。

用法：
    python -B "專案文件\工具\發佈前檢查.py"
全部通過才建 Release。
"""
import hashlib
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FAILED = []


def check(name, condition, detail=""):
    print(f"[{'通過' if condition else '失敗'}] {name}" + (f"（{detail}）" if detail and not condition else ""))
    if not condition:
        FAILED.append(name)


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for block in iter(lambda: handle.read(4 * 1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def git_binary():
    for path in (ROOT.parents[2] / "系統與工作" / "工具" / "github" / "git" / "cmd" / "git.exe",
                 ROOT.parents[1] / "系統與工作" / "工具" / "github" / "git" / "cmd" / "git.exe"):
        if path.is_file():
            return str(path)
    return "git"


def git(*args):
    result = subprocess.run([git_binary(), "-C", str(ROOT), "-c", "safe.directory=*", *args],
                            capture_output=True, text=True, encoding="utf-8", errors="replace")
    return result.returncode, result.stdout.strip()


def main():
    config = (ROOT / "taike_config.py").read_text(encoding="utf-8")
    version = (re.search(r'VERSION\s*=\s*"([^"]+)"', config) or [None, ""])[1]
    check("讀到版本號", bool(version), "taike_config.py")
    print(f"版本：v{version}")

    index = (ROOT / "index.html").read_text(encoding="utf-8")
    guard = (ROOT / "guard.js").read_text(encoding="utf-8")
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    guide = (ROOT / "先看我.txt").read_text(encoding="utf-8")
    manual = (ROOT / "說明與備份" / "工作台使用說明.md").read_text(encoding="utf-8")
    check("index.html 版本一致", f'id="app-version">v{version}<' in index)
    check("guard.js 版本一致", f'var VERSION = "v{version}"' in guard)
    check("README 版本與檔名一致", f"Release v{version}" in readme and f"taike-workbench-v{version}.zip" in readme
          and f"releases/tag/v{version}" in readme)
    check("先看我版本一致", guide.lstrip("\ufeff").startswith(f"臺科電工作台 v{version}"))
    check("使用說明版本一致", f"（v{version}）" in manual)

    code, status = git("status", "--porcelain")
    check("git 工作區乾淨", code == 0 and not status, "有未 commit 的修改")
    code, head = git("rev-parse", "HEAD")
    code2, tagged = git("rev-parse", f"v{version}^{{commit}}")
    check(f"HEAD 是 tag v{version}", code2 == 0 and head == tagged and bool(head))

    deliver = ROOT / "交付"
    for name in (f"taike-workbench-v{version}.zip", f"taike-update-v{version}.zip"):
        path = deliver / name
        sha_file = deliver / (name + ".sha256")
        ok = path.is_file() and sha_file.is_file()
        check(f"{name} 與 .sha256 存在", ok)
        if ok:
            expected = sha_file.read_text(encoding="utf-8").strip().split()[0]
            check(f"{name} SHA256 相符", expected.lower() == sha256(path))

    sys.path.insert(0, str(ROOT))
    import first_setup
    for component, asset in first_setup.ASSETS.items():
        path = deliver / asset["file"]
        if path.is_file():
            check(f"{asset['file']} SHA256 與 first_setup 一致", sha256(path) == asset["sha256"])

    upload = subprocess.run([sys.executable, "-B", str(ROOT / "專案文件" / "工具" / "上傳前檢查.py")],
                            capture_output=True, text=True, encoding="utf-8", errors="replace")
    check("上傳前檢查（含 PDF 與個資）", upload.returncode == 0, (upload.stdout + upload.stderr).strip()[-300:])

    if FAILED:
        print("未通過：" + "、".join(FAILED))
        sys.exit(1)
    print("發佈前檢查全部通過。")


if __name__ == "__main__":
    main()
