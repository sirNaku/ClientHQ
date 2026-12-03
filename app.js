/* Client HQ, Phase 1 (personal use).
   A social media manager's workspace built on the Whiskey Student engine.
   Each client is a project. Every project opens on the same baseline workspace:
   Today, Calendar, Ideas, Results, Strategy and Setup.

   Everything is stored on this device in IndexedDB.
   Built to scale later: every record has a UUID, a clientId, createdAt/updatedAt,
   and deletes are soft (deleted:true), so a sync server (e.g. Supabase) can merge
   devices and, in Phase 2, multiple managers without changing the data shape. */
(() => {
"use strict";
const APP_VERSION = "1.0.1";
let swReg = null, waitingWorker = null;
const wideMQ = matchMedia("(min-width: 820px)");
const isWide = () => wideMQ.matches;
const B = window.CHQ_BASELINE;

/* ---------------- reference data ---------------- */
const FORMATS = {
  "Instagram": ["Instagram Reel","Instagram Carousel","Instagram Post","Instagram Story"],
  "TikTok": ["TikTok"],
  "Facebook": ["Facebook Post","Facebook Reel"],
  "YouTube": ["YouTube","YouTube Short"],
  "LinkedIn": ["LinkedIn Post"],
  "X": ["X Post"],
  "Pinterest": ["Pinterest Pin"],
  "Google Business": ["Google Business Post"]
};
const PLATFORM_GROUPS = Object.keys(FORMATS);
const groupOf = fmt => PLATFORM_GROUPS.find(g => FORMATS[g].includes(fmt)) || (fmt === "Shoot" ? "" : PLATFORM_GROUPS.find(g => (fmt||"").startsWith(g)) || "");
const STATUSES = ["Idea","Planned","Shot","Edited","In review","Scheduled","Posted"];
const READY = new Set(["In review","Scheduled","Posted"]);
const CLIENT_TYPES = ["Bar","Restaurant","Bar & restaurant","Spirits brand","Hotel","Event venue","Retail","Other"];
const CLIENT_STATUSES = ["Active","Onboarding","Paused","Archived"];
const NOTE_TYPES = ["Idea","Improvement","Bug","Feature","Observation"];
const NOTE_AREAS = ["General","Clients","Week","Today","Calendar","Post planner","Ideas","Results","Strategy","Setup","Data & backup","Phase 2"];
const NUMS = [["reach","Reach"],["views","Views / plays"],["likes","Likes"],["comments","Comments"],["shares","Shares"],["saves","Saves"],["follows","Follows gained"],["clicks","Link / profile clicks"]];
const CAPTION_LIMIT = {"Instagram":2200,"TikTok":4000,"Facebook":63206,"YouTube":5000,"LinkedIn":3000,"X":280,"Pinterest":500,"Google Business":1500};
const DOW = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

/* ---------------- helpers ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c === "x" ? r : (r&3|8)).toString(16); }));
const clone = o => JSON.parse(JSON.stringify(o));
const nowISO = () => new Date().toISOString();
const isoOf = d => d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
const today = () => isoOf(new Date());
const dateOf = s => { const [y,m,d] = s.slice(0,10).split("-").map(Number); return new Date(y, m-1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));
const daysBetween = (a, b) => Math.round((dateOf(b) - dateOf(a)) / 864e5);
const fmtDate = s => s ? dateOf(s).toLocaleDateString(undefined, {year:"numeric", month:"short", day:"numeric"}) : "";
const shortDate = s => s ? dateOf(s).toLocaleDateString(undefined, {weekday:"short", month:"short", day:"numeric"}) : "";
const fmtStamp = iso => { try { return new Date(iso).toLocaleString(undefined, {month:"short", day:"numeric", year:"numeric", hour:"numeric", minute:"2-digit"}); } catch { return iso; } };
const fmtTime = t => { if (!t) return ""; const [h,m] = t.split(":").map(Number); if (isNaN(h)) return t; return new Date(2000,0,1,h,m||0).toLocaleTimeString(undefined, {hour:"numeric", minute:"2-digit"}); };
const num = v => (v === "" || v == null || isNaN(Number(v))) ? null : Number(v);
const fmtN = n => n == null ? "—" : Math.abs(n) >= 10000 ? (n/1000).toFixed(Math.abs(n) >= 100000 ? 0 : 1).replace(/\.0$/,"") + "k" : Math.round(n).toLocaleString();
const pct = x => x == null ? "—" : (x*100).toFixed(1) + "%";
const plural = (n, w, p) => `${n} ${n === 1 ? w : (p || w + "s")}`;
const initials = name => (name || "?").replace(/^(the|sample[:\s—-]*)\s+/i, "").split(/\s+/).filter(Boolean).slice(0,2).map(w => w[0]).join("").toUpperCase() || "?";
const avatar = c => `<b class="av cc-${c.color||0}" aria-hidden="true">${esc(initials(c.name))}</b>`;

let toastTimer;
function toast(msg, action){
  const t = $("#toast"); clearTimeout(toastTimer);
  t.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button type="button">${esc(action.label)}</button>` : "");
  if (action) $("button", t).onclick = () => { t.hidden = true; action.run(); };
  t.hidden = false; toastTimer = setTimeout(() => t.hidden = true, action ? 8000 : 3200);
}

/* ---------------- storage (IndexedDB) ---------------- */
const DB_NAME = "client-hq", DB_VER = 1;
const STORES = ["clients","posts","ideas","metrics","docs","notes"];
let idb;
function openDB(){
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, {keyPath:"id"});
      if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv", {keyPath:"key"});
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const store = (name, mode = "readonly") => idb.transaction(name, mode).objectStore(name);
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const all = name => req(store(name).getAll());
const put = (name, v) => req(store(name, "readwrite").put(v));

/* in-memory mirrors of live (not deleted) records */
const D = Object.fromEntries(STORES.map(s => [s, []]));
let kv = {};
async function loadAll(){
  for (const s of STORES) D[s] = (await all(s)).filter(r => !r.deleted);
  kv = Object.fromEntries((await all("kv")).map(r => [r.key, r.value]));
}
async function setKV(key, value){ kv[key] = value; await put("kv", {key, value: clone(value)}); }
async function save(s, r){
  r.updatedAt = nowISO(); if (!r.createdAt) r.createdAt = r.updatedAt; r.deleted = false;
  await put(s, clone(r));
  const i = D[s].findIndex(x => x.id === r.id); if (i >= 0) D[s][i] = clone(r); else D[s].push(clone(r));
  return r;
}
/* soft delete: keeps a tombstone so backups and a future sync know it was removed */
async function remove(s, id){
  const r = D[s].find(x => x.id === id); if (!r) return null;
  await put(s, {...clone(r), deleted:true, updatedAt:nowISO()});
  D[s] = D[s].filter(x => x.id !== id);
  return clone(r);
}

const C = id => D.clients.find(c => c.id === id);
const postsOf = cid => D.posts.filter(p => p.clientId === cid);
const ideasOf = cid => D.ideas.filter(p => p.clientId === cid);
const docsOf = cid => D.docs.filter(p => p.clientId === cid);
const liveClients = () => D.clients.filter(c => c.status !== "Archived").sort((a,b) => (a.name||"").localeCompare(b.name||""));
const isShoot = p => p.platform === "Shoot";
const itemDate = p => isShoot(p) ? p.shootDate : p.postDate;
const formatsOf = c => (c.platforms || []).flatMap(g => FORMATS[g] || []);
const pillarIdx = (c, p) => { const i = (c?.pillars || []).indexOf(p); return i >= 0 ? "p-" + (i % 6) : "p-none"; };
const pillarDot = (c, p) => p ? `<span class="pdot ${pillarIdx(c, p)}" aria-hidden="true"></span>` : "";
const statusPill = s => `<span class="st st-${esc((s||"").toLowerCase().replace(/\s+/g,"-"))}">${esc(s)}</span>`;

/* ---------------- results maths ---------------- */
const hasNums = p => NUMS.some(([k]) => num(p[k]) != null);
const interactions = p => ["likes","comments","shares","saves"].reduce((s, k) => s + (num(p[k]) || 0), 0);
const erOf = p => { const d = num(p.reach) || num(p.views); if (!d) return null; return interactions(p) / d; };
const avg = list => list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
const mOf = (cid, plat) => D.metrics.filter(m => m.clientId === cid && m.platform === plat && num(m.followers) != null).sort((a,b) => a.date.localeCompare(b.date));
const latestM = (cid, plat) => { const l = mOf(cid, plat); return l[l.length - 1] || null; };
const valueAt = (cid, plat, date) => { const l = mOf(cid, plat).filter(m => m.date <= date); return l.length ? l[l.length - 1] : null; };
const lastLogDate = cid => D.metrics.filter(m => m.clientId === cid).map(m => m.date).sort().pop() || null;

function goalState(c, g){
  const t = today();
  const series = mOf(c.id, g.platform);
  const startDate = g.startDate || c.startDate || series[0]?.date || t;
  let start = num(g.start);
  if (start == null) { const s = valueAt(c.id, g.platform, startDate) || series[0]; start = s ? num(s.followers) : null; }
  const cur = series[series.length - 1];
  const now = cur ? num(cur.followers) : start;
  const target = num(g.target);
  const out = {platform:g.platform, now, start, target, by:g.by, startDate, lastDate:cur?.date};
  if (now == null || target == null) return {...out, state:"nodata"};
  const span = g.by ? Math.max(1, daysBetween(startDate, g.by)) : null;
  const elapsed = Math.max(0, Math.min(span || 0, daysBetween(startDate, t)));
  out.expected = span && start != null ? Math.round(start + (target - start) * (elapsed / span)) : null;
  out.progress = start != null && target > start ? Math.max(0, Math.min(1, (now - start) / (target - start))) : Math.min(1, now / target);
  const daysLeft = g.by ? daysBetween(t, g.by) : null;
  out.perWeek = daysLeft != null && daysLeft > 0 ? Math.max(0, Math.ceil((target - now) / Math.max(1, daysLeft / 7))) : null;
  out.daysLeft = daysLeft;
  out.state = now >= target ? "reached" : daysLeft != null && daysLeft < 0 ? "missed" : out.expected == null || now >= out.expected ? "onpace" : "behind";
  return out;
}

/* week slots for one client: template slots matched with planned posts */
function weekRows(c, ds){
  const d = dateOf(ds);
  const items = postsOf(c.id).filter(p => itemDate(p) === ds).sort((a,b) => (a.time||"99").localeCompare(b.time||"99"));
  const used = new Set(), rows = [];
  for (const s of (c.template || []).filter(s => Number(s.day) === d.getDay()).sort((a,b) => (a.time||"").localeCompare(b.time||""))) {
    const m = items.find(p => !used.has(p.id) && !isShoot(p) && p.platform === s.platform);
    if (m) { used.add(m.id); rows.push({type:"post", post:m, time:s.time || m.time}); }
    else rows.push({type:"open", slot:s, date:ds});
  }
  items.filter(p => !used.has(p.id)).forEach(p => rows.push({type:"post", post:p, time:p.time}));
  return rows;
}
function weekFill(c, mon){
  let slots = 0, filled = 0;
  for (let i = 0; i < 7; i++) for (const r of weekRows(c, isoOf(addDays(mon, i)))) { if (r.type === "open") slots++; else if (!isShoot(r.post)) { filled++; } }
  return {open:slots, filled};
}

/* things that need the manager's attention, per client */
function attention(c){
  const t = today(), out = [];
  const ps = postsOf(c.id).filter(p => !isShoot(p));
  const overdue = ps.filter(p => p.postDate && p.postDate < t && p.status !== "Posted");
  if (overdue.length) out.push({tone:"warn", text:`${plural(overdue.length, "post")} past the post date and not marked Posted.`, id:overdue[0].id});
  const soon = ps.filter(p => p.postDate && p.postDate >= t && daysBetween(t, p.postDate) <= 3 && !READY.has(p.status));
  soon.forEach(p => out.push({tone:"warn", text:`<b>${esc(p.title)}</b> posts ${esc(shortDate(p.postDate))} and is still ${esc(p.status)}.`, id:p.id}));
  const review = ps.filter(p => p.status === "In review");
  if (review.length) out.push({tone:"info", text:`${plural(review.length, "post")} waiting on client approval.`, id:review[0].id});
  const noNums = ps.filter(p => p.status === "Posted" && p.postDate && daysBetween(p.postDate, t) >= 2 && daysBetween(p.postDate, t) <= 45 && !hasNums(p));
  if (noNums.length) out.push({tone:"info", text:`${plural(noNums.length, "posted item")} without results. Add the numbers so the insights stay accurate.`, id:noNums[0].id, sub:"results"});
  const ll = lastLogDate(c.id);
  if ((c.platforms||[]).length && (!ll || daysBetween(ll, t) >= 8)) out.push({tone:"info", text: ll ? `Followers last logged ${plural(daysBetween(ll, t), "day")} ago.` : "No follower counts logged yet. Log them on Today.", sub:"today"});
  return out;
}

/* growth insights from the client's own numbers */
function insights(c){
  const t = today(), out = [];
  const ps = postsOf(c.id).filter(p => !isShoot(p));
  const recent = ps.filter(p => p.status === "Posted" && p.postDate && daysBetween(p.postDate, t) <= 90 && daysBetween(p.postDate, t) >= 0);
  const scored = recent.map(p => ({p, er:erOf(p)})).filter(x => x.er != null);
  const overall = avg(scored.map(x => x.er));
  for (const g of (c.goals || [])) {
    const s = goalState(c, g);
    if (s.state === "behind") out.push({tone:"warn", text:`<b>${esc(g.platform)}</b> is ${fmtN(s.expected - s.now)} behind pace for ${fmtN(s.target)} by ${esc(fmtDate(g.by))}. It needs about ${fmtN(s.perWeek)} a week from here.`});
    else if (s.state === "onpace") out.push({tone:"good", text:`<b>${esc(g.platform)}</b> is on pace for ${fmtN(s.target)}${g.by ? " by " + esc(fmtDate(g.by)) : ""}${s.perWeek != null ? ` (about ${fmtN(s.perWeek)} a week needed)` : ""}.`});
    else if (s.state === "reached") out.push({tone:"good", text:`<b>${esc(g.platform)}</b> goal reached: ${fmtN(s.now)} followers. Set the next goal in Setup.`});
    else if (s.state === "missed") out.push({tone:"warn", text:`The <b>${esc(g.platform)}</b> goal date has passed (${fmtN(s.now)} of ${fmtN(s.target)}). Set a new goal in Setup.`});
  }
  // posting consistency over the last 4 weeks
  const slotsPerWeek = (c.template || []).length;
  if (slotsPerWeek) {
    const from = isoOf(addDays(dateOf(t), -28));
    const done = ps.filter(p => p.status === "Posted" && p.postDate > from && p.postDate <= t).length;
    const plannedSlots = slotsPerWeek * 4, rate = done / plannedSlots;
    if (done || ps.some(p => p.status === "Posted"))
      out.push({tone: rate >= .85 ? "good" : rate >= .6 ? "info" : "warn", text:`Posted ${done} of ${plannedSlots} planned slots in the last 4 weeks${rate < .85 ? ". Consistency is the cheapest growth lever: batch-shoot to fill the gaps." : "."}`});
  }
  if (scored.length >= 4) {
    const group = key => { const m = {}; scored.forEach(x => { const k = key(x.p); if (k) (m[k] = m[k] || []).push(x.er); }); return Object.entries(m).filter(([, v]) => v.length >= 2).map(([k, v]) => [k, avg(v), v.length]).sort((a,b) => b[1] - a[1]); };
    const pil = group(p => p.pillar);
    if (pil.length >= 2 && pil[0][1] > overall * 1.15) {
      const unused = ideasOf(c.id).filter(i => i.pillar === pil[0][0] && !i.used).length;
      out.push({tone:"good", text:`<b>${esc(pil[0][0])}</b> averages ${pct(pil[0][1])} engagement vs ${pct(overall)} overall. Plan more of it${unused ? ` (${plural(unused, "unused idea")} in the bank)` : ""}.`});
    }
    if (pil.length >= 3 && pil[pil.length-1][2] >= 3 && pil[pil.length-1][1] < overall * .7)
      out.push({tone:"info", text:`<b>${esc(pil[pil.length-1][0])}</b> underperforms (${pct(pil[pil.length-1][1])}). Try a new hook, a different format, or post it less.`});
    const fmt = group(p => p.platform);
    if (fmt.length >= 2 && fmt[0][1] > overall * 1.1) out.push({tone:"good", text:`<b>${esc(fmt[0][0])}</b> is the strongest format (${pct(fmt[0][1])} average engagement).`});
    const dow = group(p => DOW[dateOf(p.postDate).getDay()]);
    if (dow.length >= 3 && dow[0][1] > overall * 1.15) out.push({tone:"info", text:`Posts on <b>${dow[0][0]}</b> do best (${pct(dow[0][1])}). Put the strongest content there.`});
    const best = scored.slice().sort((a,b) => b.er - a.er)[0];
    out.push({tone:"good", text:`Best post in the last 90 days: <b>${esc(best.p.title)}</b> (${pct(best.er)} engagement, ${fmtN(num(best.p.reach) || num(best.p.views))} reach). Make a follow-up or a part 2.`, id:best.p.id});
  } else if (recent.length) {
    out.push({tone:"info", text:`Log results for at least 4 posts to see which pillars, formats and days perform best.`});
  }
  return out;
}

/* ---------------- navigation ---------------- */
let route = {name:"clients"};   // clients | week | client{id,sub} | post{id,clientId,preset} | newClient | pick | notes | data
let dirty = false;
const editing = r => r.name === "post" || r.name === "newClient" || (r.name === "client" && r.sub === "setup");
const same = (a, b) => a.name === b.name && a.id === b.id && a.sub === b.sub;

function go(next, {push = true, replace = false} = {}){
  if (editing(route) && dirty && !same(route, next)) {
    toast("You have unsaved changes.", {label:"Discard", run:() => { dirty = false; go(next, {push, replace}); }});
    return;
  }
  dirty = false; route = next;
  if (replace) history.replaceState(next, ""); else if (push) history.pushState(next, "");
  render(); window.scrollTo({top:0});
}
window.addEventListener("popstate", ev => {
  const next = ev.state || {name:"clients"};
  if (editing(route) && dirty) { history.pushState(route, ""); toast("You have unsaved changes.", {label:"Discard", run:() => { dirty = false; go(next, {push:false}); }}); return; }
  route = next; render(); window.scrollTo({top:0});
});
$$(".tabs button").forEach(b => b.onclick = () => {
  const t = b.dataset.tab;
  if (t === "new") return newPost();
  go({name:t});
});
function newPost(preset){
  const cid = route.name === "client" ? route.id : route.name === "post" ? route.clientId : null;
  if (cid && C(cid)) return go({name:"post", id:"", clientId:cid, preset:preset || null, isNew:true});
  const live = liveClients();
  if (!live.length) { toast("Add a client first."); return go({name:"newClient"}); }
  go({name:"post", id:"", clientId: live.length === 1 ? live[0].id : (kv.lastClient && C(kv.lastClient)?.status !== "Archived" && C(kv.lastClient) ? kv.lastClient : ""), preset:preset || null, isNew:true, choose:true});
}
function openPost(id){ const p = D.posts.find(x => x.id === id); if (p) go({name:"post", id, clientId:p.clientId}); }

function setHeader({eyebrow = "Social media manager", title = null, titleHTML = null, back = false, actions = ""} = {}){
  $("#eyebrow").textContent = eyebrow;
  $("#title").innerHTML = titleHTML != null ? titleHTML : title == null ? `Client <span>HQ</span>` : esc(title);
  $("#backBtn").hidden = !back;
  $("#topActions").innerHTML = actions;
  const tab = {client:"clients", newClient:"clients", pick:"new", post: route.isNew ? "new" : "clients"}[route.name] || route.name;
  $$(".tabs button").forEach(b => b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
}
$("#backBtn").onclick = () => history.length > 1 ? history.back() : go({name:"clients"});

function render(){
  $("#view").innerHTML = "";
  ({clients:renderClients, week:renderWeek, client:renderClient, post:renderPost, newClient:renderNewClient, pick:renderPick, notes:renderNotes, data:renderData}[route.name] || renderClients)();
}
wideMQ.addEventListener("change", () => { if (!editing(route)) render(); });

/* keyboard shortcuts (Magic Keyboard) */
document.addEventListener("keydown", ev => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "s" && editing(route)) { ev.preventDefault(); $("form[data-main]")?.requestSubmit(); return; }
  if (typing || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (ev.key === "n") { ev.preventDefault(); newPost(); }
  else if (ev.key === "c") { ev.preventDefault(); go({name:"clients"}); }
  else if (ev.key === "w") { ev.preventDefault(); go({name:"week"}); }
  else if (ev.key === "/") { ev.preventDefault(); if (route.name !== "clients") go({name:"clients"}); setTimeout(() => $("#cq")?.focus(), 0); }
  else if (route.name === "client" && /^[1-6]$/.test(ev.key)) { ev.preventDefault(); const sub = SUBS[Number(ev.key) - 1][0]; go({name:"client", id:route.id, sub}, {replace:true}); }
});

/* =====================================================================
   CLIENTS (home)
   ===================================================================== */
let clientQ = "", clientFilter = "live";
function renderClients(){
  setHeader({actions:`<button class="btn small primary" type="button" id="addC">Add client</button>`});
  $("#addC").onclick = () => go({name:"newClient"});
  const v = $("#view");
  if (!D.clients.length) {
    v.innerHTML = `<div class="empty"><h2>Your clients live here</h2>
      <p>Each client is a project. Every project opens on the same workspace: this week’s posting slots, the calendar and board, an idea bank, results, the strategy docs and setup.</p>
      <div class="btnrow" style="justify-content:center;margin-top:14px"><button class="btn primary" type="button" id="e1">Add your first client</button><button class="btn" type="button" id="e2">Load a sample client</button></div>
      <p class="muted small" style="margin-top:14px">The sample is a made-up bar with a few weeks of posts and numbers, so you can see how goals and insights work. Delete it any time.</p></div>`;
    $("#e1").onclick = () => go({name:"newClient"});
    $("#e2").onclick = async () => { const c = await loadSample(); toast("Sample client loaded."); go({name:"client", id:c.id, sub:"today"}); };
    return;
  }
  const t = today(), mon = mondayOf(new Date());
  const live = liveClients();
  const totals = live.reduce((a, c) => { const f = weekFill(c, mon); a.filled += f.filled; a.open += f.open; a.attn += attention(c).filter(x => x.tone === "warn").length; return a; }, {filled:0, open:0, attn:0});
  v.innerHTML = `
    <div class="kpis"><div><div class="label">Active clients</div><div class="v">${live.filter(c => c.status === "Active").length}</div><div class="d">${live.length} in progress</div></div>
      <div><div class="label">This week</div><div class="v">${totals.filled}</div><div class="d">posts planned · ${totals.open} open ${totals.open === 1 ? "slot" : "slots"}</div></div>
      <div><div class="label">Needs attention</div><div class="v ${totals.attn ? "warn" : ""}">${totals.attn}</div><div class="d">across all clients</div></div>
      <div><div class="label">Posted, 30 days</div><div class="v">${D.posts.filter(p => p.status === "Posted" && p.postDate && daysBetween(p.postDate, t) <= 30 && daysBetween(p.postDate, t) >= 0 && C(p.clientId)?.status !== "Archived").length}</div><div class="d">all clients</div></div></div>
    <div class="home-top"><input class="field-s" id="cq" type="search" placeholder="Search clients" aria-label="Search clients" value="${esc(clientQ)}">
      <select class="field-s" id="cf" aria-label="Show"><option value="live" ${clientFilter==="live"?"selected":""}>In progress</option><option value="Archived" ${clientFilter==="Archived"?"selected":""}>Archived</option><option value="all" ${clientFilter==="all"?"selected":""}>All clients</option></select></div>
    <div class="client-grid" id="cGrid"></div>`;
  const draw = () => {
    const q = clientQ.toLowerCase();
    const list = D.clients.filter(c => (clientFilter === "all" || (clientFilter === "live" ? c.status !== "Archived" : c.status === clientFilter)) && (!q || [c.name, c.type, c.contactName, ...(Object.values(c.handles||{}))].join(" ").toLowerCase().includes(q)))
      .sort((a,b) => CLIENT_STATUSES.indexOf(a.status) - CLIENT_STATUSES.indexOf(b.status) || (a.name||"").localeCompare(b.name||""));
    $("#cGrid").innerHTML = list.length ? list.map(c => clientCard(c, mon)).join("") : `<p class="muted">No clients match.</p>`;
    $$("#cGrid [data-c]").forEach(b => b.onclick = () => go({name:"client", id:b.dataset.c, sub:"today"}));
  };
  $("#cq").oninput = e => { clientQ = e.target.value; draw(); };
  $("#cf").onchange = e => { clientFilter = e.target.value; draw(); };
  draw();
}
function clientCard(c, mon){
  const g = (c.goals || [])[0], s = g ? goalState(c, g) : null;
  const f = weekFill(c, mon);
  const next = postsOf(c.id).filter(p => isShoot(p) && p.shootDate >= today() && p.status !== "Posted").sort((a,b) => a.shootDate.localeCompare(b.shootDate))[0];
  const warn = attention(c).filter(x => x.tone === "warn").length;
  const ll = lastLogDate(c.id);
  return `<button type="button" class="ccard cc-${c.color||0}" data-c="${esc(c.id)}">
    <div class="hd">${avatar(c)}<div style="min-width:0"><h3>${esc(c.name)}${c.sample ? `<span class="sample-tag">Sample</span>` : ""}</h3><div class="sub">${esc([c.type, c.status, (c.platforms||[]).join(", ")].filter(Boolean).join(" · "))}</div></div></div>
    ${s && s.state !== "nodata" ? `<div><div class="ln"><span>${esc(g.platform)}: <b>${fmtN(s.now)}</b> / ${fmtN(s.target)}</span><span class="${s.state === "behind" || s.state === "missed" ? "flag" : "flag ok"}">${{behind:"Behind pace", onpace:"On pace", reached:"Goal reached", missed:"Goal date passed"}[s.state]}</span></div>
      <div class="bar"><span style="width:${Math.round(s.progress*100)}%"></span></div></div>` : `<div class="ln"><span class="muted">${g ? "Log followers to track the goal" : "No growth goal yet"}</span></div>`}
    <div class="ln"><span>This week</span><span><b>${f.filled}</b> planned${f.open ? ` · <span class="flag">${f.open} open</span>` : ""}</span></div>
    <div class="ln"><span>Next shoot</span><span>${next ? esc(shortDate(next.shootDate)) : `<span class="muted">None booked</span>`}</span></div>
    <div class="ln"><span>Followers logged</span><span>${ll ? (daysBetween(ll, today()) === 0 ? "Today" : plural(daysBetween(ll, today()), "day") + " ago") : `<span class="muted">Never</span>`}</span></div>
    ${warn ? `<div class="flag">${plural(warn, "thing")} need${warn === 1 ? "s" : ""} attention</div>` : ""}
  </button>`;
}

/* pick a client for a new post */
function renderPick(){
  setHeader({eyebrow:"Plan a post", title:"Which client?", back:true});
  $("#view").innerHTML = `<ul class="picker">${liveClients().map(c => `<li><button type="button" class="cc-${c.color||0}" data-c="${esc(c.id)}">${avatar(c)}${esc(c.name)}</button></li>`).join("")}</ul>`;
  $$("[data-c]").forEach(b => b.onclick = () => go({name:"post", id:"", clientId:b.dataset.c, isNew:true}, {replace:true}));
}

/* =====================================================================
   NEW CLIENT: creates the project from the baseline template
   ===================================================================== */
function renderNewClient(){
  const src = route.from ? C(route.from) : null;
  setHeader({eyebrow: src ? "New project from " + src.name : "New project", title:"Add a client", back:true});
  let color = D.clients.length % 8;
  const defPl = src ? (src.platforms || []) : B.platforms;
  $("#view").innerHTML = `<form class="item-f" id="ncF" data-main novalidate>
    <section class="sec"><h2 class="sec-h">Client</h2><div class="fg">
      <div class="f wide"><label for="nc-name">Business name</label><input id="nc-name" name="name" autocomplete="off" placeholder="e.g. Kache Bar"></div>
      <div class="f"><label for="nc-type">Type</label><select id="nc-type" name="type">${CLIENT_TYPES.map(t => `<option>${t}</option>`).join("")}</select></div>
      <div class="f"><label for="nc-status">Status</label><select id="nc-status" name="status">${CLIENT_STATUSES.slice(0,3).map(t => `<option ${t==="Onboarding"?"selected":""}>${t}</option>`).join("")}</select></div>
      <div class="f"><label for="nc-start">Start date</label><input id="nc-start" name="startDate" type="date" value="${today()}"></div>
      <div class="f wide"><span class="flabel">Color</span><div class="colors" id="ncColors">${Array.from({length:8}, (_, i) => `<button type="button" class="cc-${i}" data-col="${i}" aria-label="Color ${i+1}" aria-pressed="${i===color}"></button>`).join("")}</div></div>
    </div></section>
    <section class="sec"><h2 class="sec-h">Platforms</h2><div class="plats">${PLATFORM_GROUPS.map(g => `<div class="plat-row"><label class="check"><input type="checkbox" name="pl" value="${esc(g)}" ${defPl.includes(g)?"checked":""}>${esc(g)}</label><input type="text" name="h-${esc(g)}" placeholder="@handle" aria-label="${esc(g)} handle" autocapitalize="off" spellcheck="false" ${defPl.includes(g)?"":"disabled"}></div>`).join("")}</div></section>
    <p class="muted small" style="margin:14px 2px">${src ? `The project copies ${esc(src.name)}’s pillars, series, posting schedule and strategy docs, plus the baseline starter ideas. Posts, results and goals aren’t copied.` : ""}${src ? "" : `The project starts from the baseline: ${B.pillars.length} content pillars, a ${B.template.length}-slot weekly posting schedule, ${B.ideas.length} starter ideas, and Strategy, Brand guide and Onboarding docs. Change any of it in the client’s Setup.`}</p>
    <div class="formbar"><span class="msg" id="ncMsg"></span><button class="btn ghost" type="button" id="ncCancel">Cancel</button><button class="btn primary" type="submit">Create project</button></div></form>`;
  const f = $("#ncF");
  f.addEventListener("input", () => dirty = true);
  $$("#ncColors button").forEach(b => b.onclick = () => { color = Number(b.dataset.col); $$("#ncColors button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); });
  $$('input[name="pl"]', f).forEach(cb => cb.onchange = () => { f.elements["h-" + cb.value].disabled = !cb.checked; });
  $("#ncCancel").onclick = () => { dirty = false; history.back(); };
  f.onsubmit = async ev => {
    ev.preventDefault();
    const fd = new FormData(f), name = (fd.get("name") || "").trim();
    if (!name) { $("#ncMsg").textContent = "Give the client a name."; $("#nc-name").focus(); return; }
    const platforms = fd.getAll("pl");
    const handles = Object.fromEntries(platforms.map(g => [g, (fd.get("h-" + g) || "").trim()]).filter(([, h]) => h));
    const c = await createClient({name, type:fd.get("type"), status:fd.get("status"), startDate:fd.get("startDate"), color, platforms, handles, from:src});
    dirty = false; toast("Project created from the baseline.");
    go({name:"client", id:c.id, sub:"today"}, {replace:true});
  };
  setTimeout(() => $("#nc-name").focus(), 50);
}
async function createClient(fields){
  const sub = s => String(s).replace(/\{\{name\}\}/g, fields.name);
  const platforms = fields.platforms || [];
  const fmts = platforms.flatMap(g => FORMATS[g] || []);
  const src = fields.from;
  const template = (src ? src.template || [] : B.template).filter(s => fmts.includes(s.platform)).map(s => ({...s}));
  const c = await save("clients", {id:uid(), name:fields.name, type:fields.type || "", status:fields.status || "Active", startDate:fields.startDate || today(), color:fields.color ?? 0,
    platforms, handles:fields.handles || {}, contactName:"", contactEmail:"", contactPhone:"", website:"", location:"", notes:"",
    pillars:[...(src ? src.pillars || [] : B.pillars)], series:[...(src ? src.series || [] : B.series)], template, goals:[], baselineVersion:B.version, sample:!!fields.sample});
  for (const x of B.ideas) await save("ideas", {id:uid(), clientId:c.id, pillar: src && !(c.pillars||[]).includes(x.pillar) ? "" : x.pillar, title:sub(x.title), format:x.format, hook:sub(x.hook), notes:"", used:0});
  const srcDocs = src ? docsOf(src.id) : [];
  const swap = t => src ? String(t).split(src.name).join(fields.name) : t;
  if (srcDocs.length) for (const d of srcDocs) await save("docs", {id:uid(), clientId:c.id, key:d.key, title:d.title, markdown:swap(d.markdown)});
  else for (const d of B.docs) await save("docs", {id:uid(), clientId:c.id, key:d.key, title:d.title, markdown:sub(d.markdown)});
  return c;
}

/* =====================================================================
   CLIENT WORKSPACE: the same baseline window for every client
   ===================================================================== */
const SUBS = [["today","Today"],["calendar","Calendar"],["ideas","Ideas"],["results","Results"],["strategy","Strategy"],["setup","Setup"]];
let weekOffset = 0, calMode = "month";
let calMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();

function renderClient(){
  const c = C(route.id);
  if (!c) { route = {name:"clients"}; history.replaceState(route, ""); return renderClients(); }
  const sub = route.sub || "today";
  const others = liveClients();
  if (!others.find(x => x.id === c.id)) others.push(c);
  setHeader({eyebrow: [c.type, c.status !== "Active" ? c.status : ""].filter(Boolean).join(" · ") || "Client", titleHTML: avatar(c) + esc(c.name), back:true,
    actions: others.length > 1 && isWide() ? `<select class="switch" id="swC" aria-label="Switch client">${others.map(o => `<option value="${esc(o.id)}" ${o.id===c.id?"selected":""}>${esc(o.name)}</option>`).join("")}</select>` : ""});
  if ($("#swC")) $("#swC").onchange = e => go({name:"client", id:e.target.value, sub});
  $("#view").innerHTML = `<div class="plan-nav" role="tablist" aria-label="${esc(c.name)}">${SUBS.map(([k,l]) => `<button type="button" role="tab" data-sub="${k}" aria-selected="${sub===k}">${l}</button>`).join("")}</div><div id="planBody"></div>`;
  $$(".plan-nav button").forEach(b => b.onclick = () => go({name:"client", id:c.id, sub:b.dataset.sub}, {replace:true}));
  ({today:renderToday, calendar:renderCalendar, ideas:renderIdeas, results:renderResults, strategy:renderStrategy, setup:renderSetup}[sub] || renderToday)(c);
}

/* ---------- Today ---------- */
function renderToday(c){
  const body = $("#planBody");
  const t = today();
  const mon = addDays(mondayOf(new Date()), weekOffset * 7);
  const days = Array.from({length:7}, (_, i) => addDays(mon, i));
  const goals = (c.goals || []);
  const goalHTML = goals.length ? goals.map(g => {
    const s = goalState(c, g);
    if (s.state === "nodata") return `<div class="goal-row"><div class="label">${esc(g.platform)} goal</div><p class="muted small">Target ${fmtN(num(g.target))}${g.by ? " by " + esc(fmtDate(g.by)) : ""}. Log a follower count below to start tracking.</p></div>`;
    const pace = s.state === "reached" ? `<b class="ok">Goal reached.</b>` : s.state === "missed" ? `<b class="warn">Goal date passed.</b> Set a new one in Setup.` : s.state === "onpace" ? `<b class="ok">On pace</b>${s.expected != null ? ` (target today ≈ ${fmtN(s.expected)})` : ""}.` : `<b class="warn">${fmtN(s.expected - s.now)} behind pace</b> (target today ≈ ${fmtN(s.expected)}).`;
    return `<div class="goal-row"><div class="label">${esc(g.platform)} goal</div>
      <div class="goal-n"><span class="big">${fmtN(s.now)}</span><span class="muted"> / ${fmtN(s.target)}${g.by ? " by " + esc(fmtDate(g.by)) : ""}</span></div>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(s.progress*100)}" aria-label="${esc(g.platform)} goal progress"><span style="width:${Math.round(s.progress*100)}%"></span></div>
      <p>${pace}</p>${s.perWeek != null && s.state !== "reached" && s.state !== "missed" ? `<p class="muted small">Needs about <b>${fmtN(s.perWeek)} a week</b>. Started at ${fmtN(s.start)} on ${esc(fmtDate(s.startDate))}.</p>` : ""}</div>`;
  }).join("") : `<p class="muted small" style="margin:4px 0 8px">No growth goal yet. Set one (e.g. 2,000 Instagram followers by March 31) and Today tracks the pace.</p><button class="btn small" type="button" id="setGoal">Set a goal</button>`;
  const plats = c.platforms || [];
  const ll = lastLogDate(c.id);
  const ins = insights(c).slice(0, 3);
  const attn = attention(c);

  const weekHTML = days.map(d => {
    const ds = isoOf(d);
    const rows = weekRows(c, ds).map(r => r.type === "open"
      ? `<li class="slot open"><span class="tm">${esc(fmtTime(r.slot.time))}</span><span class="what"><span class="ti">${esc(r.slot.slot || r.slot.platform)}</span><span class="meta">${esc(r.slot.platform)} · open slot</span></span>
        <button class="btn small ghost" type="button" data-fill='${esc(JSON.stringify({postDate:ds, time:r.slot.time, platform:r.slot.platform}))}'>Fill</button></li>`
      : postRow(c, r.post, r.time));
    return `<section class="day${ds===t?" is-today":""}"><h3>${DOW[d.getDay()]} <span class="muted">${d.toLocaleDateString(undefined,{month:"short", day:"numeric"})}</span></h3>
      ${rows.length ? `<ul class="slots">${rows.join("")}</ul>` : `<p class="muted none">Nothing planned.</p>`}</section>`;
  }).join("");

  const shoot = postsOf(c.id).filter(p => isShoot(p) && p.shootDate >= t && p.status !== "Posted").sort((a,b) => a.shootDate.localeCompare(b.shootDate))[0];
  const counts = Object.fromEntries(STATUSES.map(s => [s, 0])); postsOf(c.id).filter(p => !isShoot(p)).forEach(p => counts[p.status] = (counts[p.status]||0) + 1);
  const label = weekOffset === 0 ? "This week" : weekOffset === 1 ? "Next week" : weekOffset === -1 ? "Last week" : "Week of " + mon.toLocaleDateString(undefined,{month:"short", day:"numeric"});

  body.innerHTML = `<div class="today">
    <div class="today-side">
      <div class="card goal o1">${goalHTML}
        ${plats.length ? `<form class="logf" id="logF">${plats.map(g => `<label>${esc(g)}<input type="number" inputmode="numeric" min="0" name="${esc(g)}" placeholder="${esc(latestM(c.id, g) ? String(latestM(c.id, g).followers) : "Followers")}"></label>`).join("")}
          <button class="btn small primary" type="submit">Log</button></form>
        <p class="muted small" style="margin:6px 0 0">${ll ? `Last logged ${esc(fmtDate(ll))}. ` : ""}Log once a week, same day each week.</p>` : `<p class="muted small">Turn on platforms in Setup to log followers.</p>`}</div>
      ${attn.length ? `<div class="card o3"><div class="label">Needs attention</div><ul class="ins" style="margin-top:8px">${attn.map(a => `<li class="t-${a.tone}">${a.id || a.sub ? `<button class="linkbtn" type="button" ${a.id ? `data-item="${esc(a.id)}"` : `data-sub="${esc(a.sub)}"`}>${a.text}</button>` : a.text}</li>`).join("")}</ul></div>` : ""}
      <div class="card o4"><div class="label">Next shoot</div>
        ${shoot ? `<h3 class="sh-t"><button class="linkbtn" type="button" data-item="${esc(shoot.id)}">${esc(shoot.title)}</button></h3><p class="muted small" style="margin:2px 0 8px">${esc(shortDate(shoot.shootDate))}${shoot.time ? " · " + esc(fmtTime(shoot.time)) : ""}${shoot.location ? " · " + esc(shoot.location) : ""}</p>${shoot.shotList ? `<p class="small" style="white-space:pre-wrap;margin:0">${esc(shoot.shotList)}</p>` : ""}`
          : `<p class="muted small">No shoot booked. Batch-shoot a week or two of content in one visit.</p><button class="btn small" type="button" id="addShoot">Book a shoot</button>`}</div>
      <div class="card o5"><div class="label">Pipeline</div><div class="pipe">${STATUSES.filter(s => s !== "Idea").map(s => `<div><b>${counts[s]||0}</b><span>${s}</span></div>`).join("")}</div></div>
      ${ins.length ? `<div class="card o5"><div class="label">Growth</div><ul class="ins" style="margin-top:8px">${ins.map(i => `<li class="t-${i.tone}">${i.text}</li>`).join("")}</ul><p style="margin:8px 0 0"><button class="linkbtn small" type="button" data-sub="results">All results and insights</button></p></div>` : ""}
    </div>
    <div class="today-main">
      <div class="wk-head"><h2>${label}</h2><div class="btnrow">
        <button class="btn small ghost" type="button" id="wkPrev" aria-label="Previous week">‹</button>
        ${weekOffset ? `<button class="btn small ghost" type="button" id="wkNow">This week</button>` : ""}
        <button class="btn small ghost" type="button" id="wkNext" aria-label="Next week">›</button>
        <button class="btn small" type="button" id="addPost">Plan a post</button></div></div>
      ${(c.template || []).length ? "" : `<p class="muted small">No weekly posting schedule yet. Add slots in <button class="linkbtn" type="button" data-sub="setup">Setup</button> and they’ll show here as open slots to fill.</p>`}
      <div class="week">${weekHTML}</div>
    </div></div>`;

  $("#wkPrev").onclick = () => { weekOffset--; renderToday(c); };
  $("#wkNext").onclick = () => { weekOffset++; renderToday(c); };
  if ($("#wkNow")) $("#wkNow").onclick = () => { weekOffset = 0; renderToday(c); };
  $("#addPost").onclick = () => go({name:"post", id:"", clientId:c.id, isNew:true});
  if ($("#addShoot")) $("#addShoot").onclick = () => go({name:"post", id:"", clientId:c.id, isNew:true, preset:{platform:"Shoot", title:"Shoot day", status:"Planned"}});
  if ($("#setGoal")) $("#setGoal").onclick = () => go({name:"client", id:c.id, sub:"setup", focus:"goals"}, {replace:true});
  $$("[data-fill]", body).forEach(b => b.onclick = () => go({name:"post", id:"", clientId:c.id, isNew:true, preset:JSON.parse(b.dataset.fill)}));
  $$("[data-item]", body).forEach(b => b.onclick = () => openPost(b.dataset.item));
  $$("[data-sub]", body).forEach(b => b.onclick = () => go({name:"client", id:c.id, sub:b.dataset.sub}, {replace:true}));
  if ($("#logF")) $("#logF").onsubmit = async ev => {
    ev.preventDefault();
    const fd = new FormData(ev.target); let n = 0;
    for (const g of plats) {
      const v = num(fd.get(g)); if (v == null) continue;
      const ex = D.metrics.find(m => m.clientId === c.id && m.platform === g && m.date === t);
      await save("metrics", {...(ex || {id:uid(), clientId:c.id, platform:g, date:t}), followers:v}); n++;
    }
    if (!n) { $("input", ev.target)?.focus(); return; }
    toast(`Logged ${plural(n, "platform")}.`); renderToday(c);
  };
}
function postRow(c, p, time, who){
  const shoot = isShoot(p);
  return `<li class="slot${shoot ? " shoot" : ""}${who ? " cc-" + (who.color||0) : ""}"><span class="tm">${esc(fmtTime(time) || (shoot ? "Shoot" : ""))}</span>
    <button class="what" type="button" data-item="${esc(p.id)}">${who ? "" : pillarDot(c, p.pillar)}<span class="ti">${esc(p.title)}</span><span class="meta">${who ? `<span class="who">${esc(who.name)}</span> · ` : ""}${esc(shoot ? "Shoot day" + (p.location ? " · " + p.location : "") : p.platform)}${p.series ? " · " + esc(p.series) : ""}</span></button>
    ${statusPill(p.status)}</li>`;
}

/* ---------- Calendar ---------- */
function renderCalendar(c){
  const body = $("#planBody");
  const ps = postsOf(c.id);
  const title = calMonth.toLocaleDateString(undefined, {month:"long", year:"numeric"});
  const chip = p => `<button type="button" class="chip-c ${pillarIdx(c, p.pillar)}${isShoot(p)?" shoot":""}${p.status==="Posted"?" posted":""}" data-item="${esc(p.id)}" title="${esc((isShoot(p)?"Shoot: ":p.platform + ": ") + p.title + " (" + p.status + ")")}">${isShoot(p) && !/shoot/i.test(p.title) ? "Shoot: " : ""}${esc(p.title)}</button>`;
  let html = `<div class="cal-head"><h2>${calMode === "month" ? esc(title) : "By status"}</h2><div class="btnrow">
    <div class="seg mini" role="group" aria-label="View"><button type="button" data-mode="month" aria-pressed="${calMode==="month"}">Month</button><button type="button" data-mode="board" aria-pressed="${calMode==="board"}">Board</button></div>
    ${calMode === "month" ? `<button class="btn small ghost" type="button" id="mPrev" aria-label="Previous month">‹</button><button class="btn small ghost" type="button" id="mNow">Today</button><button class="btn small ghost" type="button" id="mNext" aria-label="Next month">›</button>` : ""}
    <button class="btn small" type="button" id="calAdd">Plan a post</button></div></div>
    <div class="legend">${(c.pillars||[]).filter(Boolean).map(p => `<span>${pillarDot(c, p)}${esc(p)}</span>`).join("")}<span><span class="pdot dashed"></span>Shoot day</span></div>`;
  if (calMode === "board") {
    html += `<div class="board">${STATUSES.map(s => { const list = ps.filter(p => p.status === s && !isShoot(p)).sort((a,b) => (itemDate(a)||"9").localeCompare(itemDate(b)||"9"));
      return `<section class="col-b"><h3>${s} <span class="muted">${list.length}</span></h3>${list.map(p => `<button type="button" class="card-b ${pillarIdx(c, p.pillar)}" data-item="${esc(p.id)}"><b>${esc(p.title)}</b><span>${esc([p.platform, itemDate(p) && shortDate(itemDate(p))].filter(Boolean).join(" · "))}</span></button>`).join("")}</section>`; }).join("")}</div>`;
  } else if (isWide()) {
    const start = mondayOf(calMonth), t = today();
    const lastDay = new Date(calMonth.getFullYear(), calMonth.getMonth()+1, 0);
    const span = Math.round((addDays(mondayOf(lastDay), 6) - start) / 864e5) + 1;
    let cells = "";
    for (let i = 0; i < span; i++) {
      const d = addDays(start, i), ds = isoOf(d);
      const list = ps.filter(p => itemDate(p) === ds).sort((a,b) => (a.time||"99").localeCompare(b.time||"99"));
      cells += `<div class="cell${d.getMonth()!==calMonth.getMonth()?" out":""}${ds===t?" is-today":""}" data-day="${ds}"><span class="dn">${d.getDate()}</span>${list.map(chip).join("")}</div>`;
    }
    html += `<div class="cal">${["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(x => `<div class="dow">${x}</div>`).join("")}${cells}</div>`;
  } else {
    const last = new Date(calMonth.getFullYear(), calMonth.getMonth()+1, 0).getDate(), t = today();
    let rows = "";
    for (let dd = 1; dd <= last; dd++) {
      const ds = isoOf(new Date(calMonth.getFullYear(), calMonth.getMonth(), dd));
      const list = ps.filter(p => itemDate(p) === ds).sort((a,b) => (a.time||"99").localeCompare(b.time||"99"));
      if (list.length) rows += `<li${ds===t?' class="is-today"':""}><span class="ad">${esc(shortDate(ds))}</span><div class="ai">${list.map(chip).join("")}</div></li>`;
    }
    html += rows ? `<ul class="agenda">${rows}</ul>` : `<div class="empty"><p>Nothing planned this month.</p></div>`;
  }
  body.innerHTML = html;
  $$("[data-mode]", body).forEach(b => b.onclick = () => { calMode = b.dataset.mode; renderCalendar(c); });
  if ($("#mPrev")) { $("#mPrev").onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth()-1, 1); renderCalendar(c); };
    $("#mNext").onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth()+1, 1); renderCalendar(c); };
    $("#mNow").onclick = () => { const d = new Date(); calMonth = new Date(d.getFullYear(), d.getMonth(), 1); renderCalendar(c); }; }
  $("#calAdd").onclick = () => go({name:"post", id:"", clientId:c.id, isNew:true});
  $$("[data-item]", body).forEach(b => b.onclick = ev => { ev.stopPropagation(); openPost(b.dataset.item); });
  $$("[data-day]", body).forEach(el => el.onclick = () => go({name:"post", id:"", clientId:c.id, isNew:true, preset:{postDate:el.dataset.day}}));
}

/* ---------- Post planner (a post or a shoot) ---------- */
function renderPost(){
  let c = C(route.clientId) || null;
  const existing = D.posts.find(p => p.id === route.id);
  if (!c && (existing || !liveClients().length)) { route = {name:"clients"}; history.replaceState(route, ""); return renderClients(); }
  const fmts = c ? formatsOf(c) : [];
  const {focus, fromIdea, ...preset} = route.preset || {};
  const p = existing ? clone(existing) : Object.assign({id:uid(), clientId:c ? c.id : "", title:"", pillar:"", series:"", platform:fmts[0] || "Shoot", status:"Planned", shootDate:"", postDate:"", time:"", location:"",
    hook:"", shotList:"", script:"", caption:"", hashtags:"", assets:"", approval:"", notes:"", link:""}, preset);
  const shoot = isShoot(p);
  const clientChoices = liveClients().concat(c && c.status === "Archived" ? [c] : []);
  setHeader({eyebrow: (c ? c.name : "Choose a client") + (existing ? (shoot ? " · Shoot day" : " · Post planner") : " · Plan a post"), title: p.title || (shoot ? "New shoot" : "New post"), back:true});
  const opt = (list, val, blank) => (blank != null ? `<option value="">${blank}</option>` : "") + list.map(o => `<option ${o===val?"selected":""}>${esc(o)}</option>`).join("");
  const sections = [["pl-idea","Idea"],["pl-dates","Dates"],["pl-shots","Shot list"],["pl-copy","Script & caption"],["pl-approve","Assets & approval"],["pl-results","Results"]];
  $("#view").innerHTML = `<form class="item-f planner" id="itF" data-main novalidate>
    <div class="editor"><nav class="steps" aria-label="Sections">${sections.map(([id,l],i) => `<a href="#${id}"><span class="k">${i+1}</span>${l}</a>`).join("")}</nav>
    <div class="pl-body">
    <section class="sec" id="pl-idea"><h2 class="sec-h">Content idea</h2>
      <div class="fg">
        <div class="f wide"><label for="i-client">Client</label><select id="i-client" name="clientId">${c ? "" : `<option value="" selected disabled>Choose a client</option>`}${clientChoices.map(x => `<option value="${esc(x.id)}" ${c && x.id === c.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>
        <div class="f wide"><label for="i-title">Title</label><input id="i-title" name="title" value="${esc(p.title)}" placeholder="e.g. Friday night in 30 seconds" autocomplete="off"></div>
        <div class="f"><label for="i-platform">Platform</label><select id="i-platform" name="platform"></select></div>
        <div class="f"><label for="i-status">Status</label><select id="i-status" name="status">${opt(STATUSES, p.status)}</select></div>
        <div class="f"><label for="i-pillar">Pillar</label><select id="i-pillar" name="pillar"></select></div>
        <div class="f"><label for="i-series">Series</label><input id="i-series" name="series" list="seriesList" value="${esc(p.series)}" autocomplete="off"><datalist id="seriesList"></datalist></div>
        <div class="f wide"><label for="i-hook">Hook (first 3 seconds)</label><input id="i-hook" name="hook" value="${esc(p.hook)}" autocomplete="off" placeholder="The line or image you open on"></div>
      </div></section>
    <section class="sec" id="pl-dates"><h2 class="sec-h">Dates</h2>
      <div class="fg">
        <div class="f"><label for="i-shoot">Shoot date</label><input id="i-shoot" name="shootDate" type="date" value="${esc(p.shootDate)}"></div>
        <div class="f"><label for="i-post">Post date</label><input id="i-post" name="postDate" type="date" value="${esc(p.postDate)}"></div>
        <div class="f"><label for="i-time">${shoot ? "Call time" : "Post time"}</label><input id="i-time" name="time" type="time" value="${esc(p.time)}"></div>
        <div class="f"><label for="i-loc">Location</label><input id="i-loc" name="location" value="${esc(p.location)}" autocomplete="off" placeholder="${shoot ? "Where the shoot is" : "Optional"}"></div>
      </div>
      <p class="muted small" style="margin:10px 0 0">${shoot ? "A shoot shows on its shoot date. Put the shot list for the whole day below." : "The post date puts it on the client’s calendar and fills the matching slot on Today."}</p></section>
    <section class="sec" id="pl-shots"><h2 class="sec-h">Shot list <span class="cnt" id="shotCount"></span></h2>
      <div class="f wide"><label for="i-shots" class="sr">Shot list</label><textarea id="i-shots" name="shotList" class="shots" placeholder="One shot per line, e.g.&#10;Wide: the room filling up, warm light&#10;Close-up: the garnish going on&#10;Overhead: the table, all plates down&#10;Talking head: the owner, one line">${esc(p.shotList)}</textarea></div></section>
    <section class="sec" id="pl-copy"><h2 class="sec-h">Script & caption</h2>
      <div class="fg">
        <div class="f wide"><label for="i-script">Script <span class="cnt" id="wordCount"></span></label><textarea id="i-script" name="script" class="script" style="min-height:200px" placeholder="Hook, then the story, then the call to action.">${esc(p.script)}</textarea></div>
        <div class="f wide"><label for="i-caption">Caption <span class="cnt" id="capCount"></span></label><textarea id="i-caption" name="caption" class="caption" placeholder="First line is the hook. End with a call to action (book, visit, comment, save).">${esc(p.caption)}</textarea></div>
        <div class="f wide"><label for="i-tags">Hashtags <span class="cnt" id="tagCount"></span></label><input id="i-tags" name="hashtags" value="${esc(p.hashtags)}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="#yourcity #cocktails"></div>
      </div></section>
    <section class="sec" id="pl-approve"><h2 class="sec-h">Assets & approval</h2>
      <div class="fg">
        <div class="f wide"><label for="i-assets">Assets link</label><input id="i-assets" name="assets" type="url" inputmode="url" value="${esc(p.assets)}" placeholder="Google Drive, Dropbox or Frame.io folder"></div>
        <div class="f wide"><label for="i-approval">Client feedback / approval</label><textarea id="i-approval" name="approval" placeholder="e.g. Approved by Maria by text, Dec 3. Swap the second shot.">${esc(p.approval)}</textarea></div>
        <div class="f wide"><label for="i-notes">Notes</label><textarea id="i-notes" name="notes">${esc(p.notes)}</textarea></div>
      </div></section>
    <section class="sec" id="pl-results"><h2 class="sec-h">Results</h2>
      <div class="f wide" style="margin-bottom:12px"><label for="i-link">Link once posted</label><input id="i-link" name="link" type="url" inputmode="url" value="${esc(p.link)}" placeholder="https://"></div>
      <div class="numgrid">${NUMS.map(([k, l]) => `<div class="f"><label for="n-${k}">${l}</label><input id="n-${k}" name="${k}" type="number" inputmode="numeric" min="0" value="${esc(p[k] ?? "")}"></div>`).join("")}</div>
      <p class="er-live" id="erLive"></p>
      <p class="muted small" style="margin:8px 0 0">Copy these from the post’s insights 2–7 days after posting. Engagement rate = (likes + comments + shares + saves) ÷ reach (or views if there’s no reach).</p></section>
    </div></div>
    <div class="formbar"><span class="msg" id="itMsg"></span>
      ${existing ? `<button class="btn ghost" type="button" id="itDup">Duplicate</button><button class="btn ghost danger" type="button" id="itDel">Delete</button>` : ""}
      <button class="btn ghost" type="button" id="itCancel">Cancel</button>
      <button class="btn primary" type="submit">${existing ? "Save" : "Add to calendar"}</button></div></form>`;
  const f = $("#itF");
  dirty = false;
  const fillLists = (want) => {
    const fm = c ? formatsOf(c) : [];
    const pl = want !== undefined ? want : ($("#i-platform").value || (p.platform === "Shoot" && !existing && !preset.platform && fm[0] ? fm[0] : p.platform)), pi = $("#i-pillar").value || p.pillar;
    $("#i-platform").innerHTML = opt([...new Set([...fm, "Shoot", pl])].filter(Boolean), pl);
    if (!$("#i-platform").value && fm[0]) $("#i-platform").value = fm[0];
    const pills = c ? (c.pillars || []).filter(Boolean) : [];
    $("#i-pillar").innerHTML = opt(pills.concat(pi && !pills.includes(pi) ? [pi] : []), pi, "None");
    $("#seriesList").innerHTML = (c?.series || []).map(x => `<option value="${esc(x)}">`).join("");
    $("#eyebrow").textContent = (c ? c.name : "Choose a client") + (existing ? (shoot ? " · Shoot day" : " · Post planner") : " · Plan a post");
  };
  fillLists();
  $("#i-client").onchange = e => {
    c = C(e.target.value); dirty = true;
    // a new client may not use the old format; fall back to its first format
    const cur = $("#i-platform").value, fm = formatsOf(c);
    fillLists(cur === "Shoot" || fm.includes(cur) ? cur : (fm[0] || "Shoot")); $("#itMsg").textContent = "";
  };
  const words = () => { const n = ($("#i-script").value.match(/\S+/g) || []).length; $("#wordCount").textContent = n ? `${n} words · about ${Math.max(1, Math.round(n / 2.5))} sec spoken` : ""; };
  const shots = () => { const n = $("#i-shots").value.split("\n").filter(s => s.trim()).length; $("#shotCount").textContent = n ? plural(n, "shot") : ""; };
  const cap = () => { const lim = CAPTION_LIMIT[groupOf($("#i-platform").value)]; const n = [...$("#i-caption").value].length; const el = $("#capCount"); el.textContent = n ? `${n}${lim ? " / " + lim.toLocaleString() : ""}` : ""; el.classList.toggle("over", !!lim && n > lim); };
  const tags = () => { const n = ($("#i-tags").value.match(/#[^\s#]+/g) || []).length; const el = $("#tagCount"); const lim = groupOf($("#i-platform").value) === "Instagram" ? 30 : null; el.textContent = n ? `${n}${lim ? " / " + lim : ""}` : ""; el.classList.toggle("over", !!lim && n > lim); };
  const er = () => { const tmp = Object.fromEntries(NUMS.map(([k]) => [k, $("#n-" + k).value])); const e = erOf(tmp); $("#erLive").innerHTML = e != null ? `Engagement rate: <b>${pct(e)}</b> · ${fmtN(interactions(tmp))} interactions` : "Add reach (or views) and interactions to see the engagement rate."; };
  words(); shots(); cap(); tags(); er();
  f.addEventListener("input", ev => { dirty = true; if (ev.target.id === "i-script") words(); else if (ev.target.id === "i-shots") shots(); else if (ev.target.id === "i-caption") cap(); else if (ev.target.id === "i-tags") tags(); else if (ev.target.id?.startsWith("n-")) er(); });
  $("#i-platform").onchange = () => { cap(); tags(); dirty = true; };
  $("#i-title").addEventListener("input", e => $("#title").textContent = e.target.value || "New post");
  $$(".steps a", f).forEach(x => x.onclick = ev => { ev.preventDefault(); document.querySelector(x.getAttribute("href"))?.scrollIntoView({behavior:"smooth", block:"start"}); });
  $("#itCancel").onclick = () => { dirty = false; history.length > 1 ? history.back() : go(c ? {name:"client", id:c.id, sub:"today"} : {name:"clients"}); };
  if ($("#itDup")) $("#itDup").onclick = () => {
    const copy = {...clone(existing), id:undefined, createdAt:undefined, updatedAt:undefined, title:existing.title + " (copy)", status:"Planned", link:"", postDate:"", shootDate:""};
    NUMS.forEach(([k]) => delete copy[k]); delete copy.id;
    go({name:"post", id:"", clientId:c.id, isNew:true, preset:copy});
  };
  if ($("#itDel")) $("#itDel").onclick = () => {
    $("#itMsg").innerHTML = `Delete this ${shoot ? "shoot" : "post"}? <button class="btn small danger" type="button" id="itYes">Delete</button>`;
    $("#itYes").onclick = async () => { const keep = await remove("posts", p.id); dirty = false; toast("Deleted.", {label:"Undo", run: async () => { await save("posts", keep); render(); }}); history.back(); };
  };
  f.onsubmit = async ev => {
    ev.preventDefault();
    const data = Object.fromEntries(new FormData(f).entries());
    if (!c) { $("#itMsg").textContent = "Choose a client."; $("#i-client").focus(); return; }
    if (!data.title.trim()) { $("#itMsg").textContent = "Give it a title."; $("#i-title").focus(); return; }
    data.clientId = c.id;
    Object.assign(p, data, {title:data.title.trim()});
    for (const [k] of NUMS) p[k] = num(data[k]);
    if (!existing && fromIdea) { const idea = D.ideas.find(x => x.id === fromIdea); if (idea) { idea.used = (idea.used || 0) + 1; await save("ideas", idea); } }
    await save("posts", p); dirty = false; setKV("lastClient", c.id);
    toast(existing ? "Saved." : `Added to ${c.name}’s calendar.`);
    history.length > 1 ? history.back() : go({name:"client", id:c.id, sub:"today"});
  };
  if (focus === "results") setTimeout(() => $("#pl-results")?.scrollIntoView({block:"start"}), 50);
}

/* ---------- Ideas ---------- */
let ideaFilter = "", ideaQ = "";
function renderIdeas(c){
  const body = $("#planBody");
  const pillars = (c.pillars || []).filter(Boolean);
  if (ideaFilter && !pillars.includes(ideaFilter)) ideaFilter = "";
  body.innerHTML = `<div class="ideas-top">
      <input class="field-s" id="iq" type="search" placeholder="Search ideas" aria-label="Search ideas" value="${esc(ideaQ)}">
      <details class="add-idea"><summary class="btn small">Add an idea</summary>
        <form id="ideaF" class="fg" style="margin-top:10px">
          <div class="f wide"><label for="n-title">Title</label><input id="n-title" name="title" required></div>
          <div class="f"><label for="n-pillar">Pillar</label><select id="n-pillar" name="pillar">${pillars.map(p => `<option>${esc(p)}</option>`).join("")}<option value="">None</option></select></div>
          <div class="f"><label for="n-format">Format / length</label><input id="n-format" name="format" placeholder="Reel 30s"></div>
          <div class="f wide"><label for="n-hook">Hook</label><input id="n-hook" name="hook"></div>
          <div class="f wide"><label for="n-notes">Notes</label><textarea id="n-notes" name="notes"></textarea></div>
          <div class="f wide"><button class="btn primary" type="submit">Save idea</button></div></form></details></div>
    <div class="filters" id="ideaPills">${["", ...pillars].map(p => `<button type="button" data-p="${esc(p)}" aria-pressed="${p===ideaFilter}">${p ? pillarDot(c, p) + esc(p) : "All"}</button>`).join("")}</div>
    <ul class="idea-list" id="ideaList"></ul>`;
  const draw = () => {
    const q = ideaQ.toLowerCase();
    const list = ideasOf(c.id).filter(i => (!ideaFilter || i.pillar === ideaFilter) && (!q || [i.title, i.hook, i.notes, i.format].join(" ").toLowerCase().includes(q)))
      .sort((a,b) => ((a.used?1:0) - (b.used?1:0)) || ((pillars.indexOf(a.pillar)+1||99) - (pillars.indexOf(b.pillar)+1||99)));
    $("#ideaList").innerHTML = list.length ? list.map(i => `<li class="idea ${pillarIdx(c, i.pillar)}" data-id="${esc(i.id)}">
      <div class="ib"><h3>${esc(i.title)}</h3>${i.hook ? `<p class="hook">“${esc(i.hook)}”</p>` : ""}<p class="muted small">${esc([i.format, i.notes].filter(Boolean).join(" — "))}</p>
        <div class="im">${pillarDot(c, i.pillar)}<span>${esc(i.pillar || "No pillar")}</span>${i.used ? `<span class="used">Scheduled ${i.used}×</span>` : ""}</div></div>
      <div class="ia btnrow"><button class="btn small" type="button" data-sched>Schedule</button><button class="btn small ghost danger" type="button" data-del aria-label="Delete idea">Delete</button></div></li>`).join("") : `<li class="muted" style="padding:16px 4px">No ideas match.</li>`;
    $$("#ideaList [data-sched]").forEach(b => b.onclick = () => {
      const li = b.closest("li"), idea = D.ideas.find(x => x.id === li.dataset.id);
      const fm = formatsOf(c);
      const plat = /carousel/i.test(idea.format) ? fm.find(x => /Carousel/.test(x)) : /tiktok/i.test(idea.format) ? fm.find(x => /TikTok/.test(x)) : /youtube|yt/i.test(idea.format) ? fm.find(x => /YouTube/.test(x)) : /story/i.test(idea.format) && !/reel/i.test(idea.format) ? fm.find(x => /Story/.test(x)) : fm.find(x => /Reel/.test(x));
      go({name:"post", id:"", clientId:c.id, isNew:true, preset:{title:idea.title, pillar:idea.pillar, hook:idea.hook, platform:plat || fm[0] || "Shoot", notes:[idea.format, idea.notes].filter(Boolean).join(" — "), status:"Planned", postDate:today(), fromIdea:idea.id}});
    });
    $$("#ideaList [data-del]").forEach(b => b.onclick = async () => {
      const id = b.closest("li").dataset.id; const keep = await remove("ideas", id); draw();
      toast("Idea deleted.", {label:"Undo", run: async () => { await save("ideas", keep); draw(); }});
    });
  };
  $("#iq").oninput = e => { ideaQ = e.target.value; draw(); };
  $$("#ideaPills button").forEach(b => b.onclick = () => { ideaFilter = b.dataset.p; $$("#ideaPills button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); draw(); });
  $("#ideaF").onsubmit = async ev => {
    ev.preventDefault(); const d = Object.fromEntries(new FormData(ev.target).entries());
    if (!d.title.trim()) return;
    await save("ideas", {id:uid(), clientId:c.id, pillar:d.pillar, title:d.title.trim(), format:d.format, hook:d.hook, notes:d.notes, used:0});
    toast("Idea saved."); ideaFilter = ""; renderIdeas(c);
  };
  draw();
}

/* ---------- Results (the post log) ---------- */
let resPeriod = 30, resPlat = "";
function renderResults(c){
  const body = $("#planBody"), t = today();
  const inPeriod = p => p.postDate && daysBetween(p.postDate, t) >= 0 && (resPeriod === 0 || daysBetween(p.postDate, t) < resPeriod);
  const posted = postsOf(c.id).filter(p => !isShoot(p) && p.status === "Posted" && (!resPlat || groupOf(p.platform) === resPlat)).sort((a,b) => (b.postDate||"").localeCompare(a.postDate||""));
  const period = posted.filter(inPeriod);
  const scored = period.filter(p => erOf(p) != null);
  const reach = period.reduce((s, p) => s + (num(p.reach) || num(p.views) || 0), 0);
  const plats = c.platforms || [];
  const since = resPeriod ? isoOf(addDays(dateOf(t), -resPeriod)) : null;
  const gained = plats.filter(g => !resPlat || g === resPlat).reduce((s, g) => { const l = latestM(c.id, g); const s0 = since ? (valueAt(c.id, g, since) || mOf(c.id, g)[0]) : mOf(c.id, g)[0]; return l && s0 ? s + (num(l.followers) - num(s0.followers)) : s; }, 0);
  const ins = insights(c);
  const top = scored.slice().sort((a,b) => erOf(b) - erOf(a)).slice(0, 5);
  const byPillar = {}; scored.forEach(p => { const k = p.pillar || "No pillar"; (byPillar[k] = byPillar[k] || []).push(erOf(p)); });
  body.innerHTML = `<div class="res-tools">
      <div class="seg mini" role="group" aria-label="Period">${[[30,"30 days"],[90,"90 days"],[0,"All"]].map(([v,l]) => `<button type="button" data-per="${v}" aria-pressed="${resPeriod===v}">${l}</button>`).join("")}</div>
      <select class="field-s" id="rPlat" aria-label="Platform" style="width:auto;min-height:36px;padding:6px 10px"><option value="">All platforms</option>${plats.map(g => `<option ${g===resPlat?"selected":""}>${esc(g)}</option>`).join("")}</select>
      <span style="flex:1"></span>
      <button class="btn small" type="button" id="rReport">Monthly report</button>
      <button class="btn small primary" type="button" id="rLog">Log a post</button></div>
    <div class="kpis"><div><div class="label">Posts</div><div class="v">${period.length}</div><div class="d">${resPeriod ? "last " + resPeriod + " days" : "all time"}</div></div>
      <div><div class="label">Avg engagement</div><div class="v">${pct(avg(scored.map(erOf)))}</div><div class="d">${plural(scored.length, "post")} with numbers</div></div>
      <div><div class="label">Reach</div><div class="v">${fmtN(reach)}</div><div class="d">total${period.length ? ", " + fmtN(reach / Math.max(1, period.length)) + " per post" : ""}</div></div>
      <div><div class="label">Followers</div><div class="v">${gained >= 0 ? "+" : ""}${fmtN(gained)}</div><div class="d">${resPlat || "all platforms"}</div></div></div>
    <div class="res-grid"><div class="res-main">
      <div class="card"><div class="label">Follower growth</div><div class="chart">${growthChart(c, resPlat)}</div></div>
      <div><div class="wk-head"><h2>Post log</h2><span class="muted small">${plural(posted.length, "posted item")}</span></div>
      ${posted.length ? `<ul class="rl">${posted.slice(0, 120).map(p => { const e = erOf(p); return `<li><button type="button" data-item="${esc(p.id)}"><span class="t">${pillarDot(c, p.pillar)}${esc(p.title)}</span><span class="er">${e != null ? pct(e) : `<span class="missing small">Add numbers</span>`}</span>
          <span class="m">${esc([shortDate(p.postDate), p.platform, p.pillar].filter(Boolean).join(" · "))}</span><span class="nums">${hasNums(p) ? `${fmtN(num(p.reach) || num(p.views))} reach · ${fmtN(interactions(p))} int.` : ""}</span></button></li>`; }).join("")}</ul>`
        : `<div class="empty"><p>Nothing posted yet${resPlat ? " on " + esc(resPlat) : ""}. When a post goes live, set its status to <b>Posted</b> and add its numbers in the Results section, or use <b>Log a post</b> for something you didn’t plan here.</p></div>`}</div>
    </div><div class="res-side">
      <div class="card"><div class="label">How to grow ${esc(c.name)}</div>${ins.length ? `<ul class="ins" style="margin-top:8px">${ins.map(i => `<li class="t-${i.tone}">${i.id ? `<button class="linkbtn" type="button" data-item="${esc(i.id)}">${i.text}</button>` : i.text}</li>`).join("")}</ul>` : `<p class="muted small">Insights appear once there are posts with results and a couple of follower counts.</p>`}</div>
      ${top.length ? `<div class="card"><div class="label">Top posts</div><table class="tbl" style="margin-top:6px"><thead><tr><th>Post</th><th class="n">Eng.</th></tr></thead><tbody>${top.map(p => `<tr><td><button class="linkbtn" type="button" data-item="${esc(p.id)}">${esc(p.title)}</button><div class="muted small">${esc(p.platform)}</div></td><td class="n">${pct(erOf(p))}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${Object.keys(byPillar).length ? `<div class="card"><div class="label">By pillar</div><table class="tbl" style="margin-top:6px"><thead><tr><th>Pillar</th><th class="n">Posts</th><th class="n">Avg eng.</th></tr></thead><tbody>${Object.entries(byPillar).sort((a,b) => avg(b[1]) - avg(a[1])).map(([k, v]) => `<tr><td>${pillarDot(c, k)}${esc(k)}</td><td class="n">${v.length}</td><td class="n">${pct(avg(v))}</td></tr>`).join("")}</tbody></table></div>` : ""}
    </div></div>`;
  $$("[data-per]", body).forEach(b => b.onclick = () => { resPeriod = Number(b.dataset.per); renderResults(c); });
  $("#rPlat").onchange = e => { resPlat = e.target.value; renderResults(c); };
  $("#rLog").onclick = () => go({name:"post", id:"", clientId:c.id, isNew:true, preset:{status:"Posted", postDate:t, focus:"results"}});
  $("#rReport").onclick = () => reportDialog(c);
  $$("[data-item]", body).forEach(b => b.onclick = () => openPost(b.dataset.item));
}
function growthChart(c, only){
  const plats = (c.platforms || []).filter(g => (!only || g === only) && mOf(c.id, g).length);
  if (!plats.some(g => mOf(c.id, g).length >= 2)) return `<p class="muted small" style="margin:8px 0 0">Log follower counts on Today at least twice to see the trend.</p>`;
  const W = 640, H = 200, L = 46, R = 70, T = 12, Bm = 24;
  const pts = plats.flatMap(g => mOf(c.id, g));
  const goals = (c.goals || []).filter(g => plats.includes(g.platform) && num(g.target) != null);
  const dates = pts.map(m => m.date).concat(goals.map(g => g.by).filter(Boolean)).sort();
  const d0 = dates[0], d1 = dates[dates.length - 1] > d0 ? dates[dates.length - 1] : isoOf(addDays(dateOf(d0), 7));
  const vals = pts.map(m => num(m.followers)).concat(goals.map(g => num(g.target)));
  let lo = Math.min(...vals), hi = Math.max(...vals); if (hi === lo) { hi += 10; lo = Math.max(0, lo - 10); }
  const pad = (hi - lo) * .08; lo = Math.max(0, lo - pad); hi += pad;
  const x = d => L + (W - L - R) * (daysBetween(d0, d) / Math.max(1, daysBetween(d0, d1)));
  const y = v => T + (H - T - Bm) * (1 - (v - lo) / (hi - lo));
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Follower growth: ${esc(plats.map(g => g + " " + fmtN(num(latestM(c.id, g)?.followers))).join(", "))}">`;
  for (let i = 0; i <= 3; i++) { const v = lo + (hi - lo) * i / 3; s += `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmtN(v)}</text>`; }
  s += `<text x="${L}" y="${H - 6}">${esc(fmtDate(d0))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${esc(fmtDate(d1))}</text>`;
  for (const g of plats) {
    const col = `var(--pl-${PLATFORM_GROUPS.indexOf(g)})`, ms = mOf(c.id, g);
    const goal = goals.find(x => x.platform === g);
    if (goal && goal.by) { const st = goalState(c, goal); if (st.start != null) s += `<line class="tg" style="stroke:${col}" x1="${x(st.startDate < d0 ? d0 : st.startDate)}" y1="${y(st.startDate < d0 ? (st.expected ?? st.start) : st.start)}" x2="${x(goal.by)}" y2="${y(num(goal.target))}" opacity=".6"/>`; }
    s += `<polyline class="ln" style="stroke:${col}" points="${ms.map(m => x(m.date).toFixed(1) + "," + y(num(m.followers)).toFixed(1)).join(" ")}"/>`;
    const last = ms[ms.length - 1];
    s += `<circle cx="${x(last.date)}" cy="${y(num(last.followers))}" r="3.5" style="fill:${col}"/><text x="${x(last.date) + 7}" y="${y(num(last.followers)) + 4}" style="fill:${col};font-weight:500">${fmtN(num(last.followers))}</text>`;
  }
  s += `</svg><div class="chart-key">${plats.map(g => `<span><i style="background:var(--pl-${PLATFORM_GROUPS.indexOf(g)})"></i>${esc(g)}</span>`).join("")}${goals.some(g => g.by) ? `<span><i style="background:none;border-top:2px dashed var(--muted);height:0"></i>Goal pace</span>` : ""}</div>`;
  return s;
}

/* monthly report as Markdown, ready to send or paste into an email */
function reportDialog(c){
  const months = Array.from({length:6}, (_, i) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() - i, 1); });
  const body = $("#planBody");
  const box = document.createElement("div"); box.className = "card"; box.style.marginBottom = "12px";
  box.innerHTML = `<h2>Monthly report</h2><p>A summary of followers, posting and top posts for ${esc(c.name)}, as a Markdown file you can send, paste into an email or turn into a doc.</p>
    <div class="btnrow"><select class="field-s" id="repM" style="width:auto">${months.map((m, i) => `<option value="${i}" ${i === (new Date().getDate() < 8 ? 1 : 0) ? "selected" : ""}>${m.toLocaleDateString(undefined, {month:"long", year:"numeric"})}</option>`).join("")}</select>
    <button class="btn primary" type="button" id="repGo">Export</button><button class="btn ghost" type="button" id="repCopy">Copy</button><button class="btn ghost" type="button" id="repX">Close</button></div>`;
  body.prepend(box); box.scrollIntoView({block:"nearest"});
  const md = () => monthlyReport(c, months[Number($("#repM").value)]);
  $("#repGo").onclick = () => { const m = months[Number($("#repM").value)]; shareOrDownload(`${slug(c.name)}-report-${m.getFullYear()}-${String(m.getMonth()+1).padStart(2,"0")}.md`, new Blob([md()], {type:"text/markdown"})); };
  $("#repCopy").onclick = async () => { try { await navigator.clipboard.writeText(md()); toast("Report copied."); } catch { toast("Copy isn't allowed here. Use Export instead."); } };
  $("#repX").onclick = () => box.remove();
}
const slug = s => (s || "client").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function monthlyReport(c, m){
  const from = isoOf(m), to = isoOf(new Date(m.getFullYear(), m.getMonth() + 1, 0));
  const prevEnd = isoOf(addDays(m, -1));
  const title = m.toLocaleDateString(undefined, {month:"long", year:"numeric"});
  const ps = postsOf(c.id).filter(p => !isShoot(p) && p.status === "Posted" && p.postDate >= from && p.postDate <= to).sort((a,b) => a.postDate.localeCompare(b.postDate));
  const scored = ps.filter(p => erOf(p) != null);
  let out = `# ${c.name}: social media report, ${title}\n\n${fmtDate(from)} – ${fmtDate(to)}\n\n## Followers\n\n| Platform | Start | End | Change |\n|---|---:|---:|---:|\n`;
  for (const g of c.platforms || []) {
    const a = valueAt(c.id, g, prevEnd) || mOf(c.id, g).find(x => x.date >= from && x.date <= to), b = valueAt(c.id, g, to);
    if (!a && !b) continue;
    const av = a ? num(a.followers) : null, bv = b ? num(b.followers) : null;
    out += `| ${g} | ${av != null ? av.toLocaleString() : "—"} | ${bv != null ? bv.toLocaleString() : "—"} | ${av != null && bv != null ? (bv - av >= 0 ? "+" : "") + (bv - av).toLocaleString() : "—"} |\n`;
  }
  const slots = (c.template || []).length;
  const weeks = Math.round(daysBetween(from, to) / 7 * 10) / 10;
  out += `\n## Posting\n\n- Posts published: **${ps.length}**${slots ? ` (schedule: ${slots} a week, about ${Math.round(slots * weeks)} for the month)` : ""}\n`;
  out += `- Average engagement rate: **${pct(avg(scored.map(erOf)))}**${scored.length < ps.length ? ` (${scored.length} of ${ps.length} posts have numbers)` : ""}\n`;
  out += `- Total reach: **${fmtN(ps.reduce((s, p) => s + (num(p.reach) || num(p.views) || 0), 0))}**\n`;
  const byFmt = {}; ps.forEach(p => byFmt[p.platform] = (byFmt[p.platform] || 0) + 1);
  if (ps.length) out += `- By format: ${Object.entries(byFmt).map(([k, v]) => `${k} ${v}`).join(", ")}\n`;
  const top = scored.slice().sort((a,b) => erOf(b) - erOf(a)).slice(0, 5);
  if (top.length) {
    out += `\n## Top posts\n\n| Date | Post | Format | Reach | Engagement |\n|---|---|---|---:|---:|\n`;
    top.forEach(p => out += `| ${fmtDate(p.postDate)} | ${p.link ? `[${p.title.replace(/\|/g, "/")}](${p.link})` : p.title.replace(/\|/g, "/")} | ${p.platform} | ${fmtN(num(p.reach) || num(p.views))} | ${pct(erOf(p))} |\n`);
  }
  const ins = insights(c).map(i => i.text.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
  if (ins.length) out += `\n## What's working and what's next\n\n${ins.map(x => "- " + x).join("\n")}\n`;
  const next = postsOf(c.id).filter(p => !isShoot(p) && p.postDate > to && p.status !== "Idea").sort((a,b) => a.postDate.localeCompare(b.postDate)).slice(0, 8);
  if (next.length) out += `\n## Coming up\n\n${next.map(p => `- ${shortDate(p.postDate)}: ${p.title} (${p.platform})`).join("\n")}\n`;
  return out + `\n_Prepared ${fmtDate(today())}._\n`;
}

/* ---------- Strategy (Markdown documents, one set per client) ---------- */
let docKey = "strategy";
function md(src){
  const inline = t => esc(t)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, "$1<em>$2</em>").replace(/(^|\s)_([^_]+)_(?=\s|$|[.,])/g, "$1<em>$2</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/^\[ \]\s*/, "☐ ").replace(/^\[x\]\s*/i, "☑ ")
    .replace(/\[([^\]]+)\]\(((?:https?:|mailto:)[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const L = src.replace(/\r/g, "").split("\n"); const out = []; const toc = []; let h = 0;
  const isList = l => /^\s*([-*+]|\d+[.)])\s+/.test(l);
  for (let i = 0; i < L.length; i++) {
    const l = L[i]; if (!l.trim()) continue; let m;
    if ((m = l.match(/^(#{1,4})\s+(.*)$/))) { const lv = m[1].length, id = "h" + (h++); if (lv === 2) toc.push([id, m[2]]); out.push(`<h${lv} id="${id}">${inline(m[2])}</h${lv}>`); continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push("<hr>"); continue; }
    if (l.trim().startsWith("|")) {
      const rows = []; while (i < L.length && L[i].trim().startsWith("|")) rows.push(L[i++]); i--;
      const cells = r => r.trim().replace(/^\||\|$/g, "").split("|").map(x => x.trim());
      const bodyRows = rows.filter((r, k) => !(k === 1 && /^[\s|:-]+$/.test(r)));
      const [head, ...rest] = bodyRows; const hc = cells(head);
      out.push(`<div class="tw"><table>${hc.every(x => !x) ? "" : `<thead><tr>${hc.map(x => `<th>${inline(x)}</th>`).join("")}</tr></thead>`}<tbody>${rest.map(r => `<tr>${cells(r).map(x => `<td>${inline(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if (isList(l)) {
      const ordered = /^\s*\d/.test(l); const items = [];
      while (i < L.length && (isList(L[i]) || (!L[i].trim() && i + 1 < L.length && isList(L[i+1])))) { if (L[i].trim()) items.push(L[i].replace(/^\s*([-*+]|\d+[.)])\s+/, "")); i++; }
      i--; out.push(`<${ordered ? "ol" : "ul"}>${items.map(x => `<li>${inline(x)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`); continue;
    }
    if (l.startsWith(">")) { out.push(`<blockquote>${inline(l.replace(/^>\s?/, ""))}</blockquote>`); continue; }
    const p = [l]; while (i + 1 < L.length && L[i+1].trim() && !/^(#|\||\s*[-*+]\s|\s*\d+[.)]\s|>)/.test(L[i+1])) p.push(L[++i]);
    out.push(`<p>${inline(p.join(" "))}</p>`);
  }
  return {html: out.join("\n"), toc};
}
function renderStrategy(c, isEditing = false){
  const body = $("#planBody");
  const order = B.docs.map(d => d.key);
  const docs = docsOf(c.id).sort((x,y) => ((order.indexOf(x.key)+1)||9) - ((order.indexOf(y.key)+1)||9));
  const doc = docs.find(d => d.key === docKey) || docs[0];
  if (!doc) { body.innerHTML = `<div class="empty"><p>No strategy documents yet.</p><button class="btn" type="button" id="dLoad">Load the baseline docs</button></div>`;
    $("#dLoad").onclick = async () => { for (const d of B.docs) await save("docs", {id:uid(), clientId:c.id, key:d.key, title:d.title, markdown:d.markdown.replace(/\{\{name\}\}/g, c.name)}); renderStrategy(c); }; return; }
  const tabs = `<div class="seg mini" role="group" aria-label="Document">${docs.map(d => `<button type="button" data-doc="${esc(d.key)}" aria-pressed="${d.id===doc.id}">${esc(d.title)}</button>`).join("")}</div>`;
  if (isEditing) {
    body.innerHTML = `<div class="doc-head">${tabs}<div class="btnrow"><button class="btn small ghost" type="button" id="dRestore">Restore template</button><button class="btn small ghost" type="button" id="dCancel">Cancel</button><button class="btn small primary" type="button" id="dSave">Save</button></div></div>
      <p class="muted small">Markdown: # headings, **bold**, *italic*, - lists, - [ ] checklists, | tables |.</p>
      <textarea class="md-edit" id="dText" aria-label="${esc(doc.title)} (Markdown)">${esc(doc.markdown)}</textarea>`;
    $("#dCancel").onclick = () => renderStrategy(c, false);
    $("#dSave").onclick = async () => { await save("docs", {...doc, markdown:$("#dText").value}); toast("Saved."); renderStrategy(c, false); };
    $("#dRestore").onclick = () => { const o = B.docs.find(d => d.key === doc.key); if (o) { $("#dText").value = o.markdown.replace(/\{\{name\}\}/g, c.name); toast("Template loaded. Save to keep it."); } };
    $("#dText").focus();
  } else {
    const {html, toc} = md(doc.markdown);
    body.innerHTML = `<div class="doc-head">${tabs}<div class="btnrow"><button class="btn small ghost" type="button" id="dExport">Export</button><button class="btn small" type="button" id="dEdit">Edit</button></div></div>
      <div class="doc"><nav class="toc" aria-label="Sections">${toc.map(([id, t]) => `<a href="#${id}" data-to="${id}">${esc(t.replace(/\*\*/g, ""))}</a>`).join("")}</nav><article class="md">${html}</article></div>`;
    $("#dEdit").onclick = () => renderStrategy(c, true);
    $("#dExport").onclick = () => shareOrDownload(`${slug(c.name)}-${doc.key}.md`, new Blob([doc.markdown], {type:"text/markdown"}));
    $$("[data-to]", body).forEach(a => a.onclick = ev => { ev.preventDefault(); document.getElementById(a.dataset.to)?.scrollIntoView({behavior:"smooth", block:"start"}); });
  }
  $$("[data-doc]", body).forEach(b => b.onclick = () => { docKey = b.dataset.doc; renderStrategy(c, false); });
}

/* ---------- Setup (the client profile) ---------- */
function renderSetup(c){
  const body = $("#planBody");
  let color = c.color || 0;
  const fmtOpts = (sel, fmts) => fmts.concat(sel && !fmts.includes(sel) ? [sel] : []).map(f => `<option ${f===sel?"selected":""}>${esc(f)}</option>`).join("");
  const tplRow = s => `<div class="row-e tpl"><label>Day<select data-k="day">${DOW.map((d, i) => `<option value="${i}" ${Number(s.day)===i?"selected":""}>${d}</option>`).join("")}</select></label>
    <label>Time<input type="time" data-k="time" value="${esc(s.time||"")}"></label>
    <label>Format<select data-k="platform">${fmtOpts(s.platform, formatsOf(c).length ? formatsOf(c) : PLATFORM_GROUPS.flatMap(g => FORMATS[g]))}</select></label>
    <label>Slot name<input data-k="slot" value="${esc(s.slot||"")}" placeholder="e.g. Weekend promo Reel"></label>
    <button class="btn small ghost danger rm" type="button" data-rm>Remove</button></div>`;
  const goalRow = g => `<div class="row-e gl"><label>Platform<select data-k="platform">${(c.platforms||[]).concat(g.platform && !(c.platforms||[]).includes(g.platform) ? [g.platform] : []).map(p => `<option ${p===g.platform?"selected":""}>${esc(p)}</option>`).join("")}</select></label>
    <label>Start count<input type="number" inputmode="numeric" min="0" data-k="start" value="${esc(g.start ?? "")}" placeholder="auto"></label>
    <label>Start date<input type="date" data-k="startDate" value="${esc(g.startDate||c.startDate||"")}"></label>
    <label>Target<input type="number" inputmode="numeric" min="0" data-k="target" value="${esc(g.target ?? "")}"></label>
    <label>By<input type="date" data-k="by" value="${esc(g.by||"")}"></label>
    <button class="btn small ghost danger rm" type="button" data-rm>Remove</button></div>`;
  body.innerHTML = `<form class="item-f" id="suF" data-main novalidate style="max-width:1000px">
    <section class="sec"><h2 class="sec-h">Profile</h2><div class="fg">
      <div class="f wide"><label for="s-name">Business name</label><input id="s-name" name="name" value="${esc(c.name)}" autocomplete="off"></div>
      <div class="f"><label for="s-type">Type</label><select id="s-type" name="type">${CLIENT_TYPES.concat(c.type && !CLIENT_TYPES.includes(c.type) ? [c.type] : []).map(t => `<option ${t===c.type?"selected":""}>${esc(t)}</option>`).join("")}</select></div>
      <div class="f"><label for="s-status">Status</label><select id="s-status" name="status">${CLIENT_STATUSES.map(t => `<option ${t===c.status?"selected":""}>${t}</option>`).join("")}</select></div>
      <div class="f"><label for="s-start">Client since</label><input id="s-start" name="startDate" type="date" value="${esc(c.startDate||"")}"></div>
      <div class="f"><label for="s-web">Website</label><input id="s-web" name="website" type="url" inputmode="url" value="${esc(c.website||"")}" placeholder="https://"></div>
      <div class="f wide"><label for="s-loc">Location</label><input id="s-loc" name="location" value="${esc(c.location||"")}" autocomplete="off"></div>
      <div class="f wide"><span class="flabel">Color</span><div class="colors" id="suColors">${Array.from({length:8}, (_, i) => `<button type="button" class="cc-${i}" data-col="${i}" aria-label="Color ${i+1}" aria-pressed="${i===color}"></button>`).join("")}</div></div>
    </div></section>
    <section class="sec"><h2 class="sec-h">Contact</h2><div class="fg">
      <div class="f"><label for="s-cn">Name</label><input id="s-cn" name="contactName" value="${esc(c.contactName||"")}" autocomplete="off"></div>
      <div class="f"><label for="s-ce">Email</label><input id="s-ce" name="contactEmail" type="email" value="${esc(c.contactEmail||"")}" autocomplete="off"></div>
      <div class="f"><label for="s-cp">Phone</label><input id="s-cp" name="contactPhone" type="tel" value="${esc(c.contactPhone||"")}" autocomplete="off"></div>
      <div class="f wide"><label for="s-notes">Notes</label><textarea id="s-notes" name="notes" placeholder="Package, posting access, how they like to be contacted">${esc(c.notes||"")}</textarea></div>
    </div></section>
    <section class="sec"><h2 class="sec-h">Platforms and handles</h2><div class="plats">${PLATFORM_GROUPS.map(g => { const on = (c.platforms||[]).includes(g); return `<div class="plat-row"><label class="check"><input type="checkbox" name="pl" value="${esc(g)}" ${on?"checked":""}>${esc(g)}</label><input type="text" name="h-${esc(g)}" value="${esc((c.handles||{})[g]||"")}" placeholder="@handle" aria-label="${esc(g)} handle" autocapitalize="off" spellcheck="false" ${on?"":"disabled"}></div>`; }).join("")}</div>
      <p class="muted small" style="margin:10px 0 0">Platforms decide which formats the planner offers and which follower counts Today asks for. Save to update the lists below.</p></section>
    <section class="sec"><h2 class="sec-h">Content</h2>
      <div class="flabel" style="font-weight:700;font-size:13px;margin-bottom:6px">Content pillars (up to 6, each gets a color)</div>
      <div class="pill-in">${Array.from({length:6}, (_, i) => `<label><span class="pdot p-${i}" aria-hidden="true"></span><input name="pillar" value="${esc((c.pillars||[])[i]||"")}" aria-label="Pillar ${i+1}"></label>`).join("")}</div>
      <div class="f wide" style="margin-top:14px"><label for="s-series">Recurring series (one per line)</label><textarea id="s-series" name="series" style="min-height:110px">${esc((c.series||[]).join("\n"))}</textarea></div></section>
    <section class="sec" id="su-sched"><h2 class="sec-h">Posting schedule <span class="cnt">${plural((c.template||[]).length, "slot")} a week</span></h2>
      <p class="muted small" style="margin:0 0 10px">The weekly slots show on Today as open slots until a post fills them.</p>
      <div class="rows" id="tplRows">${(c.template||[]).slice().sort((a,b) => ((a.day+6)%7) - ((b.day+6)%7) || (a.time||"").localeCompare(b.time||"")).map(tplRow).join("")}</div>
      <button class="btn small" type="button" id="addTpl" style="margin-top:8px">Add a slot</button></section>
    <section class="sec" id="su-goals"><h2 class="sec-h">Goals</h2>
      <p class="muted small" style="margin:0 0 10px">Follower goals per platform. Leave Start count empty to use the count logged on the start date.</p>
      <div class="rows" id="goalRows">${(c.goals||[]).map(goalRow).join("")}</div>
      ${(c.platforms||[]).length ? `<button class="btn small" type="button" id="addGoal" style="margin-top:8px">Add a goal</button>` : `<p class="muted small">Turn on a platform above and save first.</p>`}</section>
    <section class="sec danger-zone"><h2 class="sec-h">Project</h2>
      <div class="btnrow"><button class="btn" type="button" id="suExport">Export this client</button><button class="btn" type="button" id="suDupe">New client from this setup</button><button class="btn ghost danger" type="button" id="suDel">Delete client</button></div>
      <p class="muted small" style="margin:10px 0 0" id="suDelMsg">Export saves this client’s posts, ideas, results, docs and setup as a file you can import on another device. Archive a client (Status) to hide them without deleting anything.</p></section>
    <div class="formbar"><span class="msg" id="suMsg"></span><button class="btn primary" type="submit">Save setup</button></div></form>`;
  const f = $("#suF");
  dirty = false;
  f.addEventListener("input", () => dirty = true);
  $$("#suColors button").forEach(b => b.onclick = () => { color = Number(b.dataset.col); dirty = true; $$("#suColors button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); });
  $$('input[name="pl"]', f).forEach(cb => cb.onchange = () => { f.elements["h-" + cb.value].disabled = !cb.checked; dirty = true; });
  const bindRm = () => $$("[data-rm]", f).forEach(b => b.onclick = () => { b.closest(".row-e").remove(); dirty = true; });
  bindRm();
  $("#addTpl").onclick = () => { $("#tplRows").insertAdjacentHTML("beforeend", tplRow({day:1, time:"12:00", platform:formatsOf(c)[0] || "", slot:""})); bindRm(); dirty = true; };
  if ($("#addGoal")) $("#addGoal").onclick = () => { const d = new Date(); $("#goalRows").insertAdjacentHTML("beforeend", goalRow({platform:(c.platforms||[])[0], startDate:today(), by:isoOf(new Date(d.getFullYear(), d.getMonth() + 3, d.getDate()))})); bindRm(); dirty = true; };
  $("#suExport").onclick = () => exportBackup(c.id);
  $("#suDupe").onclick = () => {
    if (dirty) return toast("Save your changes first.");
    go({name:"newClient", from:c.id});
  };
  $("#suDel").onclick = () => {
    const n = postsOf(c.id).length;
    $("#suDelMsg").innerHTML = `Delete <b>${esc(c.name)}</b> and its ${plural(n, "post")}, ideas, results and docs from this device? <button class="btn small danger" type="button" id="suYes">Delete</button>`;
    $("#suYes").onclick = async () => {
      const kept = await deleteClient(c.id); dirty = false;
      go({name:"clients"}, {replace:true});
      toast(`${c.name} deleted.`, {label:"Undo", run: async () => { for (const [s, r] of kept) await save(s, r); go({name:"client", id:c.id, sub:"today"}, {replace:true}); }});
    };
  };
  f.onsubmit = async ev => {
    ev.preventDefault();
    const fd = new FormData(f), name = (fd.get("name") || "").trim();
    if (!name) { $("#suMsg").textContent = "Give the client a name."; $("#s-name").focus(); return; }
    const platforms = fd.getAll("pl");
    const rowsOf = id => $$(`#${id} .row-e`).map(r => Object.fromEntries($$("[data-k]", r).map(i => [i.dataset.k, i.value])));
    const template = rowsOf("tplRows").filter(s => s.platform).map(s => ({day:Number(s.day), time:s.time, platform:s.platform, slot:s.slot.trim() || s.platform}));
    const goals = rowsOf("goalRows").filter(g => g.platform && num(g.target) != null).map(g => ({platform:g.platform, start:num(g.start), startDate:g.startDate, target:num(g.target), by:g.by}));
    Object.assign(c, {name, type:fd.get("type"), status:fd.get("status"), startDate:fd.get("startDate"), website:fd.get("website").trim(), location:fd.get("location").trim(), color,
      contactName:fd.get("contactName").trim(), contactEmail:fd.get("contactEmail").trim(), contactPhone:fd.get("contactPhone").trim(), notes:fd.get("notes"),
      platforms, handles:Object.fromEntries(platforms.map(g => [g, (fd.get("h-" + g) || "").trim()]).filter(([, h]) => h)),
      pillars:fd.getAll("pillar").map(s => s.trim()), series:fd.get("series").split("\n").map(s => s.trim()).filter(Boolean), template, goals});
    while (c.pillars.length && !c.pillars[c.pillars.length - 1]) c.pillars.pop();
    await save("clients", c); dirty = false; toast("Setup saved.");
    renderClient();
  };
  if (route.focus === "goals") { delete route.focus; setTimeout(() => { $("#su-goals").scrollIntoView({block:"start"}); if (!(c.goals||[]).length) $("#addGoal")?.click(); }, 50); }
}
async function deleteClient(cid){
  const kept = [];
  for (const s of ["posts","ideas","metrics","docs"]) for (const r of D[s].filter(x => x.clientId === cid)) kept.push([s, await remove(s, r.id)]);
  kept.push(["clients", await remove("clients", cid)]);
  return kept.reverse();
}

/* =====================================================================
   WEEK: every client's posts and shoots in one place
   ===================================================================== */
let weekAll = 0, weekWho = "";
function renderWeek(){
  setHeader({eyebrow:"All clients", title:"Week"});
  const v = $("#view"), t = today();
  const live = liveClients();
  if (!live.length) { v.innerHTML = `<div class="empty"><h2>Nothing to show yet</h2><p>Add a client and their posting schedule fills this week.</p><button class="btn primary" type="button" id="wAdd">Add a client</button></div>`; $("#wAdd").onclick = () => go({name:"newClient"}); return; }
  const shown = live.filter(c => !weekWho || c.id === weekWho);
  const mon = addDays(mondayOf(new Date()), weekAll * 7);
  const days = Array.from({length:7}, (_, i) => addDays(mon, i));
  const label = weekAll === 0 ? "This week" : weekAll === 1 ? "Next week" : weekAll === -1 ? "Last week" : "Week of " + mon.toLocaleDateString(undefined,{month:"short", day:"numeric"});
  const attn = shown.flatMap(c => attention(c).map(a => ({...a, c})));
  const dayHTML = days.map(d => {
    const ds = isoOf(d);
    const rows = shown.flatMap(c => weekRows(c, ds).map(r => ({...r, c}))).sort((a,b) => ((a.type === "open" ? a.slot.time : a.time) || "99").localeCompare((b.type === "open" ? b.slot.time : b.time) || "99"));
    const html = rows.map(r => r.type === "open"
      ? `<li class="slot open cc-${r.c.color||0}"><span class="tm">${esc(fmtTime(r.slot.time))}</span><span class="what"><span class="ti">${esc(r.slot.slot || r.slot.platform)}</span><span class="meta"><span class="who">${esc(r.c.name)}</span> · ${esc(r.slot.platform)} · open</span></span>
        <button class="btn small ghost" type="button" data-fill='${esc(JSON.stringify({c:r.c.id, postDate:ds, time:r.slot.time, platform:r.slot.platform}))}'>Fill</button></li>`
      : postRow(r.c, r.post, r.time, r.c)).join("");
    return `<section class="day${ds===t?" is-today":""}"><h3>${DOW[d.getDay()]} <span class="muted">${d.toLocaleDateString(undefined,{month:"short", day:"numeric"})}</span></h3>${html ? `<ul class="slots">${html}</ul>` : `<p class="muted none">Nothing planned.</p>`}</section>`;
  }).join("");
  v.innerHTML = `<div class="filters" id="wWho"><button type="button" data-w="" aria-pressed="${!weekWho}">All clients</button>${live.map(c => `<button type="button" class="cc-${c.color||0}" data-w="${esc(c.id)}" aria-pressed="${weekWho===c.id}"><span class="pdot" style="--pc:var(--cc)"></span>${esc(c.name)}</button>`).join("")}</div>
    <div class="wk-grid"><div style="min-width:0"><div class="wk-head"><h2>${label}</h2><div class="btnrow">
      <button class="btn small ghost" type="button" id="wPrev" aria-label="Previous week">‹</button>${weekAll ? `<button class="btn small ghost" type="button" id="wNow">This week</button>` : ""}<button class="btn small ghost" type="button" id="wNext" aria-label="Next week">›</button></div></div>
      <div class="week">${dayHTML}</div></div>
    <aside class="wk-side"><div class="card"><div class="label">Needs attention</div>${attn.length ? `<ul class="ins" style="margin-top:8px">${attn.map(a => `<li class="t-${a.tone}">${avatar(a.c)}<button class="linkbtn" type="button" ${a.id ? `data-item="${esc(a.id)}"` : `data-go='${esc(JSON.stringify({id:a.c.id, sub:a.sub || "today"}))}'`}>${a.text}</button></li>`).join("")}</ul>` : `<p class="muted small" style="margin:6px 0 0">All clear.</p>`}</div></aside></div>`;
  $$("#wWho button").forEach(b => b.onclick = () => { weekWho = b.dataset.w; renderWeek(); });
  $("#wPrev").onclick = () => { weekAll--; renderWeek(); };
  $("#wNext").onclick = () => { weekAll++; renderWeek(); };
  if ($("#wNow")) $("#wNow").onclick = () => { weekAll = 0; renderWeek(); };
  $$("[data-fill]", v).forEach(b => b.onclick = () => { const x = JSON.parse(b.dataset.fill); go({name:"post", id:"", clientId:x.c, isNew:true, preset:{postDate:x.postDate, time:x.time, platform:x.platform}}); });
  $$("[data-item]", v).forEach(b => b.onclick = () => openPost(b.dataset.item));
  $$("[data-go]", v).forEach(b => b.onclick = () => { const x = JSON.parse(b.dataset.go); go({name:"client", id:x.id, sub:x.sub}); });
}

/* =====================================================================
   FIELD NOTES
   ===================================================================== */
let noteFilter = "Open";
function renderNotes(){
  setHeader({eyebrow:"Phase 1 log", title:"Field notes"});
  $("#view").innerHTML = `
    <div class="notes-layout"><div class="nl-left">
    <form class="composer" id="nf">
      <label class="label" for="nText">What did you notice while using Client HQ?</label>
      <textarea id="nText" placeholder="e.g. I want to share a client’s calendar with them for approval"></textarea>
      <div class="row">
        <select id="nType" aria-label="Type">${NOTE_TYPES.map(t => `<option>${t}</option>`).join("")}</select>
        <select id="nArea" aria-label="Part of the app">${NOTE_AREAS.map(t => `<option>${t}</option>`).join("")}</select>
      </div>
      <button class="btn primary" type="submit">Add note</button>
    </form></div><div class="nl-right">
    <div class="filters" id="nFilters">${["Open","Done","All",...NOTE_TYPES].map(t => `<button type="button" data-f="${t}" aria-pressed="${t===noteFilter}">${t}</button>`).join("")}</div>
    <ul class="notes" id="nList"></ul></div></div>`;
  $("#nf").onsubmit = async ev => {
    ev.preventDefault();
    const text = $("#nText").value.trim(); if (!text) { $("#nText").focus(); return; }
    await save("notes", {id:uid(), type:$("#nType").value, area:$("#nArea").value, text, status:"Open"});
    $("#nText").value = ""; toast("Note added."); drawNotes();
  };
  $$("#nFilters button").forEach(b => b.onclick = () => { noteFilter = b.dataset.f; $$("#nFilters button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); drawNotes(); });
  drawNotes();
}
function drawNotes(){
  const ul = $("#nList"); if (!ul) return;
  const notes = D.notes;
  const list = notes.filter(n => noteFilter === "All" ? true : noteFilter === "Open" || noteFilter === "Done" ? n.status === noteFilter : n.type === noteFilter).sort((a,b) => (b.createdAt||"").localeCompare(a.createdAt||""));
  if (!list.length) { ul.innerHTML = `<li class="muted" style="padding:12px 2px">${notes.length ? "No notes in this view." : "No field notes yet. As you manage clients here, jot down what works, what slows you down, and what you wish it did. These become the plan for Phase 2."}</li>`; return; }
  ul.innerHTML = list.map(n => `<li class="note ${n.status==="Done"?"done":""}" data-id="${esc(n.id)}">
    <div class="nh"><span class="pill t-${esc(n.type)}">${esc(n.type)}</span><span>${esc(n.area)}</span><span>·</span><span>${esc(fmtStamp(n.createdAt))}</span></div>
    <p>${esc(n.text)}</p>
    <div class="na"><button class="btn small ghost" type="button" data-act="toggle">${n.status==="Done"?"Reopen":"Mark done"}</button><button class="btn small ghost danger" type="button" data-act="del">Delete</button></div></li>`).join("");
  $$(".note", ul).forEach(li => {
    const n = D.notes.find(x => x.id === li.dataset.id);
    $('[data-act="toggle"]', li).onclick = async () => { n.status = n.status === "Done" ? "Open" : "Done"; await save("notes", n); drawNotes(); };
    $('[data-act="del"]', li).onclick = async () => { const keep = await remove("notes", n.id); drawNotes(); toast("Note deleted.", {label:"Undo", run: async () => { await save("notes", keep); drawNotes(); }}); };
  });
}
function notesMarkdown(){
  const by = {};
  D.notes.slice().sort((a,b) => (a.createdAt||"").localeCompare(b.createdAt||"")).forEach(n => (by[n.type] = by[n.type] || []).push(n));
  let out = `# Client HQ: Phase 1 field notes\n\nExported ${fmtStamp(nowISO())} · ${D.notes.length} notes · ${D.clients.length} clients · ${D.posts.length} posts planned\n`;
  for (const t of NOTE_TYPES) { if (!by[t]) continue; out += `\n## ${t}\n\n`; by[t].forEach(n => out += `- [${n.status === "Done" ? "x" : " "}] **${n.area}** (${fmtDate(n.createdAt.slice(0,10))}): ${n.text.replace(/\n+/g, " ")}\n`); }
  return out;
}

/* =====================================================================
   DATA: backup, import, export a client, storage, updates
   ===================================================================== */
async function shareOrDownload(filename, blob){
  const file = new File([blob], filename, {type: blob.type});
  if (navigator.canShare && navigator.canShare({files:[file]})) {
    try { await navigator.share({files:[file], title:filename}); return "shared"; } catch (e) { if (e && e.name === "AbortError") return "cancelled"; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return "downloaded";
}
/* backups include tombstones so a delete on one device carries over to the other */
async function exportBackup(clientId){
  const records = {};
  for (const s of STORES) {
    const rows = await all(s);
    records[s] = clientId ? rows.filter(r => s === "clients" ? r.id === clientId : s === "notes" ? false : r.clientId === clientId) : rows;
  }
  const c = clientId && C(clientId);
  const payload = {app:"client-hq", format:1, appVersion:APP_VERSION, exportedAt:nowISO(), scope: clientId ? "client" : "all", records};
  const name = clientId ? `client-hq-${slug(c?.name)}-${today()}.json` : `client-hq-backup-${today()}.json`;
  const r = await shareOrDownload(name, new Blob([JSON.stringify(payload)], {type:"application/json"}));
  if (r !== "cancelled" && !clientId) { localStorage.setItem("chq-last-backup", nowISO()); toast("Backup ready."); if (route.name === "data") renderData(); }
  else if (r !== "cancelled") toast("Client file ready.");
}
async function importFile(file){
  let data;
  try { data = JSON.parse(await file.text()); } catch { return toast("That file isn't a Client HQ backup."); }
  if (!data || data.app !== "client-hq" || typeof data.records !== "object") return toast("That file isn't a Client HQ backup.");
  let added = 0, updated = 0;
  const existing = {};
  for (const s of STORES) existing[s] = new Map((await all(s)).map(r => [r.id, r]));
  for (const s of STORES) for (const r of (data.records[s] || [])) {
    if (!r || typeof r !== "object" || !r.id) continue;
    const cur = existing[s].get(r.id);
    if (cur && (cur.updatedAt || "") >= (r.updatedAt || "")) continue;
    await put(s, r);
    if (!r.deleted) cur && !cur.deleted ? updated++ : added++;
  }
  await loadAll();
  toast(added || updated ? `Imported: ${added} new, ${updated} updated.` : "Nothing new in that file.");
  render();
}
async function renderData(){
  setHeader({eyebrow:"Your data", title:"Backup & storage"});
  const last = localStorage.getItem("chq-last-backup");
  let usage = "";
  try { const est = await navigator.storage?.estimate?.(); if (est) usage = `${(est.usage/1048576).toFixed(1)} MB used on this device`; } catch {}
  let persisted = null; try { persisted = await navigator.storage?.persisted?.(); } catch {}
  $("#view").innerHTML = `
    <div class="stats"><div><div class="label">Clients</div><div class="v">${D.clients.length}</div></div><div><div class="label">Posts</div><div class="v">${D.posts.length}</div></div><div><div class="label">Ideas</div><div class="v">${D.ideas.length}</div></div><div><div class="label">Notes</div><div class="v">${D.notes.length}</div></div></div>
    <div class="cards"><div class="card"><h2>Back up everything</h2>
      <p>All clients, posts, results, ideas, docs and notes live on this device only. Save a backup to Files, iCloud Drive or Google Drive every week or two. ${last ? `Last backup: <b style="color:var(--ink)">${esc(fmtStamp(last))}</b>.` : "<b style='color:var(--danger)'>No backup yet.</b>"}</p>
      <div class="btnrow"><button class="btn primary" type="button" id="bkAll">Back up now</button></div></div>
    <div class="card"><h2>Import</h2>
      <p>Restore a backup, copy everything from your iPhone to your iPad (or back), or bring in a single client file. Import merges: anything already here is kept unless the file has a newer version, and deletes carry over.</p>
      <label class="btn filebtn"><input type="file" accept="application/json,.json" id="impIn">Choose backup file</label></div>
    <div class="card"><h2>Export one client</h2>
      <p>One client’s setup, posts, results, ideas and docs in a single file. Useful for moving a client to another device, or handing an account to another manager who uses Client HQ.</p>
      ${D.clients.length ? `<div class="btnrow"><select class="field-s" id="exC" style="width:auto;max-width:100%">${D.clients.slice().sort((a,b) => a.name.localeCompare(b.name)).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select><button class="btn" type="button" id="exGo">Export client</button></div>` : `<p class="muted small">No clients yet.</p>`}</div>
    <div class="card"><h2>Field notes for Phase 2</h2>
      <p>Export your notes as Markdown, grouped by type, ready to share with Claude when you plan the next version.</p>
      <div class="btnrow"><button class="btn" type="button" id="mdBtn">Export field notes</button><button class="btn ghost" type="button" id="mdCopy">Copy to clipboard</button></div></div>
    <div class="card"><h2>Storage</h2>
      <p>${esc(usage || "Storage details aren't available in this browser.")}${persisted === true ? " Protected from automatic clean-up." : persisted === false ? " The browser may clear it if the device runs low on space." : ""}</p>
      ${persisted === false ? `<button class="btn" type="button" id="persistBtn">Protect my data</button>` : ""}
      <p style="margin-top:12px;font-size:13px">Client HQ · Phase 1 · v${APP_VERSION} · baseline v${B.version}</p>
      <div class="btnrow">${waitingWorker ? `<button class="btn primary" type="button" id="updNow">Update to the new version</button>` : `<button class="btn" type="button" id="updCheck">Check for updates</button>`}</div></div>
    <div class="card kbd-card"><h2>Keyboard shortcuts</h2>
      <dl class="kv"><dt><kbd>N</kbd></dt><dd>Plan a post</dd><dt><kbd>C</kbd></dt><dd>Clients</dd><dt><kbd>W</kbd></dt><dd>Week (all clients)</dd><dt><kbd>/</kbd></dt><dd>Search clients</dd><dt><kbd>1</kbd>–<kbd>6</kbd></dt><dd>Today … Setup inside a client</dd><dt><kbd>⌘</kbd> <kbd>S</kbd></dt><dd>Save the post or setup</dd></dl></div></div>`;
  $("#bkAll").onclick = () => exportBackup(null);
  $("#impIn").onchange = ev => { const f = ev.target.files[0]; ev.target.value = ""; if (f) importFile(f); };
  if ($("#exGo")) $("#exGo").onclick = () => exportBackup($("#exC").value);
  $("#mdBtn").onclick = () => shareOrDownload(`client-hq-field-notes-${today()}.md`, new Blob([notesMarkdown()], {type:"text/markdown"}));
  $("#mdCopy").onclick = async () => { try { await navigator.clipboard.writeText(notesMarkdown()); toast("Field notes copied."); } catch { toast("Copy isn't allowed here. Use Export instead."); } };
  if ($("#updNow")) $("#updNow").onclick = applyUpdate;
  if ($("#updCheck")) $("#updCheck").onclick = () => checkForUpdate(true);
  if ($("#persistBtn")) $("#persistBtn").onclick = async () => { const ok = await navigator.storage.persist(); toast(ok ? "Your data is now protected." : "The browser declined. Installing the app to your home screen usually helps."); renderData(); };
}

/* =====================================================================
   SAMPLE CLIENT: a made-up bar with a few weeks of history
   ===================================================================== */
async function loadSample(){
  const t = new Date();
  const c = await createClient({name:"The Copper Still", type:"Bar & restaurant", status:"Active", startDate:isoOf(addDays(t, -63)), color:1, platforms:["Instagram","TikTok","Facebook"],
    handles:{Instagram:"@thecopperstill", TikTok:"@thecopperstill", Facebook:"The Copper Still"}, sample:true});
  c.contactName = "Jordan (owner)"; c.location = "Sample City"; c.notes = "Sample client. Delete it in Setup → Delete client.";
  c.goals = [{platform:"Instagram", start:1840, startDate:isoOf(addDays(t, -63)), target:3000, by:isoOf(addDays(t, 84))}, {platform:"TikTok", start:310, startDate:isoOf(addDays(t, -63)), target:1000, by:isoOf(addDays(t, 84))}];
  await save("clients", c);
  // weekly follower logs
  for (let w = 9; w >= 0; w--) {
    const d = isoOf(addDays(t, -w * 7)), k = 9 - w;
    await save("metrics", {id:uid(), clientId:c.id, platform:"Instagram", date:d, followers:1840 + Math.round(k * 52 + k * k * 1.6)});
    await save("metrics", {id:uid(), clientId:c.id, platform:"TikTok", date:d, followers:310 + Math.round(k * 31 + (k > 5 ? 60 : 0))});
    await save("metrics", {id:uid(), clientId:c.id, platform:"Facebook", date:d, followers:960 + k * 4});
  }
  // posted history with results
  const P = c.pillars;
  const hist = [
    [P[0],"Instagram Reel","Old Fashioned, start to finish",5400,388,21,64,140,22],[P[1],"Instagram Reel","Friday night in 30 seconds",7900,520,44,97,163,41],
    [P[2],"Instagram Carousel","Meet the team: bar staff",2100,151,26,9,38,6],[P[3],"Instagram Reel","This weekend: live jazz",3300,140,9,31,22,7],
    [P[0],"TikTok","The $8 happy hour Negroni",11800,904,61,120,96,58],[P[4],"Instagram Carousel","How to order like a regular",3900,166,19,52,240,17],
    [P[1],"TikTok","Prep day POV",9600,701,40,74,61,44],[P[5],"Instagram Story","Guest photo of the week",900,30,4,2,0,1],
    [P[0],"Instagram Reel","Smoked rosemary margarita build",6100,452,30,71,177,29],[P[3],"Facebook Post","Thanksgiving hours",1200,38,6,4,1,2],
    [P[2],"Instagram Reel","3 questions with Chef Tony",4200,281,38,25,40,15],[P[1],"Instagram Reel","Open to close",8800,610,52,88,151,47],
    [P[3],"Instagram Reel","Happy hour in 15 seconds",2600,98,7,19,15,4],[P[4],"TikTok","Pairing guide: wings and beer",7300,433,35,62,120,30]
  ];
  for (let i = 0; i < hist.length; i++) {
    const [pillar, platform, title, reach, likes, comments, shares, saves, follows] = hist[i];
    await save("posts", {id:uid(), clientId:c.id, title, pillar, series:"", platform, status:"Posted", shootDate:"", postDate:isoOf(addDays(t, -4 - i * 4)), time:"12:00", location:"",
      hook:"", shotList:"", script:"", caption:"", hashtags:"", assets:"", approval:"", notes:"", link:"", reach, views:Math.round(reach * 1.4), likes, comments, shares, saves, follows, clicks:Math.round(reach / 120)});
  }
  // this week and next
  const mon = mondayOf(t);
  const plan = [
    [0,"Instagram Reel","Cocktail of the Week: Hot Toddy", P[0], "Scheduled"],[2,"Instagram Carousel","Staff picks for winter", P[2], "In review"],
    [3,"TikTok","How we make our ginger syrup", P[4], "Edited"],[4,"Instagram Reel","This weekend: NYE tickets", P[3], "Planned"],
    [7,"Instagram Reel","Open to close: holiday edition", P[1], "Planned"],[9,"Instagram Carousel","Best sellers of the year", P[0], "Idea"]
  ];
  for (const [o, platform, title, pillar, status] of plan) {
    const d = isoOf(addDays(mon, o));
    await save("posts", {id:uid(), clientId:c.id, title, pillar, series:"", platform, status: d < isoOf(t) && status !== "Planned" ? "Posted" : status, shootDate:"", postDate:d, time:"", location:"", hook:"", shotList:"", script:"", caption:"", hashtags:"", assets:"", approval:"", notes:"", link:""});
  }
  await save("posts", {id:uid(), clientId:c.id, title:"Holiday batch shoot", pillar:"", series:"", platform:"Shoot", status:"Planned", shootDate:isoOf(addDays(mon, 6)), postDate:"", time:"14:00", location:"The Copper Still, back bar",
    hook:"", shotList:"Wide: bar decorated for the holidays\nMacro: Hot Toddy pour, steam\nTalking head: Jordan on NYE plans\nOverhead: winter menu spread\nB-roll: staff setting up", script:"", caption:"", hashtags:"", assets:"", approval:"", notes:"", link:""});
  return c;
}

/* ---------------- boot ---------------- */
(async () => {
  try { idb = await openDB(); await loadAll(); }
  catch { $("#view").innerHTML = `<div class="empty"><h2>Storage is unavailable</h2><p>This browser is blocking on-device storage, often because of private browsing. Open the app in a regular window.</p></div>`; return; }
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) navigator.storage.persist(); } catch {}
  history.replaceState(route, "");
  render();
  const last = localStorage.getItem("chq-last-backup");
  if (D.posts.length >= 5 && (!last || Date.now() - Date.parse(last) > 14*864e5)) setTimeout(() => { if (!waitingWorker) toast("It's been a while since your last backup.", {label:"Back up", run:() => go({name:"data"})}); }, 1200);
})();

/* ---------------- updates ---------------- */
function applyUpdate(){ if (waitingWorker) waitingWorker.postMessage("skipWaiting"); else location.reload(); }
function announceUpdate(w){ waitingWorker = w; toast("A new version is ready.", {label:"Update", run:applyUpdate}); if (route.name === "data") renderData(); }
async function checkForUpdate(manual){
  if (!swReg) { if (manual) toast("Updates need the installed app online."); return; }
  try { await swReg.update(); } catch { if (manual) toast("Couldn't check for updates. Try again with signal."); return; }
  if (swReg.waiting && navigator.serviceWorker.controller) announceUpdate(swReg.waiting);
  else if (manual && !swReg.installing) toast(`You're on the latest version (v${APP_VERSION}).`);
}
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js", {updateViaCache:"none"}).then(reg => {
    swReg = reg;
    if (reg.waiting && navigator.serviceWorker.controller) announceUpdate(reg.waiting);
    reg.addEventListener("updatefound", () => { const nw = reg.installing; nw && nw.addEventListener("statechange", () => { if (nw.state === "installed" && navigator.serviceWorker.controller) announceUpdate(nw); }); });
    reg.update().catch(() => {});
  }).catch(() => {});
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkForUpdate(false); });
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
}

// test hook (harmless in production)
window.__chq = {D, loadSample, insights, goalState, monthlyReport};
})();
