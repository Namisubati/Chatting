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
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Chat for two</title><style>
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
</style></head><body>
<form id="login"><h2>Chat for two</h2><input id="name" placeholder="Your name" maxlength="20" required>
<input id="pw" type="password" placeholder="Room password" required><button>Start chatting</button><div id="err"></div></form>
<div id="chat"><div id="status">Connecting...</div><div id="list"></div><div id="typing"></div>
<form id="send"><input id="text" placeholder="Message..." maxlength="1000" autocomplete="off"><button>Send</button></form></div>
<div id="games"><button onclick="hideGames()">✕ Back to chat</button><h2>🎮 Games</h2>
<button onclick="pick('ttt')">Tic tac toe</button><button onclick="pick('chess')">Chess</button><button onclick="pick('duel')">1D shooter</button>
<p id="info">Pick a game</p><div id="board"></div><div id="ctrl"></div></div>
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
if(m.type==='games'){$('games').style.display='block';draw();return}
if(m.type==='game'){if(m.state)G[m.game]=m.state;else delete G[m.game];draw();return}
if(m.type==='online'){players=m.names.slice().sort();draw();const o=m.names.slice();o.splice(o.indexOf(me),1);$('status').textContent=o.length?'🟢 '+o[0]+' is online':'⚪ Partner is offline';return}
if(m.type==='typing'){if(m.name!==me){$('typing').textContent=m.name+' is typing...';clearTimeout(timer);timer=setTimeout(()=>$('typing').textContent='',2000)}return}
let d=document.getElementById('m'+m.id);const isNew=!d;
if(isNew){d=document.createElement('div');d.id='m'+m.id;$('list').append(d)}
const mine=m.name===me,n=document.createElement('small'),r=document.createElement('div');
d.className='m'+(mine?' me':'');r.className='r';r.textContent=Object.values(m.reacts).join(' ');
n.textContent=m.name+' · '+new Date(m.time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+(mine?(m.seen?' · ✓✓ Seen':' · ✓ Sent'):'');
d.replaceChildren(n,document.createTextNode(m.text),r);
d.onclick=()=>{const old=d.querySelector('.pick');if(old){old.remove();return}
const p=document.createElement('div');p.className='pick';
for(const x of ['❤️','😂','👍','😮','😢']){const k=document.createElement('button');k.textContent=x;
k.onclick=ev=>{ev.stopPropagation();p.remove();post('/react',{name:me,id:m.id,emoji:x})};p.append(k)}d.append(p)};
if(isNew){if(!mine)$('typing').textContent='';$('list').scrollTop=1e9}
if(!mine&&!m.seen){unseen.add(m.id);markSeen()}};
document.onvisibilitychange=markSeen;};
let players=[],cur='',sel='',Chess;const G={};
const PIECE={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
function hideGames(){$('games').style.display='none'}
async function pick(g){cur=g;sel='';if(g==='chess'&&!Chess){$('info').textContent='Loading chess...';
try{Chess=(await import('https://cdn.jsdelivr.net/npm/chess.js@1.0.0/+esm')).Chess}catch(e){$('info').textContent='Could not load chess.';return}}draw()}
function save(st){post('/game',{game:cur,state:st})}
function btn(box,label,fn,cls){const b=document.createElement('button');b.textContent=label;b.onclick=fn;if(cls)b.className=cls;$(box).append(b);return b}
function draw(){if(!cur||(cur==='chess'&&!Chess))return;$('board').textContent='';$('ctrl').textContent='';
if(players.length<2){$('info').textContent='Waiting for your partner...';return}
const i=players.indexOf(me);({ttt:drawTtt,chess:drawChess,duel:drawDuel})[cur](i);btn('ctrl','New game',()=>save(null))}
function drawTtt(i){const c=G.ttt||Array(9).fill('');$('board').style.gridTemplateColumns='repeat(3,1fr)';
const win=['012','345','678','036','147','258','048','246'].map(l=>c[l[0]]&&c[l[0]]===c[l[1]]&&c[l[0]]===c[l[2]]?c[l[0]]:'').find(Boolean);
const turn=c.filter(Boolean).length%2,my='XO'[i];
$('info').textContent=win?(win===my?'You win! 🎉':'You lose'):c.every(Boolean)?'Draw':'You are '+my+' · '+(turn===i?'Your turn':'Their turn');
c.forEach((v,k)=>btn('board',v,()=>{if(win||v||turn!==i)return;const n=c.slice();n[k]=my;save(n)}))}
function drawChess(i){const g=new Chess(G.chess||undefined),my=i?'b':'w';$('board').style.gridTemplateColumns='repeat(8,1fr)';
$('info').textContent=g.isCheckmate()?(g.turn()===my?'Checkmate, you lose':'Checkmate, you win! 🎉'):g.isDraw()?'Draw':'You are '+(i?'Black':'White')+' · '+(g.turn()===my?'Your turn':'Their turn')+(g.inCheck()?' · Check!':'');
const to=sel?g.moves({square:sel,verbose:true}).map(x=>x.to):[];
for(let k=0;k<64;k++){const n=i?63-k:k,f=n%8,r=8-Math.floor(n/8),sq='abcdefgh'[f]+r,p=g.get(sq);
const b=btn('board',p?PIECE[p.type]+'\uFE0E':(to.includes(sq)?'•':''),()=>{if(g.turn()!==my)return;
if(to.includes(sq)){g.move({from:sel,to:sq,promotion:'q'});sel='';save(g.fen())}else{sel=p&&p.color===my?sq:'';draw()}},((f+r)%2?'dark':'light')+(sq===sel||to.includes(sq)?' sel':''));
if(p){b.style.color=p.color==='w'?'#fff':'#000';b.style.textShadow=p.color==='w'?'0 0 3px #000':'none'}}}
function drawDuel(i){const d=G.duel||{pos:[0,8],hp:[3,3],shield:[0,0],turn:0},o=1-i;$('board').style.gridTemplateColumns='repeat(9,1fr)';
for(let k=0;k<9;k++)btn('board',k===d.pos[i]?'🙂':k===d.pos[o]?'👾':'',()=>{});
const over=!d.hp[0]||!d.hp[1],mine=!over&&d.turn===i;
$('info').textContent=(over?(d.hp[i]?'You win! 🎉':'You lose'):mine?'Your turn':'Their turn')+' · You ❤️'+d.hp[i]+' · Them ❤️'+d.hp[o]+' · Shot range: 3';
const act=a=>{const n=JSON.parse(JSON.stringify(d));n.shield[i]=0;
if(a==='shield')n.shield[i]=1;else if(a==='shoot'){if(Math.abs(n.pos[i]-n.pos[o])<=3&&!n.shield[o])n.hp[o]--}
else{const x=n.pos[i]+a;if(x<0||x>8||x===n.pos[o])return;n.pos[i]=x}n.turn=o;save(n)};
if(mine){btn('ctrl','⬅️',()=>act(-1));btn('ctrl','➡️',()=>act(1));btn('ctrl','🔫 Shoot',()=>act('shoot'));btn('ctrl','🛡️ Shield',()=>act('shield'))}}
function markSeen(){if(document.hidden)return;unseen.forEach(id=>post('/seen',{name:me,id}));unseen.clear()}
$('text').oninput=()=>{if(Date.now()-last>1000){last=Date.now();post('/typing',{name:me})}};
$('send').onsubmit=async e=>{e.preventDefault();const t=$('text').value.trim();if(!t)return;
const r=await post('/send',{name:me,text:t});if(r.ok)$('text').value='';else alert('Not sent. Reload and try again.')};
</script></body></html>`;

function readJson(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 5000) req.destroy(); });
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
  const body = await readJson(req);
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
    if (['ttt', 'chess', 'duel'].includes(body.game)) {
      if (body.state) games[body.game] = body.state; else delete games[body.game];
      broadcast({ type: 'game', game: body.game, state: body.state });
    }
    return reply(res, 200);
  }
  if (url.pathname === '/send') {
    const text = String(body.text || '').slice(0, 1000);
    if (name && text) {
      const m = { id: nextId++, name, text, time: Date.now(), seen: false, reacts: {} };
      messages.push(m);
      if (messages.length > 200) messages.shift();
      broadcast(m);
      if (text.trim().toLowerCase() === '19dec') broadcast({ type: 'games' });
    }
    return reply(res, 200);
  }
  reply(res, 404);
}).listen(process.env.PORT || 3000, () => console.log('Chat running'));
