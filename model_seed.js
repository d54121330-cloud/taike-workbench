(() => {
  // 預設模擬資料（種子）。實際資料存在本機 SQLite，這裡是第一次啟動與「回復預設資料」的起點。
  // 密碼、金鑰一律不放這裡；日期以執行當天（台北時間）往前推算，每次回復都是近期資料。
  const languages = {zh:"繁體中文",en:"英文",ja:"日文"};
  const people = {
    ma: { name: "馬邦德", initials: "馬", title: "人事部員工", unit: "人事部" },
    feng: { name: "鳳梨", initials: "鳳", title: "工程師", unit: "工程部" },
    manager: { name: "主管", initials: "主", title: "主管", unit: "管理部" },
  };
  const meetingStatus = { draft:"待複查", languages:"待三語校對", review:"待最終確認", returned:"已退回", active:"執行中", closed:"已歸檔" };
  const taskStatus = { planned:"待派工", open:"待處理", progress:"進行中（舊）", submitted:"待主管確認（舊）", done:"已完成" };
  const policyStatus = { draft:"待校對", review:"待主管核准", returned:"已退回", approved:"已核准", retired:"已被取代" };
  const questionStatus = { review:"待主管確認", answered:"系統自動回覆", escalated:"待主管確認", replied:"已確認回覆" };
  const questionPending = question => ["review","escalated"].includes(question.status);
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format();
  const dayBase = new Date(`${today}T00:00:00+08:00`).getTime();
  const dayOf = offset => new Date(dayBase + offset * 86400000 + 8 * 3600000).toISOString().slice(0,10);
  const stamp = (offset, time = "02:00") => `${dayOf(offset)}T${time}:00.000Z`;
  const todayStamp = () => new Date(dayBase + 60000).toISOString();
  const displayDates = {
    meeting: dayOf(-3),
    effective: dayOf(-32),
  };
  const history = (role, message, at = stamp(-1)) => ({ role, message, at });
  const initialHistory = (role, message, at) => [history(role, message, at)];
  const assignment = (id, title, assignee, due, status = "planned", extra = {}) => ({
    id, title, assignee, due, status, response:"", feedback:"", history:[], ...extra,
  });
  const clause = (title, text, page = "1", keywords = "") => ({ title, text, page, keywords });

  // 已核准出差規範第 2 版條文，供已回覆問答引用。
  const travel1 = "國內出差單程超過 100 公里者，得搭乘高鐵標準車廂實報實銷；國外航程 6 小時以下一律搭乘經濟艙，6 小時以上經總經理核准得改搭豪華經濟艙。";
  const travel2 = "國內出差住宿費每日上限新台幣 3,500 元，膳食雜費每日定額補助新台幣 600 元；日本地區住宿上限每日日幣 18,000 元，歐美地區每日美金 200 元。";
  const overtime2 = "加班選擇補休者，應於加班日起 3 個月內休畢，逾期未休之時數依勞基法規定結算為加班費。";
  const overtime1 = "平日及假日加班均須事前於系統送出申請並經直屬主管核准；臨時緊急產線異常支援得於事後 2 個工作日內補單。";
  const purchase1 = "單筆新台幣 5,000 元（含）以下由課長／組長核准；5,001 元至 50,000 元由部門主管核准；超過 50,000 元一律須經總監及財務部會簽核准。";
  const purchase2 = "單筆金額超過新台幣 30,000 元之採購案件，須檢附至少 2 家合格廠商報價單進行比價。";
  const report3 = "員工應於出差結束後 10 個工作日內，檢附電子發票或登機證存根於系統完成報帳；逾期未報者需由部門主管簽核說明理由。";

  function seed() {
    const M1 = dayOf(-1), M2 = dayOf(-4), M3 = dayOf(-8), M4 = dayOf(-5), M5 = dayOf(-2);
    const DUE1 = dayOf(6), DUE2 = dayOf(4), DUE3 = dayOf(-2), DUE4 = dayOf(-5), DUE5 = dayOf(3), DUE6 = dayOf(7), DUE7 = dayOf(13);
    const PROD = dayOf(2);
    const OLD1 = dayOf(-40), OLD2 = dayOf(-36), OLD1DUE = dayOf(-32), OLD2DUE = dayOf(-28);
    const TRV_EFF = dayOf(-32), OLD_EFF = dayOf(-35), NEW_EFF = dayOf(+5);
    const Q2_OCC = dayOf(-5), Q3_OCC = dayOf(-3), Q4_OCC = dayOf(-2), Q5_OCC = dayOf(-2), Q6_OCC = dayOf(-3), Q7_OCC = dayOf(-3);
    const Q8_OCC = dayOf(-4), Q9_OCC = dayOf(-5), Q10_OCC = dayOf(-6), Q11_OCC = dayOf(-5), Q12_OCC = dayOf(-7), Q13_OCC = dayOf(-2);
    const Q14_OCC = dayOf(-1), Q15_OCC = dayOf(-1), Q16_OCC = dayOf(-3);
    const note1 = `一、會議資訊\n- 會議名稱：跨國業務週會\n- 會議日期：${M1}\n- 地點／形式：公司／實體會議\n- 主持人：主管\n- 與會人員：馬邦德、鳳梨\n\n二、核心決議\n- 日本客戶希望提前交貨。\n- 北美客戶要求改為 DDP 條款。\n- 日本區業績達成率為 78%，季末目標為 90%。\n\n\n三、待辦事項與期限\n- 鳳梨｜${DUE1}｜確認日本客戶提前交貨的產線排程\n- 馬邦德｜待確認｜完成北美 DDP 報價毛利試算\n\n\n四、風險與待確認\n- 北美 DDP 報價毛利試算尚未確認期限。`;
    const note2 = `一、會議資訊\n- 會議名稱：客戶交付協調會議\n- 會議日期：${M2}\n- 地點／形式：公司／實體會議\n- 主持人：主管\n- 與會人員：馬邦德、鳳梨\n\n二、核心決議\n- 統一交付窗口，逐一確認本週交付清單。\n\n\n三、待辦事項與期限\n- 馬邦德｜${DUE2}｜向客戶確認出貨窗口\n\n\n四、風險與待確認\n- 無`;
    const note3 = `一、會議資訊\n- 會議名稱：營運回顧會議\n- 會議日期：${M3}\n- 地點／形式：公司／實體會議\n- 主持人：主管\n- 與會人員：馬邦德、鳳梨\n\n二、核心決議\n- 更新部門追蹤方式並核對月末資料。\n\n\n三、待辦事項與期限\n- 馬邦德｜${DUE3}｜提交部門銷售追蹤摘要\n- 鳳梨｜${DUE4}｜完成月末資料核對\n\n\n四、風險與待確認\n- 部門銷售追蹤摘要已逾期，請主管催辦。`;
    const note4 = `一、會議資訊\n- 會議名稱：新產品試產啟動會議\n- 會議日期：${M4}\n- 地點／形式：公司／實體會議\n- 主持人：主管\n- 與會人員：鳳梨、馬邦德\n\n二、核心決議\n- 確認試產排程、治具與物料準備；試產日期暫定 ${PROD}。\n\n\n三、待辦事項與期限\n- 鳳梨｜${DUE5}｜確認試產治具與測試流程\n- 馬邦德｜待確認｜整理物料清單與備料時程\n\n\n四、風險與待確認\n- 物料清單與備料時程尚未排定期限。`;
    const note5 = `一、會議資訊\n- 會議名稱：季度環安衛檢討會議\n- 會議日期：${M5}\n- 地點／形式：公司／實體會議\n- 主持人：主管\n- 與會人員：鳳梨、馬邦德\n\n二、核心決議\n- 檢討近期環安衛缺失改善與消防演練安排。\n\n\n三、待辦事項與期限\n- 鳳梨｜${DUE6}｜更新消防演練計畫\n- 馬邦德｜${DUE7}｜彙整近期環安衛缺失清單\n\n\n四、風險與待確認\n- 消防演練時程需與產線協調。`;
    const noteOld1 = `一、會議資訊\n- 會議名稱：前期品質改善檢討會議\n- 會議日期：${OLD1}\n- 地點／形式：公司／實體會議\n- 主持人：主管\n- 與會人員：馬邦德、鳳梨\n\n二、核心決議\n- 追蹤客戶抱怨件數與改善對策，近期不良率降至 1.2%。\n\n\n三、待辦事項與期限\n- 馬邦德｜${OLD1DUE}｜整理前期不良原因分析\n- 鳳梨｜${OLD1DUE}｜更新檢驗作業標準書\n\n\n四、風險與待確認\n- 無`;
    const noteOld2 = `一、會議資訊\n- 會議名稱：產線設備保養排程會議\n- 會議日期：${OLD2}\n- 地點／形式：公司／實體會議\n- 主持人：主管\n- 與會人員：鳳梨、馬邦德\n\n二、核心決議\n- 安排近期設備保養時段，避開出貨高峰。\n\n\n三、待辦事項與期限\n- 鳳梨｜${OLD2DUE}｜排定設備保養時段\n- 馬邦德｜${OLD2DUE}｜公告保養排程並完成人力調配\n\n\n四、風險與待確認\n- 無`;
    return { id: 260, notices: [
      { id:"N-201", to:"manager", title:"客戶交付協調會議 待最終確認", area:"meetings", code:"M-2026Q4-02", read:false, at:stamp(-3,"03:00") },
      { id:"N-202", to:"ma", title:"教育訓練費用補助辦法 已退回", area:"policies", code:"POL-TRN-2026-01", read:false, at:stamp(-3,"02:10") },
      { id:"N-203", to:"manager", title:"部門設備借用與報修規範 待核准", area:"policies", code:"POL-EQP-2026-02", read:false, at:stamp(-2,"06:20") },
      { id:"N-204", to:"feng", title:"新產品試產啟動會議 已退回", area:"meetings", code:"M-2026Q4-04", read:false, at:stamp(-3,"01:15") },
      { id:"N-205", to:"manager", title:"東京出差遇颱風，多住一晚超過上限可以報帳嗎？｜待主管判斷", area:"policies", code:"Q-002", read:false, at:stamp(-4,"02:00") },
      { id:"N-206", to:"manager", title:"國外航程剛好 6 小時，可以改搭豪華經濟艙嗎？｜待主管判斷", area:"policies", code:"Q-003", read:false, at:stamp(-2,"03:10") },
      { id:"N-207", to:"manager", title:"出差遇到颱風班機取消，多住兩晚的住宿費可以報嗎？｜待主管判斷", area:"policies", code:"Q-013", read:false, at:stamp(-1,"01:40") },
      { id:"N-208", to:"manager", title:"請假需要提前幾天申請？｜待主管判斷", area:"policies", code:"Q-015", read:false, at:todayStamp() },
      { id:"N-209", to:"ma", title:"規範問題已確認回覆：國內出差住宿費上限多少？", area:"policies", code:"Q-016", read:true, at:stamp(-1,"02:30") },
      { id:"N-210", to:"feng", title:"規範問題已確認回覆：加班選擇補休，多久以內要休完？", area:"policies", code:"Q-011", read:true, at:stamp(-4,"03:20") },
      { id:"N-211", to:"ma", title:"待辦逾期提醒：提交部門銷售追蹤摘要", area:"meetings", code:"ACT-204", read:false, at:stamp(-1,"01:00") },
      { id:"N-212", to:"feng", title:"前期品質改善檢討會議 已歸檔", area:"meetings", code:"M-2026Q3-06", read:true, at:stamp(-25,"03:10") },
      { id:"N-213", to:"ma", title:"產線設備保養排程會議 已歸檔", area:"meetings", code:"M-2026Q3-07", read:true, at:stamp(-22,"06:30") },
    ], meetings: [
      { id:"M-2026Q4-01", title:"跨國業務週會", date:M1, version:1, status:"draft", owner:"ma",
        source:"跨國業務週會原始筆記.md", note:note1,
        issue:"",
        tasks:[
          assignment("ACT-201","確認日本客戶提前交貨的產線排程","feng",DUE1),
          assignment("ACT-202","完成北美 DDP 報價毛利試算","ma",""),
        ], history:[history("ma","匯入模擬會議筆記，待核對期限與待辦。",stamp(-1,"05:10"))] },
      { id:"M-2026Q4-02", title:"客戶交付協調會議", date:M2, version:1, status:"review", owner:"ma",
        source:"客戶交付協調紀要.txt", note:note2,
        translations:{zh:note2,en:"Confirm the delivery contact and review this week's shipments.",ja:"納品窓口を統一し、今週の出荷一覧を確認する。"},
        tasks:[assignment("ACT-203","向客戶確認出貨窗口","ma",DUE2)],
        history:[
          history("ma","匯入會議紀要並完成原稿複查。",stamp(-4,"08:00")),
          history("ma","已完成複查並送主管核准。",stamp(-3,"03:00")),
        ] },
      { id:"M-2026Q4-03", title:"營運回顧會議", date:M3, version:1, status:"active", owner:"ma",
        source:"營運回顧會議.txt", note:note3,
        translations:{zh:note3,en:"Update the department tracking method and verify month-end figures.",ja:"部門の追跡方法を更新し、月末資料を照合する。"},
        tasks:[
          assignment("ACT-204","提交部門銷售追蹤摘要","ma",DUE3,"open",{remindedAt:stamp(-1,"01:00"),history:[
            history("ma","已開始整理銷售追蹤摘要。",stamp(-6,"02:30")),
            history("manager","主管催辦：待辦已逾期，請儘快處理。",stamp(-1,"01:00")),
          ]}),
          assignment("ACT-205","完成月末資料核對","feng",DUE4,"done",{note:"已核對月末資料，差異 0 筆。",history:[
            history("feng","已完成月末資料核對。",stamp(-5,"01:20")),
          ]}),
        ],
        history:[
          history("ma","匯入會議紀要並完成原稿複查。",stamp(-8,"02:00")),
          history("manager","已核准會議紀要並派工。",stamp(-7,"03:10")),
        ] },
      { id:"M-2026Q4-04", title:"新產品試產啟動會議", date:M4, version:1, status:"returned", owner:"feng",
        source:"新產品試產啟動會議筆記.txt", note:note4,
        issue:"待辦「整理物料清單與備料時程」缺期限，請補齊後重新複查。",
        tasks:[
          assignment("ACT-206","確認試產治具與測試流程","feng",DUE5),
          assignment("ACT-207","整理物料清單與備料時程","ma",""),
        ],
        history:[
          history("feng","匯入會議筆記。",stamp(-5,"07:00")),
          history("feng","完成原稿複查，送主管核准。",stamp(-4,"02:15")),
          history("manager","退回員工。待辦「整理物料清單與備料時程」缺期限，請補齊後重新複查。",stamp(-3,"01:15")),
        ] },
      { id:"M-2026Q4-05", title:"季度環安衛檢討會議", date:M5, version:1, status:"languages", owner:"feng",
        source:"季度環安衛檢討會議.txt", note:note5,
        translations:{zh:note5},
        tasks:[
          assignment("ACT-208","更新消防演練計畫","feng",DUE6),
          assignment("ACT-209","彙整近期環安衛缺失清單","ma",DUE7),
        ],
        history:[
          history("feng","匯入會議紀要。",stamp(-2,"06:20")),
          history("feng","完成原稿複查，進入三語校對。",stamp(-2,"08:05")),
        ] },
      { id:"M-2026Q3-06", title:"前期品質改善檢討會議", date:OLD1, version:2, status:"closed", owner:"ma", archivedAt:stamp(-25,"03:10"),
        source:"前期品質改善檢討會議.txt", note:noteOld1,
        translations:{zh:noteOld1,en:"Review customer complaints and corrective actions; the recent defect rate fell to 1.2%.",ja:"顧客苦情件数と改善策を確認し、直近の不良率は1.2%に低下した。"},
        tasks:[
          assignment("ACT-210","整理前期不良原因分析","ma",OLD1DUE,"done",{note:"已完成不良原因分析，主因為來料尺寸偏差。",history:[
            history("ma","已完成不良原因分析。",stamp(-33,"02:00")),
          ]}),
          assignment("ACT-211","更新檢驗作業標準書","feng",OLD1DUE,"done",{note:"已更新 SIP 並完成現場宣導。",history:[
            history("feng","已完成檢驗作業標準書更新。",stamp(-33,"01:10")),
          ]}),
        ],
        history:[
          history("ma","匯入會議紀要。",stamp(-40,"07:00")),
          history("manager","退回員工。請補上第 2 版三語內容。",stamp(-38,"02:30")),
          history("ma","完成原稿複查，進入三語校對。",stamp(-37,"03:00")),
          history("ma","送主管最終確認三語定稿。",stamp(-36,"06:00")),
          history("manager","核准會議紀要，待辦已派給執行者。",stamp(-35,"02:00")),
          history("系統","全部待辦已完成，會議結案。",stamp(-25,"03:10")),
        ] },
      { id:"M-2026Q3-07", title:"產線設備保養排程會議", date:OLD2, version:1, status:"closed", owner:"feng", archivedAt:stamp(-22,"06:30"),
        source:"產線設備保養排程會議.txt", note:noteOld2,
        translations:{zh:noteOld2,en:"Schedule upcoming equipment maintenance around shipment peaks.",ja:"今後の設備保全日程を出荷ピークを避けて調整する。"},
        tasks:[
          assignment("ACT-212","排定設備保養時段","feng",OLD2DUE,"done",{note:"已排定保養時段並通知產線。",history:[
            history("feng","已完成設備保養時段排定。",stamp(-29,"02:15")),
          ]}),
          assignment("ACT-213","公告保養排程並完成人力調配","ma",OLD2DUE,"done",{note:"已公告保養排程並完成人力調配。",history:[
            history("ma","已完成保養排程公告與人力調配。",stamp(-29,"01:40")),
          ]}),
        ],
        history:[
          history("feng","匯入會議紀要並完成原稿複查。",stamp(-36,"08:00")),
          history("feng","送主管最終確認三語定稿。",stamp(-35,"03:00")),
          history("manager","核准會議紀要，待辦已派給執行者。",stamp(-34,"02:10")),
          history("系統","全部待辦已完成，會議結案。",stamp(-22,"06:30")),
        ] },
    ], policies: [
      { id:"POL-TRV-2026-01", title:"國內外出差與交通費報帳管理規範（修訂版）", version:1, status:"retired", owner:"ma",
        effective:"2026-01-01", source:"出差報帳規範.png", feedback:"", history:initialHistory("manager","舊版已被修訂版取代。",stamp(-32,"01:00")),
        sections:[
          clause("第一條　出差費與交通費申請標準","國內出差單程超過 100 公里者，得搭乘高鐵標準車廂並實報實銷；國外航程 6 小時以下搭乘經濟艙，6 小時以上經總經理核准得改搭豪華經濟艙。","1","高鐵,經濟艙,豪華經濟艙"),
          clause("第二條　交通費與住宿費","國內出差住宿費每日上限新台幣 3,500 元，膳食雜費每日定額補助新台幣 600 元；日本地區住宿上限每日日幣 18,000 元，歐美地區每日美金 200 元。","2","住宿,膳雜費"),
          clause("第三條　報帳與文件繳交","員工應於出差結束後 10 個工作日內，檢附電子發票或登機證存根於系統完成報帳；逾期未報者需由部門主管簽核說明理由。","3","報帳,工作日"),
        ] },
      { id:"POL-TRV-2026-01", title:"國內外出差與交通費報帳管理規範（修訂版）", version:2, status:"approved", owner:"ma",
        effective:TRV_EFF, source:"出差報帳規範.png", feedback:"", history:initialHistory("manager","已核准含颱風滯留修訂版。",stamp(-32,"01:05")),
        sections:[
          clause("第一條　高鐵與機票搭乘標準",travel1,"1","高鐵,機票,經濟艙,豪華經濟艙,航程"),
          clause("第二條　每日膳雜費與住宿上限",travel2,"2","住宿,住宿費,膳雜費,上限"),
          clause("第三條　報帳期限與單據規定","員工應於出差結束後 10 個工作日內，檢附電子發票或登機證存根於系統完成報帳；逾期未報者需由部門主管簽核說明理由。","3","報帳,期限,單據"),
          clause("第四條　不可抗力天災滯留補充規定","遇不可抗力天災（如颱風）致班機取消，檢附航空公司延誤或取消證明後，額外滯留期間住宿費得依原上限放寬至 1.5 倍實報實銷。","4","天災,颱風,滯留,例外"),
        ] },
      { id:"POL-PUR-2026-01", title:"零用金與小額採購核決權限表", version:1, status:"approved", owner:"ma",
        effective:OLD_EFF, source:"模擬擴充_無掃描原件", feedback:"", history:initialHistory("manager","已核准採購核決權限。",stamp(-35,"03:00")),
        sections:[
          clause("第一條　核決層級","單筆新台幣 5,000 元（含）以下由課長／組長核准；5,001 元至 50,000 元由部門主管核准；超過 50,000 元一律須經總監及財務部會簽核准。","1","採購,核決,核准,零用金"),
          clause("第二條　比價門檻","單筆金額超過新台幣 30,000 元之採購案件，須檢附至少 2 家合格廠商報價單進行比價。","2","採購,比價,報價,詢價"),
        ] },
      { id:"POL-HR-2026-01", title:"加班申請與補休管理辦法", version:1, status:"approved", owner:"ma",
        effective:OLD_EFF, source:"模擬擴充_無掃描原件", feedback:"", history:initialHistory("manager","已核准加班補休辦法。",stamp(-35,"03:05")),
        sections:[
          clause("第一條　事前申請原則","平日及假日加班均須事前於系統送出申請並經直屬主管核准；臨時緊急產線異常支援得於事後 2 個工作日內補單。","1","加班,事前申請,補單,核准"),
          clause("第二條　補休期限",overtime2,"2","加班,補休,時數,休畢"),
        ] },
      { id:"POL-EQP-2026-02", title:"部門設備借用與報修規範", version:1, status:"review", owner:"feng",
        effective:NEW_EFF, source:"設備借用與報修規範.txt", feedback:"",
        sections:[clause("第一條　借用登記","員工應於借用前向行政窗口提出申請，並登記預計歸還日期。","1","設備,借用,登記")],
        history:[
          history("feng","建立規範草稿。",stamp(-5,"04:00")),
          history("feng","核對原件後送主管核准。",stamp(-2,"06:20")),
        ] },
      { id:"POL-LEAVE-2027-01", title:"員工請假與特別休假管理辦法", version:1, status:"draft", owner:"ma",
        effective:NEW_EFF, source:"模擬擴充_請假辦法草稿", feedback:"",
        sections:[
          clause("第一條　請假申請期限","員工事假及病假應於假日前 3 個工作日內於系統提出申請；突發疾病得於當日以電話或訊息通知直屬主管，並於 2 個工作日內補單。","1","請假,病假,事假,申請"),
          clause("第二條　特別休假","特休應於休假日前 7 日提出申請，經直屬主管核准後始得休假；當年度未休畢日數依勞基法規定辦理。","2","特休,特別休假,休假"),
        ],
        history:[history("ma","建立規範草稿。",stamp(-3,"02:30"))] },
      { id:"POL-TRN-2026-01", title:"教育訓練費用補助辦法", version:1, status:"returned", owner:"ma",
        effective:NEW_EFF, source:"模擬擴充_訓練補助草稿", feedback:"請補上課程時數門檻與服務年限條款。",
        sections:[clause("第一條　補助範圍","員工參加與職務相關之外部訓練，檢附結業證明及費用單據，得申請訓練費用補助。","1","訓練,補助,教育訓練")],
        history:[
          history("ma","建立規範草稿。",stamp(-5,"03:00")),
          history("ma","核對原件後送主管核准。",stamp(-4,"05:00")),
          history("manager","主管退回。請補上課程時數門檻與服務年限條款。",stamp(-3,"02:10")),
        ] },
    ], questions: [
      { id:"Q-002", author:"ma", title:"東京出差遇颱風，多住一晚超過上限可以報帳嗎？",
        context:"上週到東京出差，回程遇到颱風班機取消，多住一晚，住宿費超過公司上限，想確認能不能報帳。",
        occurredAt:Q2_OCC, location:"東京", topic:"出差與交通費",
        status:"escalated", explanation:"現行條文有一般住宿上限與天災滯留補充規定；是否適用 1.5 倍放寬需主管依證明與實際情況確認。", citations:[], reply:"",
        history:[history("ma","提交規範外問題，等待主管回覆。",stamp(-4,"02:00"))] },
      { id:"Q-003", author:"feng", title:"國外航程剛好 6 小時，可以改搭豪華經濟艙嗎？",
        context:"下個月要飛倫敦，航程剛好 6 小時，想確認能不能改搭豪華經濟艙。",
        occurredAt:Q3_OCC, location:"公司", topic:"出差與交通費",
        status:"escalated", explanation:"條文寫 6 小時以下與 6 小時以上，剛好 6 小時落在邊界，需要主管釐清。", citations:[], reply:"",
        history:[history("feng","提交規範外問題，等待主管回覆。",stamp(-2,"03:10"))] },
      { id:"Q-004", author:"ma", title:"單筆採購 45,000 元，需要誰核准？",
        context:"部門要買一批辦公設備，單筆 45,000 元，想確認要送給哪一層主管核准。",
        occurredAt:Q4_OCC, location:"公司", topic:"採購與核決",
        status:"answered", explanation:"系統已依現行生效條文自動比對，未經主管確認，請核對適用條件。",
        citations:[{ id:"POL-PUR-2026-01", version:1, page:"1", title:"第一條　核決層級", text:purchase1 }],
        reply:purchase1, reviewed:{ label:"系統自動比對（未經主管確認）", source:"本機規範比對", at:stamp(-2,"01:25") },
        history:[history("系統","系統依現行生效條文自動比對，未經主管審核。",stamp(-2,"01:25"))] },
      { id:"Q-005", author:"feng", title:"單筆採購 35,000 元需要比價嗎？",
        context:"廠商報價 35,000 元，想確認這種金額要不要找第二家廠商比價。",
        occurredAt:Q5_OCC, location:"公司", topic:"採購與核決",
        status:"answered", explanation:"系統已依現行生效條文自動比對，未經主管確認，請核對適用條件。",
        citations:[{ id:"POL-PUR-2026-01", version:1, page:"2", title:"第二條　比價門檻", text:purchase2 }],
        reply:purchase2, reviewed:{ label:"系統自動比對（未經主管確認）", source:"本機規範比對", at:stamp(-2,"02:10") },
        history:[history("系統","系統依現行生效條文自動比對，未經主管審核。",stamp(-2,"02:10"))] },
      { id:"Q-006", author:"ma", title:"加班選擇補休，多久以內要休完？",
        context:"上個月加班選擇補休，想確認補休時數最晚什麼時候要休完。",
        occurredAt:Q6_OCC, location:"公司", topic:"加班與補休",
        status:"answered", explanation:"系統已依現行生效條文自動比對，未經主管確認，請核對適用條件。",
        citations:[{ id:"POL-HR-2026-01", version:1, page:"2", title:"第二條　補休期限", text:overtime2 }],
        reply:overtime2, reviewed:{ label:"系統自動比對（未經主管確認）", source:"本機規範比對", at:stamp(-3,"03:05") },
        history:[history("系統","系統依現行生效條文自動比對，未經主管審核。",stamp(-3,"03:05"))] },
      { id:"Q-007", author:"feng", title:"臨時加班來不及事前申請怎麼辦？",
        context:"產線臨時異常，當天來不及事前送加班申請，想確認可以怎麼補單。",
        occurredAt:Q7_OCC, location:"台中廠", topic:"加班與補休",
        status:"answered", explanation:"系統已依現行生效條文自動比對，未經主管確認，請核對適用條件。",
        citations:[{ id:"POL-HR-2026-01", version:1, page:"1", title:"第一條　事前申請原則", text:overtime1 }],
        reply:overtime1, reviewed:{ label:"系統自動比對（未經主管確認）", source:"本機規範比對", at:stamp(-3,"01:35") },
        history:[history("系統","系統依現行生效條文自動比對，未經主管審核。",stamp(-3,"01:35"))] },
      { id:"Q-008", author:"ma", title:"國外航程 8 小時可以搭豪華經濟艙嗎？",
        context:"下週飛舊金山航程 8 小時，想確認能不能搭豪華經濟艙。",
        occurredAt:Q8_OCC, location:"公司", topic:"出差與交通費",
        status:"answered", explanation:"系統已依現行生效條文自動比對，未經主管確認，請核對適用條件。",
        citations:[{ id:"POL-TRV-2026-01", version:2, page:"1", title:"第一條　高鐵與機票搭乘標準", text:travel1 }],
        reply:travel1, reviewed:{ label:"系統自動比對（未經主管確認）", source:"本機規範比對", at:stamp(-4,"02:15") },
        history:[history("系統","系統依現行生效條文自動比對，未經主管審核。",stamp(-4,"02:15"))] },
      { id:"Q-009", author:"feng", title:"出差結束後幾天內要報帳？",
        context:"上週出差回來，快到月底，想確認報帳期限是幾天。",
        occurredAt:Q9_OCC, location:"公司", topic:"出差與交通費",
        status:"answered", explanation:"系統已依現行生效條文自動比對，未經主管確認，請核對適用條件。",
        citations:[{ id:"POL-TRV-2026-01", version:2, page:"3", title:"第三條　報帳期限與單據規定", text:report3 }],
        reply:report3, reviewed:{ label:"系統自動比對（未經主管確認）", source:"本機規範比對", at:stamp(-5,"04:05") },
        history:[history("系統","系統依現行生效條文自動比對，未經主管審核。",stamp(-5,"04:05"))] },
      { id:"Q-010", author:"ma", title:"去高雄出差，能搭高鐵嗎？住宿費上限多少？",
        context:"下週要去高雄出差，想確認能不能搭高鐵，住宿費一天可以報多少。",
        occurredAt:Q10_OCC, location:"高雄", topic:"出差與交通費",
        status:"replied", explanation:"以下答覆已由主管確認。",
        citations:[
          { id:"POL-TRV-2026-01", version:2, page:"1", title:"第一條　高鐵與機票搭乘標準", text:travel1 },
          { id:"POL-TRV-2026-01", version:2, page:"2", title:"第二條　每日膳雜費與住宿上限", text:travel2 },
        ],
        reply:travel1 + "\n" + travel2,
        reviewed:{ label:"依條文回覆", source:"本機規範比對", at:stamp(-5,"04:00") },
        history:[
          history("ma","提出問題，等待主管確認。",stamp(-6,"02:00")),
          history("manager","主管已確認並送出答覆。",stamp(-5,"04:00")),
        ] },
      { id:"Q-011", author:"feng", title:"加班選擇補休，多久以內要休完？",
        context:"這個月加班選了補休，想確認多久以內要休完。",
        occurredAt:Q11_OCC, location:"公司", topic:"加班與補休",
        status:"replied", explanation:"以下答覆已由主管確認。",
        citations:[{ id:"POL-HR-2026-01", version:1, page:"2", title:"第二條　補休期限", text:overtime2 }],
        reply:overtime2,
        reviewed:{ label:"依條文回覆", source:"本機規範比對", at:stamp(-4,"03:20") },
        history:[
          history("feng","提出問題，等待主管確認。",stamp(-5,"05:00")),
          history("manager","主管已確認並送出答覆。",stamp(-4,"03:20")),
        ] },
      { id:"Q-012", author:"ma", title:"舊版出差規範的艙等規定是什麼？",
        context:"整理舊文件時看到年初的出差規範，想確認舊版的艙等規定。",
        occurredAt:Q12_OCC, location:"公司", topic:"出差與交通費",
        status:"replied", explanation:"以下答覆已由主管確認。", archivedAt:stamp(-6,"07:30"),
        citations:[{ id:"POL-TRV-2026-01", version:1, page:"1", title:"第一條　出差費與交通費申請標準", text:"國內出差單程超過 100 公里者，得搭乘高鐵標準車廂並實報實銷；國外航程 6 小時以下搭乘經濟艙，6 小時以上經總經理核准得改搭豪華經濟艙。" }],
        reply:`舊版係依您所述的舊版條文回覆，新修訂版已於 ${TRV_EFF} 生效。`,
        reviewed:{ label:"依條文回覆", source:"歷史版本條文", at:stamp(-7,"06:00") },
        history:[
          history("ma","提出問題，等待主管確認。",stamp(-7,"02:00")),
          history("manager","主管已確認並送出答覆。",stamp(-7,"06:00")),
          history("manager","主管已將此問答歸檔，之後可在歸檔區查閱。",stamp(-6,"07:30")),
        ] },
      { id:"Q-013", author:"feng", title:"出差遇到颱風班機取消，多住兩晚的住宿費可以報嗎？",
        context:"出差遇到颱風班機取消，多住兩晚，住宿費超過上限，想確認能不能報。",
        occurredAt:Q13_OCC, location:"東京", topic:"出差與交通費",
        status:"escalated", explanation:"涉及天災滯留例外與 1.5 倍上限的適用判斷，已交給主管確認。", citations:[], reply:"",
        history:[history("feng","提交規範外問題，等待主管回覆。",stamp(-1,"01:40"))] },
      { id:"Q-014", author:"ma", title:"採購金額超過 50,000 元要誰核准？",
        context:"要採購一台 60,000 元的設備，想確認超過 50,000 元要誰核准。",
        occurredAt:Q14_OCC, location:"公司", topic:"採購與核決",
        status:"answered", explanation:"系統已依現行生效條文自動比對，未經主管確認，請核對適用條件。",
        citations:[{ id:"POL-PUR-2026-01", version:1, page:"1", title:"第一條　核決層級", text:purchase1 }],
        reply:purchase1, reviewed:{ label:"系統自動比對（未經主管確認）", source:"本機規範比對", at:stamp(-1,"02:05") },
        history:[history("系統","系統依現行生效條文自動比對，未經主管審核。",stamp(-1,"02:05"))] },
      { id:"Q-015", author:"feng", title:"請假需要提前幾天申請？",
        context:"家人生病需要請事假，想確認要提前幾天申請。",
        occurredAt:Q15_OCC, location:"公司", topic:"請假與特休",
        status:"escalated", explanation:"現行生效規範中沒有請假辦法（草稿尚未核准），無法依生效條文回覆，已交給主管。", citations:[], reply:"",
        history:[history("feng","提交規範外問題，等待主管回覆。",todayStamp())] },
      { id:"Q-016", author:"ma", title:"國內出差住宿費上限多少？",
        context:"下個月要到台中出差，想確認國內住宿費一天上限多少。",
        occurredAt:Q16_OCC, location:"公司", topic:"出差與交通費",
        status:"replied", explanation:"以下答覆已由主管確認。",
        citations:[{ id:"POL-TRV-2026-01", version:2, page:"2", title:"第二條　每日膳雜費與住宿上限", text:travel2 }],
        reply:travel2,
        reviewed:{ label:"依條文回覆", source:"本機規範比對", at:stamp(-1,"02:30") },
        history:[
          history("ma","提出問題，等待主管確認。",stamp(-2,"06:00")),
          history("manager","主管已確認並送出答覆。",stamp(-1,"02:30")),
        ] },
    ] };
  }
  globalThis.TaikeSeed = { languages, displayDates, seed };
})();
