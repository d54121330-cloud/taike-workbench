"""臺科電工作台流程資料檢查：讀取 model_seed.js 的預設模擬資料，檢查是否連貫。

用法（在專案資料夾）：
    python -B "專案文件\開發與驗收\流程資料檢查.py"
用本機 Edge 的 headless 模式執行 model_seed.js，不會動到正式的本機資料。
"""
import json
import re
import subprocess
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

TW = timezone(timedelta(hours=8))


def wait_days(question, today):
    raw = question.get("createdAt") or (question.get("history") or [{}])[0].get("at") or question.get("occurredAt")
    start = datetime.fromisoformat(raw.replace("Z", "+00:00")).astimezone(TW).date()
    return (today - start).days

ROOT = Path(__file__).resolve().parents[2]
EDGE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")
FAILED = []


def check(name, condition, detail=""):
    mark = "通過" if condition else "失敗"
    print(f"[{mark}] {name}" + (f"（{detail}）" if detail and not condition else ""))
    if not condition:
        FAILED.append(name)


def load_seed():
    if not EDGE.is_file():
        raise SystemExit("找不到 Microsoft Edge，無法讀取 model_seed.js。")
    seed_uri = (ROOT / "model_seed.js").as_uri()
    with tempfile.TemporaryDirectory() as folder:
        page = Path(folder) / "seed_dump.html"
        page.write_text(
            '<!doctype html><html><head><meta charset="utf-8"></head><body>'
            f'<script src="{seed_uri}"></script>'
            '<script>document.body.textContent = JSON.stringify(globalThis.TaikeSeed ? TaikeSeed.seed() : {error:"no seed"});</script>'
            '</body></html>', encoding="utf-8")
        result = subprocess.run(
            [str(EDGE), "--headless=new", "--disable-gpu", "--no-first-run",
             "--allow-file-access-from-files", "--dump-dom", page.as_uri()],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)
    match = re.search(r"<body>(.*?)</body>", result.stdout, re.S)
    if not match:
        raise SystemExit("無法從 Edge 取得預設資料。")
    return json.loads(match.group(1))


def main():
    state = load_seed()
    today = date.today().isoformat()
    today_date = date.today()
    meetings = state.get("meetings", [])
    policies = state.get("policies", [])
    questions = state.get("questions", [])
    notices = state.get("notices", [])

    # 流程一：會議與待辦
    check("會議共 7 場", len(meetings) == 7, str(len(meetings)))
    closed = [m for m in meetings if m["status"] == "closed"]
    check("已歸檔會議的待辦全部完成", all(t["status"] == "done" for m in closed for t in m.get("tasks", [])))
    check("已歸檔會議都有歸檔時間", all(m.get("archivedAt") for m in closed))
    active = [m for m in meetings if m["status"] == "active"]
    check("執行中會議的待辦都有期限", all(t.get("due") for m in active for t in m.get("tasks", [])))
    check("待複查會議沒有退回原因", all(not m.get("issue") for m in meetings if m["status"] == "draft"))
    check("已退回會議有退回原因", all(m.get("issue") for m in meetings if m["status"] == "returned"))
    check("待最終確認會議三語齊全", all(
        all(m.get("translations", {}).get(lang) for lang in ("zh", "en", "ja"))
        for m in meetings if m["status"] == "review"))
    check("待三語校對會議至少缺一種語言", all(
        not all(m.get("translations", {}).get(lang) for lang in ("zh", "en", "ja"))
        for m in meetings if m["status"] == "languages"))
    check("非待派工待辦都有期限", all(
        t.get("due") for m in meetings for t in m.get("tasks", []) if t["status"] != "planned"))
    check("待辦狀態只有待派工／待處理／待主管確認／已完成", all(
        t["status"] in ("planned", "open", "submitted", "done") for m in meetings for t in m.get("tasks", [])))
    check("已完成待辦都有備註或處理紀錄", all(
        (t.get("note") or t.get("response") or t.get("history")) for m in meetings for t in m.get("tasks", []) if t["status"] == "done"))
    check("執行中會議至少有一筆逾期待辦可示範催辦", any(
        t["status"] == "open" and t.get("due") and t["due"] < today
        for m in active for t in m.get("tasks", [])))
    check("會議日期都在近 60 天內且不超過今天", all(
        0 <= (today_date - date.fromisoformat(m["date"])).days <= 60 for m in meetings))

    # 流程二：規範與問答
    check("規範共 7 份版本", len(policies) == 7, str(len(policies)))
    current = []
    for policy in policies:
        if policy["status"] != "approved" or policy["effective"] > today:
            continue
        if any(other["id"] == policy["id"] and other["version"] > policy["version"]
               and other["status"] == "approved" and other["effective"] <= today for other in policies):
            continue
        current.append(policy)
    check("目前生效規範 3 份", len(current) == 3, str([p["id"] for p in current]))
    check("生效規範都有條文與頁次", all(
        p.get("sections") and all(s.get("title") and s.get("text") and s.get("page") for s in p["sections"])
        for p in current))
    check("待核准規範的生效日在今天之後", all(
        p["effective"] > today for p in policies if p["status"] == "review"))
    check("待生效規範的生效日在 14 天內", all(
        0 < (date.fromisoformat(p["effective"]) - today_date).days <= 14
        for p in policies if p["status"] in ("review", "draft", "returned")))
    check("草稿與退回規範不在生效清單", all(
        p["id"] not in [c["id"] for c in current] for p in policies if p["status"] in ("draft", "returned")))

    check("問答共 15 題", len(questions) == 15, str(len(questions)))
    check("每題都有由來、日期、地點與主題", all(
        len(q.get("context", "")) >= 10 and q.get("occurredAt") and q.get("location") and q.get("topic")
        for q in questions))
    answered = [q for q in questions if q["status"] in ("answered", "replied")]
    pending = [q for q in questions if q["status"] in ("review", "escalated")]
    check("已回覆或已自動回覆的題目都有答案與引用", all(
        q.get("reply") and q.get("citations") for q in answered))
    check("待主管判斷的題目沒有先給答案或引用", all(
        not q.get("reply") and not q.get("citations") for q in pending))
    check("待主管判斷只有 4 題（颱風、邊界、未生效請假）", len(pending) == 4, str([q["id"] for q in pending]))
    pending_waits = sorted(wait_days(q, today_date) for q in pending)
    check("待主管判斷的等待天數都在 4 天內", all(0 <= days <= 4 for days in pending_waits), str(pending_waits))
    check("等待天數保留 0 天與 4 天示範", pending_waits[0] == 0 and pending_waits[-1] == 4, str(pending_waits))
    check("簡單題已自動回覆（Q-004～Q-009、Q-014）", all(
        next(q for q in questions if q["id"] == qid)["status"] == "answered"
        for qid in ("Q-004", "Q-005", "Q-006", "Q-007", "Q-008", "Q-009", "Q-014")))
    check("已回覆答案不是空泛占位字", all(
        len(q.get("reply", "")) >= 20 and "請依適用條件及原文核對" not in q.get("reply", "")
        for q in answered))
    check("只有已回覆的問答被歸檔", all(
        q["status"] == "replied" for q in questions if q.get("archivedAt")))

    # 通知
    check("通知收件人都是有效角色", all(n.get("to") in ("ma", "feng", "manager") for n in notices))
    meeting_ids = {m["id"] for m in meetings}
    task_ids = {t["id"] for m in meetings for t in m.get("tasks", [])}
    question_ids = {q["id"] for q in questions}
    policy_ids = {p["id"] for p in policies}
    check("通知代碼都對得到案件", all(
        n.get("code") in meeting_ids | task_ids | question_ids | policy_ids for n in notices))


if __name__ == "__main__":
    main()
    if FAILED:
        print("未通過：" + "、".join(FAILED))
        sys.exit(1)
    print("全部通過。")
