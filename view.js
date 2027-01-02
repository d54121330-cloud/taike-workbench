(() => {
  const M = globalThis.Taike;
  const localServer = ["http:","https:"].includes(location.protocol) && ["127.0.0.1","localhost","[::1]"].includes(location.hostname);
  const K = globalThis.TaikeKit;
  const { icon, escape, marker, connection, button, linkButton, info, heroView, table, toneMeeting, toneTask, toneQuestion, overdue, stamp, safeStamp, meetingStages, meetingStageRoles, policyStages, policyStageRoles, meetingFlow, policyFlow, positionText, caseFlow, stageCell, policyNext, policyOwner } = K;
  const main = document.querySelector("#main");
  const roleField = document.querySelector("#role");
  const modal = document.querySelector("#modal");
  const nav = document.querySelector("#navigation");
  const toast = document.querySelector("#toast");
  let state, role = "ma", page = "meetings", module = "", timer, opener;
  let storageLabel = "";
  const pageNames = { meetings:"會議與待辦", policies:"規範與問答", documents:"公司規範文檔", notices:"通知", storage:"系統設定" };
  let storageDetails;
  let storageMessage = "";
  function setStorage(details, message = "") {
    storageDetails = details;
    storageMessage = message;
    if (page === "storage") render();
  }
  const statusPolicy = (p) => p.status === "approved"
    ? (M.currentPolicies(state).some(item => M.policyKey(item) === M.policyKey(p)) ? ["生效中","green"]
       : p.effective > M.date ? ["待生效","gray"] : ["歷史版本","gray"])
    : [M.policyStatus[p.status],({review:"blue",draft:"amber",returned:"red"})[p.status] || "gray"];


  /* ── 資料存取 ─────────────────────────────────────────────── */
  function showToast(text) {
    toast.textContent = text;
    toast.classList.add("visible");
    clearTimeout(timer);
    timer = setTimeout(() => toast.classList.remove("visible"), 3200);
  }
  function updateState(next, label = storageLabel) {
    state = next;
    storageLabel = label;
    render();
  }
  function changePage(target) {
    if (["storage","notices"].includes(target)) module = "";
    if (target === "meetings") module = "meetings";
    if (["policies","documents"].includes(target)) module = "policies";
    page = target;
    render();
    main.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
  function changeRole(target) {
    role = target;
    roleField.value = target;
    render();
  }
  function roleNotices() {
    return state.notices.filter(n => n.to === role);
  }
  function moduleNotices() {
    return roleNotices().filter(n => !module || n.area === module);
  }

  /* ── 側邊欄與共用元件 ─────────────────────────────────────── */
  function bars() {
    const meta = { meetings:"calendar", policies:"chat", documents:"book", notices:"bell", storage:"clip" };
    const pages = ["meetings","policies","documents","notices","storage"];
    document.body.dataset.module = module;
    const unreadByArea = { meetings: 0, policies: 0, notices: 0 };
    for (const notice of roleNotices()) if (!notice.read) {
      if (notice.area in unreadByArea) unreadByArea[notice.area]++;
      unreadByArea.notices++;
    }
    nav.innerHTML = pages.map(key => {
      const unread = unreadByArea[key] || 0;
      return `<button type="button" class="nav-button" data-do="nav" data-id="${key}"${key === page ? ' aria-current="page"' : ""}>${icon(meta[key])}<span>${pageNames[key]}</span>${unread ? `<span class="nav-count" aria-label="${unread} 則未讀">${unread}</span>` : ""}</button>`;
    }).join("");
  }
  function metricCards(items, scope = "") {
    return (scope ? `<p class="metric-scope">${escape(scope)}</p>` : "") +
      `<dl class="metric-grid">${items.map(([label, count, tone = ""]) => `<div class="metric-card${tone ? " tone-" + tone : ""}"><dd>${count}</dd><dt>${escape(label)}</dt></div>`).join("")}</dl>`;
  }
  const roleActiveMeetings = () => {
    if (!M.isEmployee(role)) return state.meetings.filter(m => m.status !== "closed");
    return state.meetings.filter(m => m.status !== "closed" && (
      m.owner === role || (m.tasks || []).some(t => t.assignee === role && t.status === "open")
    ));
  };
  const roleArchivedMeetings = () => {
    if (!M.isEmployee(role)) return state.meetings.filter(m => m.status === "closed");
    return state.meetings.filter(m => m.status === "closed" && (
      m.owner === role || (m.tasks || []).some(t => t.assignee === role)
    ));
  };
  function meetingLaneData() {
    const counts = [0,0,0,0,0,0];
    const meetings = roleActiveMeetings();
    const archived = roleArchivedMeetings().length;
    for (const m of meetings) {
      const flow = meetingFlow(m);
      if (!flow.complete) counts[flow.index] = (counts[flow.index] || 0) + 1;
    }
    counts[5] = archived;
    return { counts, archived, total: meetings.length + archived };
  }
  function meetingFlowLane({ single = false } = {}) {
    const data = meetingLaneData();
    const items = meetingStages.map((stage, i) => {
      const count = data.counts[i] || 0;
      return `<li class="rail-step${count ? " has-items" : ""}"><span class="rail-marker"><span class="rail-num">${i + 1}</span></span><strong class="rail-label">${escape(stage)}</strong><span class="rail-by">${escape(meetingStageRoles[i] || "")}</span>${count ? `<span class="rail-count">${count} 場</span>` : ""}</li>`;
    }).join("");
    const head = `<div class="flow-head"><div class="flow-title"><span class="lane-tag lane-meeting">流程一</span><h2>會議與待辦流程</h2></div>${single ? "" : button("進入 →","nav",{id:"meetings"})}</div>`;
    const foot = `共 ${data.total} 場會議・已歸檔 ${data.archived} 場`;
    return `<section class="panel flow-panel flow-meetings${single ? " flow-single" : ""}">${head}<ol class="rail">${items}</ol><div class="flow-foot">${foot}</div></section>`;
  }
  /* ── 各頁面 ──────────────────────────────────────────────── */
  const taskRow = (task, showAssignee = true) => `<tr><td class="row-title">${escape(task.title)}</td>${showAssignee ? `<td class="compact-hide">${escape(M.people[task.assignee].name)}</td>` : ""}<td class="nowrap compact-hide">${escape(task.due)}${overdue(task) ? ' <span class="tag tag-wait">已逾期</span>' : ""}</td><td>${marker(M.taskStatus[task.status],toneTask(task.status))}</td><td>${linkButton("查看","open-task",task.id,task.meetingId)}</td></tr>`;
  function meetingView() {
    const tasks = M.visibleTasks(state,role);
    const employee = M.isEmployee(role);
    const buttons = employee ? button("新增會議","meeting-new",{kind:"primary-button",icon:"plus"})
      : button("匯出 KPI CSV","export",{icon:"down"});
    const activeMeetings = roleActiveMeetings();
    const archivedMeetings = roleArchivedMeetings();
    const workingMeetings = activeMeetings.filter(m => m.status !== "review");
    const waitingMeetings = activeMeetings.filter(m => m.status === "review");
    const doneTasksAll = tasks.filter(t => t.status === "done");
    const submittedTasksAll = tasks.filter(t => t.status === "submitted");
    const metrics = employee
      ? [["現在在處理", workingMeetings.length, "warn"],
         ["等待主管確認", waitingMeetings.length, ""],
         ["已歸檔會議", archivedMeetings.length, "good"]]
      : [["待我核准會議", state.meetings.filter(m => m.status === "review").length, "warn"],
         ["待確認待辦", submittedTasksAll.length, "warn"],
         ["已歸檔會議", archivedMeetings.length, "good"]];
    const ownedRows = employee ? activeMeetings.map(item => {
      const next = ["draft","returned"].includes(item.status) ? "完成複查" : item.status === "languages" ? "填三語版本" : "查看進度";
      return `<tr><td class="row-title">${escape(item.title)}</td><td>${marker(M.meetingStatus[item.status],toneMeeting(item.status))}</td><td>${linkButton(next,"open-meeting",item.id)}</td></tr>`;
    }) : [];
    const ownedList = employee ? `<section class="panel"><div class="panel-header"><h2>我的會議（${activeMeetings.length} 場）</h2></div>${table(["會議","狀態","操作"],ownedRows,"目前沒有需要我處理的會議。")}</section>` : "";
    const hasLateTask = (item) => (item.tasks || []).some(task => overdue(task));
    const hasSubmittedTask = (item) => (item.tasks || []).some(task => task.status === "submitted");
    const readyToArchive = (item) => item.status === "active" && item.tasks?.length && item.tasks.every(task => task.status === "done");
    const managerActionable = activeMeetings.filter(item => item.status === "review" || (item.status === "active" && (hasLateTask(item) || hasSubmittedTask(item) || readyToArchive(item))));
    const managerOthers = activeMeetings.filter(item => !managerActionable.includes(item));
    const managerRows = employee ? [] : managerActionable.map(item => {
      const list = item.tasks || [];
      const done = list.filter(t => t.status === "done").length;
      const submitted = list.filter(t => t.status === "submitted").length;
      const late = list.filter(t => t.status === "open" && t.due && t.due < M.date).length;
      const progress = item.status === "active" ? `${done} / ${list.length} 已確認${submitted ? `・${submitted} 筆待確認` : ""}${late ? `・${late} 筆逾期` : ""}${readyToArchive(item) ? "・可歸檔" : ""}` : "—";
      const action = item.status === "review" ? "審核" : readyToArchive(item) ? "歸檔" : "查看進度";
      return `<tr><td class="row-title">${escape(item.title)}</td><td>${marker(M.meetingStatus[item.status],toneMeeting(item.status))}</td><td class="compact-hide nowrap">${escape(progress)}</td><td>${linkButton(action,"open-meeting",item.id)}</td></tr>`;
    });
    const managerSubmittedPanel = employee ? "" : info("待我確認的待辦", table(["待辦","執行者",["期限"],"狀態","操作"], submittedTasksAll.map(t =>
      `<tr><td class="row-title">${escape(t.title)}</td><td class="compact-hide">${escape(M.people[t.assignee].name)}</td><td class="nowrap compact-hide">${escape(t.due)}</td><td>${marker(M.taskStatus[t.status],toneTask(t.status))}</td><td>${linkButton("確認","open-task",t.id,t.meetingId)}</td></tr>`), "目前沒有待確認的待辦。"));
    const managerList = employee ? "" : `<section class="panel"><div class="panel-header"><h2>需要我處理的會議（${managerActionable.length} 場）</h2></div>${table(["會議","狀態",["待辦進度"],"操作"],managerRows,"目前沒有需要你處理的會議。")}</section>`;
    const otherRows = employee ? [] : managerOthers.map(item => `<tr><td class="row-title">${escape(item.title)}</td><td>${marker(M.meetingStatus[item.status],toneMeeting(item.status))}</td><td>${linkButton("查看","open-meeting",item.id)}</td></tr>`);
    const managerOthersPanel = employee ? "" : `<details class="archive-panel"><summary>其他流程中會議（不需你處理・${managerOthers.length} 場）</summary>${table(["會議","狀態","操作"],otherRows,"目前沒有其他流程中的會議。")}</details>`;
    const archiveRows = archivedMeetings.map(item => `<tr><td class="row-title">${escape(item.title)}</td><td class="compact-hide nowrap">${escape(safeStamp(item.archivedAt))}</td><td>${marker("已歸檔","green")}</td><td>${linkButton("查看","open-meeting",item.id)}</td></tr>`);
    const meetingArchive = `<details class="archive-panel"><summary>歸檔會議（${archivedMeetings.length} 筆已結案）</summary>${searchRow("搜尋歸檔會議…")}${table(["會議",["歸檔時間"],"狀態","操作"],archiveRows,"目前沒有歸檔的會議。")}</details>`;
    const closedMeetingIds = new Set(state.meetings.filter(m => m.status === "closed").map(m => m.id));
    const myOpenTasks = employee ? tasks.filter(t => t.assignee === role && ["open","submitted"].includes(t.status) && !closedMeetingIds.has(t.meetingId)) : [];
    const myDoneTasks = employee ? tasks.filter(t => t.assignee === role && t.status === "done") : [];
    const openPanel = employee ? `<section class="panel"><div class="panel-header"><h2>我的待辦（${myOpenTasks.length} 筆待處理／待確認・${myDoneTasks.length} 筆已完成）</h2></div>${table(["待辦",["期限"],"狀態","操作"],myOpenTasks.map(t => taskRow(t, false)),"目前沒有待處理的待辦。")}</section>` : "";
    const doneArchive = employee ? `<details class="archive-panel"><summary>已完成待辦（${myDoneTasks.length} 筆）</summary>${table(["待辦",["期限"],"狀態","操作"],myDoneTasks.map(t => taskRow(t, false)),"目前沒有已完成的待辦。")}</details>` : "";
    const managerDone = employee ? "" : `<details class="archive-panel"><summary>已完成待辦（${doneTasksAll.length} 筆・僅查看）</summary>${table(["待辦",["執行者"],["期限"],"狀態","操作"],doneTasksAll.map(t => taskRow(t, true)),"目前沒有已完成的待辦。")}</details>`;
    const flowDetails = `<details class="flow-details"><summary>查看流程（會議與待辦 6 站）</summary>${meetingFlowLane({single:true})}</details>`;
    return heroView({ title: employee ? "會議與待辦" : "會議與待辦（主管）", actions:buttons }) +
      metricCards(metrics, "會議") + flowDetails +
      `<div class="stack">${employee ? ownedList + openPanel + doneArchive : managerSubmittedPanel + managerList + managerOthersPanel + managerDone}${meetingArchive}</div>`;
  }
  function policyTable(title, policies, empty, { showStage = true } = {}) {
    const rows = policies.map(p => {
      const flow = policyFlow(p);
      return `<tr><td class="row-title">${escape(p.title)}</td>${showStage ? `<td>${stageCell(policyStages,flow)}</td>` : ""}<td class="compact-hide nowrap">${escape(p.effective)}</td><td>${marker(...statusPolicy(p))}</td><td>${linkButton("查看","open-policy",M.policyKey(p))}</td></tr>`;
    });
    const headers = ["規範"];
    if (showStage) headers.push("流程位置");
    headers.push(["生效日"],"狀態","操作");
    return info(title,table(headers,rows,empty));
  }
  function policyDocumentsView() {
    const active = M.currentPolicies(state);
    const history = state.policies.filter(p => ["approved","retired"].includes(p.status) && p.effective <= M.date && !active.includes(p));
    const articles = list => list.reduce((n, p) => n + (p.sections?.length || 0), 0);
    const activeCount = articles(active), historyCount = articles(history);
    const total = activeCount + (M.isEmployee(role) ? 0 : historyCount);
    return heroView({ title: "公司規範文檔", copy: `目前可查閱 ${total} 條條文（現行 ${activeCount} 條${!M.isEmployee(role) && historyCount ? `、歷史版本 ${historyCount} 條` : ""}）。` }) +
      `<div class="stack">${policyTable(`現行規範（${activeCount} 條）`,active,"目前沒有已生效的規範。",{showStage:false})}${!M.isEmployee(role) && history.length ? policyTable(`歷史版本（${historyCount} 條・已被新版取代）`,history,"",{showStage:false}) : ""}</div>`;
  }
  function groupedQuestions(list) {
    const order = [...M.questionTopics.map(t => t.label), "其他規範"];
    const groups = new Map();
    for (const q of list) {
      const topic = M.questionTopic(state, q);
      if (!groups.has(topic)) groups.set(topic, []);
      groups.get(topic).push(q);
    }
    return [...groups.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  }
  function questionContext(q) {
    return `<div class="q-context"><span class="badge blue">主題：${escape(M.questionTopic(state,q))}</span>` +
      `<span>${escape(q.occurredAt || "未填日期")}</span><span>${escape(q.location || "未填地點")}</span>` +
      (q.context ? `<p><strong>事情由來：</strong>${escape(q.context)}</p>` : "") + `</div>`;
  }
  const questionNewReply = (q) => role === q.author && ["answered","replied"].includes(q.status) &&
    state.notices.some(n => n.to === role && n.area === "policies" && n.code === q.id && !n.read);
  const questionWaitDays = (q) => {
    const raw = q.createdAt || q.history?.[0]?.at || q.occurredAt;
    if (!raw) return 0;
    const startDay = Date.parse(`${M.localDate(raw)}T00:00:00Z`);
    const today = Date.parse(`${M.date}T00:00:00Z`);
    return Math.max(0, Math.round((today - startDay) / 86400000));
  };
  const waitBadge = (q) => {
    const days = questionWaitDays(q);
    return `<span class="badge ${days >= 3 ? "red" : days >= 1 ? "amber" : "gray"}">已等 ${days} 天</span>`;
  };
  const replyKindBadge = (q) => q.status === "replied"
    ? marker(q.replyKind === "case" ? "個案核准" : "通則回覆", q.replyKind === "case" ? "amber" : "blue") : "";
  const canCloseQuestion = (q) => ["answered","replied"].includes(q.status) && !q.archivedAt &&
    (role === q.author || role === "manager") &&
    (!q.revisionKey || state.policies.some(p => M.policyKey(p) === q.revisionKey && ["approved","retired"].includes(p.status)));
  function policyView() {
    const employee = M.isEmployee(role);
    if (employee) {
      const rank = q => questionNewReply(q) ? 0 : M.questionPending(q) ? 1 : 2;
      const questions = state.questions.filter(q => q.author === role && !q.archivedAt).sort((a, b) => rank(a) - rank(b));
      const qRows = questions.map(q =>
        `<tr class="${M.questionPending(q) ? "pending-row" : ""}"><td class="row-title">${escape(q.title)}</td><td class="nowrap">${escape(M.questionTopic(state,q))}</td><td>${questionNewReply(q) ? marker("新回覆","amber") + " " : ""}${marker(M.questionStatus[q.status],toneQuestion(q.status))} ${replyKindBadge(q)}</td><td>${linkButton("查看","open-question",q.id)}${canCloseQuestion(q) ? ` ${button("結束","question-archive",{id:q.id,kind:"inline"})}` : ""}</td></tr>`);
      const archivedQuestions = state.questions.filter(q => q.author === role && q.archivedAt);
      const archiveGroups = groupedQuestions(archivedQuestions);
      const archiveBody = archiveGroups.length ? archiveGroups.map(([topic, list]) =>
        `<h3 class="topic-heading">${escape(topic)}（${list.length} 筆）</h3>` + table(["問題","結束時間","狀態","操作"],list.map(q =>
          `<tr><td class="row-title">${escape(q.title)}</td><td class="nowrap">${escape(safeStamp(q.archivedAt))}</td><td>${marker("已結束","green")}</td><td>${linkButton("查看","open-question",q.id)}</td></tr>`),"")).join("") : `<p class="empty">目前沒有已結束的問答。</p>`;
      const questionArchive = `<details class="archive-panel"><summary>已結束問答（${archivedQuestions.length} 筆・依主題）</summary>${searchRow("搜尋已結束問答…")}${archiveBody}</details>`;
      const activePolicies = M.currentPolicies(state);
      const policyCount = activePolicies.reduce((n, p) => n + (p.sections?.length || 0), 0);
      const ownPolicies = state.policies.filter(p => p.owner === role && ["draft","returned","review"].includes(p.status));
      const ownRows = ownPolicies.map(p => `<tr><td class="row-title">${escape(p.title)}</td><td class="compact-hide nowrap">${escape(p.effective)}</td><td>${marker(...statusPolicy(p))}</td><td>${linkButton(["draft","returned"].includes(p.status) ? "校對送審" : "查看進度","open-policy",M.policyKey(p))}</td></tr>`);
      const ownPanel = ownPolicies.length ? info("我承辦的規範（草稿／待核准／已退回）",table(["規範",["生效日"],"狀態","操作"],ownRows,"")) : "";
      return `
        <div class="page-head"><div><h1>規範與問答</h1><p>查詢公司規範庫，或提出問題；有明確條文會直接回覆，例外才交主管。</p></div><div class="page-actions">${button("提出問題","ask",{kind:"primary-button",icon:"chat"})}${button("新增規範","policy-new",{icon:"plus"})}</div></div>
        <div class="stack">
          ${info("我的提問",table(["問題","主題","狀態","操作"],qRows,"目前沒有提問。"))}
          ${questionArchive}
          ${ownPanel}
          ${policyTable(`公司規範庫（已生效・${policyCount} 條）`,activePolicies,"目前沒有已生效的規範。",{showStage:false})}
        </div>
      `;
    }
    const escalated = state.questions.filter(M.questionPending);
    const review = state.policies.filter(p => p.status === "review");
    const queueRows = escalated.map(q =>
      `<tr class="pending-row"><td class="row-title">${escape(q.title)}</td><td class="compact-hide nowrap">${escape(M.questionTopic(state,q))}</td><td class="compact-hide">${escape(M.people[q.author].name)}</td><td class="nowrap">${waitBadge(q)}</td><td class="compact-hide">${escape(M.questionSuggestion(state,q).label)}</td><td>${linkButton("審閱並回覆","open-question",q.id)}</td></tr>`);
    const queue = info("待我回覆的問答",table(["問題",["主題"],["提出人"],"已等",["處理建議"],"操作"],queueRows,"目前沒有待回覆的問答。"));
    const pList = policyTable("待我核准的規範", review, "目前沒有待核准的規範。",{showStage:false});
    const answered = state.questions.filter(q => !M.questionPending(q) && !q.archivedAt);
    const answeredRows = answered.map(q =>
      `<tr><td class="row-title">${escape(q.title)}</td><td class="nowrap">${escape(M.questionTopic(state,q))}</td><td>${escape(M.people[q.author].name)}</td><td>${marker(M.questionStatus[q.status],toneQuestion(q.status))} ${replyKindBadge(q)}</td><td>${linkButton("查看","open-question",q.id)}${canCloseQuestion(q) ? ` ${button("結束","question-archive",{id:q.id,kind:"inline"})}` : ""}</td></tr>`);
    const answeredList = answered.length ? `<details class="archive-panel"><summary>已回覆提問（${answered.length} 筆）</summary>${table(["問題","主題","提出人","狀態","操作"],answeredRows,"")}</details>` : "";
    const cases = state.questions.filter(q => q.replyKind === "case" && q.caseRecord);
    const caseRows = cases.map(q =>
      `<tr><td class="nowrap">${escape(safeStamp(q.caseRecord.at))}</td><td class="row-title">${escape(q.title)}</td><td class="nowrap">${escape(M.people[q.author].name)}</td><td class="nowrap">${escape(M.people[q.caseRecord.by]?.name || "主管")}</td><td>${escape(q.caseRecord.reason)}</td><td>${linkButton("查看","open-question",q.id)}</td></tr>`);
    const caseList = cases.length ? info("個案核准紀錄",table(["日期","問題","提問人","主管","理由","操作"],caseRows,"")) : "";
    const archivedQuestions = state.questions.filter(q => q.archivedAt);
    const archiveGroups = groupedQuestions(archivedQuestions);
    const archiveBody = archiveGroups.length ? archiveGroups.map(([topic, list]) =>
      `<h3 class="topic-heading">${escape(topic)}（${list.length} 筆）</h3>` + table(["問題","提出人","結束時間","狀態","操作"],list.map(q =>
        `<tr><td class="row-title">${escape(q.title)}</td><td>${escape(M.people[q.author].name)}</td><td class="nowrap">${escape(safeStamp(q.archivedAt))}</td><td>${marker("已結束","green")}</td><td>${linkButton("查看","open-question",q.id)}</td></tr>`),"")).join("") : `<p class="empty">目前沒有已結束的問答。</p>`;
    const questionArchive = `<details class="archive-panel"><summary>已結束問答（${archivedQuestions.length} 筆・依主題）</summary>${searchRow("搜尋已結束問答…")}${archiveBody}</details>`;
    return `
      <div class="page-head"><div><h1>規範與問答（主管）</h1><p>這裡只顯示需要你判斷的例外問題與待核准規範。</p></div></div>
      <div class="stack">${queue}${pList}${caseList}${answeredList}${questionArchive}</div>
    `;
  }
  function noticeLink(n) {
    return n.code ? linkButton("查看","notice-open",n.id) : "";
  }
  function noticeView() {
    const items = moduleNotices();
    const unreadItems = items.filter(n => !n.read);
    const readItems = items.filter(n => n.read);
    const unreadRows = unreadItems.map(n =>
      `<tr><td class="row-title">${escape(n.title)}</td><td class="compact-hide nowrap">${escape(stamp(n.at))}</td><td>${marker("未讀","blue")}</td><td>${noticeLink(n)} ${linkButton("標為已讀","read-notice",n.id)}</td></tr>`);
    const readRows = readItems.map(n =>
      `<tr><td class="row-title">${escape(n.title)}</td><td class="compact-hide nowrap">${escape(stamp(n.at))}</td><td>${marker("已讀","gray")}</td><td>${noticeLink(n)}</td></tr>`);
    const unread = roleNotices().filter(n => !n.read).length;
    return heroView({ title:"通知", copy: `${unread ? `${unread} 則未讀` : "目前沒有未讀通知"}・只是提醒；回覆與紀錄在規範與問答／會議與待辦` }) +
      info("未讀通知",table(["事項",["時間"],"狀態","操作"],unreadRows,"新通知會出現在這裡。")) +
      (readItems.length ? `<details class="archive-panel"><summary>已讀通知（${readItems.length} 則）</summary>${table(["事項",["時間"],"狀態","操作"],readRows,"")}</details>` : "");
  }
  function storageView() {
    const header = heroView({ title: "系統設定" });
    if (!storageDetails) return header + info("儲存位置", `<p class="empty">${escape(storageMessage || "正在讀取本機路徑…")}</p>`);
    const version = storageDetails.version || "";
    const latest = storageDetails.latest || "";
    const versionNote = storageDetails.newer && latest ? `（有新版本 v${escape(latest)}）` : latest && latest === version ? "（最新）" : "";
    const aiText = storageDetails.ai_text ? "已安裝" : "未安裝";
    const aiSpeech = storageDetails.ai_speech ? "已安裝" : "未安裝";
    const autoUpdate = localStorage.getItem("taike-auto-update") !== "0";
    const versionRows = [
      `<tr><td class="row-title nowrap">程式版本</td><td>v${escape(version)}${versionNote}</td><td>${linkButton("檢查並更新程式","program-update")}</td></tr>`,
      `<tr><td class="row-title nowrap">開機檢查更新</td><td>${autoUpdate ? "開啟（開機時連 GitHub 查新版）" : "關閉（不自動連網）"}</td><td>${button("切換","update-auto",{kind:"inline"})}</td></tr>`,
      `<tr><td class="row-title nowrap">本機 AI・文字模型</td><td>${aiText}（摘要、翻譯、起草）</td><td>缺少時雙擊資料夾的 下載AI元件.cmd</td></tr>`,
      `<tr><td class="row-title nowrap">本機 AI・語音</td><td>${aiSpeech}（錄音轉文字）</td><td></td></tr>`,
    ];
    const rows = [["模擬原檔","samples"],["資料庫","database"],["已匯入附件","attachments"],["完整備份","backups"]].map(([label,key]) =>
      `<tr><td class="row-title nowrap">${label}</td><td class="storage-path">${escape(storageDetails[key])}</td><td>${linkButton("開啟資料夾","storage-open",key)}</td></tr>`);
    const history = Array.isArray(storageDetails.history) ? storageDetails.history : [];
    const historyRows = history.map(item =>
      `<tr><td class="nowrap"><strong>第 ${item.revision} 版</strong></td><td class="nowrap">${escape(safeStamp(item.savedAt))}</td><td>${button("還原此版","storage-restore",{id:item.revision,kind:"inline"})}</td></tr>`);
    return header + info("版本與本機 AI",table(["項目","目前狀況","操作"],versionRows,"")) +
      info("儲存位置",table(["項目","實際路徑","操作"],rows,"")) +
      info("版本歷史（最近 10 版・儲存前自動保留）",table(["版本","保存時間","操作"],historyRows,"目前還沒有舊版本可還原。")) +
      `<div class="panel guide-bottom"><p>錄音與附件存在「本機資料」；「下載完整備份 ZIP」包含資料庫與錄音附件，換電腦還原請解壓回「本機資料」。匯出 JSON 只含文字資料、不含錄音檔。伺服器每天也會自動備份到「完整備份」資料夾（保留 14 天）。有新版時會下載更新檔（約 4–5 MB）並自動重新啟動，已是最新時不會跳提示；測試完可按「回復預設資料」，把會議、規範、問答與通知全部還原成初始的模擬資料。</p><div class="guide-actions">${button("建立伺服器備份","storage-backup",{kind:"primary-button",icon:"down"})}<a class="button secondary" href="/api/storage/export" download>下載完整備份 ZIP</a>${button("匯出 JSON","backup-download")}${button("匯入備份","backup-restore")}${button("回復預設資料","ask-reset",{kind:"danger"})}</div><p role="status" class="storage-message">${escape(storageMessage)}</p></div>`;
  }
  function render() {
    bars();
    const view = { meetings:meetingView, policies:policyView, documents:policyDocumentsView, notices:noticeView, storage:storageView }[page];
    main.innerHTML = `<div class="content">${view()}</div>`;
  }

  /* ── 對話框與表單 ─────────────────────────────────────────── */
  const formError = '<p class="form-error" role="alert"></p>';
  const submit = (label) => `<button type="submit" class="button primary-button">${escape(label)}</button>`;
  const input = (name,label,value = "",extra = "") => `<label>${escape(label)}<input name="${name}" value="${escape(value)}" ${extra}></label>`;
  const area = (name,label,value = "",extra = "") => `<label>${escape(label)}<textarea name="${name}" ${extra}>${escape(value)}</textarea></label>`;
  const form = (name, body, label, id = "", meeting = "") => `<form class="form-stack" data-form="${name}" data-id="${escape(id)}" data-meeting="${escape(meeting)}">${body}${formError}<div class="dialog-actions">${button("取消","close")}${submit(label)}</div></form>`;
  const checkBox = (label) => `<label class="check"><input type="checkbox" name="checked" required><span>${escape(label)}</span></label>`;
  const source = (name,attachment,kind,id) => name ? `<div class="source-file">${icon("file",true)}來源檔 ${escape(name)} ${attachment ? linkButton("下載原件","attachment-"+kind,id) : ""}</div>` : "";
  const timeline = (list, showHeading = true) => list.length ? `${showHeading ? "<h3>處理紀錄</h3>" : ""}<ul class="timeline">${[...list].sort(M.historySort).map(item => `<li>${escape(item.message)}<small>${escape(M.people[item.role]?.title || item.role)} ・${escape(stamp(item.at))}</small></li>`).join("")}</ul>` : "";
  const notice = (copy) => copy ? `<div class="notice">${escape(copy)}</div>` : "";
  const files = '<label>選擇本機來源（選填）<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.wav,.mp3,.m4a,.txt,.md,.json"><small>會議錄音 WAV、MP3、M4A 上限 2 GB；規範掃描檔 PNG、JPG、PDF 上限 10 MB；其他檔案 1 MB。紀要支援文字或 Markdown，規範支援知識庫 JSON。</small></label>';
  const translationView = (meeting) => Object.entries(M.languages)
    .filter(([lang]) => meeting.translations?.[lang] && !(lang === "zh" && meeting.translations.zh === meeting.note))
    .map(([lang,label]) => `<section class="quote"><strong>${label}</strong><p class="preserve-lines">${escape(meeting.translations[lang])}</p></section>`).join("");
  function open(title, subtitle, body) {
    if (!modal.open) opener = document.activeElement;
    modal.innerHTML = `<div class="dialog-top"><div><h2 id="modal-title">${escape(title)}</h2><p>${escape(subtitle)}</p></div><button class="icon-button" type="button" data-do="close" aria-label="關閉">${icon("close")}</button></div><div class="dialog-body">${body}</div>`;
    if (!modal.open) modal.showModal();
    modal.querySelector("input:not([type=hidden]):not([type=file]), textarea, button")?.focus();
  }
  modal.addEventListener("close", () => {
    if (opener?.isConnected) opener.focus();
  });
  modal.addEventListener("click", event => {
    const dismissAi = event.target.closest("[data-do='close-ai']");
    if (dismissAi) {
      event.stopPropagation();
      const wrapper = modal.querySelector("[data-ai-result]");
      if (wrapper) wrapper.hidden = true;
      const status = modal.querySelector("[data-ai-status]");
      if (status) { status.textContent = "已捨棄 AI 建議；可自行撰寫或重新產生。"; status.dataset.aiStatus = "idle"; }
    }
  });

  function minutesTemplateView(meeting, taskList) {
    // 公司會議紀錄套版：一、會議資訊 二、核心決議 三、待辦事項與期限 四、風險與待確認。
    // 紀要若是舊的純文字（沒有四段標題），整段放進「核心決議」；會議資訊用會議欄位補。
    const text = meeting.note || "";
    const heads = {"一":"info","二":"decisions","三":"tasks","四":"risks"};
    const sec = {info:[], decisions:[], risks:[]};
    let current = null, found = false;
    for (const raw of text.split(/\r?\n/)) {
      const hit = raw.match(/^\s*([一二三四])、\s*(.+)/);
      if (hit && heads[hit[1]] && /會議資訊|核心決議|待辦|風險|摘要|決議/.test(hit[2])) { current = heads[hit[1]]; found = true; continue; }
      const line = raw.trim().replace(/^[-*•]\s*/, "").trim();
      if (current && line && sec[current]) sec[current].push(line);
    }
    if (!found) sec.decisions = text.split(/\r?\n/).map(l => l.trim().replace(/^[-*•]\s*/, "")).filter(Boolean);
    const info = {};
    for (const line of sec.info) {
      const m = line.match(/^([^：:]+)[：:]\s*(.*)$/);
      if (m) info[m[1].trim()] = m[2].trim();
    }
    const rows = [
      ["會議名稱", meeting.title],
      ["會議日期", meeting.date || info["會議日期"] || "—"],
      ["地點／形式", info["地點／形式"] || info["地點"] || info["形式"] || "—"],
      ["主持人", info["主持人"] || info["主席"] || "—"],
      ["與會人員", info["與會者"] || info["與會人員"] || "—"],
      ["紀錄", M.people[meeting.owner]?.name || meeting.owner || "—"],
    ];
    const listOf = (items) => items.length
      ? `<ul class="minutes-list">${items.map(x => `<li>${escape(x)}</li>`).join("")}</ul>`
      : "<p class='hint'>—</p>";
    return `<h3>一、會議資訊</h3><table class="minutes-info"><tbody>${rows.map(([k,v]) =>
        `<tr><th scope="row">${escape(k)}</th><td>${escape(v)}</td></tr>`).join("")}</tbody></table>` +
      `<h3>二、核心決議（摘要）</h3>${listOf(sec.decisions)}` +
      `<h3>三、待辦事項與期限</h3>${taskList}` +
      `<h3>四、風險與待確認</h3>${listOf(sec.risks)}`;
  }
  function openMeeting(id) {
    const meeting = M.find(state.meetings,id);
    if (!meeting) return;
    const employee = M.isEmployee(role);
    const isOwner = employee && meeting.owner === role;
    const hasTask = employee && meeting.tasks.some(t => t.assignee === role && t.status !== "planned");
    if (employee && !isOwner && !(hasTask && ["active","closed"].includes(meeting.status))) return;
    const flow = meetingFlow(meeting);
    const flowBox = `<div class="case-compact"><span class="badge ${toneMeeting(meeting.status)}">${escape(M.meetingStatus[meeting.status])}</span><span class="case-position">${escape(positionText(meetingStages, flow, "已歸檔"))}</span></div>`;
    const canEdit = isOwner && ["draft","returned"].includes(meeting.status);
    const canLanguages = isOwner && meeting.status === "languages";
    const canApprove = role === "manager" && meeting.status === "review";
    const visibleMeetingTasks = employee && !isOwner ? meeting.tasks.filter(t => t.assignee === role && t.status !== "planned") : meeting.tasks;
    const list = visibleMeetingTasks.length ? `<ul class="detail-list">${visibleMeetingTasks.map(task => {
      const late = task.status === "open" && task.due && task.due < M.date;
      const remind = role === "manager" && late && (!task.remindedAt || M.localDate(task.remindedAt) !== M.date) ? " " + button("催辦","task-remind",{id:task.id,meeting:meeting.id,kind:"inline"}) : "";
      const viewBtn = task.status !== "planned" && (role === "manager" || task.assignee === role)
        ? linkButton(task.status === "submitted" && role === "manager" ? "確認" : "查看","open-task",task.id,meeting.id) : "";
      return `<li><div><strong>${escape(task.title)}</strong><span>${escape(M.people[task.assignee].name)} ・${escape(task.due || "待確認期限")}${late ? " ・已逾期" : ""}</span></div>${marker(M.taskStatus[task.status],toneTask(task.status))}${viewBtn}${remind}</li>`;
    }).join("")}</ul>` : "<p class='hint'>這次會議沒有待辦。</p>";
    let actions = canEdit ? button("編輯紀要與待辦","meeting-edit",{id}) + button("完成原稿複查","meeting-check",{id,kind:"primary-button"})
      : canLanguages ? button("編輯三語版本","meeting-edit-languages",{id,kind:"primary-button"}) + (M.hasTranslations(meeting) ? button("送主管最終確認","meeting-submit",{id}) : "")
      : canApprove ? button("退回員工","meeting-return",{id,kind:"danger"}) + button("核准並派工","meeting-approve",{id,kind:"primary-button"}) : "";
    if (role === "manager" && meeting.status === "active" && meeting.tasks?.length && meeting.tasks.every(task => task.status === "done")) {
      actions += button("歸檔會議","meeting-archive",{id,kind:"primary-button"});
    }
    if (meeting.status === "closed" && role === "manager") actions += button("匯出歸檔資料","archive-download",{id,icon:"down"});
    if (role === "manager" && localServer && ["active","closed"].includes(meeting.status)) {
      actions += button("產生通知 PDF","meeting-pdf",{id,icon:"down"});
      if (meeting.notice?.at) actions += button("登記已寄出","meeting-sent",{id});
    }
    if (localServer && (role === "manager" || isOwner) && String(meeting.note || "").trim()) {
      if (["draft","returned"].includes(meeting.status) || (meeting.status === "languages" && !M.hasTranslations(meeting))) {
        actions += button("下載繁中會議紀錄 PDF","meeting-minutes",{id,lang:"zh",icon:"down"});
      } else if (["languages","review","active","closed"].includes(meeting.status)) {
        actions += button("下載繁中版 PDF","meeting-minutes",{id,lang:"zh",icon:"down"})
          + button("Download English PDF","meeting-minutes",{id,lang:"en",icon:"down"})
          + button("日本語版PDFをダウンロード","meeting-minutes",{id,lang:"ja",icon:"down"});
      }
    }
    const noticeInfo = meeting.notice ? `<div class="notice">通知 PDF：${meeting.notice.files?.length ? escape(meeting.notice.files.join("、")) : "已產生"}${meeting.notice.sentAt ? ` ・ 已寄出至 ${escape(meeting.notice.sentTo || "")}（${escape(stamp(meeting.notice.sentAt))}）` : " ・ 待寄出"}</div>` : "";
    open(meeting.title,`${meeting.id} ・第 ${meeting.version} 版`,
      flowBox + source(meeting.source,meeting.attachment,"meeting",meeting.id) +
      (meeting.transcript ? `<details><summary>逐字稿（分：秒）</summary><p class="preserve-lines">${escape(meeting.transcript)}</p></details>` : "") +
      notice(meeting.issue) + noticeInfo + minutesTemplateView(meeting, list) + translationView(meeting) +
      (meeting.history.length ? `<details class="history-details"><summary>處理紀錄（${meeting.history.length} 筆）</summary>${timeline(meeting.history, false)}</details>` : "") +
      (actions ? `<div class="dialog-actions">${actions}</div>` : ""));
  }
  function noticeForm(id) {
    const meeting = M.find(state.meetings, id);
    if (role !== "manager" || !meeting) return;
    const to = meeting.notice?.sentTo || "employee@example.com";
    const gmail = "https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(to) +
      "&su=" + encodeURIComponent(`會議通知：${meeting.title}`) +
      "&body=" + encodeURIComponent("您好，附件是本次會議通知 PDF，請查收；寄出前請自行附上產生的 PDF 檔。");
    const fields = input("to","收件信箱",to,'required maxlength="200" type="email"') +
      '<p class="hint">目前寄信由人在已登入的 Gmail 寄出；寄出後回來登記，處理紀錄會留一筆。</p>' +
      `<p class="hint"><a href="${gmail}" target="_blank" rel="noopener">開啟 Gmail 撰寫新信（已帶入收件人與主旨，PDF 請自行附加）</a></p>`;
    open("登記已寄出通知","記錄這次通知 PDF 寄給誰。",form("meeting.sent",fields,"登記已寄出",id));
  }
  function assignmentFields(task = {}) {
    return `<div class="repeat-row" data-item="assignment"><div class="repeat-row-head"><strong>待辦事項</strong>${button("移除此列","remove-row",{kind:"inline"})}</div>
      <input type="hidden" name="task-id" value="${escape(task.id || "")}">
      ${input("task-title","事項",task.title,'required maxlength="120"')}
      ${task.owner ? `<small>原文負責人／部門　${escape(task.owner)}　期限　${escape(task.deadline)}</small>` : ""}
      <div class="form-row"><label>執行者<select name="assignee" required><option value="">請確認執行者</option>${["ma","feng"].map(key => `<option value="${key}"${key === task.assignee ? " selected" : ""}>${M.people[key].name}</option>`).join("")}</select></label>
      ${input("due","期限",task.due,'type="date"')}</div></div>`;
  }
  function editMeeting(id) {
    if (!M.isEmployee(role)) return;
    const data = M.find(state.meetings,id);
    const fields = `<div class="form-row">${input("title","會議名稱",data?.title,'required maxlength="120"')}
      ${input("date","會議日期",data?.date || M.date,'type="date" required')}</div>` + files +
      `<input type="hidden" name="source" value="${escape(data?.source || "")}">` +
      '<progress max="100" hidden aria-label="會議整理進度"></progress><p role="status" class="meeting-progress">匯入筆記或中文錄音後自動整理。請核對未指名的部門與相對期限。</p><details hidden><summary>核對筆記或逐字稿</summary><p class="preserve-lines"></p></details>' +
      area("note","會議紀要",data?.note,'required maxlength="500000"') +
      '<details class="ai-languages" hidden><summary>英文與日文草稿</summary>' + area("en","英文","",'maxlength="500000"') + area("ja","日文","",'maxlength="500000"') + '</details>' +
      `<div class="form-label">待辦指派<div id="repeat">${(data?.tasks || [ {} ]).map(assignmentFields).join("")}</div></div>` +
      `<div>${button("新增一筆待辦","add-task",{icon:"plus"})}</div>`;
    open(data ? "編輯紀要與待辦" : "新增會議","先保存草稿，確認後再送審。",form("meeting.save",fields,"儲存草稿",id));
  }
  function editLanguages(id) {
    const meeting = M.find(state.meetings,id);
    if (!M.isEmployee(role) || meeting?.status !== "languages") return;
    const syncedNote = M.noteWithTasks(meeting.note, meeting.tasks);
    const body = Object.entries(M.languages).map(([key,label]) =>
      area(key,label,key === "zh" ? syncedNote : (meeting.translations?.[key] || ""),'required maxlength="500000" rows="4"')).join("")
      + (localServer ? `<div class="ai-action"><span class="ai-status" data-ai-status="idle" role="status" aria-live="polite">可先寫繁中版本，再按按鈕產生英日文草稿。</span>${button("用本機 AI 產生英日文","meeting-ai-translate",{icon:"translate"})}</div>` : "");
    open("編輯三語版本","繁中欄位會同步更新會議紀要；需要時按按鈕產生英日文草稿，確認語意和日期一致再儲存。",form("meeting.languages",body,"儲存三語版本",id));
  }
  function openTask(id, meetingId) {
    const task = M.visibleTasks(state,role).find(t => t.id === id && t.meetingId === meetingId);
    if (!task) return;
    const parent = M.find(state.meetings, meetingId);
    const canComplete = role === task.assignee && task.status === "open";
    const canApprove = role === "manager" && task.status === "submitted";
    const canRemind = role === "manager" && task.status === "open" && task.due && task.due < M.date && (!task.remindedAt || M.localDate(task.remindedAt) !== M.date);
    const completeForm = canComplete ? form("task.complete", area("note","備註（選填，給主管參考）","",'maxlength="1200" rows="3"'), "送出完成（待主管確認）", id, meetingId) : "";
    const actions = canRemind ? `<div class="dialog-actions">${button("催辦逾期","task-remind",{id,meeting:meetingId,kind:"primary-button"})}</div>` : "";
    const review = canApprove
      ? `<div class="notice">員工已送出完成，請主管確認；確認後才計入 KPI。</div>` +
        `<div class="dialog-actions">${button("確認完成（計入 KPI）","task-approve",{id,meeting:meetingId,kind:"primary-button"})}</div>` +
        form("task.reject", area("reason","退回原因（必填，會通知執行者）","",'required maxlength="500" rows="2"'), "退回重做", id, meetingId)
      : "";
    const note = task.note || task.response || "";
    const meta = `<div class="task-meta-simple"><span class="badge ${toneTask(task.status)}">${escape(M.taskStatus[task.status] || task.status)}</span><span>所屬會議：${escape(task.meetingTitle)}</span><span>執行者：${escape(M.people[task.assignee].name)}</span>${task.due ? `<span>期限：${escape(task.due)}${overdue(task) ? "（已逾期）" : ""}</span>` : ""}</div>`;
    open(task.title, connection(task.meetingTitle, task.id),
      meta +
      (note ? `<div class="quote"><strong>備註</strong><p>${escape(note)}</p></div>` : "") +
      (task.feedback ? notice(task.feedback) : "") +
      timeline(task.history) +
      (parent ? `<p class="task-link">${linkButton("查看所屬會議","open-meeting",meetingId)}</p>` : "") +
      (completeForm || actions || review));
  }
  const getPolicy = (key) => state.policies.find(item => M.policyKey(item) === key);
  function openPolicy(key) {
    const p = getPolicy(key);
    const ownDraft = M.isEmployee(role) && p?.owner === role && ["draft","returned","review"].includes(p.status);
    if (!p || (M.isEmployee(role) && !ownDraft && !M.currentPolicies(state).includes(p))) return;
    let actions = "";
    if (M.isEmployee(role) && ["draft","returned"].includes(p.status)) {
      actions = button("編輯規範","policy-edit",{id:key}) + button("送主管審核","policy-submit",{id:key,kind:"primary-button"});
    } else if (role === "manager" && p.status === "review") {
      actions = button("退回員工","policy-return",{id:key,kind:"danger"}) + button("核准版本","policy-approve",{id:key,kind:"primary-button"});
    } else if (M.isEmployee(role) && M.currentPolicies(state).includes(p) &&
      !state.policies.some(item => item.id === p.id && item.version > p.version)) {
      actions = button("建立修訂版","policy-revise",{id:key});
    }
    const flow = policyFlow(p);
    const flowBox = caseFlow({ kind:"policies", steps:policyStages, states:flow.states,
      title: positionText(policyStages, flow, "已核准"), badge:statusPolicy(p),
      next: policyNext(p), owner: `目前處理者：${policyOwner(p)}` });
    open(p.title,`${p.id} ・第 ${p.version} 版 ・生效日 ${p.effective}`,
      flowBox + source(p.source,p.attachment,"policy",key) +
      notice(p.feedback) + p.sections.map(s => `<div class="quote"><strong>${escape(s.title)}</strong><p>${escape(s.text)}</p><small>第 ${escape(s.page)} 頁</small></div>`).join("") +
      (M.isEmployee(role) ? "" : timeline(p.history)) + (actions ? `<div class="dialog-actions">${actions}</div>` : ""));
  }
  function clauseFields(s = {}) {
    return `<div class="repeat-row" data-item="clause"><div class="repeat-row-head"><strong>條文</strong>${button("移除此列","remove-row",{kind:"inline"})}</div>
      <div class="form-row">${input("section-title","條文標題",s.title,'required maxlength="120"')}${input("page","頁次",s.page || "1",'type="number" min="1" max="9999" required')}</div>
      ${area("section-text","條文內容",s.text,'required maxlength="2000"')}
      ${input("keywords","查詢關鍵字（以逗號分隔）",s.keywords,'maxlength="160"')}</div>`;
  }
  function editPolicy(key) {
    if (!M.isEmployee(role)) return;
    const p = getPolicy(key);
    const fields = `<div class="form-row">${input("title","規範名稱",p?.title,'required maxlength="120"')}
      ${input("effective","生效日",p?.effective || M.date,'type="date" required')}</div>` + files +
      `<input type="hidden" name="source" value="${escape(p?.source || "")}">` +
      (localServer ? `<div>${button("本機辨識掃描檔","recognize",{icon:"file"})}</div><div id="ocr-result" hidden>${area("recognized","OCR 擷取文字",'','rows="5" readonly')}<p class="hint">校對原件後，再將適用文字填入條文。支援 PNG、JPG、PDF（10 MB 內，PDF 最多 10 頁）。</p></div>` : "") +
      `<div id="repeat">${(p?.sections?.length ? p.sections : [{}]).map(clauseFields).join("")}</div>
      <div>${button("新增一條","add-clause",{icon:"plus"})}</div>`;
    open(p ? "編輯規範" : "新增規範","校對原文與生效日後再送主管審核。",form("policy.save",fields,"儲存草稿",key));
  }
  function openQuestion(id, generated) {
    const q = M.find(state.questions,id);
    const publicAnswer = ["answered","replied"].includes(q?.status);
    if (!q || (M.isEmployee(role) && q.author !== role && !publicAnswer)) return;
    const quote = (c) => `<div class="quote"><strong>${escape(c.title)}</strong><p>${escape(c.text)}</p><small>${escape(c.id)} ・第 ${c.version} 版 ・第 ${escape(c.page)} 頁</small></div>`;
    if (role === "manager" && M.questionPending(q)) {
      const suggestion = M.questionSuggestion(state,q);
      const insufficient = !suggestion.citations.length;
      const currentTopic = M.questionTopic(state,q);
      const topicSelect = `<label class="topic-select">主題分類（結束時歸在這個主題底下）<select name="topic">${M.questionTopicLabels().map(label => `<option value="${escape(label)}"${label === currentTopic ? " selected" : ""}>${escape(label)}</option>`).join("")}</select></label>`;
      const citeOptions = M.currentPolicies(state).flatMap(policy => (policy.sections || []).map((section, index) => ({
        key: M.citationKey(policy,section,index),
        citation: {id:policy.id,version:policy.version,page:section.page,title:section.title,text:section.text},
      })));
      const citedKeys = new Set((suggestion.citations || []).map(c => citeOptions.find(o =>
        o.citation.id === c.id && o.citation.version === c.version && o.citation.page === c.page && o.citation.title === c.title)?.key).filter(Boolean));
      const citationRows = citeOptions.map(o =>
        `<label class="cite-item"><input type="checkbox" name="citation" value="${escape(o.key)}"${citedKeys.has(o.key) ? " checked" : ""}><span><strong>${escape(o.citation.title)}</strong><small>${escape(o.citation.id)}・第 ${o.citation.version} 版・第 ${escape(o.citation.page)} 頁</small><em>${escape(o.citation.text.length > 90 ? o.citation.text.slice(0,90) + "…" : o.citation.text)}</em></span></label>`).join("");
      const templates = [
        ["補資料","請補充適用的行程、日期、相關證明與金額，再送人事部（馬邦德）確認；確認前請保留單據。"],
        ["轉人事部","這題需要人事部（馬邦德）確認後回覆，已轉交人事部處理。"],
        ["個案核准","本案經主管個案核准，得依實際情況辦理；此為個案處理，不作為通則。"],
      ];
      const templateRow = templates.map(([label,text]) =>
        `<button type="button" class="button inline template-chip" data-do="reply-template" data-template="${escape(label)}" data-text="${escape(text)}">${escape(label)}</button>`).join("");
      const body = questionContext(q) + topicSelect +
        `<fieldset class="reply-kind"><legend>回覆性質</legend>
          <label class="check"><input type="radio" name="replyKind" value="general" checked><span>通則回覆（依條文，適用所有人）</span></label>
          <label class="check"><input type="radio" name="replyKind" value="case"><span>個案核准（只適用這一件，要寫理由）</span></label>
        </fieldset>
        <label class="case-reason" data-case-reason hidden>個案理由（選「個案核准」時必填）<textarea name="caseReason" maxlength="500" rows="2"></textarea></label>
        ${area("reply","回答草稿","",'required maxlength="8500" rows="6"')}
        <div class="template-row"><span class="hint">常用回覆範本：</span>${templateRow}</div>
        <div class="ai-action"><span class="ai-status" data-ai-status="idle" role="status" aria-live="polite">可先撰寫、套用範本，或讓本機 AI 幫忙。</span>${button("用本機 AI 找條文並起草（約 10～30 秒）","question-ai",{id:q.id,kind:"secondary"})}</div>
        <details class="ai-help"><summary>本機 AI 說明</summary><p>離線文字模型，不用網路、不用金鑰；草稿空白時會依條文起草；你自己寫過草稿（含語音錯字、口語）時，會讀懂意思、修正用詞並依勾選的引用條文整理。遇到上限／放寬題會輸出三點條列；草稿和條文數字衝突時會先停下來問你要怎麼處理。送出仍由主管決定。</p></details>
        <div id="ai-conflict" class="ai-conflict" hidden></div>
        <div class="ai-result" data-ai-result hidden>
          <div class="ai-preview-wrap"><label>AI 建議內容（預覽，點「套用」填入回答草稿）</label><textarea data-ai-preview readonly rows="6"></textarea></div>
          <div class="ai-diff" data-ai-diff hidden></div>
          <div class="ai-sources" data-ai-sources></div>
          <div class="dialog-actions">${button("套用到回答草稿","question-ai-apply",{id:q.id,kind:"primary-button"})}${button("捨棄","close-ai",{kind:"inline"})}</div>
        </div>
        <input type="hidden" name="draftSource" value="主管自行撰寫">
        ${q.revisionKey ? `<p class="hint">已建立關聯修訂案 ${escape(q.revisionKey)}。</p>` : suggestion.proposal ? `<label class="check"><input type="checkbox" name="revision"><span>同時建立規範修訂草稿（新增「航程臨界值處理」）</span></label>` : ""}
        <details class="quote suggest-panel"><summary>處理建議｜${escape(insufficient ? "請交人事部查核" : suggestion.label)}</summary><p>${escape(insufficient ? "尚無足夠依據判定此個案，請交人事部（馬邦德）確認後由主管批審。" : suggestion.reason)}</p></details>
        <details class="quote cite-panel"><summary>引用條文（已選 ${citedKeys.size} 條，展開可勾選要讓 AI 與員工看到的條文）</summary>
          <input type="search" class="cite-search" data-cite-search placeholder="搜尋條文標題、編號或內容…" aria-label="搜尋引用條文" autocomplete="off">
          <div class="cite-picker">${citationRows || '<p class="empty">目前沒有可引用的生效條文。</p>'}</div></details>
      `;
      open(q.title,`審閱問答草稿 ・ ${q.id} ・提問人 ${M.people[q.author].name}`,form("question.confirm",body,"確認並發送",id));
      return;
    }
    const actionButtons = [];
    if (role === "manager" && !q.revisionKey && q.status === "replied" && !q.archivedAt) actionButtons.push(button("建立規範修訂案","question-revision",{id}));
    if (canCloseQuestion(q)) actionButtons.push(button("結束問答","question-archive",{id,kind:"danger"}));
    const action = actionButtons.length ? `<div class="dialog-actions">${actionButtons.join("")}</div>` : "";
    const archivedNotice = q.archivedAt ? `<p class="hint">此提問已於 ${escape(stamp(q.archivedAt))} 結束。</p>` : "";
    const citations = q.citations.length ? `<details class="quote"><summary>引用條文（${q.citations.length} 條）</summary>${q.citations.map(quote).join("")}</details>` : "";
    const history = q.status === "answered" ? "" : (q.history.length ? `<details class="history-details"><summary>處理紀錄（${q.history.length} 筆）</summary>${timeline(q.history, false)}</details>` : "");
    const replyLabel = q.status === "answered" ? "系統依條文自動比對（未經主管確認）"
      : q.replyKind === "case" ? "主管個案核准（僅適用本案）" : "主管通則回覆";
    const caseInfo = q.caseRecord ? `<p class="hint">個案紀錄：${escape(M.people[q.caseRecord.by]?.name || "主管")} ・${escape(stamp(q.caseRecord.at))} ・理由：${escape(q.caseRecord.reason)}</p>` : "";
    open("提問詳情",`${q.id} ・${M.people[q.author].name}${q.replyKind ? ` ・${q.replyKind === "case" ? "個案核准" : "通則回覆"}` : ""}`,
      `<h3>${escape(q.title)}</h3>` + questionContext(q) + `<p>${escape(q.explanation)}</p>` +
      (q.reply ? `<div class="quote"><strong>${replyLabel}</strong><p class="preserve-lines">${escape(q.reply)}</p>${caseInfo}</div>` : "") +
      citations + archivedNotice +
      (q.revisionKey ? `<p>關聯修訂案 ${escape(q.revisionKey)}${!M.isEmployee(role) ? " " + linkButton("查看修訂案","open-policy",q.revisionKey) : ""}</p>` : "") + history + action);
  }
  function openAsk(value = "") {
    if (!M.isEmployee(role)) return;
    const fields = area("title","想問什麼？（一句話寫出問題）",value,'required minlength="4" maxlength="350" rows="3"') +
      area("context","事情由來與經過（發生什麼事、為什麼想問）","",'required minlength="10" maxlength="1200" rows="4" placeholder="例如：下週要到東京出差，主管說可以搭商務艙，想確認公司規定。"') +
      `<div class="form-row"><label>發生日期<input name="occurredAt" type="date" required value="${M.date}"></label><label>地點<input name="location" required minlength="2" maxlength="120" placeholder="例如：東京、台中廠、公司"></label></div>` +
      `<p class="hint">送出後系統會自動分到對應主題（例如出差與交通費），歸檔時就歸在該主題底下；主管也會看到由來、日期與地點。</p>`;
    open("提出規範問題","把問題、由來、發生日期與地點寫清楚，主管才看得懂；AI 會先找生效規範，找不到或存疑時交主管確認。",form("question.ask",fields,"送出問題"));
  }
  function reviewForm(action, id, meeting = "") {
    const styles = {
      "meeting-check": ["完成原稿複查","先確認紀要、負責人與期限，再整理三語版本。",checkBox("我已核對原稿、執行者及期限"),"完成複查"],
      "meeting-submit": ["送主管最終確認","主管會檢查三語定稿並決定是否派工。",checkBox("我已逐一核對三語版本"),"送出審核"],
      "meeting-approve": ["核准並派工","工作會出現在對應員工的待辦清單。",checkBox("我已確認這一版會議紀要及待辦"),"確認核准"],
      "meeting-return": ["退回員工","員工會在原案件看到原因。",area("reason","退回原因","",'required maxlength="800"'),"退回"],
      "policy-submit": ["送主管審核","主管會依這個版次審查。",checkBox("我已核對原件、頁次和生效日"),"送出審核"],
      "policy-approve": ["核准規範版本","到生效日時，員工便可查詢這個版本。",checkBox("我確認條文、頁次及生效日正確"),"確認核准"],
      "policy-return": ["退回規範","員工會在原版本看到原因。",area("reason","退回原因","",'required maxlength="800"'),"退回員工"],
      "policy-revise": ["建立修訂版","另存草稿供員工編輯，送審後才可成為新版本。",checkBox("以既有內容建立下一版"),"建立草稿"],
      "ask-reset": ["回復預設資料","這會用最新的預設模擬資料取代目前所有修改（會議、規範、問答、通知）。",checkBox("我確認要還原模擬資料"),"確認回復"],
    };
    if (!styles[action]) return;
    const [title,subtitle,body,caption] = styles[action];
    open(title,subtitle,form(action === "ask-reset" ? "reset" : action.replace("-","."),body,caption,id,meeting));
  }
  function exportKpi() {
    if (role !== "manager") return;
    const tasks = M.visibleTasks(state,role);
    const rows = [["統計日","派工待辦總數","已完成","逾期未完成"],[M.date,tasks.length,tasks.filter(t => t.status === "done").length,tasks.filter(overdue).length],[],["案件","待辦","執行者","期限","狀態"],...tasks.map(t => [t.meetingTitle,t.title,M.people[t.assignee].name,t.due,M.taskStatus[t.status]])];
    const safeCell = (value) => `"${String(value).replace(/^([=+\-@\r\n\t])/,"'$1").replaceAll('"','""')}"`;
    download("會議待辦-KPI.csv","\ufeff" + rows.map(row => row.map(safeCell).join(",")).join("\r\n"),"text/csv;charset=utf-8");
    showToast("已產生可用 Excel 開啟的 CSV。");
  }
  function download(name,content,type) {
    const url = URL.createObjectURL(new Blob([content],{type}));
    const a = document.createElement("a");
    a.download = name;
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportArchive(id) {
    const meeting = M.find(state.meetings,id);
    if (M.isEmployee(role) || meeting?.status !== "closed") return;
    download(`${id}-歸檔.json`,JSON.stringify(meeting,null,2),"application/json");
    showToast("已匯出會議歸檔資料。");
  }
  function revisionForm(id, prefill = null) {
    const options = M.currentPolicies(state).map(p =>
      `<option value="${escape(M.policyKey(p))}"${prefill?.policyKey === M.policyKey(p) ? " selected" : ""}>${escape(p.title)}</option>`).join("");
    const summary = prefill?.summary ? `<p class="hint">已依主管草稿預填：${escape(prefill.summary)}，員工送審前仍要校對。</p>` : "";
    open("建立規範修訂案","案件會交給員工整理和送審。",form("policy.fromQuestion",
      `<label>修訂對象<select name="policy-key"><option value="">建立全新規範</option>${options}</select></label>${summary}` +
      `<input type="hidden" name="prefill" value="${escape(JSON.stringify(prefill || {}))}">`,"建立草稿",id));
  }
  function backupForm() {
    const file = '<label>工作台備份<input name="backup" type="file" accept=".json,application/json" required></label>';
    open("匯入備份","匯入後會以這份備份取代目前資料。",form("restore-backup",file + checkBox("我確認要還原這份備份"),"確認匯入"));
  }
  function attachment(kind, id) {
    const item = kind === "meeting" ? M.find(state.meetings,id) : getPolicy(id);
    if (!item) return null;
    if (M.isEmployee(role)) {
      if (kind === "meeting") {
        const mine = item.owner === role || (item.tasks || []).some(t => t.assignee === role && t.status !== "planned");
        if (!mine) return null;
      } else if (item.owner !== role && !M.currentPolicies(state).includes(item)) return null;
    }
    return item.attachment;
  }
  function searchRow(placeholder) {
    return `<div class="search-row"><input type="search" id="work-search" class="search-input" placeholder="${escape(placeholder)}" aria-label="${escape(placeholder)}" autocomplete="off"></div>`;
  }
  function searchWork(value, input) {
    const query = value.trim().toLowerCase();
    const scope = input?.closest("details") || main;
    for (const row of main.querySelectorAll("tbody tr")) {
      if (scope !== main && !scope.contains(row)) { row.hidden = false; continue; }
      row.hidden = Boolean(query) && !row.textContent.toLowerCase().includes(query);
    }
  }
  function storageError(message) {
    roleField.disabled = true;
    main.innerHTML = `<div class="content">${heroView({ title:"無法開啟工作台", copy:message })}</div>`;
  }
  globalThis.TaikeView = {
    main, roleField, modal, updateState, storageError, changePage, changeRole, showToast, setStorage,
    openMeeting, openTask, openPolicy, openQuestion, openAsk, editMeeting, editLanguages, editPolicy, noticeForm,
    exportKpi, exportArchive, revisionForm, reviewForm, assignmentFields, clauseFields, backupForm,
    attachment, download, searchWork, currentPage: () => page,
  };
})();