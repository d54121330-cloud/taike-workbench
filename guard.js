(function () {
  function reveal() { document.documentElement.style.visibility = ""; }
  if (location.protocol !== "file:") return;
  try {
    // 連接埠預設與 taike_config.py 的 PORT 一致；啟動器會在 8768～8777 找空閒埠。
    var PORTS = [];
    for (var p = 8768; p <= 8777; p++) PORTS.push(p);
    var VERSION = "v1.3";
    var currentPort = PORTS[0];
    document.documentElement.style.visibility = "hidden";
    var redirected = false;
    function appUrl(port) { return "http://127.0.0.1:" + port + "/"; }
    function enter(port) {
      if (redirected) return;
      redirected = true;
      location.replace(appUrl(port));
    }
    function probePort(port) {
      return new Promise(function (resolve) {
        var settled = false;
        var timer = setTimeout(function () { if (!settled) { settled = true; resolve(false); } }, 1500);
        try {
          fetch(appUrl(port) + "api/status", { mode: "no-cors", cache: "no-store" }).then(function () {
            if (!settled) { settled = true; clearTimeout(timer); resolve(true); }
          }, function () {
            if (!settled) { settled = true; clearTimeout(timer); resolve(false); }
          });
        } catch (error) {
          if (!settled) { settled = true; clearTimeout(timer); resolve(false); }
        }
      });
    }
    function findServer() {
      return Promise.all(PORTS.map(probePort)).then(function (results) {
        var index = results.indexOf(true);
        return index >= 0 ? PORTS[index] : 0;
      });
    }
    function launcher() {
      try { window.stop(); } catch (error) {}
      document.documentElement.innerHTML = `
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>台科電工作台｜開啟工作台</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#eef4f2;font-family:"Microsoft JhengHei","PingFang TC",system-ui,sans-serif;color:#123c36;padding:20px}
  .card{max-width:620px;width:100%;background:#fff;border-radius:20px;box-shadow:0 14px 44px rgba(0,80,70,.14);padding:38px 42px;text-align:center}
  h1{font-size:28px;margin:0;color:#006c65}
  .ver{color:#7b8a86;font-size:14px;margin:4px 0 20px}
  ol{text-align:left;line-height:2.1;font-size:17px;margin:0 0 24px;padding-left:26px}
  .go{display:inline-block;background:#006c65;color:#fff;text-decoration:none;font-size:19px;font-weight:bold;padding:15px 46px;border-radius:14px;margin-bottom:16px}
  .go:hover{background:#005a54}
  .wait{color:#0a7f6d;font-size:15px;margin-bottom:14px}
  .tip{color:#71807c;font-size:13.5px;line-height:1.8;border-top:1px solid #e4ebe8;padding-top:14px;text-align:left}
</style>
</head>
<body>
<div class="card">
<h1>台科電工作台</h1>
<div class="ver">${VERSION}</div>
<ol>
<li>關閉這一頁，到資料夾雙擊「<b>啟動離線工作台.cmd</b>」。</li>
<li>工作台會在背景啟動，不必保留黑色視窗。</li>
<li>瀏覽器會自動開啟工作台；這一頁也會跟著自動轉過去。</li>
</ol>
<a class="go" href="${appUrl(currentPort)}">立刻開啟工作台</a>
<div class="wait">● 正在檢查本機伺服器（8768～8777），啟動後會自動轉向…</div>
<div class="tip">小提示：請用「啟動離線工作台.cmd」開啟（預設 8768 埠，被占用會自動換下一個）。如果按了按鈕還是顯示「無法存取」，通常是伺服器還沒啟動；請看本機資料\\啟動紀錄.log。</div>
</div>
</body>`;
      reveal();
      setInterval(function () {
        findServer().then(function (port) {
          if (port) enter(port);
          var link = document.querySelector(".go");
          if (link) link.href = appUrl(port || currentPort);
        });
      }, 2000);
    }
    findServer().then(function (port) {
      if (port) enter(port);
      else { currentPort = PORTS[0]; launcher(); }
    });
  } catch (error) { reveal(); }
})();
