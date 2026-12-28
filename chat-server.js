// Chat for two. Needs Node.js 18+, no packages.
// Set ROOM_PASSWORD (8+ characters), then run: node chat-server.js
// To keep messages: set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN
const http = require('http');
const crypto = require('crypto');
const PASSWORD = process.env.ROOM_PASSWORD;
if (!PASSWORD || PASSWORD.length < 8) { console.error('Set ROOM_PASSWORD (at least 8 characters).'); process.exit(1); }
const sha = (s) => crypto.createHash('sha256').update(s).digest();
const clients = new Map(); // connection -> name
const tokens = new Set();
const messages = [];
const EMOJIS = ['❤️', '😂', '👍', '😮', '😢'];
let nextId = 1;
const clean = (v) => String(v || '').trim().replace(/^"|"$/g, '');
const DB = clean(process.env.UPSTASH_REDIS_REST_URL), KEY = clean(process.env.UPSTASH_REDIS_REST_TOKEN);
async function db(...cmd) {
const r = await fetch(DB, { method: 'POST', headers: { Authorization: 'Bearer ' + KEY }, body: JSON.stringify(cmd) });
const d = await r.json();
if (d.error) throw new Error(d.error);
return d.result;
}
let queue = Promise.resolve(); // database writes run one at a time, in order
function store(...cmd) {
if (DB) queue = queue.then(() => db(...cmd)).catch((e) => console.error('Database save failed:', e.message));
}
const save = (m) => store('HSET', 'chat', String(m.id), JSON.stringify(m));
const drop = (m) => { messages.splice(messages.indexOf(m), 1); store('HDEL', 'chat', String(m.id)); };
async function load() {
if (!DB) return console.log('No database set: messages are lost when the server restarts.');
try {
const ids = await db('HKEYS', 'chat');
for (let k = 0; k < ids.length; k += 20) {
const rows = await Promise.all(ids.slice(k, k + 20).map((id) => db('HGET', 'chat', id)));
rows.forEach((row) => row && messages.push(JSON.parse(row)));
}
messages.sort((a, b) => a.id - b.id);
nextId = messages.length ? messages[messages.length - 1].id + 1 : 1;
console.log('Database connected, messages loaded:', messages.length);
} catch (e) { console.error('Database load failed:', e.message); }
}
let strokes = [];
let games = {};
let fails = 0, windowStart = Date.now();
const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Tic Tac Toe</title>
<style>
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
.m{touch-action:pan-y;user-select:none;-webkit-user-select:none}
.q{border-left:3px solid #ff2bd6;padding:2px 8px;margin:4px 0;font-size:.85em;opacity:.8}
#reply{display:none;gap:8px;align-items:center;padding:0 14px}#reply span{flex:1;min-
width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}#reply button{padding:4px 12px}
#tools{display:flex;gap:8px;justify-content:center;padding:0 12px}#tools button{padding:6px 14px}
#board2,#card{display:none;position:fixed;inset:0;z-index:3;background:var(--bg);flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:12px}
#draw{width:min(92vw,70vh);aspect-ratio:1;background:#fff;border-radius:16px;touch-action:none}
#colors{display:flex;gap:10px}#colors button{width:38px;height:38px;padding:0;border:2px solid #fff}
#scratchbox{position:relative;width:min(88vw,360px);height:240px;display:flex;align-items:center;justify-content:center;padding:18px;border-radius:18px;border:3px solid #ff2bd6;background:#1a0716;color:#dff4ff;font-size:1.3rem;text-align:center;overflow:auto;user-select:none;-webkit-user-select:none}
#foil{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
</style></head><body>
<form id="login"><h2>Chat for two</h2><input id="name" placeholder="Your name" maxlength="20" required>
<input id="pw" type="password" placeholder="Room password" required><button>Start chatting</button><div id="err"></div></form>
<div id="chat"><div id="status">Connecting...</div><div id="tools"><button type="button" id="makeCard">🎁 Scratch card</button></div><div id="list"></div><div id="typing"></div><div id="reply"><span id="rtext"></span><button id="rx">✕</button></div>
<form id="send"><button type="button" id="mic">🎤</button><input id="text" placeholder="Message..." maxlength="1000" autocomplete="off"><button>Send</button></form></div>
<div id="games"><button onclick="hideGames()">✕ Back to chat</button><h2>🎮 Games</h2>
<button onclick="pick('ttt')">Tic tac toe</button>
<p id="info">Pick a game</p><div id="board"></div><div id="ctrl"></div></div>
<div id="love"><div id="words"></div></div><canvas id="kiss"></canvas>
<div id="cover"><button id="stop">🛑</button><h2>Tic Tac Toe</h2><div id="note"></div><div id="solo"></div><button id="again">New game</button></div>
<div id="board2"><div id="colors"></div><canvas id="draw" width="800" height="800"></canvas>
<div><button id="wipe">Clear</button> <button id="closeDraw">✕ Back to chat</button></div> </div>
<div id="card"><div id="scratchbox"><span id="secret"></span><canvas id="foil"></canvas></div>
<p>Scratch with your finger ✨</p><button id="closeCard">✕ Close</button></div>
<script>
const $=id=>document.getElementById(id);let me,token,timer,last=0;const unseen=new Set();
const post=(u,b)=>fetch(u,{method:'POST',body:JSON.stringify({token,...b})});
$('login').onsubmit=async e=>{e.preventDefault();me=$('name').value.trim();if(!me)return;
const r=await post('/login',{password:$('pw').value});
if(!r.ok){$('err').textContent=r.status===429?'Too many tries. Wait 10 minutes.':'Wrong password.';return}
token=(await r.json()).token;$('login').style.display='none';$('chat').style.display='flex';
const es=new EventSource('/events?token='+token+'&name='+encodeURIComponent(me));
es.onopen=()=>{$('list').textContent='';lines=[];paint()};
es.onerror=()=>{$('status').textContent=es.readyState===2?'Room full or session ended. Reload.':'Reconnecting...'};
es.onmessage=ev=>{const m=JSON.parse(ev.data);
if(m.type==='love'){showLove(m.key);return}
if(m.type==='kiss'){showKiss();return}
if(m.type==='draw'){if(m.clear)lines=[];else lines.push(m);paint();return}
if(m.type==='doodle'){openDoodle();return}
if(m.type==='kill'){kill();return}
if(m.type==='games'){$('games').style.display='block';draw();return}
if(m.type==='game'){if(m.state)G[m.game]=m.state;else delete G[m.game];draw();return}
if(m.type==='online'){players=m.names.slice().sort();draw();const
o=m.names.slice();o.splice(o.indexOf(me),1);$('status').textContent=o.length?'🟢 '+o[0]+' is online':'⚪ Partner is offline';return}
if(m.type==='typing'){if(m.name!==me){$('typing').textContent=m.name+' is typing...';clearTimeout(timer);timer=setTimeout(()=>$('typing').textContent='',2000)}return}
let d=document.getElementById('m'+m.id);const isNew=!d;
if(isNew){d=document.createElement('div');d.id='m'+m.id;$('list').append(d)}
const mine=m.name===me,n=document.createElement('small'),r=document.createElement('div');
d.className='m'+(mine?' me':'');r.className='r';r.textContent=Object.values(m.reacts).join(' ');
n.textContent=m.name+' · '+new Date(m.time).toLocaleTimeString([], {hour:'numeric',minute:'2-digit',hour12:true})+(mine?(m.seen?' · ✓✓ Seen':' · ✓ Sent'):'');
let body=d.querySelector('audio,.gift');
if(!body&&m.scratch)
{body=document.createElement('button');body.className='gift';body.textContent=mine?'🎁 Your scratch card':'🎁 Tap to scratch';body.onclick=ev=>{ev.stopPropagation();openCard(m.text)}}
if(!body&&m.audio)
{body=document.createElement('audio');body.controls=true;body.src=m.audio;body.onclick=ev=>ev.stopPropagation()}
if(body&&!isNew){d.querySelector('small').replaceWith(n);d.querySelector('.r').replaceWith(r)}
else{d.replaceChildren(n,body||document.createTextNode(m.text),r);
if(m.reply){const q=document.createElement('div');q.className='q';q.textContent=m.reply.name+': '+m.reply.text;n.after(q)}swipe(d,m)}
d.onclick=()=>{if(d.swiped){d.swiped=false;return}const old=d.querySelector('.pick');if(old) {old.remove();return}
const p=document.createElement('div');p.className='pick';
for(const x of ['❤️','😂','👍','😮','😢']){const
k=document.createElement('button');k.textContent=x;
k.onclick=ev=>{ev.stopPropagation();p.remove();post('/react',
{name:me,id:m.id,emoji:x})};p.append(k)}d.append(p)};
if(isNew){if(!mine)$('typing').textContent='';$('list').scrollTop=1e9}
if(!mine&&!m.seen){unseen.add(m.id);markSeen()}};
document.onvisibilitychange=markSeen;};
let players=[],cur='',sel='';const G={};
function hideGames(){$('games').style.display='none'}
function pick(g){cur=g;sel='';draw()}
function save(st){post('/game',{game:cur,state:st})}
function btn(box,label,fn,cls){const
b=document.createElement('button');b.textContent=label;b.onclick=fn;if(cls)b.className=cls;$(box).append(b);return b}
function draw(){if(!cur)return;$('board').textContent='';$('ctrl').textContent='';
const i=players.indexOf(me);({ttt:drawTtt})[cur](i);btn('ctrl','New game',()=>save(null))}
function drawTtt(i){const
c=G.ttt||Array(9).fill('');$('board').style.gridTemplateColumns='repeat(3,1fr)';
const win=
['012','345','678','036','147','258','048','246'].map(l=>c[l[0]]&&c[l[0]]===c[l[1]]&&c[l[0]]=== c[l[2]]?c[l[0]]:'').find(Boolean);
const turn=c.filter(Boolean).length%2,my='XO'[i];
$('info').textContent=players.length<2?'Waiting for your partner...':win?(win===my?'You win! 🎉':'You lose'):c.every(Boolean)?'Draw':'You are '+my+' · '+(turn===i?'Your turn':'Their turn');
c.forEach((v,k)=>btn('board',v,()=>{if(players.length<2||win||v||turn!==i)return;const n=c.slice();n[k]=my;save(n)}))}
const LOVE={'10:45':'This is the time when you both got into a relationship.','2033x':'Will you marry me?',
'3wed':'Kitni acchi baat hai na maine uss din ye faisla leliya tha ki tumhara boyfriend banunga warna na jane aaj bhi waisa hi rhta meri jindagi ko sudharne ke liye sukriya meri jaan'};
let ready=0;
function showLove(key){const w=LOVE[key].split(' ');$('words').textContent='';
w.forEach((t,k)=>{const sp=document.createElement('span');sp.textContent=t;sp.style.animationDelay=k*.3+'s';$('words').append(sp,' ')});
ready=Date.now()+w.length*300+200;$('text').blur();$('love').style.display='flex'}
$('love').onclick=e=> {if(e.target===$('love')&&Date.now()>ready)$('love').style.display='none'};
function showKiss(){const
cv=$('kiss'),W=cv.width=innerWidth,H=cv.height=innerHeight,c=cv.getContext('2d');cv.style.display='block';
const stamp=document.createElement('canvas');stamp.width=stamp.height=256;const s=stamp.getContext('2d');
s.font='200px sans-serif';s.textAlign='center';s.textBaseline='middle';s.fillText('😘',128,140);
const reach=Math.hypot(W,H)/2,bits=Array.from({length:1000},()=>({a:Math.random()*6.283,d: (.15+Math.random()*.85)*reach,z:14+Math.random()*22}));
const small=document.createElement('canvas');small.width=small.height=40;small.getContext('2d').drawImage(stamp,0,0,40,40);
let t=0,last0;const frame=now=>{if(last0)t+=Math.min(now-last0,75)/1500;last0=now;c.clearRect(0,0,W,H);
if(t>=1){cv.style.display='none';return}
if(t<.45){const z=40+Math.pow(t/.45,2)*Math.min(W,H)*.9;c.drawImage(stamp,(W-z)/2,(H-z)/2,z,z)}
else{const u=(t-.45)/.55,e=1-Math.pow(1-u,3);c.globalAlpha=Math.min(1,(1-u)*2);
for(const p of bits)c.drawImage(small,W/2+Math.cos(p.a)*p.d*e-p.z/2,H/2+Math.sin(p.a)*p.d*e-p.z/2,p.z,p.z);c.globalAlpha=1}
requestAnimationFrame(frame)};requestAnimationFrame(frame)}
function kill(){dropVoice();pts=null;lines= [];paint();$('board2').style.display='none';$('card').style.display='none';$('secret').textContent='';setReply(null);$('list').textContent='';$('text').value='';$('typing').textContent='';unseen.clear();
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
cells.forEach((v,k)=>{const b=document.createElement('button');b.textContent=v;b.onclick=()=>
{if(v||done)return;cells[k]='X';if(!finish()){phone();finish()}solo()};$('solo').append(b)})}
function reset(){cells=Array(9).fill('');done='';solo()}
$('again').onclick=reset;$('stop').onclick=()=>$('cover').style.display='none';reset();
let rec,stopper;
function dropVoice(){if(rec&&rec.state==='recording'){rec.drop=true;rec.stop()}}
$('mic').onclick=async()=>{if(rec&&rec.state==='recording'){rec.stop();return}
let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:true})}catch(e) {alert('Allow microphone access to send voice messages.');return}
const parts=[];rec=new MediaRecorder(stream,{audioBitsPerSecond:24000});const mr=rec;
mr.ondataavailable=e=>parts.push(e.data);
mr.onstop=()=> {clearTimeout(stopper);stream.getTracks().forEach(t=>t.stop());$('mic').textContent='🎤';if(mr.drop)return;
const f=new FileReader();f.onload=async()=>{const r=await post('/send',
{name:me,audio:f.result,replyId});if(r.ok)setReply(null);if(!r.ok)alert('Voice message not sent.')};
f.readAsDataURL(new Blob(parts,{type:mr.mimeType}))};
mr.start();$('mic').textContent='⏹️';stopper=setTimeout(()=> {if(mr.state==='recording')mr.stop()},180000)};
let replyId=0;
function setReply(m){replyId=m?m.id:0;$('reply').style.display=m?'flex':'none';
$('rtext').textContent=m?'↩ '+m.name+': '+(m.audio?'🎤 Voice message':m.scratch?'🎁 Scratch card':m.text):''}
$('rx').onclick=()=>setReply(null);
function swipe(d,m){let x0=null,y0,dx=0;
d.onpointerdown=e=> {d.swiped=false;if(e.target.tagName==='AUDIO'||e.target.tagName==='BUTTON')return;x0=e.clientX; y0=e.clientY;dx=0};
d.onpointermove=e=>{if(x0===null)return;const x=e.clientX-x0;if(!dx&&Math.abs(x) <=Math.abs(e.clientY-y0)+8)return;
dx=Math.max(0,Math.min(x,90));if(dx) {d.swiped=true;try{d.setPointerCapture(e.pointerId)}catch(err) {}d.style.transform='translateX('+dx+'px)'}};
d.onpointerup=d.onpointercancel=()=>{if(x0===null)return;x0=null;d.style.transform='';if(dx>50) {setReply(m);$('text').focus()}}}
let lines=[],color='#ff2bd6',pts=null,sent=0;const cv=$('draw'),cx=cv.getContext('2d');
function stroke(c,a)
{cx.strokeStyle=c;cx.lineWidth=8;cx.lineCap=cx.lineJoin='round';cx.beginPath();cx.moveTo(a[0]*800,a[1]*800);for(let k=0;k<a.length;k+=2)cx.lineTo(a[k]*800,a[k+1]*800);cx.stroke()}
function paint() {cx.clearRect(0,0,800,800);lines.forEach(l=>stroke(l.color,l.line));if(pts)stroke(color,pts)}
function at(e){const r=cv.getBoundingClientRect();return[+((e.clientX-r.left)/r.width).toFixed(3),+((e.clientY-r.top)/r.height).toFixed(3)]}
function flush(){if(pts)post('/draw',{color,line:pts});sent=Date.now()}
cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);pts=at(e);sent=Date.now()};
cv.onpointermove=e=>
{if(!pts)return;pts.push(...at(e));stroke(color,pts.slice(-4));if(Date.now()-sent>150) {flush();lines.push({color,line:pts});pts=pts.slice(-2)}};
cv.onpointerup=cv.onpointercancel=()=> {if(!pts)return;flush();lines.push({color,line:pts});pts=null};
for(const c of ['#ff2bd6','#e11d48','#2563eb','#16a34a','#000000']){const
b=document.createElement('button');b.style.background=c;b.onclick= ()=>color=c;$('colors').append(b)}
function openDoodle(){$('text').blur();$('board2').style.display='flex';paint()}
$('closeDraw').onclick=()=>$('board2').style.display='none';
$('wipe').onclick=()=>post('/draw',{clear:true});
$('makeCard').onclick=async()=>{const t=$('text').value.trim();if(!t){alert('Type your secret message first, then tap Scratch card.');return}
const r=await post('/send',{name:me,text:t,scratch:true,replyId});if(r.ok) {$('text').value='';setReply(null)}};
function openCard(t){$('text').blur();$('secret').textContent=t;$('card').style.display='flex';
const f=$('foil'),g=f.getContext('2d');f.width=f.clientWidth;f.height=f.clientHeight;g.globalCompositeOperation='source-over';
const grad=g.createLinearGradient(0,0,f.width,f.height);grad.addColorStop(0,'#9ca3af');grad.addColorStop(.5,'#f3f4f6');grad.addColorStop(1,'#9ca3af');
g.fillStyle=grad;g.fillRect(0,0,f.width,f.height);g.fillStyle='#555';g.font='bold 24px sans-serif';g.textAlign='center';g.fillText('Scratch me 🎁',f.width/2,f.height/2);
g.globalCompositeOperation='destination-out';let down=false;
const rub=e=>{if(!down)return;const r=f.getBoundingClientRect();g.beginPath();g.arc(e.clientX-r.left,e.clientY-r.top,24,0,7);g.fill()};
f.onpointerdown=e=> {down=true;f.setPointerCapture(e.pointerId);rub(e)};f.onpointermove=rub;f.onpointerup=f.onpointercancel=()=>down=false}
$('closeCard').onclick=()=>{$('card').style.display='none';$('secret').textContent=''};
function markSeen(){if(document.hidden)return;unseen.forEach(id=>post('/seen', {name:me,id}));unseen.clear()}
$('text').oninput=()=>{if(Date.now()-last>1000){last=Date.now();post('/typing',{name:me})}};
$('send').onsubmit=async e=>{e.preventDefault();const t=$('text').value.trim();if(!t)return;if(t.toLowerCase()==='x')kill();
const r=await post('/send',{name:me,text:t,replyId});if(r.ok) {$('text').value='';setReply(null)}else alert('Not sent. Reload and try again.')};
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
const server = http.createServer(async (req, res) => {
const url = new URL(req.url, 'http://x');
if (req.method === 'GET' && url.pathname === '/') return reply(res, 200, { 'Content-Type': 'text/html; charset=utf-8' }, PAGE);
if (req.method === 'GET' && url.pathname === '/events') {
if (!tokens.has(url.searchParams.get('token'))) return reply(res, 401);
if (clients.size >= 2) return reply(res, 403);
res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
res.flushHeaders();
messages.forEach((m) => res.write(line(m)));
strokes.forEach((x) => res.write(line(x)));
Object.entries(games).forEach(([game, state]) => res.write(line({ type: 'game', game, state })));
clients.set(res, String(url.searchParams.get('name') || 'Guest').slice(0, 20));
online();
return req.on('close', () => { clients.delete(res); if (clients.size === 0) games = {}; else online(); });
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
if (m && url.pathname === '/seen' && name !== m.name) { m.seen = true; save(m); broadcast(m); }
if (m && url.pathname === '/react' && name && EMOJIS.includes(body.emoji)) {
if (m.reacts[name] === body.emoji) delete m.reacts[name]; else m.reacts[name] = body.emoji;
save(m);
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
if (url.pathname === '/draw') {
if (body.clear) { strokes = []; broadcast({ type: 'draw', clear: true }); }
else if (Array.isArray(body.line) && body.line.every(Number.isFinite) && /^#[0-9a-f]{6}$/i.test(body.color)) {
const stroke = { type: 'draw', color: body.color, line: body.line };
strokes.push(stroke);
if (strokes.length > 3000) strokes.shift();
broadcast(stroke);
}
return reply(res, 200);
}
if (url.pathname === '/send') {
const text = String(body.text || '').slice(0, 1000);
if (name && text.trim().toLowerCase() === 'x') {
messages.length = 0;
store('DEL', 'chat');
strokes = [];
broadcast({ type: 'kill' });
return reply(res, 200);
}
const audio = /^data:audio\/(webm|mp4|ogg)[^,]*;base64,[A-Za-z0-9+\/=]+$/.test(body.audio) ? body.audio : '';
if (name && (text || audio)) {
nextId = Math.max(Date.now(), nextId + 1);
const m = { id: nextId, name, text, time: Date.now(), seen: false, reacts: {} };
if (audio) m.audio = audio;
if (body.scratch === true && !audio) m.scratch = true;
const old = messages.find((x) => x.id === body.replyId);
if (old) m.reply = { name: old.name, text: old.audio ? '🎤 Voice message' : old.scratch ? '🎁 Scratch card' : old.text.slice(0, 80) };
messages.push(m);
save(m);
if (messages.length > 2000) drop(messages[0]);
const voices = messages.filter((x) => x.audio);
if (voices.length > 100) drop(voices[0]);
broadcast(m);
if (!m.scratch && text.trim().toLowerCase() === '19dec') broadcast({ type: 'games' });
const key = text.trim().toLowerCase();
if (!m.scratch && ['10:45', '2033x', '3wed'].includes(key)) broadcast({ type: 'love', key });
if (!m.scratch && key === 'd') broadcast({ type: 'doodle' });
if (!m.scratch && key === 'kiss') broadcast({ type: 'kiss' });
}
return reply(res, 200);
}
reply(res, 404);
});
// ===== NEW GAMES: start =====
{
let page = PAGE;
for (const [find, put] of [
[
"</style></head>", "#stage{display:flex;flex-direction:column;align-items:center;gap:10px}\n#wheel{width:min(80vw,320px);aspect-ratio:1;border-radius:50%;border:5px solid #ff2bd6;box-shadow:0 0 24px #ff2bd6;position:relative;transition:transform 4s cubic-bezier(.15,.8,.2,1);background:conic-gradient(#5b3fd1 0 60deg,#d6249f 0 120deg,#2563eb 0 180deg,#e11d48 0 240deg,#0f766e 0 300deg,#b45309 0)}\n#wheel span{position:absolute;inset:0;padding-top:8%;font-size:2rem}\n#sky{width:min(92vw,360px);height:380px;border-radius:18px;background:#160b2e;touch-action:none}\n#board button.hot{background:#e11d48}#board button.warm{background:#f59e0b}#board button.cold{background:#2563eb}\n.fly{position:fixed;z-index:7;pointer-events:none}\n</style></head>"
],
[
"<button type=\"button\" id=\"makeCard\">",
"<button type=\"button\" onclick=\"openGames()\">🎮 Games</button><button type=\"button\" id=\"makeCard\">"
],
[
"<button onclick=\"pick('ttt')\">Tic tac toe</button>",
"<button onclick=\"pick('ttt')\">❌ Tic tac toe</button><button onclick=\"pick('wheel')\">🎡 Wheel</button><button onclick=\"pick('pillow')\">🛏️ Pillow fight</button><button onclick=\"pick('arrow')\">🏹 Heart archery</button> <button onclick=\"pick('hunt')\">🗺️ Treasure hunt</button>"
],
[
"<p id=\"info\">Pick a game</p><div id=\"board\"></div>",
"<p id=\"info\">Pick a game</p><div id=\"board\"></div><div id=\"stage\"></div>"
],
[
"if(m.type==='love')",
"if(m.type==='fun'){fun(m);return}\nif(m.type==='love')"
],
[
"function pick(g){cur=g;sel='';draw()}",
"function pick(g){cur=g;sel='';shown='';draw()}\nfunction openGames() {$('text').blur();$('games').style.display='block';draw()}"
],
[
"function draw(){if(!cur)return;$('board').textContent='';$('ctrl').textContent='';",
"function draw(){if(!cur)return;if(cur===shown&&cur!=='ttt'&&cur!=='hunt')return;shown=cur;\n$('board').textContent='';$('ctrl').textContent='';$('stage').textContent='';"
],
[
"({ttt:drawTtt})[cur](i);btn('ctrl','New game',()=>save(null))}",
"({ttt:drawTtt,wheel:drawWheel,pillow:drawPillow,arrow:drawArrow,hunt:drawHunt}) [cur](i);if(cur==='ttt'||cur==='hunt')btn('ctrl','New game',()=>save(null))}"
],
[
"//COVER",
"let shown='';\nconst KEYS= {'19dec':'ttt',t:'hunt',h:'arrow',p:'pillow',w:'wheel'};\nconst PRIZES=[['🎤','Send a voice note singing'],['🤫','Tell a secret'],['📅','You plan the next date'], ['🥰','Say 3 things you love'],['📸','Make your funniest face'],['🤗','You owe one big hug']];\nconst sendFun=(kind,data)=>post('/fun',{name:me,kind,data});\nfunction drawWheel(){$('info').textContent='Tap Spin. You both see it turn, and whoever spun does the task.';\nconst p=document.createElement('div');p.textContent='🔻';const w=document.createElement('div');w.id='wheel';\nPRIZES.forEach((x,k)=>{const sp=document.createElement('span');sp.textContent=x[0];sp.style.transform='rotate('+ (k*60+30)+'deg)';w.append(sp)});\nconst out=document.createElement('h3');out.id='prize';$('stage').append(p,w,out);btn('stage','Spin',()=>sendFun('wheel'))}\nfunction spin(m) {if(cur!=='wheel'||$('games').style.display!=='block') {$('games').style.display='block';pick('wheel')}\nconst w=$('wheel'),out=$('prize'),turns= (+w.dataset.t||0)+6,n=m.data;w.dataset.t=turns;out.textContent='Spinning...';\nw.getBoundingClientRect();w.style.transform='rotate('+(turns*360-n*60-30)+'deg)';\nclearTimeout(w.timer);w.timer=setTimeout(()=>{out.textContent= (m.name===me?'You: ':m.name+': ')+PRIZES[n][0]+' '+PRIZES[n][1]},4100)}\nfunction drawPillow(){$('info').textContent='Tap Throw. A pillow hits your partner and their screen shakes!';\nbtn('stage','🛏️ Throw pillow',()=>sendFun('pillow'))}\nfunction fly(text,x,y,dx,dy,size){const e=document.createElement('div');e.className='fly';e.textContent=text;e.style.left=x+'px';e.style.top=y+'px';document.body.append(e);\ne.animate([{transform:'scale(.3)',opacity:1},{transform:'translate('+dx+'px,'+dy+'px) scale('+size+') rotate(360deg)',opacity:.9}],{duration:900,easing:'ease-in'}).onfinish= ()=>e.remove()}\nfunction hit(name){const p=document.createElement('div');p.className='fly';p.style.cssText='left:50%;top:40%;width:220px;height:140px;margin-left:-110px;border-radius:45%/35%;background:#fff;box-shadow:inset 0 -18px 30px #b9a8e8';\ndocument.body.append(p);p.animate([{transform:'scale(.1) rotate(-200deg)'},{transform:'scale(1.4) rotate(0deg)'}],500).onfinish=()=> {p.remove();\ndocument.body.animate([{transform:'translateX(-18px)'}, {transform:'translateX(18px)'},{transform:'translateX(0)'}], {duration:120,iterations:4});\nif(navigator.vibrate)navigator.vibrate([150,60,150]);for(let k=0;k<20;k++)fly('🪶',innerWidth/2,innerHeight/2, (Math.random()-.5)*innerWidth,Math.random()*innerHeight/2,1.5)};\n$('typing').textContent=name+' hit you with a pillow! 🛏️'}\nfunction drawArrow() {$('info').textContent='Slide your finger to aim, lift it to shoot. You get 3 arrows. Hit the moving heart!';\nconst c=document.createElement('canvas');c.id='sky';c.width=360;c.height=380;const out=document.createElement('h3');$('stage').append(c,out);\nconst g=c.getContext('2d');let aim=180,shot=null,left=3,score=0,hitAt=0;const hx=t=>180+140*Math.sin(t/600);\nconst at=e=>{const r=c.getBoundingClientRect();aim= (e.clientX-r.left)*360/r.width};\nc.onpointerdown=e=> {c.setPointerCapture(e.pointerId);at(e)};c.onpointermove=at;\nc.onpointerup=()=> {if(!shot&&left){left--;shot={x:aim,t:performance.now()}}};\nbtn('stage','Play again',()=>{shown='';draw()});\nconst frame=now=> {if(!c.isConnected)return;g.clearRect(0,0,360,380);g.textAlign='center';g.font='48px sans-serif';\ng.fillText(now-hitAt<600?'💥':'💖',hx(now),70);g.font='40px sans-serif';g.fillText('🏹',aim,360);\nif(shot){const u=(now-shot.t)/500,y=340-290*u;g.fillStyle='#fff';g.fillRect(shot.x-2,y,4,40);\nif(u>=1){if(Math.abs(hx(now)-shot.x)<32){score++;hitAt=now}shot=null;if(!left){out.textContent='You scored '+score+' of 3';sendFun('score',score)}}}\ng.fillStyle='#fff';g.font='18px sans-serif';g.fillText('Arrows: '+left+'   Hits: '+score,180,200);requestAnimationFrame(frame)};requestAnimationFrame(frame)}\nfunction drawHunt(){const st=G.hunt,mine=st&&st.by===me,tries=st?st.tries:[];\nconst dist=k=>Math.max(Math.abs(k%5-st.at%5),Math.abs(Math.floor(k/5)-Math.floor(st.at/5)));\nconst found=st&&tries.includes(st.at);$('board').style.gridTemplateColumns='repeat(5,1fr)';\n$('info').textContent=!st?'Tap a tile to hide your heart. Your partner will look for it.':found?(mine?'They found your heart':'You found the heart')+' in '+tries.length+' tries! 💖':mine?'Your heart is hidden. Watch them search!':'Find the heart. 🔥 very close, 🙂 near, ❄️ far.';\nfor(let k=0;k<25;k++){const tried=tries.includes(k),d=tried?dist(k):-1;\nconst label=d===0?'💖':d===1?'🔥':d===2?'🙂':d>2?'❄️':mine&&k===st.at?'💖':'';\nbtn('board' ,label,()=>{if(!st)save({by:me,at:k,tries:[]});else if(!mine&&!found&&!tried)save({by:st.by,at:st.at,tries: [...tries,k]})},d===1?'hot':d===2?'warm':d>2?'cold':'light')}}\nfunction fun(m) {if(m.kind==='open') {$('text').blur();$('games').style.display='block';pick(m.data)}\nif(m.kind==='wheel')spin(m);\nif(m.kind==='pillow'&&m.name!==me)hit(m.name);\nif(m.kind==='score'&&m.name!==me){$('typing').textContent=m.name+' scored '+m.data+' of 3 in heart archery 🏹';if($('games').style.display==='block')$('info').textContent=$('typing').textContent}}\n//COVER"
],
[
"const r=await post('/send',{name:me,text:t,replyId});",
"const r=await post('/send', {name:me,text:t,replyId});if(r.ok&&KEYS[t.toLowerCase()])sendFun('open',KEYS[t.toLowerCase()]);"
]
]) {
if (!page.includes(find)) console.error('Games: could not find', find);
page = page.split(find).join(put);
}
const original = server.listeners('request')[0];
server.removeAllListeners('request');
server.on('request', async (req, res) => {
const path = req.url.split('?')[0];
if (req.method === 'GET' && path === '/') return reply(res, 200, { 'Content-Type': 'text/html; charset=utf-8' }, page);
if (req.method !== 'POST' || (path !== '/fun' && path !== '/game')) return original(req, res);
const body = await readJson(req);
if (!tokens.has(body.token)) return reply(res, 401);
if (path === '/game') {
if (['ttt', 'hunt'].includes(body.game)) {
if (body.state) games[body.game] = body.state; else delete games[body.game];
broadcast({ type: 'game', game: body.game, state: body.state });
}
return reply(res, 200);
}
const name = String(body.name || '').slice(0, 20);
let data = body.data;
if (body.kind === 'wheel') data = crypto.randomInt(6);
else if (body.kind === 'score') data = [0, 1, 2, 3].includes(data) ? data : 0;
else if (body.kind === 'open') data = ['ttt', 'hunt', 'arrow', 'pillow', 'wheel'].includes(data) ? data : 'ttt';
if (name && ['wheel', 'pillow', 'score', 'open'].includes(body.kind)) broadcast({ type: 'fun', kind: body.kind, name, data });
reply(res, 200);
});
}
// ===== NEW GAMES: end =====
load().then(() => server.listen(process.env.PORT || 3000, () => console.log('Chat running')));
