"""臺科電工作台自我測試：驗證 AI 回答檢查、啟動紀錄輪替與本機 HTTP 端點。

用法（在專案資料夾）：
    python -B "專案文件\開發與驗收\自我測試.py"
測試只會用暫存資料夾與空閒連接埠，不會動到正式的本機資料。
"""
import json
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

import ai_service  # noqa: E402
import first_setup  # noqa: E402
import http_handler  # noqa: E402
import program_updater  # noqa: E402
import report_pdf  # noqa: E402
import start_workbench  # noqa: E402
import taike_config  # noqa: E402

FAILED = []


def check(name, condition):
    mark = "通過" if condition else "失敗"
    print(f"[{mark}] {name}")
    if not condition:
        FAILED.append(name)


def unit_tests():
    src = "出差住宿每天上限 2,200 元，須經主管核准；三日內檢據報銷。"
    check("回答保留數字與限制詞", ai_service.validate_policy_reply(
        "住宿每天上限 2,200 元，須經主管核准，三日內檢據報銷。", "住宿費怎麼報", [src]))
    check("回答漏掉核准不算通過", not ai_service.validate_policy_reply(
        "住宿每天上限 2,200 元，三日內檢據報銷。", "住宿費怎麼報", [src]))
    check("回答多出數字不算通過", not ai_service.validate_policy_reply(
        "住宿每天上限 2,200 元，須經主管核准，三日內檢據報銷，另補 500 元。", "住宿費怎麼報", [src]))
    check("回答漏掉期限不算通過", not ai_service.validate_policy_reply(
        "住宿每天上限 2,200 元，須經主管核准後報銷。", "住宿費怎麼報", [src]))
    check("回答說依據不足會退回", not ai_service.validate_policy_reply(
        "依據不足。", "住宿費怎麼報", [src]))
    check("潤飾保留數字與限制詞", ai_service.validate_polish(
        "不得申報私人行程，費用需經主管核准，上限 2,200 元。", "不得報私人行程，費用需主管核准，上限2,200元。"))
    check("潤飾改到數字不算通過", not ai_service.validate_polish(
        "不得申報私人行程，費用需經主管核准，上限 3,000 元。", "不得報私人行程，費用需主管核准，上限2,200元。"))

    typhoon = "遇不可抗力天災（如颱風）致班機取消，檢附航空公司延誤或取消證明後，額外滯留期間住宿費得依原上限放寬至 1.5 倍實報實銷。"
    check("問題標題寫 3 倍也不能放行錯答案", not ai_service.validate_policy_reply(
        "依不可抗力天災補充規定，額外滯留期間住宿費得依原上限放寬至 3 倍實報實銷。",
        "颱風多住兩晚，住宿費可以放寬到 3 倍嗎？", [typhoon]))
    check("回答漏掉條文的 1.5 倍不算通過", not ai_service.validate_policy_reply(
        "因颱風班機取消，檢附證明後住宿費得依原上限放寬實報實銷。",
        "颱風多住兩晚可以報嗎？", [typhoon]))
    check("不可抗力不算「不可」限制詞", ai_service.validate_policy_reply(
        "因颱風滯留，檢附航空公司延誤或取消證明後，住宿費得依原上限放寬至 1.5 倍實報實銷。",
        "颱風多住兩晚可以報嗎？", [typhoon]))
    check("潤飾也不能把 3 倍對照條文放行", not ai_service.validate_polish(
        "依不可抗力天災補充規定，住宿費得依原上限放寬至 3 倍實報實銷。",
        "依不可抗力天災補充規定，住宿費得依原上限放寬至 3 倍實報實銷。", [typhoon]))
    check("潤飾維持 1.5 倍可通過", ai_service.validate_polish(
        "依不可抗力天災規定，住宿費得依原上限放寬至 1.5 倍實報實銷。",
        "依不可抗力天災規定，住宿費得依原上限放寬至 1.5 倍實報實銷。", [typhoon]))

    travel_clause = "國內出差單程超過 100 公里者，得搭乘高鐵標準車廂實報實銷；國外航程 6 小時以下一律搭乘經濟艙，6 小時以上經總經理核准得改搭豪華經濟艙。"
    spoken_draft = "呃你有看過友人公司在做豪金倉去搭去到別的地方的嗎我們都馬是做商務場"
    spoken_reply = "國外航程 6 小時以下一律搭乘經濟艙，6 小時以上經總經理核准得改搭豪華經濟艙。"
    check("口語語音草稿整理後可依條文補完整", ai_service.validate_draft_reply(spoken_reply, spoken_draft, [travel_clause]))
    check("草稿整理不可新增條文以外的數字", not ai_service.validate_draft_reply(
        "國外航程 8 小時以下一律搭乘經濟艙，6 小時以上經總經理核准得改搭豪華經濟艙。", spoken_draft, [travel_clause]))
    check("草稿整理不可把條文數字換掉", not ai_service.validate_draft_reply(
        "國外航程 6 小時以下一律搭乘經濟艙，7 小時以上經總經理核准得改搭豪華經濟艙。", spoken_draft, [travel_clause]))
    check("草稿整理不可新增條文沒有的限制詞", not ai_service.validate_draft_reply(
        "國外航程 6 小時以下一律搭乘經濟艙，6 小時以上經總經理核准得改搭豪華經濟艙，必須先申請。", spoken_draft, [travel_clause]))
    check("草稿整理不可憑空多出數字", not ai_service.validate_draft_reply(
        "國外航程 6 小時以下一律搭乘經濟艙，6 小時以上經總經理核准得改搭豪華經濟艙，補助 500 元。", spoken_draft, [travel_clause]))
    travel_snapshot = {"revision": 3, "state": {
        "questions": [{"id": "Q-3", "title": "國外航程剛好 6 小時，可以改搭豪華經濟艙嗎？", "status": "escalated",
                       "context": "下個月要飛倫敦，航程剛好 6 小時，想確認能不能改搭豪華經濟艙。"}],
        "policies": [{"id": "POL-T", "status": "approved", "effective": "2020-01-01", "version": 2,
                      "sections": [{"title": "第一條　高鐵與機票搭乘標準", "text": travel_clause, "page": "1"}]}],
    }}
    travel_payload = {"id": "Q-3", "revision": 3, "original": spoken_draft,
                      "citations": [{"id": "POL-T", "version": 2, "title": "第一條　高鐵與機票搭乘標準",
                                     "text": travel_clause, "page": "1"}]}

    snapshot = {"revision": 1, "state": {
        "questions": [{"id": "Q-1", "title": "出差住宿上限", "status": "review"}],
        "policies": [{"id": "POL-1", "status": "approved", "effective": "2020-01-01",
                      "version": 1, "sections": [{"title": "住宿", "text": src, "page": 1}]}],
    }}
    payload = {"id": "Q-1", "revision": 1, "original": "",
               "citations": [{"id": "POL-1", "version": 1, "title": "住宿", "text": src, "page": 1}]}
    original_complete = ai_service.complete
    try:
        ai_service.complete = lambda prompt, limit=256: "住宿每天上限 2,200 元，須經主管核准，三日內檢據報銷。"
        check("AI 回答合格會直接回覆", ai_service.generate_reply(snapshot, payload).get("reply"))
        ai_service.complete = lambda prompt, limit=256: "住宿每天上限 2,200 元，三日內檢據報銷。"
        check("AI 回答不合格改走條文範本", ai_service.generate_reply(snapshot, payload) == {"insufficient": True})
        ai_service.complete = lambda prompt, limit=256: "原稿潤飾：上限 2,500 元，須經主管核准。"
        check("潤飾改到數字標記 insufficient", ai_service.generate_reply(
            snapshot, {**payload, "original": "上限2,200元，須主管核准。"}).get("insufficient"))
        ai_service.complete = lambda prompt, limit=256: "住宿每天上限 2,200 元，須經主管核准，三日內檢據報銷。"
        check("主管草稿潤飾後也要對條文核對", ai_service.generate_reply(
            snapshot, {**payload, "original": "住宿每天上限 2,200 元，須經主管核准，三日內檢據報銷。"}).get("mode") == "polish")
        ai_service.complete = lambda prompt, limit=256: "住宿每天上限 9,900 元，須經主管核准，三日內檢據報銷。"
        check("主管草稿數字和條文打架會退回", ai_service.generate_reply(
            snapshot, {**payload, "original": "住宿每天上限 9,900 元，須經主管核准，三日內檢據報銷。"}).get("insufficient"))
        bad_question = {**snapshot, "state": {**snapshot["state"],
            "questions": [{"id": "Q-1", "title": "住宿上限是 9,900 元嗎？", "status": "review"}]}}
        ai_service.complete = lambda prompt, limit=256: "住宿每天上限 9,900 元，須經主管核准，三日內檢據報銷。"
        check("問題裡的錯誤數字不能讓 AI 過關", ai_service.generate_reply(bad_question, payload).get("insufficient"))
        captured = {}
        def fake_rewrite(prompt, limit=256):
            captured["prompt"] = prompt
            return spoken_reply
        ai_service.complete = fake_rewrite
        rewritten = ai_service.generate_reply(travel_snapshot, travel_payload)
        check("主管語音草稿會把問題、條文與語音錯字交給 AI 讀懂",
              rewritten.get("mode") == "polish" and rewritten.get("reply") == spoken_reply
              and "豪金倉" in captured["prompt"] and "國外航程剛好 6 小時" in captured["prompt"]
              and "語音" in captured["prompt"])
        ai_service.complete = lambda prompt, limit=256: "國外航程 8 小時以下一律搭乘經濟艙。"
        check("主管草稿整理歪掉數字會被擋下", ai_service.generate_reply(travel_snapshot, travel_payload).get("insufficient"))
        ai_service.complete = lambda prompt, limit=256: spoken_draft
        check("主管草稿整理沒改到會回報 no_change", ai_service.generate_reply(travel_snapshot, travel_payload).get("reason") == "no_change")
        ai_service.complete = lambda prompt, limit=256: "呃你有看過友人公司在做豪金倉去搭去到別的地方的嗎，我們都馬是做商務場。"
        check("只加標點符號不算整理會回報 no_change", ai_service.generate_reply(travel_snapshot, travel_payload).get("reason") == "no_change")

        limit_snapshot = {"revision": 4, "state": {
            "questions": [{"id": "Q-2", "title": "出差遇到颱風班機取消，多住兩晚的住宿費可以報嗎？", "status": "escalated",
                           "context": "出差遇到颱風班機取消，多住兩晚，住宿費超過上限，想確認能不能報。"}],
            "policies": [{"id": "POL-T", "status": "approved", "effective": "2020-01-01", "version": 2,
                          "sections": [{"title": "第四條　不可抗力天災滯留補充規定", "text": typhoon, "page": "4"}]}],
        }}
        limit_draft = "依照不可抗力因素的話正常來說是能夠放寬到1.5倍那如果超過的話呃有上級主管認定來決定說是否放寬，原則上來說超過1.5倍自行吸收"
        limit_payload = {"id": "Q-2", "revision": 4, "original": limit_draft,
                         "citations": [{"id": "POL-T", "version": 2, "title": "第四條　不可抗力天災滯留補充規定",
                                        "text": typhoon, "page": "4"}]}
        bullet_reply = ("1. 適用條件：遇不可抗力天災（如颱風）致班機取消，檢附航空公司延誤或取消證明後。\n"
                        "2. 標準／額度：額外滯留期間住宿費得依原上限放寬至 1.5 倍實報實銷。\n"
                        "3. 超過／例外：超過 1.5 倍自行吸收，原則上由上級主管認定是否放寬。")
        check("條列式草稿回覆有通過檢查（條列編號不算數字）",
              ai_service.validate_draft_reply(bullet_reply, limit_draft, [typhoon]))
        captured = {}
        def fake_bullets(prompt, limit=256):
            captured["prompt"] = prompt
            return bullet_reply
        ai_service.complete = fake_bullets
        bullet_res = ai_service.generate_reply(limit_snapshot, limit_payload)
        check("有上限的草稿會要求 AI 輸出三點條列",
              bullet_res.get("reply") == bullet_reply and "3 點條列" in captured["prompt"]
              and "不可省略" in captured["prompt"])
        ai_service.complete = lambda prompt, limit=256: "1. 適用條件：颱風。\n2. 標準／額度：1.5 倍。"
        check("條列少於三點會被退回", ai_service.generate_reply(limit_snapshot, limit_payload).get("reason") == "bad_format")
        ai_service.complete = lambda prompt, limit=256: (_ for _ in ()).throw(AssertionError("有衝突時不該叫 AI"))
        conflict_res = ai_service.generate_reply(limit_snapshot, {**limit_payload, "original": "最近規定改成2倍了所以如果在2倍以內是可以做實報實銷的"})
        check("草稿寫 2 倍、條文寫 1.5 倍會回報衝突", conflict_res.get("reason") == "conflict"
              and conflict_res.get("conflicts", [{}])[0].get("draft") == "2"
              and conflict_res.get("conflicts", [{}])[0].get("source") == "1.5")
        ai_service.complete = lambda prompt, limit=256: "國外航程 6 小時以下一律搭乘經濟艙，6 小時以上經總經理核准得改搭豪華經濟艙，必須先申請。"
        added_res = ai_service.generate_reply(travel_snapshot, travel_payload)
        check("草稿整理多加上限或限制詞會回報 added_rule", added_res.get("reason") == "added_rule" and added_res.get("detail") == "added_limit")
        ai_service.complete = lambda prompt, limit=256: (
            "会議で納期を確認しました。" if "natural Japanese" in prompt
            else "The meeting confirms the delivery date.")
        translated = ai_service.translate_note("會議確認交期。")
        check("三語翻譯回傳英日套版", "1. Meeting Information" in translated.get("en", "")
              and "The meeting confirms" in translated.get("en", "")
              and "1. 会議情報" in translated.get("ja", "") and "納期" in translated.get("ja", ""))
        try:
            ai_service.translate_note("")
            check("三語翻譯空白會退回", False)
        except ValueError:
            check("三語翻譯空白會退回", True)
    finally:
        ai_service.complete = original_complete

    sample = {"id": "M-1", "title": "測試會議", "date": "2026-12-28", "owner": "ma", "version": 2, "status": "active",
              "note": "一、會議資訊\n- 會議名稱：測試會議\n- 會議日期：2026-12-28\n- 地點／形式：公司／實體\n- 主持人：主管\n- 與會人員：馬邦德、鳳梨\n\n二、核心決議\n- 決議一：先測試\n\n三、待辦事項與期限\n- 馬邦德｜2026-12-30｜整理資料\n\n四、風險與待確認\n- 待確認風險",
              "tasks": [{"title": "整理資料", "assignee": "ma", "due": "2026-12-30", "status": "open"},
                        {"title": "寄通知", "assignee": "feng", "due": "2026-12-31", "status": "open"}]}
    minutes = report_pdf.minutes_html(sample)
    check("會議紀錄套版含四段與兩筆待辦", all(word in minutes for word in
        ("一、會議資訊", "二、核心決議", "三、待辦事項與期限", "四、風險與待確認",
         "決議一：先測試", "整理資料", "寄通知", "馬邦德", "鳳梨", "2026-12-31")))
    check("一場會議多筆待辦都列進會議紀錄", minutes.count("整理資料") == 1 and minutes.count("寄通知") == 1)
    original_translate = ai_service.translate_lines
    try:
        ai_service.translate_lines = lambda lines, lang: [f"{lang}:{line}" for line in lines]
        english = report_pdf.minutes_html(sample, lang="en")
        check("英文會議紀錄欄位與待辦全部翻譯", all(x in english for x in
            ("Meeting Information", "Key Decisions (Summary)", "Action Items and Due Dates",
             "en:測試會議", "en:整理資料", "en:寄通知", "en:決議一：先測試", "Ma Bangde")))
        japanese = report_pdf.minutes_html(sample, lang="ja")
        check("日文會議紀錄欄位與待辦全部翻譯", all(x in japanese for x in
            ("会議情報", "主要な決定事項（要約）", "アクションアイテムと期限",
             "ja:測試會議", "ja:整理資料", "ja:寄通知", "ja:決議一：先測試")))
        note_en = report_pdf.translate_minutes_text(sample["note"], "en")
        check("三語套版翻譯沒有 Markdown 符號", all(bad not in note_en for bad in ("###", "**", "---")))
        check("三語套版翻譯含四段與待辦", all(x in note_en for x in
            ("1. Meeting Information", "2. Key Decisions (Summary)", "3. Action Items and Due Dates",
             "4. Risks and Open Items", "en:整理資料", "Ma Bangde | 2026-12-30 |")))
        parsed = report_pdf._parse_template(note_en, "en")
        check("儲存的英文三語版本可直接排成 PDF", parsed and parsed["title"] == "en:測試會議"
              and parsed["tasks"][0]["title"] == "en:整理資料" and parsed["decisions"][0] == "en:決議一：先測試")
        note_ja = report_pdf.translate_minutes_text(sample["note"], "ja")
        check("日文三語套版翻譯含四段與待辦", all(x in note_ja for x in
            ("1. 会議情報", "3. アクションアイテムと期限", "ja:整理資料")))
        note_wait = sample["note"].replace("2026-12-30", "待確認")
        check("待確認固定翻成 Pending confirmation／確認待ち",
              "Pending confirmation" in report_pdf.translate_minutes_text(note_wait, "en")
              and "確認待ち" in report_pdf.translate_minutes_text(note_wait, "ja"))
    finally:
        ai_service.translate_lines = original_translate
    saved_en = ("1. Meeting Information\n- Meeting Title: Test\n- Meeting Date: 2026-12-28\n- Location / Format: —\n"
                "- Chair: —\n- Attendees: —\n- Minutes by: Ma Bangde\n\n2. Key Decisions (Summary)\n- Decision\n\n"
                "3. Action Items and Due Dates\n- Feng Li | Pending confirmation | OLD TITLE\n\n4. Risks and Open Items\n- None")
    live_meeting = {"id": "M-2", "title": "t", "date": "2026-12-28", "owner": "ma", "version": 1, "status": "languages",
                    "note": sample["note"], "translations": {"zh": sample["note"], "en": saved_en, "ja": "x"},
                    "tasks": [{"title": "整理資料", "assignee": "ma", "due": "2026-12-30", "status": "open"}]}
    live_html = report_pdf.minutes_html(live_meeting, lang="en")
    check("PDF 待辦期限一律用會議最新資料", "2026-12-30" in live_html and "Pending confirmation" not in live_html
          and "OLD TITLE" in live_html and "Ma Bangde" in live_html)

    with tempfile.TemporaryDirectory() as folder:
        log = Path(folder) / "啟動紀錄.log"
        log.write_bytes(b"x" * 2048)
        start_workbench.rotate_log(log, limit=1024)
        check("啟動紀錄超過上限會輪替", (Path(folder) / "啟動紀錄.log.1").is_file() and not log.exists())
        (Path(folder) / "啟動紀錄.log.1").unlink()
        log.write_bytes(b"y" * 10)
        start_workbench.rotate_log(log, limit=1024)
        check("啟動紀錄很小時不輪替", log.is_file() and not (Path(folder) / "啟動紀錄.log.1").exists())

    check("版本號比較：v1.2 比 v1.1 新", http_handler._version_tuple("v1.2") > http_handler._version_tuple("v1.1"))
    check("版本號比較：v1.10 比 v1.2 新", http_handler._version_tuple("v1.10") > http_handler._version_tuple("v1.2"))
    check("taike_config 有版本與儲存庫", taike_config.VERSION == "1.4" and taike_config.REPO == "d54121330-cloud/taike-workbench")
    check("更新程式可讀到版本號", program_updater._read_version(ROOT) == taike_config.VERSION)
    check("啟動器會依序試 10 個埠", len(start_workbench.candidate_ports()) == 10
          and start_workbench.candidate_ports()[0] == taike_config.PORT
          and start_workbench.candidate_ports()[1] == taike_config.PORT + 1)
    with socket.socket() as busy:
        busy.bind(("127.0.0.1", 0))
        busy.listen(1)
        held = busy.getsockname()[1]
        check("但有程式佔用的埠不算空閒", not start_workbench.port_free(held))
    check("沒人用的埠算空閒", start_workbench.port_free(free_port()))

    # 續傳下載 + 只解壓 ai/ + 排除非 ai 路徑
    import threading
    import zipfile
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    payload_bytes = b"0123456789" * 120000
    seen = {}
    class RangeHandler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass
        def do_GET(self):
            rng = self.headers.get("Range")
            seen["range"] = rng
            if rng and rng.startswith("bytes="):
                start = int(rng.split("=")[1].split("-")[0])
                body = payload_bytes[start:]
                self.send_response(206)
                self.send_header("Content-Range", f"bytes {start}-{len(payload_bytes) - 1}/{len(payload_bytes)}")
            else:
                body = payload_bytes
                self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
    server = ThreadingHTTPServer(("127.0.0.1", free_port()), RangeHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with tempfile.TemporaryDirectory() as folder:
            partial = Path(folder) / "ai.zip.part"
            partial.write_bytes(payload_bytes[:100000])
            first_setup.download(f"http://127.0.0.1:{server.server_port}/ai.zip", partial, "測試", timeout=10)
            check("AI 下載可從中斷處續傳", seen.get("range") == "bytes=100000-" and partial.read_bytes() == payload_bytes)
            archive = Path(folder) / "tiny.zip"
            with zipfile.ZipFile(archive, "w") as zf:
                zf.writestr("ai/ok.txt", "ok")
                zf.writestr("evil.txt", "no")
            first_setup.extract(archive, folder)
            check("只解壓 ai/ 開頭的檔案", (Path(folder) / "ai" / "ok.txt").is_file()
                  and not (Path(folder) / "evil.txt").exists())
            try:
                first_setup.verify(partial, {"file": "測試"})
                rejected = False
            except RuntimeError:
                rejected = True
            check("AI 元件缺檢查碼會拒絕安裝", rejected)
            evil = Path(folder) / "evil.zip"
            with zipfile.ZipFile(evil, "w") as zf:
                zf.writestr("ai/../escape.txt", "no")
            try:
                first_setup.extract(evil, folder)
                blocked = False
            except RuntimeError:
                blocked = True
            check("AI 壓縮檔不可跳脫 ai 資料夾", blocked and not (Path(folder) / "escape.txt").exists())
    finally:
        server.shutdown()
        server.server_close()


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def http_tests():
    port = free_port()
    base = f"http://127.0.0.1:{port}/"
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with tempfile.TemporaryDirectory() as folder:
        process = subprocess.Popen(
            [sys.executable, "-B", str(ROOT / "local_server.py"), "--port", str(port), "--data-dir", folder],
            cwd=str(ROOT), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            ready = False
            for _ in range(50):
                try:
                    with opener.open(base + "api/status", timeout=1) as response:
                        status = json.load(response)
                    ready = True
                    break
                except OSError:
                    time.sleep(0.2)
            check("伺服器可啟動並回報狀態", ready and {"ocr", "ai"} <= set(status))
            check("狀態含版本、語音與啟動時間", status.get("version") == taike_config.VERSION
                  and "speech" in status and "started" in status)
            with opener.open(base + "api/workbench", timeout=5) as response:
                check("可讀取工作台資料", "revision" in json.load(response))
            with opener.open(base, timeout=5) as response:
                check("首頁可開啟", response.status == 200 and b"<!doctype html>" in response.read())
            request = urllib.request.Request(base + "api/workbench", data=b"{}", method="POST",
                                             headers={"Content-Type": "application/json"})
            try:
                opener.open(request, timeout=5)
                blocked = False
            except urllib.error.HTTPError as error:
                blocked = error.code == 403
            check("沒有本機標頭的存檔會被擋下", blocked)
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()


if __name__ == "__main__":
    unit_tests()
    http_tests()
    if FAILED:
        print("未通過：" + "、".join(FAILED))
        sys.exit(1)
    print("全部通過。")
