<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0c0f14">
<title>Bridge Dashboard</title>
<link rel="stylesheet" href="app.css">
</head>
<body>
<header>
  <h1>Bridge Dashboard</h1>
  <span id="status" class="pill">connecting…</span>
</header>
<nav class="nav"><a href="/">Console</a><a href="/dashboard.html" class="active">Dashboard</a></nav>
<p class="sub" style="margin-top:0">Live view of every device pushing to this server — from anywhere on the internet.</p>

<div class="grid3" style="margin-bottom:14px">
  <div class="metric"><div class="k">Latest</div><div class="v" id="mLatest">—</div></div>
  <div class="metric"><div class="k">Messages</div><div class="v" id="mCount">0</div></div>
  <div class="metric"><div class="k">Devices</div><div class="v" id="mDevices">0</div></div>
</div>

<div class="panel">
  <h2>Live signal</h2>
  <canvas id="chart" width="780" height="160"></canvas>
</div>

<div class="panel">
  <h2>Devices</h2>
  <div id="devices"><div class="sub">waiting for data…</div></div>
</div>

<div class="panel">
  <h2>Alert feed</h2>
  <div id="alerts" class="logbox" style="height:130px"><span class="log-sys">no alerts yet</span></div>
</div>

<div class="panel">
  <h2>Recent stream</h2>
  <div id="feed" class="logbox"></div>
</div>

<script>
const $ = id => document.getElementById(id);
const series = [];
const devices = {};
let count = 0;

function setStatus(text,cls){ const s=$('status'); s.textContent=text; s.className='pill'+(cls?' '+cls:''); }

function ingest(d){
  if(!d || !d.type) return;
  count++; $('mCount').textContent=count;

  if(d.dev){
    devices[d.dev] = { last: Date.now(), raw: d.raw, type: d.type };
    renderDevices();
  }
  const val = (d.v!=null)?d.v:d.raw;
  if(d.type==='t' && typeof val==='number'){
    $('mLatest').textContent = val.toFixed(2);
    series.push(val); if(series.length>160) series.shift(); drawChart();
  }
  if(d.type==='a'){
    const line=`[${new Date().toLocaleTimeString()}] ${d.dev||'device'}  ${d.msg} @ raw ${d.raw}`;
    const el=$('alerts'); if(el.querySelector('.log-sys')) el.innerHTML='';
    el.innerHTML += `<span class="log-a">${line}</span>\n`; el.scrollTop=el.scrollHeight;
  }
  const fcls = {t:'log-t',a:'log-a',e:'log-e',k:'log-k'}[d.type]||'log-sys';
  const feed=$('feed');
  feed.innerHTML += `<span class="${fcls}">[${new Date().toLocaleTimeString()}] ${JSON.stringify(d)}</span>\n`;
  feed.scrollTop=feed.scrollHeight;
}

function renderDevices(){
  const keys=Object.keys(devices);
  $('mDevices').textContent=keys.length;
  $('devices').innerHTML = keys.map(k=>{
    const d=devices[k], ago=Math.round((Date.now()-d.last)/1000);
    return `<div class="devrow"><span><span class="dot"></span>${k}</span>`+
           `<span>raw ${d.raw ?? '—'} · ${ago}s ago</span></div>`;
  }).join('');
}

function drawChart(){
  const c=$('chart'), ctx=c.getContext('2d'), w=c.width, h=c.height;
  ctx.clearRect(0,0,w,h); if(series.length<2) return;
  const min=Math.min(...series), max=Math.max(...series), span=(max-min)||1;
  ctx.strokeStyle='#222a36'; ctx.lineWidth=1;
  for(let i=0;i<=4;i++){ const y=i/4*h; ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(w,y); ctx.stroke(); }
  ctx.beginPath(); ctx.lineWidth=2; ctx.strokeStyle='#36e0b0';
  series.forEach((v,i)=>{ const x=i/(series.length-1)*w, y=h-((v-min)/span)*(h-12)-6; i?ctx.lineTo(x,y):ctx.moveTo(x,y); });
  ctx.stroke();
}

async function loadHistory(){
  try{
    const rows = await (await fetch('/api/readings?limit=120')).json();
    rows.forEach(ingest);
  }catch(e){ /* server may be fresh */ }
}

function connectWS(){
  const proto = location.protocol==='https:'?'wss':'ws';
  const ws = new WebSocket(`${proto}://${location.host}`);
  ws.onopen  = ()=> setStatus('live','on');
  ws.onclose = ()=>{ setStatus('reconnecting…','busy'); setTimeout(connectWS,1500); };
  ws.onerror = ()=> setStatus('error','busy');
  ws.onmessage = (ev)=>{ try{ const d=JSON.parse(ev.data); if(d.type!=='hello') ingest(d); }catch{} };
}

loadHistory().then(connectWS);
setInterval(renderDevices, 2000);
</script>
</body>
</html>
