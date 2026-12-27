// Two-person chat. Needs Node.js 18+, no packages.
// Run: node chat-server.js   then open http://localhost:3000
const http = require('http');

const clients = new Set();    // open live connections
const messages = [];          // kept in memory only, cleared on restart
const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Chat for two</title><style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;height:100dvh;display:flex;flex-direction:column;background:#f6f4fb;color:#1d1830}
form{display:flex;gap:8px;padding:12px}#login{flex-direction:column;margin:auto;width:min(320px,100%)}
input,button{font:inherit;padding:12px;border-radius:22px;border:1px solid #c9c2e0}input{flex:1;min-width:0}
button{background:#5b3fd1;color:#fff;border:0}#chat{display:none;flex-direction:column;flex:1;min-height:0}
#list{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:6px}
.m{max-width:80%;padding:8px 14px;border-radius:18px;background:#fff;align-self:flex-start;overflow-wrap:anywhere;white-space:pre-wrap}
.me{background:#5b3fd1;color:#fff;align-self:flex-end}small{display:block;opacity:.7}#err{text-align:center}
</style></head><body>
<form id="login"><h2>Chat for two</h2><input id="name" placeholder="Your name" maxlength="20" required><button>Start chatting</button><div id="err"></div></form>
<div id="chat"><div id="list"></div><form id="send"><input id="text" placeholder="Message..." maxlength="1000" autocomplete="off"><button>Send</button></form></div>
<script>
const $=id=>document.getElementById(id);let me;
const post=(u,b)=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
$('login').onsubmit=e=>{e.preventDefault();me=$('name').value.trim();if(!me)return;
$('login').style.display='none';$('chat').style.display='flex';
const es=new EventSource('/events');es.onopen=()=>$('list').textContent='';
es.onerror=()=>{if(es.readyState===2)alert('Room is full or offline. Reload to try again.')};
es.onmessage=ev=>{const m=JSON.parse(ev.data),d=document.createElement('div'),n=document.createElement('small');
d.className='m'+(m.name===me?' me':'');n.textContent=m.name;d.append(n,m.text);$('list').append(d);$('list').scrollTop=1e9}};
$('send').onsubmit=async e=>{e.preventDefault();const t=$('text').value.trim();if(!t)return;
const r=await post('/send',{name:me,text:t});if(r.ok)$('text').value='';else alert('Not sent. Try again.')};
</script></body></html>`;

function readJson(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 5000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(body) || {}); } catch { resolve({}); } });
  });
}
const reply = (res, code, headers = {}, body = '') => { res.writeHead(code, headers); res.end(body); };

http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    return reply(res, 200, { 'Content-Type': 'text/html; charset=utf-8' }, PAGE);
  }
  if (req.method === 'GET' && req.url === '/events') {
    if (clients.size >= 2) return reply(res, 403);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.flushHeaders();
    messages.forEach((m) => res.write(`data: ${JSON.stringify(m)}\n\n`));
    clients.add(res);
        return req.on('close', () => { clients.delete(res); if (clients.size === 0) messages.length = 0; });
  }
  if (req.method === 'POST' && req.url === '/send') {
    const body = await readJson(req);
    const name = String(body.name || '').slice(0, 20);
    const text = String(body.text || '').slice(0, 1000);
    if (name && text) {
      const m = { name, text };
      messages.push(m);
      if (messages.length > 200) messages.shift();
      clients.forEach((c) => c.write(`data: ${JSON.stringify(m)}\n\n`));
    }
    return reply(res, 200);
  }
  reply(res, 404);
}).listen(process.env.PORT || 3000, () => console.log('Chat running'));
