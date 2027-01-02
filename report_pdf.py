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
TASK_STATUS = {"planned": "待派工", "open": "待處理", "progress": "進行中", "submitted": "待主管確認", "done": "已完成（主管已確認）"}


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
    out_pdf = Path(out_pdf).resolve()
    out_pdf.parent.mkdir(parents=True, exist_ok=True)
    out_pdf.unlink(missing_ok=True)
    with tempfile.TemporaryDirectory(prefix="taike-pdf-") as folder:
        source = Path(folder) / "notice.html"
        source.write_text(html_text, encoding="utf-8")
        profile = Path(folder) / "profile"
        result = subprocess.run(
            [str(_edge()), "--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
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
.b-submitted { background: #e3eefb; color: #1d4f8a; }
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
    cls = "b-done" if status == "done" else "b-submitted" if status == "submitted" else "b-open"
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
<li>填寫備註（選填），按「送出完成（待主管確認）」；主管確認完成後才計入 KPI。</li>
<li>全部待辦由主管確認完成後，由主管按「歸檔會議」結案（只有主管可以歸檔）。</li>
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


def _parse_note_sections(note):
    """把會議紀要拆成公司套版四段：會議資訊、核心決議、待辦、風險。"""
    heads = {"一": "info", "二": "decisions", "三": "tasks", "四": "risks"}
    sections = {"info": [], "decisions": [], "tasks": [], "risks": []}
    current = None
    for raw in str(note or "").splitlines():
        match = re.match(r"^\s*([一二三四])、\s*(.+)", raw)
        if match and match.group(1) in heads and any(k in match.group(2) for k in ("會議資訊", "核心決議", "待辦", "風險", "摘要", "決議")):
            current = heads[match.group(1)]
            continue
        line = raw.strip().lstrip("-*• ").strip()
        if current and line:
            sections[current].append(line)
    info = {}
    for line in sections["info"]:
        for sep in ("：", ":"):
            if sep in line:
                key, value = line.split(sep, 1)
                info[key.strip()] = value.strip()
                break
    return {"info": info, "decisions": sections["decisions"], "risks": sections["risks"],
            "tasks": sections["tasks"], "found": bool(sections["info"] or sections["decisions"] or sections["risks"])}


MINUTES_LABELS = {
    "zh": {
        "kicker": "臺科電公司會議紀錄", "title": "會議紀錄",
        "s1": "一、會議資訊", "s2": "二、核心決議（摘要）", "s3": "三、待辦事項與期限", "s4": "四、風險與待確認",
        "fields": ["會議名稱", "會議日期", "地點／形式", "主持人", "與會人員", "紀錄"],
        "no": "編號", "task": "待辦事項", "owner": "執行者", "due": "期限", "none": "—",
        "no_tasks": "這場會議沒有待辦。", "lang": "繁中",
    },
    "en": {
        "kicker": "Taike Electric — Meeting Minutes", "title": "Meeting Minutes",
        "s1": "1. Meeting Information", "s2": "2. Key Decisions (Summary)",
        "s3": "3. Action Items and Due Dates", "s4": "4. Risks and Open Items",
        "fields": ["Meeting Title", "Meeting Date", "Location / Format", "Chair", "Attendees", "Minutes by"],
        "no": "No.", "task": "Action Item", "owner": "Owner", "due": "Due Date", "none": "—",
        "no_tasks": "No action items for this meeting.", "lang": "English",
    },
    "ja": {
        "kicker": "台科電 会議録", "title": "会議録",
        "s1": "1. 会議情報", "s2": "2. 主要な決定事項（要約）",
        "s3": "3. アクションアイテムと期限", "s4": "4. リスク・要確認事項",
        "fields": ["会議名", "開催日", "場所／形式", "議長", "出席者", "記録"],
        "no": "番号", "task": "アクションアイテム", "owner": "担当者", "due": "期限", "none": "—",
        "no_tasks": "この会議のアクションアイテムはありません。", "lang": "日本語",
    },
}
PEOPLE_I18N = {
    "en": {"ma": "Ma Bangde", "feng": "Feng Li", "manager": "Manager"},
    "ja": {"ma": "馬邦徳", "feng": "鳳梨", "manager": "管理者"},
}


def _minutes_base(meeting):
    """整理繁中結構：會議資訊、核心決議、待辦、風險。"""
    parsing = _parse_note_sections(meeting.get("note"))
    info = parsing["info"]
    note_lines = [l.strip().lstrip("-*• ").strip() for l in str(meeting.get("note") or "").splitlines() if l.strip()]
    decisions = parsing["decisions"] or (note_lines if not parsing["found"] else [])
    risks = parsing["risks"] if parsing["found"] else []
    owner_key = meeting.get("owner")
    owner_name = PEOPLE.get(owner_key, (owner_key or "—", ""))[0]
    tasks = [t for t in meeting.get("tasks", []) if t.get("status") != "planned"] or list(meeting.get("tasks", []))
    return {
        "title": meeting.get("title") or info.get("會議名稱") or "—",
        "date": meeting.get("date") or info.get("會議日期") or "—",
        "place": info.get("地點／形式") or info.get("地點") or info.get("形式") or "—",
        "chair": info.get("主持人") or info.get("主席") or "—",
        "attendees": info.get("與會者") or info.get("與會人員") or "—",
        "owner": owner_name, "owner_key": owner_key,
        "decisions": decisions, "risks": risks,
        "tasks": [{"title": t.get("title") or "—", "assignee": PEOPLE.get(t.get("assignee"), (t.get("assignee") or "—", ""))[0],
                   "assignee_key": t.get("assignee"), "due": t.get("due") or "—"} for t in tasks],
    }


def _parse_template(text, lang):
    """讀取三語版本裡已存好的英文／日文公司套版文字，轉成 PDF 用的結構；不是套版格式就回 None。"""
    labels = MINUTES_LABELS.get(lang)
    if not labels or not str(text or "").strip():
        return None
    keywords = {
        "en": {"info": ("meeting information",), "decisions": ("key decisions", "summary"),
               "tasks": ("action items",), "risks": ("risks", "open items")},
        "ja": {"info": ("会議情報",), "decisions": ("主要な決定事項", "要約"),
               "tasks": ("アクションアイテム",), "risks": ("リスク", "要確認")},
    }[lang]
    sections = {"info": [], "decisions": [], "tasks": [], "risks": []}
    current = None
    for raw in str(text).splitlines():
        line = raw.strip()
        heading = re.match(r"^\s*(?:\d+|[IVX]+|[一二三四])[\.、\)]?\s*(.+)", line)
        if heading:
            title = heading.group(1).lower()
            matched = next((key for key, words in keywords.items() if any(word in title for word in words)), None)
            if matched:
                current = matched
                continue
        if current:
            body = line.lstrip("-*• ").strip()
            if body:
                sections[current].append(body)
    if not sections["info"] or not sections["decisions"]:
        return None
    fields = labels["fields"]
    info_values = [labels["none"]] * len(fields)
    for line in sections["info"]:
        for sep in (":", "："):
            if sep in line:
                key, value = line.split(sep, 1)
                key = key.strip().lower()
                for index, field in enumerate(fields):
                    if key == field.lower():
                        info_values[index] = value.strip()
                break
    tasks = []
    for line in sections["tasks"]:
        parts = re.split(r"\s*[|｜]\s*", line)
        if len(parts) >= 3:
            tasks.append({"assignee": parts[0], "due": parts[1], "title": "｜".join(parts[2:])})
        else:
            tasks.append({"assignee": labels["none"], "due": labels["none"], "title": line})
    return {
        "title": info_values[0], "date": info_values[1], "place": info_values[2],
        "chair": info_values[3], "attendees": info_values[4], "owner": info_values[5],
        "decisions": sections["decisions"], "risks": sections["risks"], "tasks": tasks,
    }


def _minutes_localized(meeting, lang, cache_dir=None):
    base = _minutes_base(meeting)
    if lang == "zh":
        return base
    saved = str((meeting.get("translations") or {}).get(lang) or "")
    parsed = _parse_template(saved, lang)
    if parsed:
        # 待辦事項（執行者／期限）永遠用會議目前資料，避免翻譯存檔後期限被改、PDF 還是舊的。
        live_tasks = base["tasks"]
        saved_tasks = parsed.get("tasks") or []
        names = PEOPLE_I18N.get(lang, {})
        titles = None
        if len(saved_tasks) == len(live_tasks):
            titles = [task.get("title") for task in saved_tasks]
        elif live_tasks:
            import ai_service
            titles = ai_service.translate_lines([task.get("title") or "—" for task in live_tasks], lang)
        parsed["tasks"] = [{
            "assignee": names.get(task.get("assignee_key"), task.get("assignee") or "—"),
            "due": task.get("due") or "—",
            "title": titles[index] if titles else task.get("title"),
        } for index, task in enumerate(live_tasks)]
        return parsed
    payload = {
        "title": base["title"], "place": base["place"], "chair": base["chair"], "attendees": base["attendees"],
        "decisions": base["decisions"], "risks": base["risks"], "tasks": [t["title"] for t in base["tasks"]],
    }
    flatten = []
    slots = []
    preset = {}
    none_word = {"en": "None", "ja": "なし"}.get(lang, "—")
    name_map = {"en": {"馬邦德": "Ma Bangde", "鳳梨": "Feng Li", "主管": "Manager"},
                "ja": {"馬邦德": "馬邦徳", "鳳梨": "鳳梨", "主管": "管理者"}}.get(lang, {})

    def local_names(text):
        for source, target in name_map.items():
            text = text.replace(source, target)
        return text.replace("、", ", ") if lang == "en" else text

    def needs_translation(text):
        return any("\u4e00" <= ch <= "\u9fff" for ch in text)

    name_targets = set(name_map.values())

    def is_localized(text):
        if not needs_translation(text):
            return True
        tokens = [t.strip() for t in re.split(r"[、,，/／]", text) if t.strip()]
        return bool(tokens) and all(t in name_targets for t in tokens)

    for key in ("title", "place", "chair", "attendees"):
        if payload[key] and payload[key] != "—":
            value = local_names(payload[key])
            if is_localized(value):
                preset[(key, None)] = value
            else:
                slots.append((key, None)); flatten.append(value)
    for key in ("decisions", "risks"):
        for i, value in enumerate(payload[key]):
            if value == "無":
                preset[(key, i)] = none_word
                continue
            if value == "—":
                continue
            value = local_names(value)
            if is_localized(value):
                preset[(key, i)] = value
            else:
                slots.append((key, i)); flatten.append(value)
    for i, value in enumerate(payload["tasks"]):
        value = local_names(value)
        if is_localized(value):
            preset[("tasks", i)] = value
        else:
            slots.append(("tasks", i)); flatten.append(value)
    cache_file = None
    if cache_dir:
        import hashlib, json as _json
        material = _json.dumps([lang, payload], ensure_ascii=False, sort_keys=True).encode("utf-8")
        cache_dir = Path(cache_dir); cache_dir.mkdir(parents=True, exist_ok=True)
        cache_file = cache_dir / f"minutes-{lang}-{hashlib.sha1(material).hexdigest()[:16]}.json"
        if cache_file.is_file():
            try:
                import json as _json2
                return _json2.loads(cache_file.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                pass
    import ai_service
    translated = ai_service.translate_lines(flatten, lang)
    result = {"title": base["title"], "date": base["date"], "place": base["place"], "chair": base["chair"],
              "attendees": base["attendees"], "owner": base["owner"], "owner_key": base["owner_key"],
              "decisions": list(base["decisions"]), "risks": list(base["risks"]),
              "tasks": [dict(t) for t in base["tasks"]]}
    for (key, index), value in zip(slots, translated):
        if index is None:
            result[key] = value
        elif key == "tasks":
            result["tasks"][index]["title"] = value
        else:
            result[key][index] = value
    for (key, index), value in preset.items():
        if index is None:
            result[key] = value
        elif key == "tasks":
            result["tasks"][index]["title"] = value
        else:
            result[key][index] = value
    names = PEOPLE_I18N.get(lang, {})
    result["owner"] = names.get(base["owner_key"], base["owner"])
    for task in result["tasks"]:
        task["assignee"] = names.get(task.get("assignee_key"), task.get("assignee") or "—")
    if cache_file:
        import json as _json3
        cache_file.write_text(_json3.dumps(result, ensure_ascii=False), encoding="utf-8")
    return result


def translate_minutes_text(zh_text, lang):
    """把繁中公司套版會議紀錄翻成乾淨的英文／日文套版文字（三語版本對話框用；不用 Markdown）。"""
    labels = MINUTES_LABELS.get(lang)
    if not labels or lang == "zh":
        raise ValueError
    parsing = _parse_note_sections(zh_text)
    info = parsing["info"]
    note_lines = [l.strip().lstrip("-*• ").strip() for l in str(zh_text or "").splitlines() if l.strip()]
    decisions = parsing["decisions"] or (note_lines if not parsing["found"] else [])
    risks = parsing["risks"] or []
    tasks = []
    for line in parsing["tasks"]:
        parts = re.split(r"\s*[｜|]\s*", line)
        if len(parts) >= 3:
            tasks.append({"owner": parts[0], "due": parts[1], "title": "｜".join(parts[2:])})
        else:
            tasks.append({"owner": labels["none"], "due": labels["none"], "title": line})
    fields = [info.get("會議名稱") or labels["none"], info.get("會議日期") or labels["none"],
              info.get("地點／形式") or info.get("地點") or info.get("形式") or labels["none"],
              info.get("主持人") or info.get("主席") or labels["none"],
              info.get("與會者") or info.get("與會人員") or labels["none"],
              info.get("紀錄") or labels["none"]]
    name_map = {"en": {"馬邦德": "Ma Bangde", "鳳梨": "Feng Li", "主管": "Manager"},
                "ja": {"馬邦德": "馬邦徳", "鳳梨": "鳳梨", "主管": "管理者"}}[lang]
    none_word = {"en": "None", "ja": "なし"}[lang]

    def local_names(value):
        for source, target in name_map.items():
            value = value.replace(source, target)
        return value.replace("、", ", ") if lang == "en" else value

    targets = set(name_map.values())

    def is_localized(value):
        if not any("\u4e00" <= ch <= "\u9fff" for ch in value):
            return True
        tokens = [t.strip() for t in re.split(r"[、,，/／]", value) if t.strip()]
        return bool(tokens) and all(t in targets for t in tokens)

    flat, slots, preset = [], [], {}

    def add(key, index, value):
        if not value or value == "—":
            preset[(key, index)] = labels["none"]; return
        if value == "無":
            preset[(key, index)] = none_word; return
        if value == "待確認":
            preset[(key, index)] = {"en": "Pending confirmation", "ja": "確認待ち"}[lang]; return
        value = local_names(value)
        if is_localized(value):
            preset[(key, index)] = value
        else:
            slots.append((key, index)); flat.append(value)

    for index, value in enumerate(fields):
        add("fields", index, value)
    for index, value in enumerate(decisions):
        add("decisions", index, value)
    for index, value in enumerate(risks):
        add("risks", index, value)
    for index, task in enumerate(tasks):
        for key in ("owner", "due", "title"):
            add("tasks." + key, index, task[key])
    translated = []
    if flat:
        import ai_service
        translated = ai_service.translate_lines(flat, lang)
    out_fields = list(fields); out_decisions = list(decisions); out_risks = list(risks)
    out_tasks = [dict(t) for t in tasks]
    for (key, index), value in zip(slots, translated):
        if key == "fields": out_fields[index] = value
        elif key == "decisions": out_decisions[index] = value
        elif key == "risks": out_risks[index] = value
        else:
            out_tasks[index][key.split(".", 1)[1]] = value
    for (key, index), value in preset.items():
        if key == "fields": out_fields[index] = value
        elif key == "decisions": out_decisions[index] = value
        elif key == "risks": out_risks[index] = value
        else:
            out_tasks[index][key.split(".", 1)[1]] = value
    sep = ": " if lang == "en" else "："
    lines = [labels["s1"]]
    lines += [f"- {field}{sep}{value}" for field, value in zip(labels["fields"], out_fields)]
    lines += ["", labels["s2"]]
    lines += [f"- {value}" for value in out_decisions] or [f"- {none_word}"]
    lines += ["", labels["s3"]]
    if out_tasks:
        lines += [f"- {t['owner']} | {t['due']} | {t['title']}" for t in out_tasks]
    else:
        lines += [f"- {labels['no_tasks']}"]
    lines += ["", labels["s4"]]
    lines += [f"- {value}" for value in out_risks] or [f"- {none_word}"]
    return "\n".join(lines)


def minutes_html(meeting, today=None, lang="zh", cache_dir=None):
    """公司會議紀錄套版（繁中／英文／日文）：會議資訊、核心決議、待辦表、風險。"""
    labels = MINUTES_LABELS.get(lang, MINUTES_LABELS["zh"])
    data = _minutes_localized(meeting, lang, cache_dir)
    info_html = "".join(f'<tr><th scope="row">{_esc(k)}</th><td>{_esc(v)}</td></tr>'
                        for k, v in zip(labels["fields"],
                                        [data["title"], data["date"], data["place"], data["chair"], data["attendees"], data["owner"]]))
    decisions_html = "".join(f"<li>{_esc(item)}</li>" for item in data["decisions"]) or f"<li>{_esc(labels['none'])}</li>"
    risks_html = "".join(f"<li>{_esc(item)}</li>" for item in data["risks"]) or f"<li>{_esc(labels['none'])}</li>"
    task_rows = "".join(
        f'<tr><td class="nowrap">{index}</td><td>{_esc(t.get("title"))}</td>'
        f'<td class="nowrap">{_esc(t.get("assignee") or labels["none"])}</td>'
        f'<td class="nowrap">{_esc(t.get("due") or labels["none"])}</td></tr>'
        for index, t in enumerate(data["tasks"], 1)) or f'<tr><td colspan="4" class="empty">{_esc(labels["no_tasks"])}</td></tr>'
    if lang == "en":
        foot = (f"Meeting ID: {_esc(meeting.get('id'))} &middot; Version {_esc(meeting.get('version') or 1)} &middot; Generated: {_now()} &middot; "
                "Produced by Taike Workbench using the company minutes template; please verify before official sign-off.")
    elif lang == "ja":
        foot = (f"会議番号：{_esc(meeting.get('id'))} ・ 第 {_esc(meeting.get('version') or 1)} 版 ・ 作成日時：{_now()} ・ "
                "本会議録は台科電ワークベンチが会社の会議録テンプレートで作成しました。正式承認前に内容をご確認ください。")
    else:
        foot = (f"會議編號：{_esc(meeting.get('id'))} ・ 第 {_esc(meeting.get('version') or 1)} 版 ・ 產生時間：{_now()} ・ "
                "本紀錄依公司會議紀錄套版由臺科電工作台產生，正式送簽前請確認內容。")
    return f"""<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8">
<title>{_esc(labels['title'])}－{_esc(data['title'])}</title><style>{CSS}
table.info {{ margin: 4px 0 10px; }}
table.info th {{ width: 22%; background: #eef4f0; color: #16211c; }}
ul.plain {{ margin: 4px 0 10px; padding-left: 22px; }}
ul.plain li {{ margin: 4px 0; }}
</style></head><body>
<p class="kicker">{_esc(labels['kicker'])}</p>
<h1>{_esc(data['title'])}</h1>
<h2>{_esc(labels['s1'])}</h2>
<table class="info"><tbody>{info_html}</tbody></table>
<h2>{_esc(labels['s2'])}</h2>
<ul class="plain">{decisions_html}</ul>
<h2>{_esc(labels['s3'])}</h2>
<table><thead><tr><th style="width:8%">{_esc(labels['no'])}</th><th>{_esc(labels['task'])}</th><th style="width:16%">{_esc(labels['owner'])}</th><th style="width:18%">{_esc(labels['due'])}</th></tr></thead>
<tbody>{task_rows}</tbody></table>
<h2>{_esc(labels['s4'])}</h2>
<ul class="plain">{risks_html}</ul>
<p class="foot">{foot}</p>
</body></html>"""


def minutes_pdf(meeting, lang="zh", cache_dir=None):
    """產生會議紀錄 PDF（回傳建議檔名與 bytes；不自動寫入資料夾）。"""
    labels = MINUTES_LABELS.get(lang, MINUTES_LABELS["zh"])
    html_text = minutes_html(meeting, lang=lang, cache_dir=cache_dir)
    with tempfile.TemporaryDirectory(prefix="taike-minutes-") as folder:
        output = Path(folder) / "minutes.pdf"
        _render(html_text, output)
        data = output.read_bytes()
    filename = f"會議紀錄_{_safe_name(meeting.get('title'))}_v{meeting.get('version') or 1}_{labels['lang']}.pdf"
    return {"name": filename, "data": data}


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
