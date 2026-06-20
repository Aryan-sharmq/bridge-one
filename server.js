<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0c0f14">
<title>Bridge Console</title>
<link rel="stylesheet" href="app.css">
</head>
<body>
<header>
  <h1>Bridge Console</h1>
  <span id="status" class="pill">disconnected</span>
</header>
<nav class="nav"><a href="/" class="active">Console</a><a href="/dashboard.html">Dashboard</a></nav>

<div id="banner" class="banner">
  <span id="bannerMsg">Alert</span>
  <button class="sm danger" onclick="hideBanner()">Dismiss</button>
</div>

<div class="panel">
  <div class="row" style="justify-content:space-between">
    <div>
      <div id="devname" style="font-family:var(--mono);font-size:14px">no device</div>
      <div class="sub" id="lastSeen">tap connect, then pick your node</div>
    </div>
    <div class="row">
      <button id="btnConnect" class="primary">Connect</button>
      <button id="btnDisconnect" class="danger" disabled>Disconnect</button>
    </div>
  </div>
</div>

<div class="panel">
  <h2>Live telemetry</h2>
  <div class="reading"><span id="reading">—</span> <small id="unit"></small></div>
  <canvas id="spark" width="780" height="70"></canvas>
</div>

<div class="panel">
  <h2>Control</h2>
  <div class="stack">
    <div class="grid">
      <button class="cmd" data-cmd="LED:ON" disabled>LED on</button>
      <button class="cmd" data-cmd="LED:OFF" disabled>LED off</button>
    </div>
    <div>
      <label>Dimmer / PWM (0–255)</label>
      <div class="row">
        <input id="pwm" type="range" min="0" max="255" value="0" disabled style="padding:0">
        <button id="btnPwm" class="sm" disabled>Send</button>
      </div>
    </div>
    <div class="row" style="justify-content:space-between">
      <span style="font-size:13px;color:var(--muted)">Streaming mode</span>
      <span class="seg">
        <button id="modeStream" class="sm cmdmode" data-cmd="MODE:STREAM" disabled>Stream</button>
        <button id="modeIdle" class="sm cmdmode" data-cmd="MODE:IDLE" disabled>Idle</button>
      </span>
    </div>
    <div>
      <label>Telemetry rate (ms)</label>
      <div class="row">
        <input id="rate" type="number" value="1000" min="100" disabled>
        <button id="btnRate" class="sm" disabled>Apply</button>
      </div>
    </div>
  </div>
</div>

<div class="panel">
  <h2>Alert thresholds</h2>
  <div class="grid">
    <div><label>Low limit (raw 0–4095)</label><input id="lowLimit" type="number" value="600" disabled></div>
    <div><label>High limit (raw 0–4095)</label><input id="highLimit" type="number" value="3500" disabled></div>
  </div>
  <button id="btnLimits" class="sm" style="margin-top:12px" disabled>Apply thresholds to board</button>
  <div class="sub">The board fires an alert the instant a reading crosses these — no polling.</div>
</div>

<div class="panel">
  <h2>Cloud bridge</h2>
  <label>Server endpoint (POST JSON) — defaults to this server</label>
  <input id="endpoint" value="/api/telemetry">
  <div class="row" style="margin-top:12px;justify-content:space-between">
    <label class="switch"><input type="checkbox" id="pushOn" checked> Forward readings + alerts to cloud</label>
    <span id="pushStat" class="sub" style="margin:0">idle</span>
  </div>
  <div class="sub">Open the Dashboard in another tab or on another device to watch this data live.</div>
</div>

<div class="panel">
  <h2>Log</h2>
  <div id="log" class="logbox"></div>
</div>

<script>
const SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const CMD     = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
const TELEM   = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

let device, cmdChar, telemChar;
const history = [];
const enc = new TextEncoder(), dec = new TextDecoder();
const $ = id => document.getElementById(id);

function log(msg, cls){
  const el=$('log'), t=new Date().toLocaleTimeString();
  el.innerHTML += `<span class="log-${cls||'sys'}">[${t}] ${msg}</span>\n`;
  el.scrollTop = el.scrollHeight;
}
function setStatus(text,cls){ const s=$('status'); s.textContent=text; s.className='pill'+(cls?' '+cls:''); }
function setControls(on){
  $('btnDisconnect').disabled=!on; $('btnConnect').disabled=on;
  document.querySelectorAll('.cmd,.cmdmode').forEach(b=>b.disabled=!on);
  ['pwm','btnPwm','rate','btnRate','lowLimit','highLimit','btnLimits'].forEach(id=>$(id).disabled=!on);
}
function showBanner(text){ $('bannerMsg').textContent=text; $('banner').classList.add('show'); beep(); }
function hideBanner(){ $('banner').classList.remove('show'); }
function beep(){
  try{ const a=new (window.AudioContext||window.webkitAudioContext)();
    const o=a.createOscillator(), g=a.createGain();
    o.frequency.value=880; o.connect(g); g.connect(a.destination);
    g.gain.setValueAtTime(.08,a.currentTime); o.start();
    g.gain.exponentialRampToValueAtTime(.0001,a.currentTime+.25); o.stop(a.currentTime+.26);
  }catch{}
}
function toast(text){ $('lastSeen').innerHTML='<span style="color:var(--accent)">✓ '+text+'</span>'; }

if(!navigator.bluetooth){
  log('Web Bluetooth not available. Use Chrome/Edge on Android or desktop, over http://localhost or HTTPS.','sys');
  $('btnConnect').disabled = true;
}

async function connect(){
  try{
    setStatus('scanning…','busy');
    device = await navigator.bluetooth.requestDevice({ filters:[{ services:[SERVICE] }], optionalServices:[SERVICE] });
    device.addEventListener('gattserverdisconnected', onDrop);
    setStatus('connecting…','busy');
    const server = await device.gatt.connect();
    const svc = await server.getPrimaryService(SERVICE);
    cmdChar   = await svc.getCharacteristic(CMD);
    telemChar = await svc.getCharacteristic(TELEM);
    await telemChar.startNotifications();
    telemChar.addEventListener('characteristicvaluechanged', onMessage);
    $('devname').textContent = device.name || device.id;
    setStatus('connected','on'); setControls(true);
    log('Connected to '+(device.name||device.id),'sys');
    send('PING');
  }catch(e){ setStatus('disconnected'); log('Connect failed: '+e.message,'sys'); }
}
function onDrop(){ setStatus('disconnected'); setControls(false); log('Device disconnected','sys'); }
function disconnect(){ if(device && device.gatt.connected) device.gatt.disconnect(); }

async function send(cmd){
  if(!cmdChar) return;
  try{ await cmdChar.writeValue(enc.encode(cmd)); log('TX  '+cmd,'tx'); }
  catch(e){ log('TX failed: '+e.message,'sys'); }
}

function onMessage(ev){
  const text = dec.decode(ev.target.value);
  let d; try{ d=JSON.parse(text); }catch{ log('RX  '+text,'sys'); return; }

  if(d.type==='t'){
    log('RX  '+text,'t');
    const val=(d.v!=null)?d.v:d.raw;
    $('reading').textContent=(typeof val==='number')?val.toFixed(3):val;
    $('unit').textContent=(d.v!=null)?'V':'';
    $('lastSeen').textContent='last reading '+new Date().toLocaleTimeString();
    history.push(Number(val)); if(history.length>120) history.shift(); drawSpark();
    if($('pushOn').checked) pushCloud(d);
  } else if(d.type==='a'){
    log('ALERT  '+d.msg+' @ raw '+d.raw,'a');
    showBanner('Threshold crossed: '+d.msg+' (raw '+d.raw+')');
    if($('pushOn').checked) pushCloud(d);
  } else if(d.type==='e'){
    log('EVENT  '+d.msg,'e');
    $('lastSeen').innerHTML='<span class="log-e">⚡ hardware: '+d.msg+'</span>';
    if($('pushOn').checked) pushCloud(d);
  } else if(d.type==='k'){
    log('ACK  '+d.cmd,'k'); toast(d.cmd+' acknowledged');
  }
}

function drawSpark(){
  const c=$('spark'), ctx=c.getContext('2d'), w=c.width, h=c.height;
  ctx.clearRect(0,0,w,h); if(history.length<2) return;
  const min=Math.min(...history), max=Math.max(...history), span=(max-min)||1;
  ctx.beginPath(); ctx.lineWidth=2; ctx.strokeStyle='#36e0b0';
  history.forEach((v,i)=>{ const x=i/(history.length-1)*w, y=h-((v-min)/span)*(h-8)-4; i?ctx.lineTo(x,y):ctx.moveTo(x,y); });
  ctx.stroke();
}

async function pushCloud(data){
  const url=$('endpoint').value.trim(); if(!url) return;
  $('pushStat').textContent='posting…';
  try{
    const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    $('pushStat').textContent = r.ok ? 'pushed '+new Date().toLocaleTimeString() : 'http '+r.status;
  }catch(e){ $('pushStat').textContent='error (check URL/CORS)'; }
}

try{ const s=localStorage.getItem('ble_endpoint'); if(s)$('endpoint').value=s; }catch{}
$('endpoint').addEventListener('change',e=>{ try{localStorage.setItem('ble_endpoint',e.target.value);}catch{} });

$('btnConnect').onclick=connect;
$('btnDisconnect').onclick=disconnect;
document.querySelectorAll('.cmd,.cmdmode').forEach(b=>b.onclick=()=>send(b.dataset.cmd));
$('btnPwm').onclick=()=>send('PWM:'+$('pwm').value);
$('btnRate').onclick=()=>send('RATE:'+$('rate').value);
$('btnLimits').onclick=()=>{ send('LIMIT:LOW:'+$('lowLimit').value); send('LIMIT:HIGH:'+$('highLimit').value); };

log('Console ready.','sys');
</script>
</body>
</html>
