(() => {
  // 共用畫面小工具：圖示、樣式片段、流程站點與下一步文字（不含資料狀態）。
  const M = globalThis.Taike;
  const paths = {
    calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-12 5 2 2 4-4"/>',
    book:'<path d="M12 6a6 6 0 0 0-5-2H3v15h4a6 6 0 0 1 5 2 6 6 0 0 1 5-2h4V4h-4a6 6 0 0 0-5 2zm0 0v15m-6-12h3m6 0h3m-12 4h3m6 0h3"/>',
    help:'<circle cx="12" cy="12" r="9"/><path d="M9.2 9a2.9 2.9 0 0 1 5.6 1c0 1.7-2.8 2.1-2.8 4m0 3h.01"/>',
    layers:'<path d="M12 3 3 8l9 5 9-5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    clip:'<path d="M8 5h8M8 3h8v5H8zM8 5H5v16h14V5h-3M8 12h8m-8 4h6"/>',
    shield:'<path d="M12 22s7-3 7-10V5l-7-2-7 2v7c0 7 7 10 7 10zM8.5 12l2.2 2.2 4.8-4.8"/>',
    task:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 10 1.5 1.5 3-3M13 10h4m-10 6h10"/>',
    time:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
    chat:'<path d="M20 10.5c0 4-3.6 7-8 7H9l-5 3 1.4-5.1A6.4 6.4 0 0 1 4 10.5c0-4 3.6-7 8-7s8 3 8 7zM8 11h8"/>',
    file:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
    down:'<path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    right:'<path d="m10 6 6 6-6 6"/>',
    people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3m2-7a4 4 0 0 1 4 4v3M16 5a3 3 0 0 1 0 6"/>',
    bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    sparkles:'<path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.9 2.3 2.3.9-2.3.9L19 21.4l-.9-2.3-2.3-.9 2.3-.9zM5 3l.6 1.6 1.6.6-1.6.6L5 7.4l-.6-1.6-1.6-.6 1.6-.6z"/>',
    translate:'<path d="M4 5h9M8.5 3v2m2.5 0c0 4-2.2 7-5.5 9m2-6c1.2 2.3 3 4 5.5 5M13 20l3.5-9 3.5 9m-6-3h5"/>',
    chart:'<path d="M4 20V10m6 10V4m6 16v-7m5 7H3"/>',
    scan:'<path d="M4 8V5a1 1 0 0 1 1-1h3m8 0h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3m-8 0H5a1 1 0 0 1-1-1v-3M7 12h10"/>',
    database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    search:'<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
  };
  const icon = (name, small = false) => `<svg class="icon${small ? " small" : ""}" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.file}</svg>`;
  const escape = (input) => String(input ?? "").replace(/[&<>"']/g, char => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;",
  })[char]);
  const marker = (t, tone) => `<span class="badge ${tone}">${escape(t)}</span>`;
  const connection = (a, b) => a + " 的待辦・" + b;
  const button = (caption, action, options = {}) => `<button type="button" class="button ${options.kind || "secondary"}" data-do="${action}"${options.id ? ` data-id="${escape(options.id)}"` : ""}${options.meeting ? ` data-meeting="${escape(options.meeting)}"` : ""}${options.lang ? ` data-lang="${escape(options.lang)}"` : ""}>${options.icon ? icon(options.icon,true) : ""}${escape(caption)}</button>`;
  const linkButton = (caption, action, id, meeting) => button(caption,action,{kind:"inline",id,meeting});
  const info = (title, content, id = "") => `<section class="panel"${id ? ` id="${id}"` : ""}><div class="panel-header"><h2>${escape(title)}</h2></div>${content}</section>`;
  const heroView = ({ title, copy = "", actions = "" }) => `<header class="hero"><div class="hero-copy"><h1>${escape(title)}</h1>${copy ? `<p>${escape(copy)}</p>` : ""}</div>${actions ? `<div class="hero-actions">${actions}</div>` : ""}</header>`;
  const table = (headers, body, empty) => body.length ? `<div class="table-wrap"><table><thead><tr>${headers.map(item => Array.isArray(item) ? `<th class="compact-hide" scope="col">${escape(item[0])}</th>` : `<th scope="col">${escape(item)}</th>`).join("")}</tr></thead><tbody>${body.join("")}</tbody></table></div>` : `<p class="empty">${escape(empty)}</p>`;
  const toneMeeting = (status) => ({draft:"amber",languages:"amber",review:"blue",returned:"red",active:"blue",closed:"green"})[status];
  const toneTask = (status) => ({planned:"gray",open:"amber",submitted:"blue",done:"green"})[status];
  const toneQuestion = (status) => M.questionPending({status}) ? "amber" : "green";
  const overdue = (task) => task.status === "open" && Boolean(task.due) && task.due < M.date;
  const stamp = (iso) => new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(iso));
const safeStamp = (iso) => iso ? stamp(iso) : "—";

  /* ── 台科電流程定義（依 台科電流程.pdf 兩頁） ───────────────────────── */
  const meetingStages = ["轉譯套版","員工複查","三語翻譯","主管核准","執行回報","KPI 歸檔"];
  const meetingStageRoles = ["員工","員工","員工","主管","員工・主管","主管"];
  const policyStages = ["掃描電子化","校對核准","規範資料庫","員工提問","主管回覆","更新規範"];
  const policyStageRoles = ["員工","員工・主管","系統","員工","主管","員工・主管"];
  const stepName = (step) => typeof step === "string" ? step : step.label;
  function statesFor(index, count, { complete = false, returned = false } = {}) {
    return Array.from({length:count}, (_, i) => complete ? "done" : i < index ? "done" : i === index ? (returned ? "returned" : "current") : "todo");
  }
  function meetingFlow(m) {
    const count = meetingStages.length;
    if (m.status === "closed") return { index: 5, states: Array(count).fill("done"), complete: true, returned: false };
    if (["draft","returned"].includes(m.status)) return { index: 1, states: statesFor(1, count, { returned: m.status === "returned" }), complete: false, returned: m.status === "returned" };
    if (m.status === "languages") return { index: 2, states: statesFor(2, count), complete: false, returned: false };
    if (m.status === "review") return { index: 3, states: statesFor(3, count), complete: false, returned: false };
    if (m.status === "active") {
      const tasks = m.tasks || [];
      if (tasks.length && tasks.every(t => t.status === "done")) return { index: 5, states: statesFor(5, count), complete: false, returned: false };
      return { index: 4, states: statesFor(4, count), complete: false, returned: false };
    }
    return { index: 1, states: statesFor(1, count), complete: false, returned: false };
  }
  function policyFlow(p) {
    const count = policyStages.length;
    if (p.status === "approved" || p.status === "retired") return { index: 2, states: statesFor(2, count), complete: false, returned: false };
    if (p.questionId) return { index: 5, states: statesFor(5, count, { returned: p.status === "returned" }), complete: false, returned: p.status === "returned" };
    return { index: 1, states: statesFor(1, count, { returned: p.status === "returned" }), complete: false, returned: p.status === "returned" };
  }
  function positionText(steps, flow, completeLabel = "已完成") {
    if (flow.complete) return `${completeLabel}・${stepName(steps[steps.length - 1])}`;
    return `第 ${flow.index + 1} 站・${stepName(steps[flow.index])}`;
  }
  function stepper(steps, states) {
    return `<ol class="stepper">${steps.map((step, i) => {
      const st = states[i] || "todo";
      const stateText = {done:"已完成", current:"目前步驟", returned:"已退回", todo:"未開始"}[st] || "未開始";
      return `<li class="step is-${st}"${st === "current" || st === "returned" ? ' aria-current="step"' : ""}><span class="step-marker" aria-hidden="true">${st === "done" ? "✓" : i + 1}</span><span class="sr-only">${stateText}：</span><strong class="step-name">${escape(stepName(step))}</strong></li>`;
    }).join("")}</ol>`;
  }
  function caseFlow({ kind, steps, states, title, badge = null, next = "", owner = "" }) {
    const lane = kind === "meetings" ? ["流程一","lane-meeting"] : kind === "tasks" ? ["待辦","lane-meeting"] : ["流程二","lane-policy"];
    const legend = `<div class="case-legend">綠 ✓ ＝ 已完成　橙 ＝ 目前這一站　灰 ＝ 未開始${states.includes("returned") ? "　紅 ＝ 被退回" : ""}</div>`;
    return `<section class="case-flow" aria-label="流程進度">
      <div class="case-flow-top"><span class="lane-tag ${lane[1]}">${lane[0]}</span><strong class="case-flow-title">${escape(title)}</strong>${badge ? marker(badge[0], badge[1]) : ""}</div>
      ${stepper(steps, states)}
      ${legend}
      ${next ? `<div class="next-step"><span class="next-step-tag">下一步</span><p>${escape(next)}</p></div>` : ""}
    </section>`;
  }
  function stageCell(steps, flow, completeLabel = "已完成") {
    return `<div class="stage-cell"><span class="stage-text">${escape(positionText(steps, flow, completeLabel))}</span></div>`;
  }
  function policyNext(p) {
    if (p.status === "draft") return p.questionId ? "員工整理這份修訂草稿，完成後送主管核准。" : "員工校對條文與頁次，完成後送主管核准。";
    if (p.status === "returned") return "員工依退回原因修正後，重新送主管核准。";
    if (p.status === "review") return "主管核准後，版本於生效日開放查詢與 AI 引用。";
    if (p.status === "approved") return p.effective > M.date ? `已核准，將於 ${p.effective} 生效；生效後可供查詢與引用。` : "已生效，可供員工查詢與 AI 引用；必要時由員工建立修訂版。";
    if (p.status === "retired") return "此版本已被新版取代，僅供歷史查閱。";
    return "";
  }
  function policyOwner(p) {
    if (["draft","returned"].includes(p.status)) return "員工";
    if (p.status === "review") return "主管";
    return "已核准";
  }
  globalThis.TaikeKit = { icon, escape, marker, connection, button, linkButton, info, heroView, table, toneMeeting, toneTask, toneQuestion, overdue, stamp, safeStamp, meetingStages, meetingStageRoles, policyStages, policyStageRoles, stepName, statesFor, meetingFlow, policyFlow, positionText, stepper, caseFlow, stageCell, policyNext, policyOwner };
})();
