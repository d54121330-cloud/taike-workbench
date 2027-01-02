(() => {
  const M = globalThis.Taike, V = globalThis.TaikeView;
  const {main, roleField, modal, showToast, openMeeting, openTask, openPolicy,
    openQuestion, openAsk, editMeeting, editLanguages, editPolicy, noticeForm, exportKpi, exportArchive,
    revisionForm, reviewForm, assignmentFields, clauseFields} = V;
  const storageKey = "taike-workbench-pilot-v2";
  const localServer = ["http:","https:"].includes(location.protocol) && ["127.0.0.1","localhost","[::1]"].includes(location.hostname);
  const sizeLimit = 1024 * 1024;
  const backupLimit = 64 * sizeLimit;
  let state, revision = 0, role = "ma", busy = false;
  let lastStarted = 0;

  function readLegacy() {
    let raw;
    try {
      raw = localStorage.getItem(storageKey) || localStorage.getItem("taike-workbench-pilot-v1");
    } catch {
      return null;
    }
    return raw ? M.restoreSnapshot(JSON.parse(raw)) : null;
  }

  async function request(options) {
    let response;
    try {
      response = await fetch("/api/workbench", options);
    } catch {
      throw new Error("無法連線到本機工作台。請確認啟動視窗仍開著。");
    }
    if (response.status === 404) throw new Error("請關閉先前的工作台啟動視窗，再重新開啟離線工作台。");
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "本機資料操作失敗。");
    return result;
  }

  async function persist(next) {
    if (localServer) {
      const result = await request({method:"POST",headers:{"Content-Type":"application/json","X-Taike-Local":"save"},
        body:JSON.stringify({revision,state:next})});
      revision = result.revision;
    } else {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        throw new Error("瀏覽器無法儲存變更。請用啟動程式開啟 SQLite 版。");
      }
    }
    state = next;
  }

  async function apply(action, data, message) {
    await persist(M.dispatch(state,role,action,data));
    if (modal.open) modal.close();
    V.updateState(state);
    requestAnimationFrame(() => main.focus());
    if (message) showToast(message);
  }

  function exportBackup() {
    V.download("台科電工作台-完整備份.json",JSON.stringify({format:"taike-workbench",version:1,state}),"application/json");
    showToast("已匯出文字資料 JSON（不含錄音檔；完整備份請到系統設定按「下載完整備份 ZIP」）。");
  }
  const errorMessage = (error, fallback) =>
    error instanceof TypeError ? "無法連線到本機工作台，請確認啟動視窗仍開著。" : (error?.message || fallback);

  function downloadAttachment(kind, id) {
    const file = V.attachment(kind,id);
    if (!file) return;
    if (file.missing || (!file.recording && !file.dataUrl)) {
      showToast("附件檔案已遺失（可能未隨資料一起備份），請重新上傳。");
      return;
    }
    if (file.recording) {
      const link = document.createElement("a");
      link.href = "/api/audio/" + file.recording;
      link.download = file.name;
      link.click();
      return;
    }
    const content = Uint8Array.from(atob(file.dataUrl.split(",")[1]),letter => letter.charCodeAt(0));
    V.download(file.name,content,"application/octet-stream");
  }

  function setVersion(version) {
    if (!version) return;
    const chip = document.querySelector("#app-version");
    if (chip) chip.textContent = "v" + version;
  }
  async function updateAIStatus() {
    const label = document.querySelector("#ai-status");
    if (!localServer) { label.textContent = "本機 AI 未連線"; return; }
    try {
      const response = await fetch("/api/status", {cache:"no-store"});
      const status = await response.json();
      if (status.started) lastStarted = status.started;
      setVersion(status.version);
      label.textContent = status.ai === "busy" ? "本機 AI 處理中"
        : status.ai === "ready" ? (status.speech === "missing" ? "本機 AI 待命（未裝語音）" : "本機 AI 待命")
        : "本機 AI 未安裝";
      label.dataset.state = status.ai;
    } catch {
      label.textContent = "本機 AI 未連線";
      label.dataset.state = "offline";
    }
  }
  updateAIStatus();
  setInterval(updateAIStatus,2500);
  async function checkProgramUpdate() {
    if (!localServer) return;
    try {
      const response = await fetch("/api/program/check", {cache:"no-store"});
      if (!response.ok) return;
      const info = await response.json();
      setVersion(info.current);
      if (info.newer && info.latest) {
        const banner = document.querySelector("#update-banner");
        const text = document.querySelector("#update-text");
        if (banner && text) {
          text.textContent = `有新版本 v${info.latest}（目前 v${info.current}），要更新嗎？`;
          banner.hidden = false;
        }
      }
    } catch { /* 離線或連不到 GitHub 時安靜略過 */ }
  }
  async function waitForRestart(before) {
    const deadline = Date.now() + 45000;
    await new Promise(resolve => setTimeout(resolve, 1200));
    while (Date.now() < deadline) {
      try {
        const response = await fetch("/api/status", {cache:"no-store"});
        if (response.ok) {
          const status = await response.json();
          if (status.started && status.started !== before) return status;
        }
      } catch { /* 舊伺服器已關閉，等新伺服器起來 */ }
      await new Promise(resolve => setTimeout(resolve, 700));
    }
    throw new Error("程式已下載完成，但自動重啟逾時。請關閉工作台後，重新雙擊「啟動離線工作台.cmd」。");
  }
  async function start() {
    roleField.disabled = true;
    try {
      if (!localServer) {
        state = readLegacy() || M.seed();
        V.updateState(state,"瀏覽器資料模式。請用啟動程式開啟 SQLite 版。");
      } else {
        const local = await request();
        revision = local.revision;
        if (local.state) state = M.restoreSnapshot(local.state);
          else await persist(M.seed());
          V.updateState(state,"資料儲存在本機 SQLite。");
      }
      roleField.disabled = false;
      if (localServer && localStorage.getItem("taike-auto-update") !== "0") void checkProgramUpdate();
    } catch (error) {
      V.storageError(error.message);
    }
  }
  function fileData(file) {
    if (file.size > sizeLimit) throw new Error("來源檔大於 1 MB，請改用較小的模擬檔或文字稿。");
    return new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({name:file.name,type:file.type,size:file.size,dataUrl:reader.result});
      reader.onerror = () => reject(new Error("讀取本機來源檔失敗。"));
      reader.readAsDataURL(file);
    });
  }
  async function recognizeImage(action) {
    const target = action.closest("form");
    const file = target.elements.file.files[0];
    const problem = target.querySelector(".form-error");
    if (!file || !/\.(png|jpe?g|pdf)$/i.test(file.name) || file.size > 10 * sizeLimit) {
      problem.textContent = "請先選擇 10 MB 以內的 PNG、JPG 或 PDF 掃描檔。";
      return;
    }
    action.disabled = true;
    problem.textContent = "";
    action.textContent = "辨識中";
    try {
      const response = await fetch("/api/ocr",{method:"POST",headers:{"Content-Type":"application/octet-stream","X-Taike-Local":"scan"},body:file});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (target.isConnected && target.elements.file.files[0] === file) {
        target.elements.recognized.value = data.text;
        target.querySelector("#ocr-result").hidden = false;
        showToast("已完成本機辨識，請核對原件。");
      }
    } catch (error) {
      problem.textContent = error.message || "本機辨識暫時無法使用。";
    } finally {
      action.disabled = false;
      action.textContent = "本機辨識掃描檔";
    }
  }
  const prefixes = { "meeting.save":"已儲存會議草稿。","meeting.check":"原稿已複查，可編輯三語版本。","meeting.languages":"已儲存三語版本。","meeting.submit":"已送主管最終確認。","meeting.approve":"會議已核准，待辦已派工。",
    "meeting.return":"已退回員工。","meeting.archive":"會議已歸檔。","meeting.sent":"已登記寄出通知。","task.complete":"已送出完成，等待主管確認。","task.approve":"已確認完成，計入 KPI。","task.reject":"已退回待辦，通知執行者修改。",
    "policy.save":"已儲存規範草稿。","policy.submit":"已送主管核准。","policy.approve":"已核准規範版本。","policy.return":"已退回員工。","policy.revise":"已建立下一版本草稿。",
    "question.ask":"已收到問題。","question.reply":"已回覆員工。","question.confirm":"已回覆員工。","policy.fromQuestion":"已建立修訂草稿，交給員工。" };
  const readRows = (target, selector, names) => Array.from(target.querySelectorAll(selector), row =>
    Object.fromEntries(Object.entries(names).map(([key,name]) => [key,row.querySelector(`[name="${name}"]`).value])));
  document.addEventListener("submit", async event => {
    const target = event.target;
    if (!state || !target.matches("#modal form")) return;
    event.preventDefault();
    const data = new FormData(target);
    const action = target.dataset.form;
    const id = target.dataset.id;
    const payload = {...Object.fromEntries(data),id,key:id,meeting:target.dataset.meeting,checked:data.has("checked")};
    if (action === "meeting.save" || action === "policy.save") payload.source = data.get("file")?.name || data.get("source");
    if (action === "meeting.save") payload.tasks = readRows(target,'[data-item="assignment"]',{id:"task-id",title:"task-title",assignee:"assignee",due:"due"});
    if (action === "policy.save") payload.sections = readRows(target,'[data-item="clause"]',{title:"section-title",text:"section-text",page:"page",keywords:"keywords"});
    if (action === "policy.fromQuestion") {
      payload.key = data.get("policy-key");
      try { payload.prefill = JSON.parse(data.get("prefill") || "{}"); } catch { payload.prefill = {}; }
    }
    if (action === "question.confirm") {
      payload.revision = data.has("revision");
      payload.citations = [...target.querySelectorAll('input[name="citation"]:checked')].map(input => input.value);
      payload.replyKind = data.get("replyKind") || "general";
      payload.caseReason = data.get("caseReason") || "";
    }
    const submitter = target.querySelector('[type="submit"]');
    if (busy || submitter?.disabled) return;
    busy = true;
    if (submitter) submitter.disabled = true;
    try {
      const file = data.get("file");
      delete payload.file;
      delete payload.recognized;
      if (file?.name) {
        if (target.dataset.recording) {
          payload.attachment = {recording:target.dataset.recording,name:file.name,size:file.size};
          payload.transcript = target.querySelector("details p").textContent;
        } else if (action === "policy.save" && /\.(png|jpe?g|pdf)$/i.test(file.name) && file.size > sizeLimit) {
          payload.attachment = null;
        } else payload.attachment = await fileData(file);
      }
      if (!target.isConnected || !modal.open) return;
      if (action === "reset" || action === "restore-backup") {
        if (!payload.checked) throw new Error("請先勾選確認。");
        let next = M.seed();
        if (action === "restore-backup") {
          const backup = data.get("backup");
          if (!backup?.name || backup.size > backupLimit) throw new Error("請選擇 64 MB 以內的工作台備份。");
          let envelope;
          try { envelope = JSON.parse((await backup.text()).replace(/^\uFEFF/,"")); }
          catch { throw new Error("無法讀取工作台備份。"); }
          if (envelope?.format !== "taike-workbench" || envelope.version !== 1) throw new Error("請選擇從操作教學匯出的完整備份。");
          next = M.restoreSnapshot(envelope.state);
        }
        if (!target.isConnected || !modal.open) return;
        await persist(next);
        modal.close();
        V.updateState(state);
        showToast(action === "reset" ? "已還原模擬資料。" : "已匯入完整備份。");
        return;
      }
      if (action === "question.ask") {
        const similar = M.findSimilarQuestion(state, payload.title, payload.context, role)[0];
        if (similar && window.confirm(`這題和已有提問 ${similar.question.id}「${similar.question.title}」很像（相似度 ${Math.round(similar.similarity * 100)}%）。\n按「確定」直接看那則既有問答；按「取消」仍要提出新問題。`)) {
          modal.close();
          openQuestion(similar.question.id);
          showToast(`已開啟相似問答 ${similar.question.id}。`);
          return;
        }
      }
      await apply(action,payload,prefixes[action]);
      if (action === "question.ask") {
        const asked = state.questions[0];
        openQuestion(asked.id);
        showToast(asked.status === "answered" ? "已依生效條文自動回覆。" : "已送主管確認。");
      }
      if (action === "policy.fromQuestion") {
        showToast("已建立修訂草稿" + (payload.prefill?.to ? `並預填 ${payload.prefill.from} ${payload.prefill.unit} → ${payload.prefill.to} ${payload.prefill.unit}` : "") + "。");
        openQuestion(id);
      }
      if (["meeting.check","meeting.languages","meeting.sent"].includes(action)) openMeeting(id);
    } catch (error) {
      target.querySelector(".form-error").textContent = error.message;
    } finally {
      busy = false;
      if (submitter) submitter.disabled = false;
    }
  });
  function syncQuestionAiLabel() {
    if (!modal.open) return;
    const btn = modal.querySelector('[data-do="question-ai"]');
    const reply = modal.querySelector('form[data-form="question.confirm"] textarea[name="reply"]');
    if (!btn || !reply) return;
    const changed = reply.value.trim() !== String(reply.defaultValue || "").trim();
    btn.textContent = changed ? "用本機 AI 幫我整理成正式回覆" : "用本機 AI 找條文並起草（約 10～30 秒）";
  }
  function toggleCaseReason(form) {
    if (!form) return;
    const box = form.querySelector("[data-case-reason]");
    if (!box) return;
    const isCase = form.querySelector('input[name="replyKind"]:checked')?.value === "case";
    box.hidden = !isCase;
    const input = box.querySelector("textarea");
    if (input) input.required = isCase;
  }
  function selectedQuestionCitations(form) {
    const keys = [...form.querySelectorAll('input[name="citation"]:checked')].map(input => input.value);
    return M.resolveCitationKeys(state, keys);
  }
  function computeDiffOps(before, after) {
    const n = before.length, m = after.length;
    if (!n || !m || n * m > 400000) return null;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        dp[i][j] = before[i] === after[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const ops = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (before[i] === after[j]) { ops.push([0, before[i]]); i += 1; j += 1; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push([-1, before[i]]); i += 1; }
      else { ops.push([1, after[j]]); j += 1; }
    }
    while (i < n) ops.push([-1, before[i++]]);
    while (j < m) ops.push([1, after[j++]]);
    return ops;
  }
  function renderAiDiff(form, before, after) {
    const box = form.querySelector("[data-ai-diff]");
    if (!box) return;
    box.replaceChildren();
    if (!before.trim()) { box.hidden = true; return; }
    box.hidden = false;
    const countBefore = before.replace(/\s/g, "").length, countAfter = after.replace(/\s/g, "").length;
    const pct = countBefore ? Math.round((countAfter - countBefore) / countBefore * 100) : 0;
    const head = document.createElement("div");
    head.className = "ai-diff-head";
    head.textContent = `AI 修改對照：原稿 ${countBefore} 字 → 整理後 ${countAfter} 字（${pct >= 0 ? "+" : ""}${pct}%）；紅色是刪掉、綠色是新增`;
    box.appendChild(head);
    const body = document.createElement("div");
    body.className = "ai-diff-body";
    const ops = computeDiffOps(before, after);
    if (!ops) { body.textContent = after; box.appendChild(body); return; }
    let runType = ops[0][0], runText = "";
    const flush = () => {
      if (!runText) return;
      const el = document.createElement(runType === 0 ? "span" : runType === 1 ? "ins" : "del");
      el.textContent = runText;
      body.appendChild(el);
      runText = "";
    };
    for (const [type, ch] of ops) { if (type !== runType) { flush(); runType = type; } runText += ch; }
    flush();
    box.appendChild(body);
  }
  function hideConflict(form) {
    const box = form.querySelector("#ai-conflict");
    if (!box) return;
    box.hidden = true;
    box.replaceChildren();
  }
  function showConflictCard(form, result, citations) {
    const box = form.querySelector("#ai-conflict");
    const conflict = result.conflicts?.[0];
    if (!box || !conflict) return;
    box.replaceChildren();
    box.hidden = false;
    const cite = citations.find(item => item.text.replace(/,/g, "").includes(String(conflict.source))) || citations[0];
    const prefill = cite ? {
      policyKey: `${cite.id}@${cite.version}`, unit: conflict.unit, from: String(conflict.source),
      to: String(conflict.draft), sectionTitle: cite.title,
      summary: `${cite.title}：${conflict.source} ${conflict.unit} → ${conflict.draft} ${conflict.unit}`,
    } : null;
    modal._conflict = { prefill, conflict, qid: form.dataset.id };
    const title = document.createElement("p");
    title.className = "ai-conflict-title";
    title.textContent = `草稿和引用條文數字不一致：草稿寫 ${conflict.draft} ${conflict.unit}，現行條文寫 ${conflict.source} ${conflict.unit}。`;
    box.appendChild(title);
    const hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = "這題先停下來是對的：請選「依現行條文改寫」、先「建立修訂案」，或用「個案核准」回覆並記錄理由。";
    box.appendChild(hint);
    const row = document.createElement("div");
    row.className = "ai-conflict-actions";
    const addButton = (label, actionKind, className = "secondary") => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `button ${className}`;
      btn.dataset.do = actionKind;
      btn.dataset.id = form.dataset.id || "";
      btn.textContent = label;
      row.appendChild(btn);
    };
    addButton(`依現行條文改寫（${conflict.source} ${conflict.unit}）`, "question-ai-policy", "primary-button");
    if (prefill) addButton(`建立修訂案（${conflict.source}→${conflict.draft} ${conflict.unit}）`, "question-conflict-revise");
    addButton("用個案核准回覆", "question-conflict-case");
    box.appendChild(row);
  }
  async function requestQuestionAi(form, q, policyOnly = false) {
    const reply = form.elements.reply;
    const status = form.querySelector("[data-ai-status]");
    const resultBox = form.querySelector("[data-ai-result]");
    const preview = form.querySelector("[data-ai-preview]");
    const diffBox = form.querySelector("[data-ai-diff]");
    const sourcesBox = form.querySelector("[data-ai-sources]");
    const buttons = [...form.querySelectorAll('[data-do="question-ai"],[data-do="question-ai-policy"]')];
    const say = text => { status.textContent = text; };
    if (!localServer) return say("本機 AI 未連線，仍可直接撰寫並送出。");
    const before = reply.value;
    const pristine = policyOnly || before.trim() === String(reply.defaultValue || "").trim();
    const sentOriginal = pristine ? "" : before.trim();
    if (sentOriginal.length > 1800) return say("AI 整理最多 1,800 字；原稿未變更。");
    const draft = M.questionSuggestion(state, q);
    const citations = selectedQuestionCitations(form);
    hideConflict(form);
    resultBox.hidden = true;
    if (diffBox) { diffBox.hidden = true; diffBox.replaceChildren(); }
    preview.value = "";
    buttons.forEach(btn => { btn.disabled = true; });
    say(policyOnly ? "正在依勾選的現行條文重新改寫，約需 10～30 秒…"
      : pristine ? "正在用本機 AI 依條文起草，約需 10～30 秒…"
      : "正在讀懂你的草稿、修正錯字，並依條文整理成正式回覆（約 10～30 秒）…");
    try {
      const response = await fetch("/api/draft", {method:"POST", headers:{"Content-Type":"application/json","X-Taike-Local":"draft"},
        body: JSON.stringify({id:q.id, revision, citations, original: sentOriginal, fallback: draft.reply || ""})});
      const result = await response.json();
      if (!form.isConnected || !modal.open || role !== "manager") return;
      if (!response.ok || (sentOriginal && result.mode !== "polish")) throw new Error();
      if (result.insufficient || !result.reply) {
        if (result.reason === "conflict") {
          showConflictCard(form, result, citations);
          return say("草稿和引用條文數字不一致，請選下面的處理方式。");
        }
        const messages = {
          no_change: "沒有實質修改（只加標點不算整理）",
          no_sources: "目前沒有勾選可引用的生效條文，請先勾選條文或自行撰寫",
          added_rule: "AI 多加了草稿和條文沒有的規定或數字，已退回",
          bad_format: "AI 這次沒有照三點條列格式輸出，已退回（可再按一次）",
          rewrite_failed: "本機 AI 整理後和條文對不上，已退回",
        };
        return say((messages[result.reason] || "本機 AI 這次沒整理成功") + "；原稿未變更。");
      }
      preview.value = result.reply;
      preview.dataset.original = before;
      preview.dataset.source = result.source_extract ? "處理建議範本（非 AI 推論，待主管確認）"
        : result.mode === "polish" ? "本機 AI 依你的草稿＋引用條文整理（待主管確認）"
        : "本機 AI 依條文起草（待主管確認）";
      if (sentOriginal) renderAiDiff(form, sentOriginal, result.reply);
      if (sourcesBox) sourcesBox.textContent = citations.length
        ? `引用條文（${citations.length} 條）：${citations.map(item => item.title).join("、")}`
        : "沒有勾選引用條文。";
      resultBox.hidden = false;
      say(result.source_extract ? "這題本機 AI 判斷需先釐清條文，已提供處理建議範本；請確認後再決定是否套用。"
        : result.mode === "polish" ? "已讀懂你的草稿並依條文整理；請先看修改對照再決定是否採用。"
        : "已依條文起草；請先比較建議與原稿，再決定是否採用。");
    } catch {
      if (form.isConnected && modal.open) say("本機 AI 暫時無法使用；你的原稿未變更，仍可直接送出。");
    } finally {
      buttons.forEach(btn => { btn.disabled = false; });
    }
  }
  document.addEventListener("keydown", event => {
    if (event.key === "Enter" && event.target.matches?.("[data-cite-search]")) event.preventDefault();
  });
  document.addEventListener("input", event => {
    if (event.target.id === "work-search") V.searchWork(event.target.value, event.target);
    if (event.target.name === "reply") syncQuestionAiLabel();
    if (event.target.matches?.("[data-cite-search]")) {
      const panel = event.target.closest(".cite-panel");
      const query = event.target.value.trim().toLowerCase();
      for (const row of panel?.querySelectorAll(".cite-item") || []) row.hidden = Boolean(query) && !row.textContent.toLowerCase().includes(query);
    }
  });
  document.addEventListener("change",async event => {
    if (event.target.name === "replyKind") toggleCaseReason(event.target.form);
    if (event.target === roleField) {
      if (busy) roleField.value = role;
      else V.changeRole(role = roleField.value);
    }
    if (event.target.name === "file") {
      const target = event.target.form;
      const file = event.target.files?.[0];
      if (!target) return;
      delete target.dataset.recording;
      if (!file) return;
      const problem = target.querySelector(".form-error");
      try {
        const audio = localServer && target.dataset.form === "meeting.save" && /\.(wav|mp3|m4a)$/i.test(file.name);
        const scan = target.dataset.form === "policy.save" && /\.(png|jpe?g|pdf)$/i.test(file.name);
        if (file.size > (audio ? 2**31 : scan ? 10 * sizeLimit : sizeLimit)) throw new Error(audio ? "錄音上限為 2 GB。" : scan ? "規範掃描檔上限為 10 MB。" : "其他附件上限為 1 MB。");
        if (target.dataset.form === "meeting.save" && localServer && /\.(txt|md|wav|mp3|m4a)$/i.test(file.name)) {
          const status = target.querySelector(".meeting-progress");
          status.textContent = "本機 AI 正在整理原文、待辦與三語版本，請稍候…";
          const job = crypto.randomUUID();
          const bar = target.querySelector("progress");
          bar.hidden = false;
          bar.value = 0;
          const timer = setInterval(async () => {
            try {
              const progress = await (await fetch("/api/progress/" + job)).json();
              if (progress.label && !bar.hidden && target.isConnected) {
                bar.value = progress.value;
                status.textContent = progress.label + " · " + progress.value + "%";
              }
            } catch { /* The main request reports connection errors. */ }
          }, 800);
          const controls = Array.from(target.elements).filter(el => !el.disabled);
          controls.forEach(el => el.disabled = true);
          try {
            const response = await fetch("/api/meeting",{method:"POST",headers:{"X-Taike-Local":"meeting","X-Job":job,"X-Source":file.name.split(".").pop().toLowerCase()},body:file});
            const draft = await response.json();
            if (!response.ok || draft.error) throw new Error(draft.error);
            if (!target.isConnected || !modal.open) return;
            const fields = target.elements;
            fields.title.value = draft.title || fields.title.value || file.name.replace(/\.[^.]+$/,"");
            fields.date.value = draft.date || (target.dataset.id ? fields.date.value : "");
            if (draft.recording) target.dataset.recording = draft.recording;
            fields.note.value = draft.note;
            fields.en.value = draft.en;
            fields.ja.value = draft.ja;
            target.querySelector(".ai-languages").hidden = false;
            const original = target.querySelector("details");
            original.hidden = false;
            original.querySelector("p").textContent = draft.original;
            const tasks = draft.tasks.map(task => {
              task.assignee = ["ma","feng"].find(key => M.people[key].name === task.owner);
              return assignmentFields(task);
            });
            const repeat = target.querySelector("#repeat");
            if (!target.dataset.id) repeat.replaceChildren();
            const available = 500 - repeat.children.length;
            repeat.insertAdjacentHTML("beforeend",tasks.slice(0,available).join(""));
            status.textContent = (draft.warning || "已整理三語草稿。") + (target.dataset.id ? "既有待辦已保留，請移除重複項目。" : "") +
              (tasks.length ? "請核對日期、人名與期限。" : "未辨識出明確待辦，請核對原文。") +
              (tasks.length > available ? "超過 500 筆，請另案處理其餘事項。" : "");
          } catch (error) {
            status.textContent = "整理未完成，請重新選檔。";
            throw error;
          } finally {
            clearInterval(timer);
            bar.hidden = true;
            controls.forEach(el => el.disabled = false);
          }
        } else if (target.dataset.form === "meeting.save" && /\.(txt|md)$/i.test(file.name)) {
          const content = await file.text();
          if (!target.isConnected || event.target.files?.[0] !== file) return;
          if (content.length > 3500) throw new Error("紀要欄最多 3,500 字。請貼入要複查的段落。");
          target.elements.note.value = content;
        } else if (target.dataset.form === "policy.save" && /\.json$/i.test(file.name)) {
          const docs = M.parsePolicyFiles(await file.text());
          if (!target.isConnected || event.target.files?.[0] !== file) return;
          if (docs.length > 1) {
            await apply("policy.import", {documents: docs, source: file.name}, `已匯入 ${docs.length} 份規範草稿，請逐一校對送審。`);
            return;
          }
          const parsed = docs[0];
          target.elements.title.value = parsed.title;
          if (parsed.effective) target.elements.effective.value = parsed.effective;
          target.querySelector("#repeat").innerHTML = parsed.sections.map(clauseFields).join("");
        }
        problem.textContent = "";
      } catch (error) {
        problem.textContent = error.message;
        event.target.value = "";
      }
    }
  });
  async function storageRequest(path, method = "GET", payload) {
    const headers = {"X-Taike-Local":"storage"};
    const options = {method, headers};
    if (payload !== undefined) { headers["Content-Type"] = "application/json"; options.body = JSON.stringify(payload); }
    const response = await fetch("/api/storage" + path, options);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "無法完成本機資料操作。");
    return result;
  }
  document.addEventListener("click", async event => {
    const action = event.target.closest("[data-do]");
    if (!action || busy) return;
    const {do:kind,id,meeting} = action.dataset;
    if (kind === "nav") {
      V.changePage(id);
      if (id === "storage") {
        if (!localServer) return V.setStorage(null,"請用「啟動離線工作台.cmd」開啟，才能查看本機路徑。");
        try { V.setStorage(await storageRequest("")); }
        catch { V.setStorage(null,"無法讀取儲存位置。請重新啟動離線工作台。"); }
      }
    }
    else if (kind === "storage-open" || kind === "storage-backup") {
      if (kind === "storage-backup" && role !== "manager") {
        V.showToast("僅主管可建立完整備份。");
        busy = false;
        return;
      }
      busy = true;
      try {
        if (kind === "storage-open") {
          await storageRequest("/open/" + encodeURIComponent(id),"POST");
          V.showToast("已開啟資料夾。");
        } else {
          const result = await storageRequest("/backup","POST");
          V.setStorage(await storageRequest(""),"已建立 " + result.name);
        }
      } catch (error) { V.showToast(error.message); }
      finally { busy = false; }
    }
    else if (kind === "storage-restore") {
      if (role !== "manager") return V.showToast("僅主管可還原舊版本。");
      if (!window.confirm(`要把工作台還原成第 ${id} 版嗎？目前資料會先自動留一份，之後仍可還原。`)) return;
      busy = true;
      try {
        const result = await storageRequest("/history/restore","POST",{revision:Number(id)});
        const local = await request();
        revision = local.revision;
        state = M.restoreSnapshot(local.state);
        V.updateState(state, "已還原舊版本。");
        V.setStorage(await storageRequest(""), `已還原成第 ${id} 版（目前為第 ${result.revision} 版）。`);
        showToast(`已還原成第 ${id} 版。`);
      } catch (error) { V.showToast(error.message); }
      finally { busy = false; }
    }
    else if (kind === "program-update") {
      busy = true;
      showToast("正在從 GitHub 下載最新更新檔（約 4–5 MB）…");
      const before = lastStarted;
      try {
        const response = await fetch("/api/program/update",{method:"POST",headers:{"Content-Type":"application/json","X-Taike-Local":"update"},body:"{}"});
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "無法更新程式。");
        if (!result.count) {
          document.querySelector("#update-banner")?.setAttribute("hidden", "");
          V.setStorage(await storageRequest(""), `目前已經是最新版${result.version ? "（v" + result.version + "）" : ""}。`);
          showToast("已是最新版");
          return;
        }
        const label = result.version ? "v" + result.version : "最新版";
        try { V.setStorage(await storageRequest(""), `已更新 ${result.count} 個檔案，正在重新啟動套用 ${label}…`); } catch { /* 伺服器可能正在重啟 */ }
        showToast(`已更新 ${result.count} 個檔案，正在重新啟動…`);
        await waitForRestart(before);
        location.reload();
      } catch (error) {
        try { V.setStorage(await storageRequest(""), errorMessage(error, "無法更新程式。")); } catch { V.showToast(errorMessage(error, "無法更新程式。")); }
      }
      finally { busy = false; }
    }
    else if (kind === "update-auto") {
      const next = localStorage.getItem("taike-auto-update") === "0" ? "1" : "0";
      localStorage.setItem("taike-auto-update", next);
      showToast(next === "1" ? "已開啟：開機時檢查更新。" : "已關閉：開機不連 GitHub。");
      if (V.currentPage() === "storage") { try { V.setStorage(await storageRequest("")); } catch { /* ignore */ } }
    }
    else if (kind === "update-dismiss") {
      document.querySelector("#update-banner")?.setAttribute("hidden", "");
    }
    else if (kind === "close") modal.close();
    else if (kind === "open-meeting") openMeeting(id);
    else if (kind === "open-task") openTask(id,meeting);
    else if (kind === "open-policy") openPolicy(id);
    else if (kind === "open-question") {
      const q = M.find(state.questions, id);
      const unread = q && M.isEmployee(role) && state.notices.some(n => n.to === role && n.area === "policies" && n.code === id && !n.read);
      if (unread) {
        busy = true;
        try { await apply("question.read", {id}, ""); } catch (error) { showToast(error.message); } finally { busy = false; }
      }
      openQuestion(id);
    }
    else if (kind === "notice-open") {
      const notice = state.notices.find(x => x.id === id);
      if (!notice) return;
      if (!notice.read) {
        busy = true;
        try { await apply("notice.read", {id}, ""); } catch (error) { showToast(error.message); } finally { busy = false; }
      }
      const code = notice.code || "";
      if (code.startsWith("M-")) openMeeting(code);
      else if (code.startsWith("ACT-")) {
        const meeting = state.meetings.find(m => (m.tasks || []).some(t => t.id === code));
        if (meeting) openTask(code, meeting.id);
      } else if (code.startsWith("Q-")) {
        const q = M.find(state.questions, code);
        if (q && M.isEmployee(role) && q.author === role) {
          const unread = state.notices.some(x => x.to === role && x.area === "policies" && x.code === code && !x.read);
          if (unread) { busy = true; try { await apply("question.read", {id: code}, ""); } catch { /* ignore */ } finally { busy = false; } }
        }
        openQuestion(code);
      } else if (code.startsWith("POL-")) {
        const p = state.policies.filter(x => x.id === code).sort((a,b) => b.version - a.version)[0];
        if (p) openPolicy(M.policyKey(p));
      }
    }
    else if (kind === "question-ai" || kind === "question-ai-policy" || kind === "question-ai-apply") {
      const form = action.closest('form[data-form="question.confirm"]');
      const q = M.find(state.questions, form?.dataset.id);
      if (role !== "manager" || !form || !q || !M.questionPending(q)) return;
      const reply = form.elements.reply;
      const status = form.querySelector("[data-ai-status]");
      const resultBox = form.querySelector("[data-ai-result]");
      const preview = form.querySelector("[data-ai-preview]");
      const say = text => { status.textContent = text; };
      if (kind === "question-ai-apply") {
        if (resultBox.hidden || !preview.value) return;
        if (reply.value !== preview.dataset.original) {
          say("回覆已變更。為了保留你的新內容，請重新取得 AI 建議。");
          return;
        }
        reply.value = preview.value;
        form.elements.draftSource.value = preview.dataset.source;
        resultBox.hidden = true;
        hideConflict(form);
        say("已採用建議，仍可修改；不會自動發送。");
        syncQuestionAiLabel();
        reply.focus();
        return;
      }
      await requestQuestionAi(form, q, kind === "question-ai-policy");
    }
    else if (kind === "reply-template") {
      const form = action.closest('form[data-form="question.confirm"]');
      if (!form || role !== "manager") return;
      const reply = form.elements.reply;
      reply.value = action.dataset.text || "";
      reply.dispatchEvent(new Event("input", {bubbles: true}));
      if (action.dataset.template === "個案核准") {
        const radio = form.querySelector('input[name="replyKind"][value="case"]');
        if (radio) radio.checked = true;
        toggleCaseReason(form);
        form.elements.caseReason?.focus();
      } else {
        reply.focus();
      }
    }
    else if (kind === "question-conflict-revise") {
      const info = modal._conflict;
      if (!info?.prefill) return V.showToast("找不到可以預填的條文。");
      revisionForm(id, info.prefill);
    }
    else if (kind === "question-conflict-case") {
      const form = action.closest('form[data-form="question.confirm"]');
      if (!form || role !== "manager") return;
      const radio = form.querySelector('input[name="replyKind"][value="case"]');
      if (radio) radio.checked = true;
      toggleCaseReason(form);
      const reply = form.elements.reply;
      if (!reply.value.trim() || reply.value.trim() === String(reply.defaultValue || "").trim()) {
        reply.value = "本案經主管個案核准，得依實際情況辦理；此為個案處理，不作為通則。";
        reply.dispatchEvent(new Event("input", {bubbles: true}));
      }
      form.elements.caseReason?.focus();
    }
    else if (kind === "meeting-ai-translate") {
      const form = action.closest('form[data-form="meeting.languages"]');
      const status = form?.querySelector("[data-ai-status]");
      const say = text => { if (status) status.textContent = text; };
      if (!form) return;
      const zh = form.elements.zh.value.trim();
      if (!zh) return say("請先填寫繁體中文版本，再用 AI 產生英日文。");
      if (!localServer) return say("本機 AI 未連線，請自行填寫英日文。");
      if (zh.length > 3500) return say("AI 翻譯最多 3,500 字；請分成幾段處理。");
      action.disabled = true;
      say("正在用本機 AI 產生英日文草稿（四段套版＋待辦），約需 20 秒…");
      try {
        const response = await fetch("/api/translate",{method:"POST",headers:{"Content-Type":"application/json","X-Taike-Local":"translate"},body:JSON.stringify({text: zh})});
        const result = await response.json();
        if (!form.isConnected || !modal.open) return;
        if (!response.ok || !result.en || !result.ja) throw new Error();
        form.elements.en.value = result.en;
        form.elements.ja.value = result.ja;
        say("已產生英日文草稿，請核對後再按「儲存三語版本」。");
      } catch {
        if (form.isConnected && modal.open) say("本機 AI 暫時無法使用；你的內容未變更，可自行填寫英日文。");
      } finally {
        action.disabled = false;
      }
    }
    else if (kind === "question-archive") {
      busy = true;
      try { await apply("question.archive",{id},"已結束，可在已結束問答查閱。"); }
      catch (error) { showToast(error.message); }
      finally { busy = false; }
    }
    else if (kind === "task-remind") {
      busy = true;
      try {
        await apply("task.remind",{id,meeting},"已催辦，通知已送給執行者。");
        if (modal.open) modal.close();
        openMeeting(meeting);
      } catch (error) { showToast(error.message); }
      finally { busy = false; }
    }
    else if (kind === "task-approve") {
      if (role !== "manager") return V.showToast("僅主管可確認完成。");
      busy = true;
      try {
        await apply("task.approve",{id,meeting},"已確認完成，計入 KPI。");
        if (modal.open) modal.close();
        openMeeting(meeting);
      } catch (error) { showToast(error.message); }
      finally { busy = false; }
    }
    else if (kind === "meeting-archive") {
      if (role !== "manager") return V.showToast("僅主管可歸檔會議。");
      if (!window.confirm("確定要歸檔這場會議嗎？歸檔後就移到歸檔區。")) return;
      busy = true;
      try { await apply("meeting.archive",{id},"會議已歸檔。"); }
      catch (error) { showToast(error.message); }
      finally { busy = false; }
    }
    else if (kind === "meeting-pdf") {
      if (role !== "manager") return V.showToast("僅主管可產生通知 PDF。");
      busy = true;
      try {
        const response = await fetch("/api/meeting/pdf",{method:"POST",headers:{"Content-Type":"application/json","X-Taike-Local":"pdf"},body:JSON.stringify({id})});
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "無法產生通知 PDF。");
        await apply("meeting.notice",{id,files:result.files.map(file => file.name)},"已產生通知 PDF。");
        openMeeting(id);
        showToast("PDF 已存到 本機資料\\通知PDF");
      } catch (error) { showToast(errorMessage(error, "無法產生通知 PDF。")); }
      finally { busy = false; }
    }
    else if (kind === "meeting-minutes") {
      const lang = action.dataset.lang || "zh";
      const meetingItem = M.find(state.meetings, id);
      if (!meetingItem) return;
      const langLabel = {zh:"繁中", en:"English", ja:"日本語"}[lang] || lang;
      const filename = `會議紀錄_${String(meetingItem.title || "會議").replace(/[\\/:*?"<>|]/g, "_")}_v${meetingItem.version || 1}_${langLabel}.pdf`;
      let handle = null;
      if (window.showSaveFilePicker) {
        try {
          handle = await window.showSaveFilePicker({ suggestedName: filename, types: [{ description: "PDF 文件", accept: { "application/pdf": [".pdf"] } }] });
        } catch (error) {
          if (error.name === "AbortError") return; // 使用者按取消，不存檔
          handle = null;
        }
      }
      busy = true;
      showToast(lang === "zh" ? "正在產生會議紀錄 PDF…" : "正在翻譯並產生 PDF（約 10～30 秒）…");
      try {
        const response = await fetch("/api/meeting/minutes",{method:"POST",headers:{"Content-Type":"application/json","X-Taike-Local":"minutes"},body:JSON.stringify({id, lang})});
        if (!response.ok) {
          const problem = await response.json().catch(() => ({}));
          throw new Error(problem.error || "無法產生會議紀錄 PDF。");
        }
        const blob = await response.blob();
        if (handle) {
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          showToast("已儲存會議紀錄 PDF");
        } else {
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          showToast("已下載到瀏覽器預設下載資料夾：" + filename);
        }
      } catch (error) {
        if (handle?.remove) { try { await handle.remove(); } catch { /* ignore */ } }
        showToast(errorMessage(error, "無法產生會議紀錄 PDF。"));
      } finally { busy = false; }
    }
    else if (kind === "meeting-sent") noticeForm(id);
    else if (kind === "meeting-new" || kind === "meeting-edit") editMeeting(id);
    else if (kind === "meeting-edit-languages") editLanguages(id);
    else if (kind === "policy-new" || kind === "policy-edit") editPolicy(id);
    else if (kind === "ask") openAsk();
    else if (kind === "ask-sample") openAsk(id === "normal" ? "去高雄出差，能搭高鐵嗎？住宿費上限多少？" : "國外航程剛好 6 小時，可以改搭豪華經濟艙嗎？");
    else if (kind === "export") exportKpi();
    else if (kind === "archive-download") exportArchive(id);
    else if (kind === "question-revision") revisionForm(id);
    else if (kind === "backup-download") {
      if (role !== "manager") V.showToast("僅主管可匯出完整備份。"); else exportBackup();
    }
    else if (kind === "backup-restore") {
      if (role !== "manager") V.showToast("僅主管可匯入完整備份。"); else V.backupForm();
    }
    else if (kind.startsWith("attachment-")) downloadAttachment(kind.slice(11),id);
    else if (kind === "read-notice") {
      busy = true;
      try { await apply("notice.read",{id}); }
      catch (error) { showToast(error.message); }
      finally { busy = false; }
    }
    else if (kind === "recognize") void recognizeImage(action);
    else if (kind === "remove-row") action.closest(".repeat-row").remove();
    else if (kind === "add-task" || kind === "add-clause") {
      const repeat = modal.querySelector("#repeat");
      const limit = kind === "add-task" ? 500 : 8;
      if (repeat.children.length >= limit) {
        modal.querySelector(".form-error").textContent = `最多 ${limit} 筆。`;
      } else {
        repeat.insertAdjacentHTML("beforeend",kind === "add-task" ? assignmentFields() : clauseFields());
        repeat.lastElementChild.querySelector("input:not([type=hidden])")?.focus();
      }
    } else reviewForm(kind,id,meeting);
  });

  void start();
})();
