"""會議通知 PDF：員工版（每位執行者一份）與主管版（追蹤總表）。

用 Microsoft Edge headless 把 HTML 列印成 PDF，不連外網、不需要額外套件。
"""
import html
import re
import subprocess
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PEOPLE = {"ma": ("馬邦德", "人事部員工"), "feng": ("鳳梨", "工程師"), "manager": ("主管", "主管")}
MEETING_STATUS = {"draft": "待複查", "languages": "待三語校對", "review": "待最終確認",
                  "returned": "已退回", "active": "執行中", "closed": "已歸檔"}
TASK_STATUS = {"planned": "待派工", "open": "待處理", "progress": "進行中", "submitted": "待主管確認", "done": "已完成"}


def _esc(value):
    return html.escape(str(value or ""))


def _now():
    return datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d %H:%M")


def _safe_name(text):
    return re.sub(r'[\\/:*?"<>|\r\n]+', "_", str(text or "")).strip(" ._")[:60] or "會議"


def _edge():
    for path in (Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
                 Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe")):
        if path.is_file():
            return path
    raise RuntimeError("找不到 Microsoft Edge，無法產生 PDF。")


def _render(html_text, out_pdf):
    out_pdf.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="taike-pdf-") as folder:
        source = Path(folder) / "notice.html"
        source.write_text(html_text, encoding="utf-8")
        profile = Path(folder) / "profile"
        result = subprocess.run(
            [str(_edge()), "--headless=new", "--disable-gpu", "--no-first-run",
             f"--user-data-dir={profile}", f"--print-to-pdf={out_pdf}",
             "--no-pdf-header-footer", source.as_uri()],
            capture_output=True, timeout=90, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        if result.returncode != 0 or not out_pdf.is_file() or out_pdf.stat().st_size == 0:
            raise RuntimeError("PDF 產生失敗，請確認 Microsoft Edge 可用。")


CSS = """
@page { size: A4; margin: 14mm 13mm; }
* { box-sizing: border-box; }
body { margin: 0; color: #16211c; font-family: "Microsoft JhengHei", "Noto Sans TC", sans-serif; font-size: 12pt; line-height: 1.55; }
.kicker { margin: 0 0 4px; color: #2f6b57; font-weight: 800; font-size: 10.5pt; letter-spacing: .08em; }
h1 { margin: 0 0 6px; font-size: 22pt; line-height: 1.25; }
.meta { margin: 0 0 14px; color: #4d5a54; font-size: 10.5pt; }
.meta span { margin-right: 14px; white-space: nowrap; }
h2 { margin: 18px 0 8px; font-size: 14pt; border-left: 5px solid #2f6b57; padding-left: 8px; }
table { width: 100%; border-collapse: collapse; font-size: 11pt; margin: 6px 0 4px; }
th, td { border: 1px solid #c9d3cd; padding: 7px 8px; text-align: left; vertical-align: top; }
th { background: #eef4f0; font-weight: 800; white-space: nowrap; }
tr { page-break-inside: avoid; }
.nowrap { white-space: nowrap; }
.badge { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 10pt; font-weight: 700; white-space: nowrap; }
.b-open { background: #fff0cc; color: #7a4a05; }
.b-done { background: #dff2e6; color: #14532d; }
.b-late { background: #fde2e1; color: #8a1c1c; }
.kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin: 10px 0 4px; }
.kpi { border: 1.5px solid #16211c; border-radius: 10px; padding: 8px 10px; background: #f7faf8; }
.kpi b { display: block; font-size: 20pt; line-height: 1.15; }
.kpi small { color: #4d5a54; font-size: 9.5pt; }
.note { white-space: pre-wrap; border: 1px solid #d8dfda; border-radius: 10px; padding: 10px 12px; background: #fbfcfb; font-size: 11pt; }
ol { margin: 6px 0 0; padding-left: 22px; }
li { margin: 3px 0; }
.timeline { list-style: none; margin: 4px 0 0; padding: 0; font-size: 10.5pt; }
.timeline li { padding: 4px 0; border-bottom: 1px dashed #d8dfda; }
.timeline small { color: #5f6a63; margin-left: 6px; }
.foot { margin-top: 18px; padding-top: 8px; border-top: 1px solid #c9d3cd; color: #5f6a63; font-size: 9.5pt; }
.empty { color: #5f6a63; font-size: 11pt; }
"""


def _meta(meeting):
    owner = PEOPLE.get(meeting.get("owner"), (meeting.get("owner") or "—", ""))[0]
    return (f'<p class="meta"><span>會議日期：{_esc(meeting.get("date") or "—")}</span>'
            f'<span>承辦人：{_esc(owner)}</span>'
            f'<span>狀態：{_esc(MEETING_STATUS.get(meeting.get("status"), meeting.get("status") or "—"))}</span>'
            f'<span>版本：第 {_esc(meeting.get("version") or 1)} 版</span></p>')


def _task_badge(task, today):
    status = task.get("status")
    late = status == "open" and task.get("due") and task["due"] < today
    if late:
        return '<span class="badge b-late">已逾期</span>'
    cls = "b-done" if status == "done" else "b-open"
    return f'<span class="badge {cls}">{_esc(TASK_STATUS.get(status, status or "—"))}</span>'


def employee_html(meeting, assignee, today):
    name, title = PEOPLE.get(assignee, (assignee, ""))
    tasks = [t for t in meeting.get("tasks", []) if t.get("assignee") == assignee]
    rows = "".join(
        f'<tr><td>{_esc(t.get("title"))}</td>'
        f'<td class="nowrap">{_esc(t.get("due") or "待確認期限")}</td>'
        f'<td class="nowrap">{_task_badge(t, today)}</td>'
        f'<td>{_esc(t.get("note") or "")}</td></tr>'
        for t in tasks) or '<tr><td colspan="4" class="empty">目前沒有指派給你的待辦。</td></tr>'
    note = _esc(meeting.get("note") or "")
    return f"""<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8">
<title>員工待辦通知－{_esc(meeting.get("title"))}</title><style>{CSS}</style></head><body>
<p class="kicker">臺科電工作台｜員工待辦通知</p>
<h1>{_esc(meeting.get("title"))}</h1>
{_meta(meeting)}
<h2>給 {_esc(name)}（{_esc(title)}）的待辦：{len(tasks)} 筆</h2>
<table><thead><tr><th style="width:44%">待辦事項</th><th style="width:16%">期限</th><th style="width:14%">狀態</th><th>備註</th></tr></thead>
<tbody>{rows}</tbody></table>
<h2>會議紀要</h2>
<p class="note">{note}</p>
<h2>怎麼回報</h2>
<ol>
<li>打開「臺科電工作台」→ 左側「會議與待辦」。</li>
<li>在「我的待辦」找到這筆待辦，按「查看」。</li>
<li>填寫備註（選填），按「完成」即計入 KPI；全部待辦完成後會議會自動歸檔。</li>
<li>期限或內容有疑問，請直接找主管確認。</li>
</ol>
<p class="foot">產生時間：{_now()} ・ 案件編號：{_esc(meeting.get("id"))} ・ 本通知由臺科電工作台產生，請勿回覆此信件。</p>
</body></html>"""


def manager_html(meeting, today):
    tasks = meeting.get("tasks", [])
    total = len(tasks)
    done = sum(1 for t in tasks if t.get("status") == "done")
    open_count = sum(1 for t in tasks if t.get("status") == "open")
    late = sum(1 for t in tasks if t.get("status") == "open" and t.get("due") and t["due"] < today)
    rate = f"{round(done / total * 100)}%" if total else "—"
    rows = "".join(
        f'<tr><td>{_esc(t.get("title"))}</td>'
        f'<td class="nowrap">{_esc(PEOPLE.get(t.get("assignee"), (t.get("assignee") or "—", ""))[0])}</td>'
        f'<td class="nowrap">{_esc(t.get("due") or "待確認期限")}</td>'
        f'<td class="nowrap">{_task_badge(t, today)}</td>'
        f'<td>{_esc(t.get("note") or "")}</td></tr>'
        for t in tasks) or '<tr><td colspan="5" class="empty">這場會議沒有待辦。</td></tr>'
    history = "".join(
        f'<li>{_esc(item.get("message"))}<small>{_esc(PEOPLE.get(item.get("role"), (item.get("role") or "系統", ""))[0])} ・ {_esc(str(item.get("at") or "")[:16].replace("T", " "))}</small></li>'
        for item in sorted(meeting.get("history", []), key=lambda x: str(x.get("at") or "")))
    history_html = f'<ul class="timeline">{history}</ul>' if history else '<p class="empty">尚無處理紀錄。</p>'
    return f"""<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8">
<title>主管追蹤總表－{_esc(meeting.get("title"))}</title><style>{CSS}</style></head><body>
<p class="kicker">臺科電工作台｜主管追蹤總表</p>
<h1>{_esc(meeting.get("title"))}</h1>
{_meta(meeting)}
<h2>KPI 摘要</h2>
<div class="kpis">
<div class="kpi"><b>{total}</b><small>待辦總數</small></div>
<div class="kpi"><b>{done}</b><small>已完成</small></div>
<div class="kpi"><b>{open_count}</b><small>未完成</small></div>
<div class="kpi"><b>{late}</b><small>已逾期</small></div>
<div class="kpi"><b>{rate}</b><small>完成率</small></div>
</div>
<h2>全部待辦</h2>
<table><thead><tr><th style="width:40%">待辦事項</th><th style="width:11%">執行者</th><th style="width:14%">期限</th><th style="width:12%">狀態</th><th>備註</th></tr></thead>
<tbody>{rows}</tbody></table>
<h2>處理紀錄</h2>
{history_html}
<h2>會議紀要</h2>
<p class="note">{_esc(meeting.get("note") or "")}</p>
<p class="foot">產生時間：{_now()} ・ 案件編號：{_esc(meeting.get("id"))} ・ 本表由臺科電工作台產生，供主管追蹤與歸檔使用。</p>
</body></html>"""


def generate_meeting_pdfs(state, meeting, base_dir):
    """產生員工版（每位執行者一份）與主管版 PDF，回傳資料夾與檔案清單。"""
    base = Path(base_dir)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    folder = base / f"{_safe_name(meeting.get('id'))}_{stamp}"
    folder.mkdir(parents=True, exist_ok=True)
    today = datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")
    files = []
    assignees = []
    for task in meeting.get("tasks", []):
        key = task.get("assignee")
        if key in PEOPLE and key not in assignees:
            assignees.append(key)
    for key in assignees:
        name = PEOPLE[key][0]
        filename = f"員工版_{_safe_name(name)}.pdf"
        _render(employee_html(meeting, key, today), folder / filename)
        files.append({"kind": "employee", "assignee": key, "name": filename, "path": str(folder / filename)})
    manager_name = "主管版_追蹤總表.pdf"
    _render(manager_html(meeting, today), folder / manager_name)
    files.append({"kind": "manager", "name": manager_name, "path": str(folder / manager_name)})
    return {"folder": str(folder), "files": files}
