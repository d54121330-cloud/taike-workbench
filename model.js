(() => {
  const { languages, displayDates, seed } = globalThis.TaikeSeed;
  const date = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format();
  const localDate = (iso) => new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(iso));
  const people = {
    ma: { name: "馬邦德", initials: "馬", title: "人事部員工", unit: "人事部" },
    feng: { name: "鳳梨", initials: "鳳", title: "工程師", unit: "工程部" },
    manager: { name: "主管", initials: "主", title: "主管", unit: "管理部" },

  };
  const meetingStatus = { draft:"待複查", languages:"待三語校對", review:"待最終確認", returned:"已退回", active:"執行中", closed:"已歸檔" };
  const taskStatus = { planned:"待派工", open:"待處理", progress:"進行中（舊）", submitted:"待主管確認", done:"已完成" };
  const policyStatus = { draft:"待校對", review:"待主管核准", returned:"已退回", approved:"已核准", retired:"已被取代" };
  const questionStatus = { review:"待主管確認", answered:"系統自動回覆", escalated:"待主管判斷", replied:"已確認回覆" };
  const questionPending = question => ["review","escalated"].includes(question.status);
  // 提問主題分類：送出時自動歸類，歸檔時就歸到對應的大主題底下。
  const questionTopics = [
    { key:"travel", label:"出差與交通費", policy:"POL-TRV-2026-01",
      words:["出差","差旅","交通","交通費","高鐵","機票","艙等","座艙","經濟艙","豪華經濟艙","商務艙","住宿","住宿費","膳雜費","報帳","報銷","核銷","旅費","颱風","滯留","班機"] },
    { key:"overtime", label:"加班與補休", policy:"POL-HR-2026-01",
      words:["加班","加班費","補休","調休","時數","休完","休畢"] },
    { key:"purchase", label:"採購與核決", policy:"POL-PUR-2026-01",
      words:["採購","請購","比價","報價","詢價","核決","零用金","請款","驗收"] },
    { key:"equipment", label:"設備借用與報修", policy:"POL-EQP-2026-02",
      words:["設備","機台","借用","報修","維修","保養","歸還"] },
    { key:"leave", label:"請假與特休", policy:"POL-LEAVE-2027-01",
      words:["請假","病假","事假","特休","特別休假","年假","休假"] },
  ];
  function questionTopic(state, question) {
    if (question?.topic) return question.topic;
    const text = `${question?.title || ""} ${question?.context || ""}`;
    let best = null, bestScore = 0;
    for (const topic of questionTopics) {
      const score = topic.words.reduce((n, word) => n + (text.includes(word) ? (word.length > 2 ? 2 : 1) : 0), 0);
      if (score > bestScore) { best = topic; bestScore = score; }
    }
    return best ? best.label : "其他規範";
  }
  const questionTopicLabels = () => [...questionTopics.map(topic => topic.label), "其他規範"];

  const find = (list, id) => list.find(entry => entry.id === id);
  const clean = (value) => String(value ?? "").trim();
  const validDate = (value) => /^\d{4}-\d\d-\d\d$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const ensure = (condition, message) => { if (!condition) throw new Error(message); };
  const history = (role, message, at = new Date().toISOString()) => ({ role, message, at });
  const assignment = (id, title, assignee, due, status = "planned") => ({
    id, title, assignee, due, status, response:"", feedback:"", history:[],
  });
  const clause = (title, text, page = "1") => ({ title, text, page });
  const isEmployee = (role) => ["ma","feng"].includes(role);
  const visibleTasks = (state, role) => state.meetings.flatMap(meeting => meeting.tasks
    .filter(task => task.status !== "planned" && (!isEmployee(role) || task.assignee === role))
    .map(task => ({...task, meetingId:meeting.id, meetingTitle:meeting.title})));
  const currentPolicies = (state) => state.policies.filter(policy => policy.status === "approved" && policy.effective <= date)
    .filter(policy => !state.policies.some(other => other.id === policy.id && other.version > policy.version
      && other.status === "approved" && other.effective <= date));
  const policyKey = (policy) => `${policy.id}@${policy.version}`;
  const historySort = (a, b) => a.at.localeCompare(b.at);
  const hasTranslations = (item) => Object.keys(languages).every(lang => clean(item.translations?.[lang]));
  const composeReply = (citations) => citations.length
    ? citations.map(item => item.text).join("\n")
    : "";

  const roleAliases = { coordinator:"ma", colleague:"feng", satoh:"feng" };
  function normalizeRoles(state) {
    if (!state || typeof state !== "object") return state;
    const map = value => roleAliases[value] ?? value;
    for (const meeting of state.meetings ?? []) {
      meeting.owner = map(meeting.owner);
      for (const task of meeting.tasks ?? []) task.assignee = map(task.assignee);
    }
    for (const policy of state.policies ?? []) policy.owner = map(policy.owner);
    for (const question of state.questions ?? []) question.author = map(question.author);
    for (const notice of state.notices ?? []) notice.to = map(notice.to);
    return state;
  }
  function migrate(state) {
    state.notices ??= [];
    for (const meeting of state.meetings) {
      if (!people[meeting.owner]) meeting.owner = "ma";
      if (meeting.status === "review" && !hasTranslations(meeting)) meeting.status = "languages";
      for (const task of meeting.tasks ?? []) {
        if (task.status === "progress") task.status = "open";
      }
    }
    for (const policy of state.policies) {
      if (!people[policy.owner]) policy.owner = "ma";
    }
    return state;
  }

  function restoreSnapshot(state) {
    const records = (items, valid) => Array.isArray(items) && items.every(item => item &&
      typeof item.id === "string" && valid(item));
    const log = item => Array.isArray(item.history) && item.history.every(entry => entry &&
      typeof entry.at === "string" && Number.isFinite(Date.parse(entry.at)));
    const title = item => typeof item.title === "string" && log(item);
    const attachment = item => !item.attachment || (
      typeof item.attachment.name === "string" && item.attachment.missing === true) || (
      typeof item.attachment.name === "string" && /^[a-f0-9]{64}$/.test(item.attachment.recording || "") &&
      Number.isInteger(item.attachment.size) && item.attachment.size > 0 && item.attachment.size <= 2**31) || (
      typeof item.attachment.name === "string" &&
      Number.isInteger(item.attachment.size) && item.attachment.size >= 0 && item.attachment.size <= 1024 * 1024 &&
      typeof item.attachment.dataUrl === "string" &&
      /^data:[\w!#$&^.+-]+\/[\w!#$&^.+-]+;base64,[A-Za-z0-9+/]*={0,2}$/.test(item.attachment.dataUrl));
    normalizeRoles(state);
    ensure(state && Number.isSafeInteger(state.id) && state.id >= 0 &&
      records(state.meetings, item => title(item) && attachment(item) && Object.hasOwn(meetingStatus,item.status) &&
        records(item.tasks, task => title(task) && Object.hasOwn(taskStatus,task.status) && Object.hasOwn(people,task.assignee))) &&
      records(state.policies, item => title(item) && attachment(item) && Object.hasOwn(policyStatus,item.status) &&
        Array.isArray(item.sections) && item.sections.every(section => section && typeof section.text === "string")) &&
      records(state.questions, item => title(item) && Object.hasOwn(people,item.author) &&
        Object.hasOwn(questionStatus,item.status) && Array.isArray(item.citations) &&
        item.citations.every(citation => citation && typeof citation.text === "string") &&
        (!item.archivedAt || (typeof item.archivedAt === "string" &&
          !Number.isNaN(Date.parse(item.archivedAt)) && ["replied","answered"].includes(item.status)))) &&
      records(state.notices ?? [], item => Object.hasOwn(people,item.to) && Number.isFinite(Date.parse(item.at))),
      "備份或既有紀錄格式不完整，請確認來源。");
    return migrate(state);
  }

  function parsePolicyFiles(raw) {
    let parsed;
    try { parsed = JSON.parse(raw.replace(/^\uFEFF/,"")); }
    catch { throw new Error("無法讀取 JSON，請使用知識庫範例的格式。"); }
    const items = Array.isArray(parsed?.documents) ? parsed.documents : [parsed];
    ensure(items.length && items.length <= 20, "JSON 需要 1 到 20 份規範。");
    return items.map(item => {
      ensure(item && typeof item.title === "string" && Array.isArray(item.sections) && item.sections.length && item.sections.length <= 8, "JSON 需要規範名稱及不超過八條的條文。");
      return {id:clean(item.doc_id), title:clean(item.title), effective:validDate(item.effective) ? item.effective : "",
        sections:item.sections.map(s => ({title:clean(s.article || s.title),text:clean(s.content || s.text),
          page:clean(s.page),keywords:clean(s.keywords)}))};
    });
  }

  function noteWithTasks(note, tasks) {
    // 公司套版第三段「待辦事項與期限」永遠用會議底下的待辦（執行者｜期限｜事項），不讓紀要裡的舊期限留下來。
    const text = String(note ?? "");
    const lines = text.split(/\r?\n/);
    const start = lines.findIndex(line => /^\s*三、\s*待辦/.test(line));
    if (start < 0) return text;
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) {
      if (/^\s*四、/.test(lines[i])) { end = i; break; }
    }
    const rows = (tasks || []).map(task =>
      `- ${people[task.assignee]?.name || task.assignee}｜${task.due || "待確認"}｜${task.title}`);
    const body = rows.length ? rows : ["- 無"];
    const before = lines.slice(0, start + 1);
    const after = lines.slice(end).filter((line, i) => i > 0 || line.trim());
    return [...before, ...body, ...(after.length ? [""] : []), ...after].join("\n");
  }

  function answer(state, title) {
    const available = currentPolicies(state);
    const travel = available.find(policy => /出差|交通費/.test(policy.title));
    const ask = (explanation) => ({ status:"escalated", explanation, citations:[] });
    // 例外或條文邊界交人事部確認，主管批審後回覆。
    const cite = (policy, indexes) => indexes.map(index => policy.sections[index]).filter(Boolean)
      .map(section => ({ id:policy.id, version:policy.version, page:section.page, title:section.title, text:section.text }));
    const hours6 = /(?<![0-9０-９])[6６]\s*小時/.test(title);
    if (/颱風|台風|班機取消|滯留|超額|超過.*上限|例外/.test(title) ||
        (hours6 && /剛好|正好|恰好|航程/.test(title))) {
      return ask("這題涉及例外判斷或條文邊界，已交給主管確認。");
    }
    if (travel && /高鐵|住宿|住宿費|報帳|幾個工作日|幾天內|艙等|經濟艙|豪華經濟艙|機票/.test(title)) {
      const indices = [];
      if (/高鐵/.test(title)) indices.push(travel.sections.findIndex(s => /高鐵/.test(s.text)));
      if (/住宿/.test(title)) indices.push(travel.sections.findIndex(s => /住宿/.test(s.text)));
      if (/報帳|幾個工作日|幾天內/.test(title)) indices.push(travel.sections.findIndex(s => /報帳/.test(s.text)));
      if (/艙等|經濟艙|豪華經濟艙|機票/.test(title)) indices.push(travel.sections.findIndex(s => /經濟艙|艙/.test(s.text)));
      const citations = cite(travel, [...new Set(indices)]);
      if (citations.length) return { status:"answered", explanation:"已找到現行生效條文，請依條文核對你的情況。", citations };
    }
    const equipment = available.find(policy => /設備|借用|報修/.test(policy.title));
    if (equipment && /設備.*借|借用.*登記/.test(title)) {
      const index = equipment.sections.findIndex(s => /借用|登記/.test(s.title + s.text));
      return { status:"answered", explanation:"可依已生效的借用規範辦理。", citations:cite(equipment, [index >= 0 ? index : 0]) };
    }
    const purchase = available.find(policy => /採購|零用金/.test(policy.title));
    if (purchase) {
      const index = /比價|報價|詢價/.test(title)
        ? purchase.sections.findIndex(s => /比價/.test(s.title + s.text))
        : /採購|零用金|核決|核准|請款/.test(title)
          ? purchase.sections.findIndex(s => /核決/.test(s.title + s.text)) : -1;
      if (index >= 0) return { status:"answered", explanation:"以下條文依金額與核決條件說明，請核對你的情況。", citations:cite(purchase, [index]) };
    }
    const overtime = available.find(policy => /加班|補休/.test(policy.title));
    if (overtime) {
      const index = /補休|休畢|休完|時數/.test(title)
        ? overtime.sections.findIndex(s => /補休/.test(s.title + s.text))
        : /加班|補單|臨時/.test(title)
          ? overtime.sections.findIndex(s => /加班/.test(s.title + s.text)) : -1;
      if (index >= 0) return { status:"answered", explanation:"以下條文說明加班與補休條件，請核對你的情況。", citations:cite(overtime, [index]) };
    }
    const semantic = semanticSearch(state, title, 1)[0];
    if (semantic && semantic.score >= 0.34) {
      return { status:"answered", explanation:"以語意檢索找到最相關的生效條文，請核對適用條件。", citations:[hitCitation(semantic)] };
    }
    return ask("已生效規範中沒有足夠的條文可以確認，已交給主管。");
  }

  /* ── 語意檢索：同義詞擴充 + 中文雙字詞相似度（離線、不用模型） ── */
  const semanticGroups = [
    ["颱風", "天災", "不可抗力", "滯留", "班機取消", "延誤", "取消", "多住"],
    ["住宿", "住宿費", "飯店", "旅館", "過夜", "房費"],
    ["高鐵", "火車", "台鐵", "鐵路"],
    ["機票", "飛機", "航班", "艙等", "經濟艙", "豪華經濟艙", "商務艙", "航程"],
    ["報帳", "報銷", "請款", "單據", "發票", "登機證", "憑證"],
    ["加班", "補休", "補單", "超時", "時數"],
    ["請假", "特休", "年假", "事假", "病假", "休假"],
    ["採購", "核決", "零用金", "小額", "比價", "報價", "請購"],
    ["設備", "借用", "報修", "維修", "器材"],
    ["期限", "幾天", "多久", "何時", "截止"],
  ];
  function semanticTokens(text) {
    const raw = String(text || "").normalize("NFKC").toLowerCase().replace(/[\s，。、；：？！,.;:?!()（）「」『』"'\-／/]/g, "");
    const tokens = new Map();
    const add = (token, weight = 1) => { if (token.length >= 2) tokens.set(token, (tokens.get(token) || 0) + weight); };
    for (let i = 0; i < raw.length - 1; i += 1) {
      if (/[\u4e00-\u9fff]/.test(raw[i]) && /[\u4e00-\u9fff]/.test(raw[i + 1])) add(raw.slice(i, i + 2));
    }
    for (const group of semanticGroups) {
      if (group.some(term => raw.includes(term))) group.forEach(term => add(term, 2.6));
    }
    for (const number of raw.match(/\d+/g) || []) add(number, 2);
    return tokens;
  }
  function semanticCosine(queryTokens, text) {
    const doc = semanticTokens(text);
    let dot = 0, qNorm = 0, dNorm = 0;
    for (const [token, weight] of queryTokens) {
      qNorm += weight * weight;
      if (doc.has(token)) dot += weight * doc.get(token);
    }
    for (const weight of doc.values()) dNorm += weight * weight;
    return qNorm && dNorm ? dot / Math.sqrt(qNorm * dNorm) : 0;
  }
  function semanticSearch(state, text, limit = 3) {
    const queryTokens = semanticTokens(text);
    const hits = [];
    for (const policy of currentPolicies(state)) {
      (policy.sections || []).forEach((section, index) => {
        const doc = `${section.title} ${section.text} ${section.keywords || ""} ${policy.title}`;
        hits.push({ policy, section, index, score: semanticCosine(queryTokens, doc) });
      });
    }
    return hits.filter(hit => hit.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
  }
  const hitCitation = (hit) => ({ id: hit.policy.id, version: hit.policy.version, page: hit.section.page, title: hit.section.title, text: hit.section.text });
  const citationKey = (policy, section, index) => `${policyKey(policy)}|${section.page}|${index}`;
  function resolveCitationKeys(state, keys) {
    const current = currentPolicies(state);
    const result = [];
    for (const key of Array.isArray(keys) ? keys : []) {
      const [policyKeyValue, page, indexText] = String(key).split("|");
      const policy = current.find(item => policyKey(item) === policyKeyValue);
      const section = policy?.sections?.[Number(indexText)];
      if (!policy || !section || section.page !== page) continue;
      const citation = { id: policy.id, version: policy.version, page: section.page, title: section.title, text: section.text };
      if (!result.some(item => item.id === citation.id && item.version === citation.version && item.page === citation.page && item.title === citation.title)) result.push(citation);
    }
    return result;
  }
  function findSimilarQuestion(state, title, context, author, limit = 3) {
    const normalize = value => String(value || "").normalize("NFKC").toLowerCase().replace(/[\s，。、；：？！,.;:?!()（）「」『』"'\-／/]/g, "");
    const tokens = text => {
      const raw = normalize(text), set = new Set();
      for (let i = 0; i < raw.length - 1; i += 1) if (/[\u4e00-\u9fff]/.test(raw[i]) && /[\u4e00-\u9fff]/.test(raw[i + 1])) set.add(raw.slice(i, i + 2));
      return set;
    };
    const target = tokens(`${title} ${context || ""}`);
    const ranked = [];
    for (const q of state.questions || []) {
      if (!["answered", "replied"].includes(q.status)) continue;
      const other = tokens(`${q.title} ${q.context || ""}`);
      if (!target.size || !other.size) continue;
      let shared = 0;
      for (const token of target) if (other.has(token)) shared += 1;
      const similarity = shared / (target.size + other.size - shared);
      if (similarity >= 0.55 || normalize(q.title) === normalize(title)) ranked.push({ question: q, similarity, sameAuthor: q.author === author });
    }
    return ranked.sort((a, b) => (b.similarity - a.similarity) || (Number(b.sameAuthor) - Number(a.sameAuthor)) || String(b.question.id).localeCompare(String(a.question.id))).slice(0, limit);
  }

  function questionSuggestion(state, question) {
    const searchText = `${question.title} ${question.context || ""}`;
    const result = answer(state,searchText.normalize("NFKC").replace(/(?:剛好|正好|恰好)\s*六|航程.*?六\s*小時/g, match => match.replace("六","6")));
    if (result.status === "answered") {
      return {label:"依條文回覆", reason:"已找到符合問題的生效條文。請確認適用條件。",
        reply:result.citations.map(item => item.title + "\n" + item.text).join("\n\n"), citations:result.citations};
    }
    const travel = currentPolicies(state).find(policy => policy.id === "POL-TRV-2026-01");
    const boundary = /(?:剛好|正好|恰好)\s*[6６六]|航程.*(?<![0-9０-９])[6６]\s*小時/.test(searchText);
    const overage = /颱風|台風|班機取消|滯留|超額|超過.*上限/.test(searchText);
    const citeOf = section => section ? [{id:travel.id,version:travel.version,page:section.page,title:section.title,text:section.text}] : [];
    const boundarySection = travel?.sections.find(item => /6\s*小時/.test(item.text));
    const disasterSection = travel?.sections.find(item => /不可抗力|天災/.test(item.title + item.text));
    const lodgingSection = travel?.sections.find(item => /住宿/.test(item.title));
    if (boundary && boundarySection) {
      return {label:"先釐清條文，可建立修訂草稿",
        reason:"這一題涉及航程門檻。請檢查現行條文對等於臨界值的規定。",
        reply:"你詢問的航程落在艙等門檻，請先將航班資訊及預定艙等送人事部（馬邦德）確認，再依確認結果辦理訂票。",
        citations:citeOf(boundarySection), policyKey:policyKey(travel),
        proposal:"航程剛好落在艙等標準的界線，且條文有重疊或解讀疑義時，應在訂票前由人事部確認適用條款與核准層級，並記錄判定結果。"};
    }
    if (overage) {
      const section = disasterSection || lodgingSection;
      if (disasterSection) {
        return {label:"依天災補充規定回覆", reason:"現行版第四條對不可抗力天災滯留有放寬規定。",
          reply:"依不可抗力天災補充規定，檢附航空公司延誤或取消證明後，額外滯留期間住宿費得依原上限放寬至 1.5 倍實報實銷；請附證明與單據依報帳期限辦理。",
          citations:citeOf(disasterSection)};
      }
      if (section) {
        return {label:"補資料後交人事部審查", reason:"現行條文列有一般住宿上限。例外需依實際資料判定。",
          reply:"請提供受影響的行程、延住原因、相關證明和超額金額，再交人事部（馬邦德）確認是否適用例外。確認前請保留單據。",
          citations:citeOf(section)};
      }
    }
    return {label:"請補充資訊或交人事部查核", reason:"目前生效的規範沒有足夠依據支持結論。",
      reply:"請補充適用情境、相關日期和文件名稱，方便人事部（馬邦德）查核後回覆。", citations: []};
  }

  function preparePolicyRevision(state, question, suggestion) {
    const original = currentPolicies(state).find(policy => policyKey(policy) === suggestion.policyKey);
    if (!original || !suggestion.proposal || original.sections.length >= 8 ||
      state.policies.some(item => item.id === original.id && item.version > original.version)) return null;
    const draft = structuredClone(original);
    Object.assign(draft,{version:original.version+1,status:"draft",feedback:"",history:[],questionId:question.id});
    draft.sections.push(clause("新增建議｜航程臨界值處理",suggestion.proposal,suggestion.citations[0]?.page || "1"));
    return draft;
  }

  function validateAssignments(tasks, strict) {
    ensure(Array.isArray(tasks) && tasks.length <= 500, "一案最多可建立 500 筆待辦。");
    return tasks.map(task => {
      const title = clean(task.title);
      const assignee = clean(task.assignee);
      const due = clean(task.due);
      ensure(title && title.length <= 120, "請為每一筆待辦填寫事項。");
      ensure(["ma","feng"].includes(assignee), "請選擇待辦執行者。");
      ensure((!due && !strict) || validDate(due), "送審前請確認每一筆待辦的期限。");
      return {...task, title, assignee, due};
    });
  }

  function dispatch(previous, role, action, data = {}) {
    ensure(Object.hasOwn(people,role), "請選擇可試跑的角色。");
    const state = migrate(structuredClone(previous));
    const append = (item, message) => item.history.push(history(role, message));
    const permit = (required) => ensure(role === required, "目前角色無法執行這個操作。");
    const next = (prefix) => `${prefix}-${++state.id}`;
    const notify = (to, title, area, code, read = false) => {
      state.notices.unshift({id:next("N"),to,title,area,code,read,at:new Date().toISOString()});
      if (state.notices.length > 200) state.notices.length = 200;
    };
    const archive = (m) => {m.status = "closed"; m.archivedAt = new Date().toISOString();};
    if (action === "notice.read") {
      const item = find(state.notices,data.id);
      ensure(item?.to === role,"找不到這則通知。");
      item.read = true;
      return state;
    }
    if (action === "meeting.save") {
      ensure(isEmployee(role), "目前角色無法執行這個操作。");
      const meeting = data.id ? find(state.meetings, data.id) : null;
      ensure(!data.id || (meeting && meeting.owner === role && ["draft","returned"].includes(meeting.status)), "找不到可編輯的會議草稿。");
      const title = clean(data.title), note = clean(data.note), when = clean(data.date);
      ensure(title && title.length <= 120 && note && note.length <= 500000 && validDate(when), "請填寫會議名稱、有效日期及紀要。");
      const tasks = validateAssignments(data.tasks, false).map(task => assignment(task.id || next("ACT"), task.title, task.assignee, task.due));
      ensure(new Set(tasks.map(task => task.id)).size === tasks.length, "待辦識別碼不可重複。");
      const syncedNote = noteWithTasks(note, tasks);
      const changed = { title, date:when, note:syncedNote, tasks, source:clean(data.source).slice(0,160),
        transcript:data.attachment ? clean(data.transcript) : meeting?.transcript || "", attachment:data.attachment || meeting?.attachment || null };
      if (clean(data.en) && clean(data.ja)) {
        changed.translations = {zh:syncedNote,en:clean(data.en),ja:clean(data.ja)};
      } else if (meeting && (meeting.note !== note || JSON.stringify((meeting.tasks || []).map(t => [t.id, t.title, t.assignee, t.due])) !== JSON.stringify(tasks.map(t => [t.id, t.title, t.assignee, t.due])) || data.attachment)) {
        changed.translations = {zh:syncedNote,en:"",ja:""};
      }
      if (meeting) {
        Object.assign(meeting, changed);
        append(meeting, "更新會議紀要與待辦。");
      } else {
        const fresh = { ...changed, id:next("M"), version:1, status:"draft", owner:role, issue:"", history:[] };
        state.meetings.unshift(fresh);
        append(fresh, "建立會議案件。");
      }
    } else if (action.startsWith("meeting.")) {
      const meeting = find(state.meetings, data.id);
      ensure(meeting, "找不到這筆會議。");
      if (action === "meeting.check") {
        ensure(isEmployee(role) && meeting.owner === role, "只有承辦這場會議的員工可以複查。");
        ensure(["draft","returned"].includes(meeting.status), "這筆會議目前不能複查。");
        ensure(data.checked, "請先確認待複查的內容。");
        validateAssignments(meeting.tasks, true);
        if (meeting.status === "returned") meeting.version += 1;
        meeting.issue = "";
        meeting.status = "languages";
        meeting.note = noteWithTasks(meeting.note, meeting.tasks);
        meeting.translations = { ...(meeting.translations || {}),zh:meeting.note };
        append(meeting, "完成原稿複查，進入三語校對。");
      } else if (action === "meeting.languages") {
        ensure(isEmployee(role) && meeting.owner === role, "只有承辦這場會議的員工可以編輯三語版本。");
        ensure(meeting.status === "languages", "請先完成原稿複查。");
        const zh = noteWithTasks(clean(data.zh), meeting.tasks);
        meeting.note = zh;
        meeting.translations = Object.fromEntries(Object.keys(languages).map(lang => [lang,lang === "zh" ? zh : clean(data[lang])]));
        ensure(hasTranslations(meeting) && Object.values(meeting.translations).every(value => value.length <= 500000), "請填齊繁中、英文及日文版本。");
        append(meeting, "已存三語版本。");
      } else if (action === "meeting.submit") {
        ensure(isEmployee(role) && meeting.owner === role, "只有承辦這場會議的員工可以送審。");
        ensure(meeting.status === "languages" && hasTranslations(meeting), "先完成原稿複查和三語校對。");
        ensure(data.checked, "請核對三語版本後再送出。");
        meeting.status = "review";
        append(meeting, "送主管最終確認三語定稿。");
        notify("manager",`${meeting.title} 待最終確認`,"meetings",meeting.id);
      } else if (action === "meeting.notice") {
        permit("manager");
        ensure(["active","closed"].includes(meeting.status), "只有已核准的會議可以產生通知 PDF。");
        const files = Array.isArray(data.files) ? data.files.map(name => clean(name).slice(0,120)).filter(Boolean).slice(0,10) : [];
        meeting.notice = { at: new Date().toISOString(), files };
        append(meeting, "已產生通知 PDF（" + (files.join("、") || "員工版與主管版") + "），待寄出。");
      } else if (action === "meeting.sent") {
        permit("manager");
        ensure(["active","closed"].includes(meeting.status), "只有已核准的會議可以登記寄出。");
        ensure(meeting.notice?.at, "請先產生通知 PDF，再登記已寄出。");
        const to = clean(data.to);
        ensure(to && to.length <= 200, "請填寫收件信箱。");
        meeting.notice = { ...(meeting.notice || {}), sentAt: new Date().toISOString(), sentTo: to };
        append(meeting, `已寄出通知 PDF 至 ${to}。`);
      } else {
        permit("manager");
        if (action === "meeting.approve") {
          ensure(meeting.status === "review", "案件尚未送審或已有審核結果。");
          meeting.tasks = validateAssignments(meeting.tasks, true).map(task => ({...task, status:"open"}));
          ensure(hasTranslations(meeting), "尚未完成三語定稿。");
          if (meeting.tasks.length) meeting.status = "active";
          else {
            archive(meeting);
            notify(meeting.owner, `${meeting.title} 已歸檔`, "meetings", meeting.id, true);
          }
          append(meeting, "核准會議紀要，待辦已派給執行者。");
          for (const to of new Set(meeting.tasks.map(item => item.assignee))) {
            notify(to,`${meeting.title} 已核准，請查看指派待辦`,"meetings",meeting.id);
          }
        } else if (action === "meeting.return") {
          ensure(meeting.status === "review", "案件尚未送審或已有審核結果。");
          const reason = clean(data.reason);
          ensure(reason, "請填寫退回原因。");
          meeting.issue = reason.slice(0, 800);
          meeting.status = "returned";
          append(meeting, `退回員工。${meeting.issue}`);
          notify(meeting.owner,`${meeting.title} 已退回`,"meetings",meeting.id);
        } else if (action === "meeting.archive") {
          permit("manager");
          ensure(meeting.status === "active", "只有執行中的會議可以由主管歸檔。");
          ensure(meeting.tasks?.length && meeting.tasks.every(task => task.status === "done"),
            "請先確認所有待辦都已完成，才能歸檔。");
          archive(meeting);
          append(meeting, "主管確認歸檔會議。");
          for (const to of new Set([meeting.owner, ...meeting.tasks.map(item => item.assignee)])) {
            notify(to, `${meeting.title} 已歸檔`, "meetings", meeting.id, true);
          }
        } else ensure(false, "無法辨識會議操作。");
      }
    } else if (action.startsWith("task.")) {
      const meeting = find(state.meetings, data.meeting);
      const task = meeting && find(meeting.tasks, data.id);
      ensure(task && meeting.status === "active", "這筆待辦尚未派工或已結案。");
      if (action === "task.complete") {
        ensure(role === task.assignee && isEmployee(role), "只能完成指派給自己的待辦。");
        ensure(task.status === "open", "這筆待辦目前無法送出完成。");
        const note = clean(data.note);
        task.note = note.slice(0, 1200);
        task.status = "submitted";
        task.submittedAt = new Date().toISOString();
        task.feedback = "";
        append(task, note ? "已送出完成，等待主管確認（備註已填寫）。" : "已送出完成，等待主管確認。");
        notify("manager", `${task.title}：待主管確認完成`, "meetings", task.id);
      } else if (action === "task.approve") {
        permit("manager");
        ensure(task.status === "submitted", "這筆待辦不是待主管確認的狀態。");
        task.status = "done";
        task.approvedAt = new Date().toISOString();
        append(task, "主管已確認完成，計入 KPI。");
        notify(task.assignee, `${task.title}：主管已確認完成`, "meetings", task.id);
        if (meeting.tasks.every(item => item.status === "done")) {
          meeting.history.push(history("manager", "全部待辦已由主管確認完成，待主管歸檔。"));
        }
      } else if (action === "task.reject") {
        permit("manager");
        ensure(task.status === "submitted", "這筆待辦不是待主管確認的狀態。");
        const reason = clean(data.reason);
        ensure(reason, "請填寫退回原因。");
        task.status = "open";
        task.feedback = reason.slice(0, 500);
        append(task, `主管退回待辦：${task.feedback}`);
        notify(task.assignee, `${task.title}：主管退回待辦，請修正後重新送出`, "meetings", task.id);
      } else if (action === "task.remind") {
        permit("manager");
        ensure(task.status === "open", "這筆待辦目前不需要催辦。");
        ensure(task.due && task.due < date, "這筆待辦尚未逾期，不需要催辦。");
        ensure(!task.remindedAt || localDate(task.remindedAt) !== date, "今天已催辦過這筆待辦。");
        task.remindedAt = new Date().toISOString();
        append(task, "主管催辦：待辦已逾期，請儘快處理。");
        notify(task.assignee, `待辦逾期催辦：${task.title}`, "meetings", task.id);
      } else ensure(false, "無法辨識待辦操作。");
    } else if (action === "policy.fromQuestion") {
      permit("manager");
      const question = find(state.questions,data.id);
      ensure(question && ["review","escalated","replied"].includes(question.status) && !question.revisionKey && !question.archivedAt,"此提問無法建立修訂案或已建立。");
      const original = currentPolicies(state).find(policy => policyKey(policy) === data.key);
      ensure(!data.key || (original && !state.policies.some(p => p.id === original.id && p.version > original.version)), "請選擇可修訂的規範版本。");
      const draft = original ? {...structuredClone(original),version:original.version + 1} :
        {id:next("POL"),title:"待命名規範",effective:date,version:1,sections:[],source:"",owner:"ma"};
      Object.assign(draft,{status:"draft",feedback:"",history:[],questionId:question.id});
      let prefilled = "";
      const prefill = data.prefill && typeof data.prefill === "object" ? data.prefill : null;
      if (prefill && prefill.unit && prefill.from && prefill.to) {
        const escape = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const sectionIndex = (prefill.sectionTitle ? draft.sections.findIndex(s => s.title === prefill.sectionTitle) : -1) >= 0
          ? draft.sections.findIndex(s => s.title === prefill.sectionTitle)
          : draft.sections.findIndex(s => new RegExp(`${escape(prefill.from)}\\s*${escape(prefill.unit)}`).test(s.text));
        if (sectionIndex >= 0) {
          const pattern = new RegExp(`${escape(prefill.from)}\\s*${escape(prefill.unit)}`, "g");
          const before = draft.sections[sectionIndex];
          draft.sections[sectionIndex] = {...before, text: before.text.replace(pattern, `${prefill.to} ${prefill.unit}`)};
          prefilled = `${prefill.from} ${prefill.unit} → ${prefill.to} ${prefill.unit}`;
        }
      }
      state.policies.unshift(draft);
      question.revisionKey = policyKey(draft);
      append(draft, prefilled ? `由提問 ${question.id} 建立，已依主管草稿預填 ${prefilled}（請校對後送審）。` : `由提問 ${question.id} 建立，交員工整理。`);
      append(question,`主管已建立規範修訂案 ${draft.id}${prefilled ? `（預填 ${prefilled}）` : ""}。`);
      notify(draft.owner,`請整理提問 ${question.id} 的規範草稿`,"policies",draft.id);
    } else if (action === "policy.import") {
      ensure(isEmployee(role), "目前角色無法執行這個操作。");
      const docs = Array.isArray(data.documents) ? data.documents : [];
      ensure(docs.length && docs.length <= 20, "請選擇 1 到 20 份規範的 JSON。");
      for (const doc of docs) {
        const title = clean(doc.title), effective = validDate(doc.effective) ? doc.effective : date;
        ensure(title && Array.isArray(doc.sections) && doc.sections.length && doc.sections.length <= 8, "JSON 規範格式不完整。");
        const sections = doc.sections.map(s => ({...clause(clean(s.title), clean(s.text), clean(s.page) || "1"), keywords:clean(s.keywords).slice(0,160)}));
        ensure(sections.every(s => s.title && s.text && s.text.length <= 2000 && /^[1-9]\d{0,3}$/.test(s.page)), "請確認每份規範的條文標題、內容與頁次。");
        const item = {id:next("POL"), title, effective, version:1, status:"draft", owner:role,
          source:clean(data.source).slice(0,160), feedback:"", sections, history:[]};
        state.policies.unshift(item);
        append(item, "由 JSON 匯入規範草稿，待校對送審。");
      }
    } else if (action === "policy.save" || action === "policy.revise") {
      ensure(isEmployee(role), "目前角色無法執行這個操作。");
      if (action === "policy.revise") {
        const original = currentPolicies(state).find(policy => policyKey(policy) === data.key);
        ensure(original && !state.policies.some(item => item.id === original.id && item.version > original.version), "此規範已有較新版本。");
        const version = {...structuredClone(original), version:original.version + 1, status:"draft", feedback:"", history:[], owner:role};
        state.policies.unshift(version);
        append(version, "從生效版本建立修訂草稿。");
      } else {
        const existing = state.policies.find(p => policyKey(p) === data.key);
        ensure(!data.key || (existing && existing.owner === role && ["draft","returned"].includes(existing.status)), "找不到可編輯的規範草稿。");
        const title = clean(data.title), effective = clean(data.effective);
        ensure(title && title.length <= 120 && validDate(effective), "請填寫規範名稱與有效的生效日。");
        const sections = data.sections.map(s => ({...clause(clean(s.title),clean(s.text),clean(s.page)),keywords:clean(s.keywords).slice(0,160)}));
        ensure(sections.length && sections.length <= 8 && sections.every(s => s.title && s.text && s.text.length <= 2000 && /^[1-9]\d{0,3}$/.test(s.page)), "請填寫每一條文的標題、內容與頁次。");
        const changes = { title,effective,sections,source:clean(data.source).slice(0,160),attachment:data.attachment || existing?.attachment || null };
        if (existing) {
          Object.assign(existing, changes);
          append(existing, "更新規範文字與條文頁次。");
        } else {
          const item = {...changes,id:next("POL"),version:1,status:"draft",owner:role,feedback:"",history:[]};
          state.policies.unshift(item);
          append(item, "建立規範草稿。");
        }
      }
    } else if (action.startsWith("policy.")) {
      const policy = state.policies.find(p => policyKey(p) === data.key);
      ensure(policy, "找不到規範版本。");
      if (action === "policy.submit") {
        ensure(isEmployee(role) && policy.owner === role, "只有承辦這份規範的員工可以送審。");
        ensure(["draft","returned"].includes(policy.status), "此規範目前不能送審。");
        ensure(data.checked, "請確認已對照原件、頁次與生效日。");
        ensure(policy.sections.length && policy.sections.every(s => s.title && s.text), "請先完成規範內容。");
        policy.status = "review";
        policy.feedback = "";
        append(policy, "核對原件後送主管核准。");
        notify("manager",`${policy.title} 待核准`,"policies",policy.id);
      } else {
        permit("manager");
        ensure(policy.status === "review", "規範目前不在核准清單。");
        if (action === "policy.approve") {
          const originals = state.policies.filter(p => p.id === policy.id && p.status === "approved");
          ensure(originals.every(p => p.version < policy.version && p.effective <= policy.effective), "新版生效日或版次不得早於既有核准版本。");
          policy.status = "approved";
          append(policy, policy.effective > date ? "主管核准，等待生效日。" : "主管核准，規範已開放查詢。");
          notify(policy.owner,`${policy.title} 已核准`,"policies",policy.id);
        } else if (action === "policy.return") {
          const reason = clean(data.reason);
          ensure(reason, "請填寫退回原因。");
          policy.feedback = reason.slice(0,800);
          policy.status = "returned";
          append(policy, `主管退回。${policy.feedback}`);
          notify(policy.owner,`${policy.title} 已退回`,"policies",policy.id);
        } else ensure(false, "無法辨識規範操作。");
      }
    } else if (action === "question.ask") {
      ensure(isEmployee(role), "請用員工角色提出規範問題。");
      const title = clean(data.title);
      const context = clean(data.context), occurredAt = clean(data.occurredAt), location = clean(data.location);
      ensure(title.length >= 4 && title.length <= 350, "問題請填 4 到 350 個字。");
      ensure(context.length >= 10 && context.length <= 1200, "請寫下事情由來與經過（至少 10 個字）。");
      ensure(validDate(occurredAt), "請填寫事情發生的日期。");
      ensure(location.length >= 2 && location.length <= 120, "請填寫事情發生的地點（例如東京、公司）。");
      const topic = questionTopic(state, {title, context});
      const searchText = `${title} ${context}`.normalize("NFKC").replace(/(?:剛好|正好|恰好)\s*六|航程.*?六\s*小時/g, match => match.replace("六","6"));
      const result = answer(state, searchText);
      if (result.status === "answered") {
        const question = {id:next("Q"),author:role,title,context,occurredAt,location,topic,status:"answered",
          createdAt:new Date().toISOString(), replyKind:"general",
          explanation:result.explanation || "系統已依現行生效條文自動比對，未經主管確認，請核對適用條件。",citations:result.citations,
          reply:composeReply(result.citations),reviewed:{label:"系統自動比對（未經主管確認）",source:"本機規範比對",at:new Date().toISOString()},history:[]};
        state.questions.unshift(question);
        question.history.push(history("系統","系統依現行生效條文自動比對，未經主管審核。"));
        return state;
      }
      const question = {id:next("Q"),author:role,title,context,occurredAt,location,topic,status:"escalated",
        createdAt:new Date().toISOString(), replyKind:"general",
        explanation:result.explanation || "已送主管確認。",citations:[],reply:"",history:[]};
      state.questions.unshift(question);
      append(question,"員工已提問，已交主管確認答覆。");
      notify("manager",title + "｜待主管判斷","policies",question.id);
    } else if (action === "question.confirm" || action === "question.reply") {
      permit("manager");
      const question = find(state.questions,data.id);
      ensure(question && questionPending(question),"這筆問答已處理或找不到。");
      const suggestion = questionSuggestion(state,question);
      let citations = suggestion.citations;
      if (action === "question.confirm") {
        if (data.topic) {
          ensure(questionTopicLabels().includes(data.topic), "請選擇有效的問題主題。");
          question.topic = data.topic;
        }
        if (Array.isArray(data.citations)) {
          const keys = [...new Set(data.citations.map(String))];
          citations = resolveCitationKeys(state, keys);
          ensure(citations.length === keys.length && keys.length === data.citations.length, "引用條文已變動，請重新打開問答確認。");
        }
      }
      const reply = clean(data.reply);
      ensure(reply && reply.length <= 8500,"答覆內容過長或空白。");
      const replyKind = data.replyKind === "case" ? "case" : "general";
      if (action === "question.confirm" && replyKind === "case") ensure(clean(data.caseReason), "選「個案核准」時請填寫個案理由。");
      if (data.revision && action === "question.confirm") {
        const draft = preparePolicyRevision(state,question,suggestion);
        ensure(draft,"此規範已有新版草稿，或無法從現行條文建立修訂。請取消勾選後確認答覆。");
        state.policies.unshift(draft);
        question.revisionKey = policyKey(draft);
        append(draft,"由提問 " + question.id + " 產生修訂草稿，待承辦查核。");
        notify(draft.owner,"規範修訂草稿待查核｜" + draft.title,"policies",draft.id);
      }
      question.reply = reply;
      question.citations = citations;
      if (action === "question.confirm") {
        question.replyKind = replyKind;
        question.caseRecord = replyKind === "case"
          ? {at:new Date().toISOString(), by:"manager", reason:clean(data.caseReason).slice(0,800)} : null;
      } else {
        question.replyKind = question.replyKind || "general";
      }
      question.explanation = "以下答覆已由主管確認。";
      question.reviewed = {label:suggestion.label,source:data.draftSource || "本機規範比對",at:new Date().toISOString()};
      question.status = "replied";
      append(question, replyKind === "case"
        ? `主管以個案核准回覆（理由：${clean(data.caseReason).slice(0,200)}）。`
        : "主管已確認並以通則回覆送出。");
      notify(question.author,"規範問題已確認回覆：" + question.title,"policies",question.id);
    } else if (action === "question.read") {
      const question = find(state.questions, data.id);
      ensure(question && question.author === role, "找不到這筆提問。");
      for (const item of state.notices) {
        if (item.to === role && item.area === "policies" && item.code === question.id) item.read = true;
      }
    } else if (action === "question.archive") {
      const question = find(state.questions,data.id);
      ensure(question, "找不到這筆問答。");
      ensure(role === "manager" || question.author === role, "只能結束自己的提問。");
      ensure(!question.archivedAt, "這筆問答已結束。");
      ensure(["replied","answered"].includes(question.status), "只有已回覆的問答可以結束。");
      if (question.revisionKey) {
        const linked = state.policies.find(p => policyKey(p) === question.revisionKey);
        ensure(linked && ["approved","retired"].includes(linked.status), "關聯的規範修訂案尚未核准，請完成修訂流程後再結束。");
      }
      question.topic = questionTopic(state, question);
      question.archivedAt = new Date().toISOString();
      question.closedBy = role;
      append(question, role === "manager" ? "主管已將此問答結束，之後可在已結束區查閱。" : "員工已將此問答結束，之後可在已結束區查閱。");
      for (const item of state.notices) {
        if (item.area === "policies" && item.code === question.id) item.read = true;
      }
    } else ensure(false, "無法辨識操作。");
    return state;
  }

  const model = { date, localDate, people, questionTopics, questionTopic, questionTopicLabels, meetingStatus, taskStatus, policyStatus, questionStatus, seed, dispatch,
    find, currentPolicies, policyKey, visibleTasks, historySort, isEmployee, migrate, restoreSnapshot,
    languages, hasTranslations, parsePolicyFiles, questionPending, questionSuggestion, preparePolicyRevision, noteWithTasks,
    semanticSearch, citationKey, resolveCitationKeys, findSimilarQuestion };
  if (typeof module !== "undefined" && module.exports) module.exports = model;
  else globalThis.Taike = model;
})();
