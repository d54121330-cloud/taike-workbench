"""前端規則檢查：用本機 Edge headless 執行 model_seed.js＋model.js，測 dispatch 與資料驗證。

用法（在專案資料夾）：
    python -B "專案文件\開發與驗收\前端邏輯檢查.py"
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EDGE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")
FAILED = []

SCRIPT = r"""
() => {
  const M = globalThis.Taike;
  const results = [];
  const check = (name, ok, detail="") => results.push({name, ok: Boolean(ok), detail: String(detail || "")});
  const base = () => M.seed();
  // 1. 自動回覆問答結束後仍可通過資料驗證（原本會讓工作台打不開）
  {
    const state = base();
    const q = state.questions.find(x => x.id === "Q-004");
    const next = M.dispatch(state, "ma", "question.archive", {id: q.id});
    const archived = next.questions.find(x => x.id === q.id);
    let ok = false, detail = "";
    try { M.restoreSnapshot(next); ok = archived.status === "answered" && Boolean(archived.archivedAt); }
    catch (error) { detail = error.message; }
    check("自動回覆的問答結束後可通過資料驗證", ok, detail);
  }
  // 2. 修訂案通知給承辦人
  {
    const state = base();
    const next = M.dispatch(state, "manager", "policy.fromQuestion", {id: "Q-015"});
    const draft = next.policies.find(p => p.questionId === "Q-015");
    check("提問建立修訂案通知承辦人", draft && next.notices.some(n => n.to === draft.owner && n.code === draft.id && !n.read), draft?.owner);
  }
  {
    const state = base();
    const next = M.dispatch(state, "manager", "question.confirm", {
      id: "Q-003", reply: "測試回覆", replyKind: "general", revision: true, citations: []
    });
    const draft = next.policies.find(p => p.questionId === "Q-003");
    check("問答勾選修訂案通知承辦人", draft && next.notices.some(n => n.to === draft.owner && n.code === draft.id && !n.read), draft?.owner);
  }
  // 3. 編輯三語版本的繁中會寫回會議紀要
  {
    const state = base();
    const zh = "一、會議資訊\n- 會議名稱：測試\n\n二、核心決議\n- 新繁中內容\n\n三、待辦事項與期限\n- 無\n\n四、風險與待確認\n- 無";
    const next = M.dispatch(state, "feng", "meeting.languages", {id: "M-2026Q4-05", zh, en: "new en", ja: "new ja"});
    const meeting = next.meetings.find(m => m.id === "M-2026Q4-05");
    check("三語儲存後會議紀要用新繁中", meeting.note.includes("新繁中內容") && meeting.translations.zh.includes("新繁中內容"));
  }
  // 4. 沒產生通知 PDF 不能登記寄出
  {
    const state = base();
    let blocked = false;
    try { M.dispatch(state, "manager", "meeting.sent", {id: "M-2026Q4-03", to: "a@example.com"}); }
    catch (error) { blocked = /PDF/.test(error.message); }
    check("未產生通知 PDF 不可登記寄出", blocked);
  }
  // 5. 主管確認回覆通知提問人
  {
    const state = base();
    const pending = state.questions.find(q => q.id === "Q-015");
    const next = M.dispatch(state, "manager", "question.confirm", {id: pending.id, reply: "回覆", replyKind: "general", citations: []});
    check("主管確認回覆後會通知提問人", next.notices.some(n => n.to === "feng" && n.code === "Q-015"));
  }
  // 6. 員工送出完成只是待主管確認，不直接計入 KPI、也不自動歸檔
  {
    const state = base();
    const next = M.dispatch(state, "ma", "task.complete", {id: "ACT-204", meeting: "M-2026Q4-03", note: "測試完成"});
    const task = next.meetings.find(m => m.id === "M-2026Q4-03").tasks.find(t => t.id === "ACT-204");
    const meeting = next.meetings.find(m => m.id === "M-2026Q4-03");
    check("員工送出完成後狀態是待主管確認", task.status === "submitted");
    check("送出完成不會自動歸檔", meeting.status === "active" && !meeting.archivedAt);
    check("送出完成會通知主管", next.notices.some(n => n.to === "manager" && n.code === "ACT-204" && !n.read));
  }
  // 7. 主管退回待辦
  {
    const state = base();
    const submitted = M.dispatch(state, "ma", "task.complete", {id: "ACT-204", meeting: "M-2026Q4-03"});
    let needReason = false;
    try { M.dispatch(submitted, "manager", "task.reject", {id: "ACT-204", meeting: "M-2026Q4-03"}); }
    catch (error) { needReason = /原因/.test(error.message); }
    const next = M.dispatch(submitted, "manager", "task.reject", {id: "ACT-204", meeting: "M-2026Q4-03", reason: "請補上數字"});
    const task = next.meetings.find(m => m.id === "M-2026Q4-03").tasks.find(t => t.id === "ACT-204");
    check("主管退回待辦要填原因並回到待處理", needReason && task.status === "open" && task.feedback === "請補上數字");
  }
  // 8. 主管確認完成才計入 KPI，但仍不自動歸檔
  {
    const state = base();
    const submitted = M.dispatch(state, "ma", "task.complete", {id: "ACT-204", meeting: "M-2026Q4-03"});
    const next = M.dispatch(submitted, "manager", "task.approve", {id: "ACT-204", meeting: "M-2026Q4-03"});
    const meeting = next.meetings.find(m => m.id === "M-2026Q4-03");
    const task = meeting.tasks.find(t => t.id === "ACT-204");
    check("主管確認完成後才變成已完成", task.status === "done");
    check("全部確認後仍等主管按歸檔", meeting.status === "active" && !meeting.archivedAt);
  }
  // 9. 只有主管可以歸檔會議
  {
    const state = base();
    const submitted = M.dispatch(state, "ma", "task.complete", {id: "ACT-204", meeting: "M-2026Q4-03"});
    const approved = M.dispatch(submitted, "manager", "task.approve", {id: "ACT-204", meeting: "M-2026Q4-03"});
    let employeeBlocked = false;
    try { M.dispatch(approved, "ma", "meeting.archive", {id: "M-2026Q4-03"}); }
    catch (error) { employeeBlocked = true; }
    let managerOk = false;
    try {
      const closed = M.dispatch(approved, "manager", "meeting.archive", {id: "M-2026Q4-03"});
      const meeting = closed.meetings.find(m => m.id === "M-2026Q4-03");
      managerOk = meeting.status === "closed" && Boolean(meeting.archivedAt);
    } catch (error) { managerOk = false; }
    check("只有主管可以歸檔會議", employeeBlocked && managerOk);
  }
  // 10. 未全部確認完成時主管不能歸檔
  {
    const state = base();
    let blocked = false;
    try { M.dispatch(state, "manager", "meeting.archive", {id: "M-2026Q4-03"}); }
    catch (error) { blocked = /確認/.test(error.message); }
    check("待辦未全部確認不能歸檔", blocked);
  }
  return results;
}
"""


def main():
    with tempfile.TemporaryDirectory() as folder:
        page = Path(folder) / "check.html"
        page.write_text(
            '<!doctype html><html><head><meta charset="utf-8"></head><body>'
            f'<script src="{(ROOT / "model_seed.js").as_uri()}"></script>'
            f'<script src="{(ROOT / "model.js").as_uri()}"></script>'
            f'<script>try {{ document.body.textContent = JSON.stringify(({SCRIPT})()); }} '
            'catch (e) { document.body.textContent = JSON.stringify([{name:"執行失敗",ok:false,detail:e.message}]); }</script>'
            '</body></html>', encoding="utf-8")
        result = subprocess.run(
            [str(EDGE), "--headless=new", "--disable-gpu", "--no-first-run", "--allow-file-access-from-files",
             "--dump-dom", page.as_uri()],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)
    match = re.search(r"<body>(.*?)</body>", result.stdout, re.S)
    if not match:
        raise SystemExit("無法從 Edge 取得前端邏輯檢查結果。")
    rows = json.loads(match.group(1))
    for row in rows:
        print(f"[{'通過' if row['ok'] else '失敗'}] {row['name']}" + (f"（{row['detail']}）" if row['detail'] and not row['ok'] else ""))
        if not row["ok"]:
            FAILED.append(row["name"])
    if FAILED:
        print("未通過：" + "、".join(FAILED))
        sys.exit(1)
    print("全部通過。")


if __name__ == "__main__":
    main()
