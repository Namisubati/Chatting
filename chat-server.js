// Chat for two. Needs Node.js 18+, no packages.
// Set ROOM_PASSWORD (8+ characters), then run: node chat-server.js
const http = require('http');
const crypto = require('crypto');

const PASSWORD = process.env.ROOM_PASSWORD;
if (!PASSWORD || PASSWORD.length < 8) { console.error('Set ROOM_PASSWORD (at least 8 characters).'); process.exit(1); }
const sha = (s) => crypto.createHash('sha256').update(s).digest();
const clients = new Map();   // connection -> name
const tokens = new Set();
const messages = [];
const EMOJIS = ['❤️', '😂', '👍', '😮', '😢'];
let nextId = 1;
let games = {};
let fails = 0, windowStart = Date.now();

const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Tic Tac Toe</title><style>
:root{--bg:#f6f4fb;--fg:#1d1830;--card:#fff;--me:#5b3fd1}
@media(prefers-color-scheme:dark){:root{--bg:#121019;--fg:#eeeaf8;--card:#241f33;--me:#6d4fe0;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;height:100dvh;display:flex;flex-direction:column;background:var(--bg);color:var(--fg)}
form{display:flex;gap:8px;padding:12px}#login{flex-direction:column;margin:auto;width:min(320px,100%)}
input,button{font:inherit;padding:12px;border-radius:22px;border:1px solid #8884;background:var(--card);color:var(--fg)}input{flex:1;min-width:0}
button{background:var(--me);color:#fff}#chat{display:none;flex-direction:column;flex:1;min-height:0}
#status,#typing{padding:8px 14px;text-align:center;opacity:.75}#typing{min-height:36px;text-align:left}
#list{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:6px}
.m{max-width:80%;padding:8px 14px;border-radius:18px;background:var(--card);align-self:flex-start;overflow-wrap:anywhere;white-space:pre-wrap}
.me{background:var(--me);color:#fff;align-self:flex-end}small{display:block;opacity:.7}#err{text-align:center}
.r{font-size:1.2em}.pick button{padding:4px 8px;border:0;background:none}
#games{display:none;position:fixed;inset:0;background:var(--bg);overflow:auto;padding:12px;text-align:center}
#games button{margin:4px}#board{display:grid;gap:2px;width:min(360px,100%);margin:10px auto}
#board button{margin:0;padding:0;aspect-ratio:1;border-radius:6px;background:var(--card);color:var(--fg);font-size:1.7rem}
#board button.light{background:#eadcc0;color:#000}#board button.dark{background:#a97c55;color:#000}#board button.sel{outline:3px solid var(--me);outline-offset:-3px}
#love{display:none;position:fixed;inset:0;z-index:5;background:#000b;align-items:center;justify-content:center;padding:24px}
#words{max-width:340px;padding:28px 22px;border-radius:22px;border:3px solid #ff2bd6;background:#1a0716;box-shadow:0 0 12px #ff2bd6,0 0 40px #ff2bd6,inset 0 0 18px #ff2bd655;color:#dff4ff;font-size:1.4rem;line-height:1.6;text-align:center}
#words span{opacity:0;animation:word .5s forwards}@keyframes word{from{opacity:0;text-shadow:0 0 14px #fff}to{opacity:1;text-shadow:0 0 6px #9fd8ff}}
#kiss{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:6;display:none}
#cover{position:fixed;inset:0;z-index:4;background:var(--bg);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px}
#stop{position:absolute;top:12px;right:12px;background:none;border:0;padding:6px;font-size:1.6rem}
#solo{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;width:min(320px,90vw)}
#solo button{aspect-ratio:1;border-radius:12px;background:var(--card);color:var(--fg);font-size:2.4rem;padding:0}
audio{display:block;width:230px;max-width:100%}
</style></head><body>
<form id="login"><h2>Chat for two</h2><input id="name" placeholder="Your name" maxlength="20" required>
<input id="pw" type="password" placeholder="Room password" required><button>Start chatting</button><div id="err"></div></form>
<div id="chat"><div id="status">Connecting...</div><div id="list"></div><div id="typing"></div>
<form id="send"><button type="button" id="mic">🎤</button><input id="text" placeholder="Message..." maxlength="1000" autocomplete="off"><button>Send</button></form></div>
<div id="games"><button onclick="hideGames()">✕ Back to chat</button><h2>🎮 Games</h2>
<button onclick="pick('ttt')">Tic tac toe</button>
<p id="info">Pick a game</p><div id="board"></div><div id="ctrl"></div></div>
<div id="love"><div id="words"></div></div><canvas id="kiss"></canvas>
<div id="cover"><button id="stop">🛑</button><h2>Tic Tac Toe</h2><div id="note"></div><div id="solo"></div><button id="again">New game</button></div>
<script>
const $=id=>document.getElementById(id);let me,token,timer,last=0;const unseen=new Set();
const post=(u,b)=>fetch(u,{method:'POST',body:JSON.stringify({token,...b})});
$('login').onsubmit=async e=>{e.preventDefault();me=$('name').value.trim();if(!me)return;
const r=await post('/login',{password:$('pw').value});
if(!r.ok){$('err').textContent=r.status===429?'Too many tries. Wait 10 minutes.':'Wrong password.';return}
token=(await r.json()).token;$('login').style.display='none';$('chat').style.display='flex';
const es=new EventSource('/events?token='+token+'&name='+encodeURIComponent(me));
es.onopen=()=>$('list').textContent='';
es.onerror=()=>{$('status').textContent=es.readyState===2?'Room full or session ended. Reload.':'Reconnecting...'};
es.onmessage=ev=>{const m=JSON.parse(ev.data);
if(m.type==='love'){showLove(m.key);return}
if(m.type==='kiss'){showKiss();return}
if(m.type==='kill'){kill();return}
if(m.type==='games'){$('games').style.display='block';draw();return}
if(m.type==='game'){if(m.state)G[m.game]=m.state;else delete G[m.game];draw();return}
if(m.type==='online'){players=m.names.slice().sort();draw();const o=m.names.slice();o.splice(o.indexOf(me),1);$('status').textContent=o.length?'🟢 '+o[0]+' is online':'⚪ Partner is offline';return}
if(m.type==='typing'){if(m.name!==me){$('typing').textContent=m.name+' is typing...';clearTimeout(timer);timer=setTimeout(()=>$('typing').textContent='',2000)}return}
let d=document.getElementById('m'+m.id);const isNew=!d;
if(isNew){d=document.createElement('div');d.id='m'+m.id;$('list').append(d)}
const mine=m.name===me,n=document.createElement('small'),r=document.createElement('div');
d.className='m'+(mine?' me':'');r.className='r';r.textContent=Object.values(m.reacts).join(' ');
n.textContent=m.name+' · '+new Date(m.time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+(mine?(m.seen?' · ✓✓ Seen':' · ✓ Sent'):'');
let body=d.querySelector('audio');
if(!body&&m.audio){body=document.createElement('audio');body.controls=true;body.src=m.audio;body.onclick=ev=>ev.stopPropagation()}
if(body&&!isNew){d.querySelector('small').replaceWith(n);d.querySelector('.r').replaceWith(r)}
else d.replaceChildren(n,body||document.createTextNode(m.text),r);
d.onclick=()=>{const old=d.querySelector('.pick');if(old){old.remove();return}
const p=document.createElement('div');p.className='pick';
for(const x of ['❤️','😂','👍','😮','😢']){const k=document.createElement('button');k.textContent=x;
k.onclick=ev=>{ev.stopPropagation();p.remove();post('/react',{name:me,id:m.id,emoji:x})};p.append(k)}d.append(p)};
if(isNew){if(!mine)$('typing').textContent='';$('list').scrollTop=1e9}
if(!mine&&!m.seen){unseen.add(m.id);markSeen()}};
document.onvisibilitychange=markSeen;};
let players=[],cur='',sel='';const G={};
function hideGames(){$('games').style.display='none'}
function pick(g){cur=g;sel='';draw()}
function save(st){post('/game',{game:cur,state:st})}
function btn(box,label,fn,cls){const b=document.createElement('button');b.textContent=label;b.onclick=fn;if(cls)b.className=cls;$(box).append(b);return b}
function draw(){if(!cur)return;$('board').textContent='';$('ctrl').textContent='';
if(players.length<2){$('info').textContent='Waiting for your partner...';return}
const i=players.indexOf(me);({ttt:drawTtt})[cur](i);btn('ctrl','New game',()=>save(null))}
function drawTtt(i){const c=G.ttt||Array(9).fill('');$('board').style.gridTemplateColumns='repeat(3,1fr)';
const win=['012','345','678','036','147','258','048','246'].map(l=>c[l[0]]&&c[l[0]]===c[l[1]]&&c[l[0]]===c[l[2]]?c[l[0]]:'').find(Boolean);
const turn=c.filter(Boolean).length%2,my='XO'[i];
$('info').textContent=win?(win===my?'You win! 🎉':'You lose'):c.every(Boolean)?'Draw':'You are '+my+' · '+(turn===i?'Your turn':'Their turn');
c.forEach((v,k)=>btn('board',v,()=>{if(win||v||turn!==i)return;const n=c.slice();n[k]=my;save(n)}))}
const LOVE={'10:45':'This is the time when you both got into a relationship.','2033x':'Will you marry me?',
'3wed':'Kitni acchi baat hai na maine uss din ye faisla leliya tha ki tumhara boyfriend banunga warna na jane aaj bhi waisa hi rhta meri jindagi ko sudharne ke liye sukriya meri jaan'};
let ready=0;
function showLove(key){const w=LOVE[key].split(' ');$('words').textContent='';
w.forEach((t,k)=>{const sp=document.createElement('span');sp.textContent=t;sp.style.animationDelay=k*.3+'s';$('words').append(sp,' ')});
ready=Date.now()+w.length*300+200;$('text').blur();$('love').style.display='flex'}
$('love').onclick=e=>{if(e.target===$('love')&&Date.now()>ready)$('love').style.display='none'};
function showKiss(){const cv=$('kiss'),W=cv.width=innerWidth,H=cv.height=innerHeight,c=cv.getContext('2d');cv.style.display='block';
const stamp=document.createElement('canvas');stamp.width=stamp.height=256;const s=stamp.getContext('2d');
s.font='200px sans-serif';s.textAlign='center';s.textBaseline='middle';s.fillText('😘',128,140);
const reach=Math.hypot(W,H)/2,bits=Array.from({length:1000},()=>({a:Math.random()*6.283,d:(.15+Math.random()*.85)*reach,z:14+Math.random()*22}));
let t0;const frame=now=>{t0=t0||now;const t=(now-t0)/1500;c.clearRect(0,0,W,H);
if(t>=1){cv.style.display='none';return}
if(t<.45){const z=40+Math.pow(t/.45,2)*Math.min(W,H)*.9;c.drawImage(stamp,(W-z)/2,(H-z)/2,z,z)}
else{const u=(t-.45)/.55,e=1-Math.pow(1-u,3);c.globalAlpha=Math.min(1,(1-u)*2);
for(const p of bits)c.drawImage(stamp,W/2+Math.cos(p.a)*p.d*e-p.z/2,H/2+Math.sin(p.a)*p.d*e-p.z/2,p.z,p.z);c.globalAlpha=1}
requestAnimationFrame(frame)};requestAnimationFrame(frame)}
function kill(){dropVoice();$('list').textContent='';$('text').value='';$('typing').textContent='';unseen.clear();
$('love').style.display='none';$('words').textContent='';$('kiss').style.display='none';
$('text').blur();$('games').style.display='block';pick('ttt')}
//COVER
let cells,done;
const WINS=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const won=p=>WINS.some(l=>l.every(k=>cells[k]===p));
function finish(){done=won('X')?'You win! 🎉':won('O')?'You lose':cells.every(Boolean)?'Draw':'';return done}
function phone(){const free=cells.map((v,k)=>v?-1:k).filter(k=>k>=0);
const spot=p=>free.find(k=>WINS.some(l=>l.includes(k)&&l.every(j=>j===k||cells[j]===p)));
let k=spot('O');if(k===undefined)k=spot('X');if(k===undefined)k=free[Math.floor(Math.random()*free.length)];cells[k]='O'}
function solo(){$('note').textContent=done||'Your turn (X)';$('solo').textContent='';
cells.forEach((v,k)=>{const b=document.createElement('button');b.textContent=v;b.onclick=()=>{if(v||done)return;cells[k]='X';if(!finish()){phone();finish()}solo()};$('solo').append(b)})}
function reset(){cells=Array(9).fill('');done='';solo()}
$('again').onclick=reset;$('stop').onclick=()=>$('cover').style.display='none';reset();
let rec,stopper;
function dropVoice(){if(rec&&rec.state==='recording'){rec.drop=true;rec.stop()}}
$('mic').onclick=async()=>{if(rec&&rec.state==='recording'){rec.stop();return}
let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:true})}catch(e){alert('Allow microphone access to send voice messages.');return}
const parts=[];rec=new MediaRecorder(stream,{audioBitsPerSecond:24000});const mr=rec;
mr.ondataavailable=e=>parts.push(e.data);
mr.onstop=()=>{clearTimeout(stopper);stream.getTracks().forEach(t=>t.stop());$('mic').textContent='🎤';if(mr.drop)return;
const f=new FileReader();f.onload=async()=>{const r=await post('/send',{name:me,audio:f.result});if(!r.ok)alert('Voice message not sent.')};
f.readAsDataURL(new Blob(parts,{type:mr.mimeType}))};
mr.start();$('mic').textContent='⏹️';stopper=setTimeout(()=>{if(mr.state==='recording')mr.stop()},60000)};
function markSeen(){if(document.hidden)return;unseen.forEach(id=>post('/seen',{name:me,id}));unseen.clear()}
$('text').oninput=()=>{if(Date.now()-last>1000){last=Date.now();post('/typing',{name:me})}};
$('send').onsubmit=async e=>{e.preventDefault();const t=$('text').value.trim();if(!t)return;if(t.toLowerCase()==='x')kill();
const r=await post('/send',{name:me,text:t});if(r.ok)$('text').value='';else alert('Not sent. Reload and try again.')};
</script></body></html>`;

function readJson(req, limit = 5000) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > limit) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(body) || {}); } catch { resolve({}); } });
  });
}
const reply = (res, code, headers = {}, body = '') => { res.writeHead(code, headers); res.end(body); };
const line = (m) => `data: ${JSON.stringify(m)}\n\n`;
const broadcast = (m) => clients.forEach((_, c) => c.write(line(m)));
const online = () => broadcast({ type: 'online', names: [...clients.values()] });

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/') return reply(res, 200, { 'Content-Type': 'text/html; charset=utf-8' }, PAGE);
  if (req.method === 'GET' && url.pathname === '/events') {
    if (!tokens.has(url.searchParams.get('token'))) return reply(res, 401);
    if (clients.size >= 2) return reply(res, 403);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.flushHeaders();
    messages.forEach((m) => res.write(line(m)));
    Object.entries(games).forEach(([game, state]) => res.write(line({ type: 'game', game, state })));
    clients.set(res, String(url.searchParams.get('name') || 'Guest').slice(0, 20));
    online();
    return req.on('close', () => { clients.delete(res); if (clients.size === 0) { messages.length = 0; games = {}; } else online(); });
  }
  if (req.method !== 'POST') return reply(res, 404);
  const body = await readJson(req, url.pathname === '/send' ? 1500000 : 5000);
  if (url.pathname === '/login') {
    if (Date.now() - windowStart > 600000) { fails = 0; windowStart = Date.now(); }
    if (fails >= 10) return reply(res, 429);
    if (!crypto.timingSafeEqual(sha(String(body.password || '')), sha(PASSWORD))) { fails++; return reply(res, 401); }
    const token = crypto.randomBytes(24).toString('hex');
    tokens.add(token);
    return reply(res, 200, { 'Content-Type': 'application/json' }, JSON.stringify({ token }));
  }
  if (!tokens.has(body.token)) return reply(res, 401);
  const name = String(body.name || '').slice(0, 20);
  if (url.pathname === '/typing') { broadcast({ type: 'typing', name }); return reply(res, 200); }
  if (url.pathname === '/react' || url.pathname === '/seen') {
    const m = messages.find((x) => x.id === body.id);
    if (m && url.pathname === '/seen' && name !== m.name) { m.seen = true; broadcast(m); }
    if (m && url.pathname === '/react' && name && EMOJIS.includes(body.emoji)) {
      if (m.reacts[name] === body.emoji) delete m.reacts[name]; else m.reacts[name] = body.emoji;
      broadcast(m);
    }
    return reply(res, 200);
  }
  if (url.pathname === '/game') {
    if (['ttt'].includes(body.game)) {
      if (body.state) games[body.game] = body.state; else delete games[body.game];
      broadcast({ type: 'game', game: body.game, state: body.state });
    }
    return reply(res, 200);
  }
  if (url.pathname === '/send') {
    const text = String(body.text || '').slice(0, 1000);
    if (name && text.trim().toLowerCase() === 'x') {
      messages.length = 0;
      broadcast({ type: 'kill' });
      return reply(res, 200);
    }
    const audio = /^data:audio\/(webm|mp4|ogg)[^,]*;base64,[A-Za-z0-9+\/=]+$/.test(body.audio) ? body.audio : '';
    if (name && (text || audio)) {
      const m = { id: nextId++, name, text, time: Date.now(), seen: false, reacts: {} };
      if (audio) m.audio = audio;
      messages.push(m);
      if (messages.length > 200) messages.shift();
      const voices = messages.filter((x) => x.audio);
      if (voices.length > 30) messages.splice(messages.indexOf(voices[0]), 1);
      broadcast(m);
      if (text.trim().toLowerCase() === '19dec') broadcast({ type: 'games' });
      const key = text.trim().toLowerCase();
      if (['10:45', '2033x', '3wed'].includes(key)) broadcast({ type: 'love', key });
      if (key === 'kiss') broadcast({ type: 'kiss' });
    }
    return reply(res, 200);
  }
  reply(res, 404);
}).listen(process.env.PORT || 3000, () => console.log('Chat running'));
