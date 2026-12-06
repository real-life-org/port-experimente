// The demo's page: one HTML document with its style and its script, no external request. The look is
// that of web-of-trust.de and the app (the Web of Trust tokens, light and dark, system fonts).
//
// Everything the page shows of a login (the name, the picture, the identifier) is set as text, or as the
// source of an image, by the script: nothing of it is ever written into HTML.

const STYLE = `:root{color-scheme:light dark;--bg:oklch(98% 0.003 265);--fg:oklch(22% 0.004 265);--card:oklch(100% 0 0);
--primary:oklch(55% 0.21 264);--primary-fg:oklch(100% 0 0);--muted:oklch(95% 0.005 265);--muted-fg:oklch(44% 0.008 265);
--accent:oklch(95% 0.03 264);--border:oklch(90% 0.008 265);--success:oklch(55% 0.17 142);--destructive:oklch(54% 0.19 27);--warning-bg:oklch(96% 0.03 60);--warning-border:oklch(70% 0.16 60);
--radius:0.5rem;--shadow:0 10px 15px -3px oklch(0% 0 0 / .10),0 4px 6px -4px oklch(0% 0 0 / .10)}
@media (prefers-color-scheme:dark){:root{--bg:oklch(15% 0.02 265);--fg:oklch(95% 0.01 247);--card:oklch(20% 0.02 265);
--primary:oklch(65% 0.19 264);--primary-fg:oklch(15% 0.02 265);--muted:oklch(25% 0.02 265);--muted-fg:oklch(70% 0.01 247);
--accent:oklch(30% 0.08 264);--border:oklch(30% 0.02 265);--success:oklch(65% 0.17 142);--destructive:oklch(60% 0.19 27);--warning-bg:oklch(26% 0.04 60);--warning-border:oklch(60% 0.14 60);
--shadow:0 10px 15px -3px oklch(0% 0 0 / .15),0 4px 6px -4px oklch(0% 0 0 / .15)}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;font:16px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--fg);background:var(--bg)}
header{display:flex;align-items:center;gap:.6rem;padding:1rem 1.25rem;max-width:40rem;margin:0 auto}
header svg{width:2rem;height:2rem}header b{font-weight:600}header span{margin-left:auto;font-size:.8rem;color:var(--muted-fg);background:var(--muted);padding:.15rem .55rem;border-radius:999px}
main{max-width:40rem;margin:0 auto;padding:0 1.25rem 2.5rem}
.card{background:var(--card);border:1px solid var(--border);border-radius:calc(var(--radius) + 4px);box-shadow:var(--shadow);padding:1.75rem 1.5rem;text-align:center}
h1{font-size:1.45rem;line-height:1.25;margin:0 0 .4rem;font-weight:650}
p{margin:.4rem 0}.muted{color:var(--muted-fg);font-size:.92rem}
.button{font:inherit;font-weight:600;display:block;width:100%;padding:.85rem 1rem;border:0;border-radius:var(--radius);background:var(--primary);color:var(--primary-fg);cursor:pointer;text-decoration:none;margin:1.25rem 0 .5rem}
.quiet{font:inherit;background:none;border:0;color:var(--primary);cursor:pointer;text-decoration:underline;text-underline-offset:3px;padding:.25rem;margin-top:.75rem}
#qr{display:inline-block;margin:1.25rem auto .5rem;padding:.6rem;background:#fff;border-radius:var(--radius);border:1px solid var(--border)}
#qr svg{display:block;width:min(15rem,70vw);height:auto}
.avatar{width:5.5rem;height:5.5rem;border-radius:50%;object-fit:cover;display:block;margin:.25rem auto 1rem;border:1px solid var(--border)}
.initial{display:flex;align-items:center;justify-content:center;font-size:2.2rem;font-weight:600;color:#fff}
.did{font-family:"Source Code Pro",ui-monospace,monospace;font-size:.85rem;color:var(--muted-fg);overflow-wrap:anywhere}
.ok{color:var(--success);font-weight:600;margin-bottom:.75rem}.err{color:var(--destructive)}
.note{text-align:left;font-size:.9rem;margin:1.25rem 0 0;padding:.7rem .9rem;border-left:3px solid var(--warning-border);background:var(--warning-bg);border-radius:0 var(--radius) var(--radius) 0}
footer{max-width:40rem;margin:0 auto;padding:0 1.25rem 2rem;text-align:center}
#abgemeldet,#zurueck{margin:0 0 1.25rem}
[hidden]{display:none!important}`

// the Web of Trust mark (apps/landing/public/favicon.svg)
const LOGO = `<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="5" y="5" width="90" height="90" rx="18" fill="#2563eb"/><g transform="translate(17,15.5) scale(3)" fill="#fff" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="18.72" cy="8.82" r="2.5"/><circle cx="5.28" cy="5.28" r="2.5"/><circle cx="8.82" cy="18.72" r="2.5"/><line x1="6.04" x2="8.06" y1="8.18" y2="15.82"/><line x1="15.81" x2="8.18" y1="8.05" y2="6.04"/><line x1="16.59" x2="10.94" y1="10.94" y2="16.59"/></g></svg>`
const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const HEAD = (title: string, name: string, tag: string): string => `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
<header>${LOGO}<b>${escapeHtml(name)}</b><span>${escapeHtml(tag)}</span></header>`

// One way per device: on a computer the QR code shows at once (scan it with the app), on a phone one
// button opens the app on this device. The other way stays one quiet link away.
/** The page for a service of the given name. `asked`: the page of a login someone else asked for (the
 *  bridge, bridge.ts), named by `?t=…` in its address: its starts name that login, a login leads on to
 *  where the service says (`weiter`), and the person may give the whole login up. A page that is not
 *  `asked` takes no notice of a `t`. */
export const pageOf = (o: { name: string, tag: string, asked?: boolean }): string => `${HEAD(`${o.name} · Anmelden`, o.name, o.tag)}
<main><div class="card">
<p class="muted" id="abgemeldet" hidden>Abgemeldet. Deine Kennung für diese Seite bleibt in deiner App; du findest sie dort im Profil.</p>
<p class="muted" id="zurueck" hidden>Die Anmeldung wurde hier nicht abgeschlossen. Setze sie in dem Browser fort, in dem du sie begonnen hast, oder beginne sie neu.</p>
<section id="laden"><p class="muted">Lädt …</p></section>
<section id="qrbox" hidden>
  <h1>Mit Web of Trust anmelden</h1>
  <p class="muted">Scanne den Code mit der Web-of-Trust-App und bestätige dort.</p>
  <div id="qr"></div>
  <p class="muted" id="hinweis">Der Code erneuert sich von selbst.</p>
  <button class="quiet" id="zuHier">Auf diesem Gerät anmelden</button>
</section>
<section id="hierbox" hidden>
  <h1>Mit Web of Trust anmelden</h1>
  <p class="muted">Die Web-of-Trust-App öffnet sich. Bestätige dort, dann kommst du hierher zurück.</p>
  <button class="button" id="hier">Mit Web of Trust anmelden</button>
  <button class="quiet" id="zuQr">Mit einem anderen Gerät anmelden</button>
</section>
<button class="quiet" id="abbruch" hidden>Anmeldung abbrechen</button>
<section id="drin" hidden>
  <p class="ok">Angemeldet</p>
  <div id="bild"></div>
  <h1 id="name"></h1>
  <p class="did" id="did"></p>
  <p class="note"><b>Versuch.</b> Diese Kennung gilt nur für diese Seite und liegt in deiner App.</p>
  <button class="quiet" id="ab">Abmelden</button>
  <p class="err" id="abfehler" hidden>Das Abmelden hat nicht geklappt. Du bist weiter angemeldet; versuche es noch einmal.</p>
</section>
<section id="fehlerbox" hidden>
  <p class="err" id="fehler"></p>
  <button class="button" id="nochmal">Noch einmal versuchen</button>
</section>
</div></main>
<footer><p class="muted">Du brauchst die Web-of-Trust-App. Deine Identität bleibt in der App. Diese Seite sieht nur, was du dort freigibst.</p></footer>
<script>
const $=id=>document.getElementById(id)
const mobil=matchMedia('(pointer: coarse)').matches&&matchMedia('(max-width: 48rem)').matches
// the QR way: the attempts this tab began and may still collect, the newest last. A new code does not
// give the one before up: a confirmation of it that was taken in time is still collected.
let poll=0,erneuern=0,offen=[]
// every change of what the page is doing begins a new run; an answer that comes back into another run
// changes nothing, and one poll runs at a time
let lauf=0,fragt=false
// the QR page was asked for while a start was still under way: it comes once that start has ended
let nachher=false
// the service said that this login is over: no later failure of the page takes that back
let vorbei=false
const nur=id=>{for(const s of ['laden','qrbox','hierbox','drin','fehlerbox'])$(s).hidden=s!==id}
const stopp=()=>{lauf++;nachher=false;clearInterval(poll);clearTimeout(erneuern)}
const fehler=t=>{stopp();nur('fehlerbox');$('fehler').textContent=t}
const weiter=()=>mobil?nur('hierbox'):qr()
const post=(p,f,o)=>fetch(p,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(f).toString(),...(o||{})})
// one exchange with its answer read, under one deadline: an answer or a body that does not come is given
// up, and that is an error like any other (never an empty answer)
async function binnen(ms,frage){
  const ab=new AbortController(),zeit=setTimeout(()=>ab.abort(),ms)
  try{const a=await frage(ab.signal);return {ok:a.ok,json:await a.json()}}finally{clearTimeout(zeit)}
}
const aufgeben=()=>{for(const v of offen)post('/abbrechen',{vorgang:v}).catch(()=>{});offen=[]}
const HINWEIS='Der Code erneuert sich von selbst.'
// a login someone else asked for (the bridge): its name comes with the address
const T=${o.asked === true ? "new URLSearchParams(location.search).get('t')" : 'null'}
const GRUND={over:'Diese Anmeldung ist beendet. Beginne sie dort neu, von wo du gekommen bist.',busy:'Gerade sind zu viele Anmeldungen offen. Versuche es gleich noch einmal.',ended:'Diese Seite nimmt keine Anmeldungen mehr an.'}
async function beginnen(geraet){
  let a
  try{a=await binnen(10000,signal=>post('/start',T?{geraet,t:T}:{geraet},{signal}))}catch{throw new Error('Gerade nicht möglich.')}
  if(a.json&&a.json.error==='over')vorbei=true
  if(!a.ok||!a.json||typeof a.json.link!=='string')throw new Error(GRUND[a.json&&a.json.error]||'Gerade nicht möglich.')
  return a.json
}
// one start at a time: a second tap while one is under way begins nothing (two attempts of one tap
// would leave the browser with the cookie of one and the app with the link of the other)
let startet=false
// The one way a start runs, for a code and for this device alike. When it has ended, a wish for the QR
// page that came meanwhile is served first: what this start brought is given up, and the answer is null.
// Else the attempt (r) or why there is none (grund).
async function starten(geraet){
  startet=true
  let r=null,grund=''
  try{r=await beginnen(geraet)}catch(e){grund=e.message||'Gerade nicht möglich.'}finally{startet=false}
  if(nachher){nachher=false;if(r&&r.vorgang)post('/abbrechen',{vorgang:r.vorgang}).catch(()=>{});qr();return null}
  return {r,grund}
}
async function qr(){
  if(startet){nachher=true;return}
  stopp()
  // collecting goes on whatever becomes of the next code
  poll=setInterval(status,1500)
  await neuerCode(lauf)
}
// a new code for the QR page. It never stops the collecting of the attempts before it: a confirmation
// that was taken in time is still collected if this start fails
async function neuerCode(meiner){
  if(startet)return
  const s=await starten('anderes')
  if(!s)return
  const {r,grund}=s
  // the page moved on while the attempt was begun: nobody will collect it
  if(meiner!==lauf){if(r)post('/abbrechen',{vorgang:r.vorgang}).catch(()=>{});return}
  clearTimeout(erneuern)
  if(!r){
    // nothing left to wait for: say so. Else the code shown stays, and the next try comes soon
    if(!offen.length){fehler(grund);return}
    $('hinweis').textContent='Der Code konnte nicht erneuert werden. Der nächste Versuch folgt gleich.'
    erneuern=setTimeout(()=>neuerCode(meiner),10000)
    return
  }
  offen.push(r.vorgang)
  while(offen.length>3)post('/abbrechen',{vorgang:offen.shift()}).catch(()=>{})
  $('qr').innerHTML=r.qrSvg;$('hinweis').textContent=HINWEIS;nur('qrbox')
  // the service says how long the code holds; the browser's own clock is not asked
  erneuern=setTimeout(()=>neuerCode(meiner),Math.max(5000,r.lifeMs-5000))
}
async function hier(){
  if(startet)return
  stopp();aufgeben()
  const meiner=lauf
  const s=await starten('gleich')
  if(!s||meiner!==lauf)return
  if(s.r)location.href=s.r.link;else fehler(s.grund)
}
// A login someone else asked for may have made its code although no answer said so (an answer got lost,
// or the service could not say whether the code was written). The service is asked by the login's name,
// with or without an attempt, and leads on where there is a code. Answers whether it did.
async function gefuehrt(){
  if(!T)return false
  let s
  try{s=(await binnen(5000,signal=>fetch('/status?t='+encodeURIComponent(T),{signal}))).json}catch{return false}
  if(!s||typeof s.weiter!=='string')return false
  stopp();location.href=s.weiter
  return true
}
async function status(){
  if(fragt)return
  fragt=true
  try{await fragen()}finally{fragt=false}
}
async function fragen(){
  const meiner=lauf
  let gemeldet=false
  for(const v of [...offen]){
    let s
    // an answer that does not come is given up, so that the next round asks again
    try{s=(await binnen(5000,signal=>fetch('/status?vorgang='+v+(T?'&t='+encodeURIComponent(T):''),{signal}))).json}catch{continue}
    // a login the service handed out is shown whatever the page did meanwhile: the session exists
    if(s.user){stopp();offen=offen.filter(x=>x!==v);aufgeben();zeige(s);return}
    // the login goes on where the service says: a navigation of the browser, not an answer read here
    if(typeof s.weiter==='string'){stopp();location.href=s.weiter;return}
    if(s.over){vorbei=true;fehler(GRUND.over);return}
    if(!s.pending)offen=offen.filter(x=>x!==v)
    if(s.cancelled&&v===offen[offen.length-1])gemeldet=true
  }
  if(meiner!==lauf)return
  // nothing left to wait for: before a new code, whether this login has its code already
  if(!offen.length){if(await gefuehrt())return;if(meiner===lauf)neuerCode(meiner);return}
  // a cancellation was reported for the code shown; the code stays good until it runs out
  if(gemeldet)$('hinweis').textContent='Abbruch gemeldet. Du kannst den Code noch einmal scannen.'
}
function farbe(t){let h=0;for(const c of t)h=(h*31+c.charCodeAt(0))>>>0;return 'oklch(58% 0.15 '+(h%360)+')'}
function zeige(s){
  $('abgemeldet').hidden=true;$('zurueck').hidden=true
  const b=$('bild');b.replaceChildren()
  if(typeof s.picture==='string'&&s.picture.startsWith('data:image/')){const i=document.createElement('img');i.className='avatar';i.alt='';i.src=s.picture;b.append(i)}
  else{const d=document.createElement('div');d.className='avatar initial';d.style.background=farbe(s.user);d.textContent=(s.name||'?').trim().charAt(0).toUpperCase()||'?';b.append(d)}
  $('name').textContent=s.name||'Ohne Namen'
  $('did').textContent=s.user.length>34?s.user.slice(0,20)+'…'+s.user.slice(-8):s.user
  $('did').title=s.user
  $('abfehler').hidden=true
  nur('drin')
}
$('zuHier').onclick=()=>{stopp();aufgeben();nur('hierbox')}
$('zuQr').onclick=qr
// trying again begins where the page begins: with the session there may be
$('hier').onclick=hier
// signed out is said only once the service said so
$('ab').onclick=async()=>{
  let ok=false
  try{ok=(await post('/abmelden',{})).ok}catch{}
  if(!ok){$('abfehler').hidden=false;return}
  $('abgemeldet').hidden=false;weiter()
}
if(new URLSearchParams(location.search).has('zurueck')){$('zurueck').hidden=false;history.replaceState(null,'',T?'/?t='+encodeURIComponent(T):'/')}
async function anfang(){
  stopp()
  const meiner=lauf
  nur('laden')
  let s
  try{s=(await binnen(10000,signal=>fetch('/status'+(T?'?t='+encodeURIComponent(T):''),{signal}))).json}catch{if(meiner===lauf)fehler('Gerade nicht möglich.');return}
  // the login has its code already (the page was loaded again, or came back from the app): on to the client
  if(s&&typeof s.weiter==='string'){stopp();location.href=s.weiter;return}
  if(meiner!==lauf)return
  if(s&&s.user)zeige(s);else weiter()
}
$('nochmal').onclick=anfang
if(T){
  $('abbruch').hidden=false
  $('abbruch').onclick=async()=>{
    stopp()
    // only the service's word says that the login is over; no answer is no answer
    let a=null
    try{a=await binnen(10000,signal=>post('/abbrechen-anmeldung',{t:T},{signal}))}catch{}
    if(a&&a.json&&typeof a.json.weiter==='string'){location.href=a.json.weiter;return}
    if(a&&a.json&&a.json.error==='over')vorbei=true
    fehler(vorbei?GRUND.over:'Gerade nicht möglich.')
  }
}
anfang()
</script>`

export const PAGE = pageOf({ name: 'Beispiel-Web-App', tag: 'Vorführung' })
