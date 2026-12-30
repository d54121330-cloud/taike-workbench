(function () {
  function reveal() { document.documentElement.style.visibility = ""; }
  if (location.protocol !== "file:") return;
  try {
    // 連接埠與 taike_config.py 的 PORT 一致；改連接埠時兩邊一起改。
    var APP = "http://127.0.0.1:8768/";
    document.documentElement.style.visibility = "hidden";
    var redirected = false;
    function enter() {
      if (redirected) return;
      redirected = true;
      location.replace(APP);
    }
    function probe(callback) {
      var settled = false;
      var timer = setTimeout(function () { if (!settled) { settled = true; callback(false); } }, 2500);
      try {
        fetch(APP + "api/status", { mode: "no-cors", cache: "no-store" }).then(function () {
          if (!settled) { settled = true; clearTimeout(timer); callback(true); }
        }, function () {
          if (!settled) { settled = true; clearTimeout(timer); callback(false); }
        });
      } catch (error) {
        if (!settled) { settled = true; clearTimeout(timer); callback(false); }
      }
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
<div class="ver">v1.2</div>
<ol>
<li>關閉這一頁，到資料夾雙擊「<b>啟動離線工作台.cmd</b>」。</li>
<li>工作台會在背景啟動，不必保留黑色視窗。</li>
<li>瀏覽器會自動開啟工作台；這一頁也會跟著自動轉過去。</li>
</ol>
<a class="go" href="${APP}">立刻開啟工作台</a>
<div class="wait">● 正在檢查本機伺服器，啟動後會自動轉向…</div>
<div class="tip">小提示：請用「啟動離線工作台.cmd」開啟（預設 8768 埠，被占用會自動換下一個）。如果按了按鈕還是顯示「無法存取」，通常是伺服器還沒啟動；請看本機資料\\啟動紀錄.log。</div>
</div>
</body>`;
      reveal();
      setInterval(function () { probe(function (ok) { if (ok) enter(); }); }, 2000);
    }
    probe(function (ok) { if (ok) enter(); else launcher(); });
  } catch (error) { reveal(); }
})();
