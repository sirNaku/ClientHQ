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
const APP_VERSION = "1.4.0";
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
const NOTE_AREAS = ["General","Clients","Projects","Deliverables","Week","Today","Calendar","Post planner","Ideas","Results","Strategy","Setup","Data & backup","Phase 2"];
const NUMS = [["reach","Reach"],["views","Views / plays"],["likes","Likes"],["comments","Comments"],["shares","Shares"],["saves","Saves"],["follows","Follows gained"],["clicks","Link / profile clicks"]];
/* v1.4: calls to action, time-of-day slots */
const CTAS = ["Book / reserve","Visit us","Order / buy","Link in bio","Buy tickets","Comment","Save / share","Send a DM","Follow"];
const TIME_SLOTS = [["Morning",5,11],["Lunch",11,14],["Afternoon",14,17],["Evening",17,21],["Late night",21,29]];
const slotOf = t => { if (!t) return null; let h = Number(String(t).split(":")[0]); if (isNaN(h)) return null; if (h < 5) h += 24; const x = TIME_SLOTS.find(([, a, b]) => h >= a && h < b); return x ? x[0] : null; };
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
/* color index for the cc-0..cc-7 classes; never trust a stored value inside markup */
const ccOf = w => { const n = Math.trunc(Number(w && w.color)); return n >= 0 && n < 8 ? n : 0; };
/* only http(s) and mailto links become clickable; a bare "instagram.com/..." gets https:// */
const safeURL = u => { let x = String(u ?? "").trim(); if (!x) return ""; if (!/^[a-z][a-z0-9+.-]*:/i.test(x)) x = "https://" + x;
  try { const url = new URL(x); return /^(https?|mailto):$/.test(url.protocol) ? url.href : ""; } catch { return ""; } };
const avatar = c => `<b class="av cc-${ccOf(c)}" aria-hidden="true">${esc(initials(c.name))}</b>`;

let toastTimer;
function toast(msg, action){
  const t = $("#toast"); clearTimeout(toastTimer);
  t.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button type="button">${esc(action.label)}</button>` : "");
  if (action) $("button", t).onclick = () => { t.hidden = true; action.run(); };
  t.hidden = false; toastTimer = setTimeout(() => t.hidden = true, action ? 8000 : 3200);
}

/* ---------------- storage (IndexedDB) ---------------- */
const DB_NAME = "client-hq", DB_VER = 2;
/* "clients" holds every workspace: clients (kind "client" or unset) and projects (kind "project"). */
const STORES = ["clients","posts","ideas","metrics","docs","notes","deliverables","templates"];
let idb;
function openDB(){
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, {keyPath:"id"});
      if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv", {keyPath:"key"});
    };
    r.onsuccess = () => {
      const d = r.result;
      // a newer version of the app (another tab, or the installed app) needs to upgrade the database: let it
      d.onversionchange = () => { d.close(); toast("Client HQ was updated in another window.", {label:"Reload", run:() => location.reload()}); };
      res(d);
    };
    r.onerror = () => rej(r.error);
    // an older copy of the app is still open and holding the database
    r.onblocked = () => toast("Close Client HQ in your other tabs or windows to finish updating.");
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
/* several writes in one transaction: they all land, or none do. rows: [[store, record], ...] */
function writeAll(rows){
  const names = [...new Set(rows.map(([s]) => s))];
  if (!names.length) return Promise.resolve();
  return new Promise((res, rej) => {
    const tx = idb.transaction(names, "readwrite");
    for (const [s, r] of rows) tx.objectStore(s).put(r);
    tx.oncomplete = () => res();
    tx.onabort = () => rej(tx.error || new Error("Transaction aborted"));
  });
}
/* soft-delete many records at once; returns [[store, record], ...] as they were, for undo */
async function removeMany(pairs){
  const stamp = nowISO(), kept = [];
  for (const [s, id] of pairs) { const r = D[s].find(x => x.id === id); if (r) kept.push([s, clone(r)]); }
  await writeAll(kept.map(([s, r]) => [s, {...clone(r), deleted:true, updatedAt:stamp}]));
  for (const [s, r] of kept) D[s] = D[s].filter(x => x.id !== r.id);
  return kept;
}
/* save many records at once (used by undo) */
async function saveMany(pairs){
  const stamp = nowISO();
  for (const [, r] of pairs) { r.updatedAt = stamp; if (!r.createdAt) r.createdAt = stamp; r.deleted = false; }
  await writeAll(pairs.map(([s, r]) => [s, clone(r)]));
  for (const [s, r] of pairs) { const i = D[s].findIndex(x => x.id === r.id); if (i >= 0) D[s][i] = clone(r); else D[s].push(clone(r)); }
}

const C = id => D.clients.find(c => c.id === id);
/* workspaces: a client, a project inside a client, or a standalone project */
const isProject = w => !!w && w.kind === "project";
const parentOf = w => isProject(w) && w.parentId ? C(w.parentId) || null : null;
const mid = id => { const p = parentOf(C(id)); return p ? p.id : id; };   // whose follower log a workspace uses
const CLOSED = new Set(["Archived","Wrapped"]);
/* a client's posts include its projects' posts (post.clientId = client); a project's posts are post.projectId = project */
const postsOf = id => isProject(C(id)) ? D.posts.filter(p => p.projectId === id) : D.posts.filter(p => p.clientId === id);
const ideasOf = cid => D.ideas.filter(p => p.clientId === cid);
const docsOf = cid => D.docs.filter(p => p.clientId === cid);
const delivOf = id => D.deliverables.filter(x => x.clientId === id).sort((a,b) => (a.due||"9").localeCompare(b.due||"9"));
const projectsOf = cid => D.clients.filter(w => isProject(w) && w.parentId === cid).sort((a,b) => (a.launchDate||a.startDate||"").localeCompare(b.launchDate||b.startDate||""));
const byName = (a,b) => (a.name||"").localeCompare(b.name||"");
const liveClients = () => D.clients.filter(c => !CLOSED.has(c.status)).sort(byName);   // every open workspace
const topLevel = () => liveClients().filter(w => !parentOf(w));                         // clients + standalone projects
const wsLabel = w => w ? (parentOf(w) ? parentOf(w).name + " › " + w.name : w.name) : "";
const PT = () => window.CHQ_PROJECT_TYPES;
const ptype = w => PT().find(t => t.key === w?.projectType) || null;
const PHASES = ["Pre-production","Production","Post-production","Live","Wrap"];
const PROJECT_STATUSES = ["Planning","Active","Wrapped","Archived"];
const DELIV_STATUSES = ["To do","In progress","In review","Delivered"];
const TARGET_METRICS = [["reach","Reach"],["views","Views"],["interactions","Interactions"],["er","Engagement rate (%)"],["posts","Posts published"],["follows","Follows gained (from posts)"],["followers","Followers gained (log)"],["clicks","Link / profile clicks"],["custom","Custom (enter the actual)"]];
const metricLabel = t => t.metric === "custom" ? (t.label || "Custom") : (t.label || (TARGET_METRICS.find(m => m[0] === t.metric) || [,t.metric])[1]);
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
const mOf = (cid, plat) => { const o = mid(cid); return D.metrics.filter(m => m.clientId === o && m.platform === plat && num(m.followers) != null).sort((a,b) => a.date.localeCompare(b.date)); };
const latestM = (cid, plat) => { const l = mOf(cid, plat); return l[l.length - 1] || null; };
const valueAt = (cid, plat, date) => { const l = mOf(cid, plat).filter(m => m.date <= date); return l.length ? l[l.length - 1] : null; };
const lastLogDate = cid => D.metrics.filter(m => m.clientId === mid(cid)).map(m => m.date).sort().pop() || null;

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
  const inWindow = !isProject(c) || ((!c.startDate || ds >= c.startDate) && (!c.endDate || ds <= c.endDate));
  for (const s of (inWindow ? c.template || [] : []).filter(s => Number(s.day) === d.getDay()).sort((a,b) => (a.time||"").localeCompare(b.time||""))) {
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
function attention(c, {projectOnly = false} = {}){
  const t = today(), out = [];
  if (isProject(c)) {
    const dl = delivOf(c.id).filter(x => x.status !== "Delivered" && x.due);
    const late = dl.filter(x => x.due < t);
    if (late.length) out.push({tone:"warn", text:`${plural(late.length, "deliverable")} overdue${late.length === 1 ? `: <b>${esc(late[0].name)}</b>` : ""}.`, sub:"deliverables"});
    dl.filter(x => x.due >= t && daysBetween(t, x.due) <= 3).forEach(x => out.push({tone:"warn", text:`<b>${esc(x.name)}</b> is due ${esc(shortDate(x.due))} and is ${esc(x.status)}.`, sub:"deliverables"}));
    if (c.endDate && c.endDate < t && !CLOSED.has(c.status)) out.push({tone:"info", text:`Ended ${esc(fmtDate(c.endDate))}. Export the wrap report and mark it Wrapped.`, sub:"results"});
  }
  if (projectOnly) return out;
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
  if (mid(c.id) === c.id && (c.platforms||[]).length && (!ll || daysBetween(ll, t) >= 8) && !(isProject(c) && c.endDate && c.endDate < t)) out.push({tone:"info", text: ll ? `Followers last logged ${plural(daysBetween(ll, t), "day")} ago.` : "No follower counts logged yet. Log them on Today.", sub:"today"});
  return out;
}

/* v1.4: how an idea performed once it became posts */
const ideaPosts = id => D.posts.filter(p => p.ideaId === id && !isShoot(p));
function ideaPerf(id){
  const ps = ideaPosts(id), posted = ps.filter(p => p.status === "Posted"), sc = posted.filter(p => erOf(p) != null);
  return {count:ps.length, posted:posted.length, scored:sc.length, avgEr:avg(sc.map(erOf)), reach:posted.reduce((s, p) => s + (num(p.reach) || num(p.views) || 0), 0), best:sc.slice().sort((a,b) => erOf(b) - erOf(a))[0] || null};
}
const ideaTimes = i => Math.max(ideaPosts(i.id).length, ideaPosts(i.id).length ? 0 : (i.used || 0));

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
  if (isProject(c)) for (const tg of (c.targets || [])) {
    const st = targetState(c, tg); if (st.actual == null) continue;
    const lab = esc(metricLabel(tg));
    if (st.state === "reached") out.push({tone:"good", text:`<b>${lab}</b> target reached: ${st.show(st.actual)} of ${st.show(st.target)}.`});
    else if (st.state === "behind") out.push({tone:"warn", text:`<b>${lab}</b> is behind: ${st.show(st.actual)} of ${st.show(st.target)} with ${Math.round(st.elapsed*100)}% of the project time used.`});
    else if (st.state === "ontrack") out.push({tone:"good", text:`<b>${lab}</b> is on track: ${st.show(st.actual)} of ${st.show(st.target)}.`});
  }
  const slotsPerWeek = isProject(c) ? 0 : (c.template || []).length;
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
    const slot = group(p => slotOf(p.time));
    if (slot.length >= 2 && slot[0][1] > overall * 1.1) out.push({tone:"info", text:`<b>${slot[0][0]}</b> posts do best (${pct(slot[0][1])} across ${slot[0][2]} posts)${slot[slot.length-1][2] >= 2 ? `; ${slot[slot.length-1][0].toLowerCase()} is weakest (${pct(slot[slot.length-1][1])})` : ""}.`});
    const combo = group(p => slotOf(p.time) ? DOW[dateOf(p.postDate).getDay()] + " " + slotOf(p.time).toLowerCase() : null);
    if (combo.length >= 3 && combo[0][1] > overall * 1.2) out.push({tone:"good", text:`Best posting window so far: <b>${combo[0][0]}</b> (${pct(combo[0][1])}, ${combo[0][2]} posts).`});
    const cta = group(p => p.cta);
    if (cta.length >= 2) {
      out.push({tone:"info", text:`<b>${esc(cta[0][0])}</b> calls to action get the most engagement (${pct(cta[0][1])})${cta[cta.length-1][1] < overall * .8 ? `; <b>${esc(cta[cta.length-1][0])}</b> the least` : ""}.`});
      const clk = {}; recent.filter(p => p.cta && num(p.clicks) != null).forEach(p => (clk[p.cta] = clk[p.cta] || []).push(num(p.clicks)));
      const cl = Object.entries(clk).filter(([, v]) => v.length >= 2).map(([k, v]) => [k, avg(v)]).sort((a,b) => b[1] - a[1]);
      if (cl.length >= 2 && cl[0][0] !== cta[0][0]) out.push({tone:"info", text:`For clicks, <b>${esc(cl[0][0])}</b> works best (${fmtN(cl[0][1])} per post).`});
    }
    const ideaScores = {}; scored.forEach(x => { if (x.p.ideaId) (ideaScores[x.p.ideaId] = ideaScores[x.p.ideaId] || []).push(x.er); });
    const bestIdea = Object.entries(ideaScores).map(([id, v]) => [D.ideas.find(i => i.id === id), avg(v), v.length]).filter(x => x[0]).sort((a,b) => b[1] - a[1])[0];
    if (bestIdea && bestIdea[1] > overall) out.push({tone:"good", text:`Best idea so far: <b>${esc(bestIdea[0].title)}</b> (${pct(bestIdea[1])} across ${plural(bestIdea[2], "post")}). Reuse the hook or make a part 2.`});
    const best = scored.slice().sort((a,b) => b.er - a.er)[0];
    out.push({tone:"good", text:`Best post in the last 90 days: <b>${esc(best.p.title)}</b> (${pct(best.er)} engagement, ${fmtN(num(best.p.reach) || num(best.p.views))} reach). Make a follow-up or a part 2.`, id:best.p.id});
  } else if (recent.length) {
    out.push({tone:"info", text:`Log results for at least 4 posts to see which pillars, formats and days perform best.`});
  }
  return out;
}

/* ---------------- projects: targets ---------------- */
function followersGained(w, from, to){
  let sum = null;
  for (const g of (C(mid(w.id))?.platforms || w.platforms || [])) {
    const ms = mOf(w.id, g); if (!ms.length) continue;
    const a = valueAt(w.id, g, from) || ms.find(m => m.date >= from), b = valueAt(w.id, g, to);
    if (a && b && b.date >= a.date) sum = (sum || 0) + num(b.followers) - num(a.followers);
  }
  return sum;
}
function targetActual(w, tg){
  const posted = postsOf(w.id).filter(p => !isShoot(p) && p.status === "Posted");
  const sum = k => posted.reduce((s, p) => s + (num(p[k]) || 0), 0);
  switch (tg.metric) {
    case "reach": return posted.reduce((s, p) => s + (num(p.reach) || num(p.views) || 0), 0);
    case "views": return sum("views");
    case "interactions": return posted.reduce((s, p) => s + interactions(p), 0);
    case "er": { const e = avg(posted.map(erOf).filter(x => x != null)); return e == null ? null : e * 100; }
    case "posts": return posted.length;
    case "follows": return sum("follows");
    case "clicks": return sum("clicks");
    case "followers": { const f = w.startDate || w.createdAt?.slice(0,10); const t = w.endDate && w.endDate < today() ? w.endDate : today(); return f ? followersGained(w, f, t) : null; }
    default: return num(tg.actual);
  }
}
function targetState(w, tg){
  const actual = targetActual(w, tg), target = num(tg.target);
  const show = v => v == null ? "—" : tg.metric === "er" ? v.toFixed(1) + "%" : fmtN(v);
  const out = {actual, target, show, progress: actual != null && target ? Math.max(0, Math.min(1, actual / target)) : 0};
  const from = w.launchDate || w.startDate, to = w.endDate;
  out.elapsed = from && to ? Math.max(0, Math.min(1, daysBetween(from, today()) / Math.max(1, daysBetween(from, to)))) : null;
  if (actual == null || !target) out.state = "nodata";
  else if (actual >= target) out.state = "reached";
  else if (tg.metric === "er") out.state = actual >= target * .85 ? "ontrack" : "behind";   // a rate, not a running total
  else if (out.elapsed == null || out.elapsed <= 0) out.state = "pending";
  else out.state = actual / target >= out.elapsed * .85 ? "ontrack" : "behind";
  return out;
}
const daysTo = d => d ? daysBetween(today(), d) : null;
function countdown(w){
  const t = today();
  if (w.launchDate && w.launchDate > t) return {n:daysTo(w.launchDate), label:`${daysTo(w.launchDate) === 1 ? "day" : "days"} to go-live`};
  if (w.startDate && w.startDate > t) return {n:daysTo(w.startDate), label:`${daysTo(w.startDate) === 1 ? "day" : "days"} to start`};
  if (w.endDate && w.endDate >= t) return {n:daysTo(w.endDate), label:`${daysTo(w.endDate) === 1 ? "day" : "days"} left`};
  if (w.endDate) return {n:daysBetween(w.endDate, t), label:"days since it ended"};
  return null;
}

/* ---------------- navigation ---------------- */
let route = {name:"home"};   // home | more | clients | week | client{id,sub} | post{id,clientId,preset} | newClient | pick | notes | data
let dirty = false;
const editing = r => r.name === "post" || r.name === "profile" || r.name === "newClient" || (r.name === "client" && r.sub === "setup");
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
  const next = ev.state || {name:"home"};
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
  if (!live.length) { toast("Add a client or project first."); return go({name:"newClient"}); }
  go({name:"post", id:"", clientId: live.length === 1 ? live[0].id : (kv.lastClient && C(kv.lastClient) && !CLOSED.has(C(kv.lastClient).status) ? kv.lastClient : ""), preset:preset || null, isNew:true, choose:true});
}
function openPost(id){ const p = D.posts.find(x => x.id === id); if (p) go({name:"post", id, clientId:(p.projectId && C(p.projectId)) ? p.projectId : p.clientId}); }

function setHeader({eyebrow = "Social media manager", title = null, titleHTML = null, back = false, actions = ""} = {}){
  $("#eyebrow").textContent = eyebrow;
  $("#title").innerHTML = titleHTML != null ? titleHTML : title == null ? `Client <span>HQ</span>` : esc(title);
  $("#backBtn").hidden = !back;
  $("#topActions").innerHTML = actions;
  const tab = {client:"clients", newClient:"clients", pick:"new", notes:"more", data:"more", profile:"more", post: route.isNew ? "new" : "clients"}[route.name] || route.name;
  $$(".tabs button").forEach(b => b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
}
$("#backBtn").onclick = () => history.length > 1 ? history.back() : go({name:"clients"});

function render(){
  $("#view").innerHTML = "";
  ({home:renderHome, more:renderMore, profile:renderProfile, clients:renderClients, week:renderWeek, client:renderClient, post:renderPost, newClient:renderNewClient, pick:renderPick, notes:renderNotes, data:renderData}[route.name] || renderHome)();
}
wideMQ.addEventListener("change", () => { if (!editing(route)) render(); });

/* keyboard shortcuts (Magic Keyboard) */
document.addEventListener("keydown", ev => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "s" && editing(route)) { ev.preventDefault(); $("form[data-main]")?.requestSubmit(); return; }
  if (typing || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (ev.key === "n") { ev.preventDefault(); newPost(); }
  else if (ev.key === "h") { ev.preventDefault(); go({name:"home"}); }
  else if (ev.key === "c") { ev.preventDefault(); go({name:"clients"}); }
  else if (ev.key === "w") { ev.preventDefault(); go({name:"week"}); }
  else if (ev.key === "/") { ev.preventDefault(); if (route.name !== "clients") go({name:"clients"}); setTimeout(() => $("#cq")?.focus(), 0); }
  else if (route.name === "client" && /^[1-7]$/.test(ev.key)) { const subs = subsFor(C(route.id)); const x = subs[Number(ev.key) - 1]; if (x) { ev.preventDefault(); go({name:"client", id:route.id, sub:x[0]}, {replace:true}); } }
});

/* =====================================================================
   HOME (v1.3): what needs doing today, across every client and project
   ===================================================================== */
/* profile (v1.3.2): your name and business, used on Home and in reports */
const profile = () => kv.profile || {};
const firstName = () => (profile().name || "").trim().split(/\s+/)[0] || "";
const preparedBy = () => { const p = profile(), who = [p.name, p.business].map(x => (x || "").trim()).filter(Boolean).join(", "); return who ? `Prepared by ${who} · ${fmtDate(today())}` : `Prepared ${fmtDate(today())}`; };
const greet = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const wsOfPost = p => (p.projectId && C(p.projectId)) || C(p.clientId);
const hidden = w => !w || w.status === "Archived" || (parentOf(w) && parentOf(w).status === "Archived");
/* every dated thing between two days: posts, shoots, deliverables, project milestones */
function agenda(from, to){
  const out = [], inR = d => d && d >= from && d <= to;
  for (const p of D.posts) {
    const w = wsOfPost(p), d = itemDate(p);
    if (!inR(d) || hidden(w) || hidden(C(p.clientId))) continue;
    out.push({date:d, time:p.time || "", kind: isShoot(p) ? "shoot" : "post", w, id:p.id, title:p.title, meta: isShoot(p) ? "Shoot" + (p.location ? " · " + p.location : "") : p.platform, status:p.status});
  }
  for (const x of D.deliverables) {
    const w = C(x.clientId);
    if (!inR(x.due) || x.status === "Delivered" || hidden(w) || CLOSED.has(w.status)) continue;
    out.push({date:x.due, time:"", kind:"deliv", w, title:x.name, meta:"Deliverable" + (x.format ? " · " + x.format : ""), status:x.status});
  }
  for (const w of D.clients.filter(isProject)) {
    if (hidden(w) || CLOSED.has(w.status)) continue;
    [["startDate","Starts"],["launchDate","Goes live"],["endDate","Ends"]].forEach(([k, l]) => { if (inR(w[k])) out.push({date:w[k], time:"", kind:"mile", w, title:w.name, meta:ptype(w)?.label || "Project", pill:l}); });
  }
  const order = {mile:0, shoot:1, post:2, deliv:3};
  return out.sort((a,b) => a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99") || order[a.kind] - order[b.kind]);
}
function agendaRow(x, withDate){
  const tag = {shoot:"Shoot", deliv:"Due", mile:"Milestone"}[x.kind];
  const btn = x.kind === "post" || x.kind === "shoot" ? `data-item="${esc(x.id)}"` : `data-go='${esc(JSON.stringify({id:x.w.id, sub:x.kind === "deliv" ? "deliverables" : "today"}))}'`;
  return `<li class="slot ag ag-${x.kind}"><span class="tm">${withDate ? esc(shortDate(x.date)) : esc(fmtTime(x.time) || tag || "")}</span>
    <button class="what" type="button" ${btn}><span class="ti">${esc(x.title)}</span><span class="meta">${avatar(x.w)}<span>${esc(wsLabel(x.w))} · ${esc(x.meta)}</span></span></button>
    ${x.status ? statusPill(x.status) : x.pill ? `<span class="st st-mile">${esc(x.pill)}</span>` : ""}</li>`;
}
function openSlotsToday(){
  const t = today(), out = [];
  for (const c of topLevel()) {
    for (const r of weekRows(c, t)) if (r.type === "open") out.push({w:c, slot:r.slot});
    for (const p of projectsOf(c.id).filter(isLiveStatus)) for (const r of weekRows(p, t)) if (r.type === "open") out.push({w:p, slot:r.slot});
  }
  return out.sort((a,b) => (a.slot.time || "").localeCompare(b.slot.time || ""));
}
const logDue = () => liveClients().filter(w => mid(w.id) === w.id && (w.platforms || []).length && !(isProject(w) && w.endDate && w.endDate < today()))
  .filter(w => { const ll = lastLogDate(w.id); return !ll || daysBetween(ll, today()) >= 7; });

function renderHome(){
  const v = $("#view");
  const longDate = new Date().toLocaleDateString(undefined, {weekday:"long", month:"long", day:"numeric"});
  if (!D.clients.length) return renderWelcome();
  const t = today(), mon = mondayOf(new Date());
  const due = logDue();
  // one way to do each thing: New post and Week live in the tab bar, Add in the corner;
  // Log followers only appears when an account is due
  setHeader({eyebrow:(profile().business || "").trim() || "Client HQ", title:greet() + (firstName() ? ", " + firstName() : ""), actions:`${due.length ? `<button class="btn small" type="button" id="qLog" aria-label="Log followers">Log<span class="lg-full"> followers</span> <span class="badge">${due.length}</span></button>` : ""}<button class="btn small primary" type="button" id="hAdd">Add</button>`});
  $("#hAdd").onclick = () => go({name:"newClient"});
  const top = topLevel(), liveP = liveClients().filter(isProject);
  const totals = top.reduce((a, c) => { const f = weekFill(c, mon); a.filled += f.filled; a.open += f.open; return a; }, {filled:0, open:0});
  const attn = top.flatMap(c => attention(c).map(a => ({...a, c}))).concat(liveClients().filter(w => parentOf(w)).flatMap(p => attention(p, {projectOnly:true}).map(a => ({...a, c:p}))))
    .sort((a,b) => (a.tone === "warn" ? 0 : 1) - (b.tone === "warn" ? 0 : 1));
  const todays = agenda(t, t), open = openSlotsToday();
  const soon = agenda(isoOf(addDays(dateOf(t), 1)), isoOf(addDays(dateOf(t), 14))).filter(x => x.kind !== "post" || !READY.has(x.status) || x.status === "Scheduled");
  const projs = liveP.slice().sort((a,b) => (countdown(a)?.label.includes("since") ? 1 : 0) - (countdown(b)?.label.includes("since") ? 1 : 0) || ((a.launchDate || a.startDate || "9") > t ? a.launchDate || a.startDate : a.endDate || "9").localeCompare((b.launchDate || b.startDate || "9") > t ? b.launchDate || b.startDate : b.endDate || "9"));
  v.innerHTML = `
    <div class="kpis"><div><div class="label">Clients</div><div class="v">${liveClients().filter(c => !isProject(c)).length}</div><div class="d">${liveClients().filter(c => !isProject(c) && c.status === "Active").length} active</div></div>
      <div><div class="label">Projects</div><div class="v">${liveP.length}</div><div class="d">${liveP.filter(p => p.launchDate && p.launchDate >= t && daysBetween(t, p.launchDate) <= 14).length} going live in 2 weeks</div></div>
      <div><div class="label">This week</div><div class="v">${totals.filled}</div><div class="d">posts planned · ${totals.open} open ${totals.open === 1 ? "slot" : "slots"}</div></div>
      <div><div class="label">Needs attention</div><div class="v ${attn.some(a => a.tone === "warn") ? "warn" : ""}">${attn.filter(a => a.tone === "warn").length}</div><div class="d">urgent · ${attn.length} in all</div></div></div>
    <div class="home-grid"><div class="home-main">
      <section class="card"><div class="wk-head today-h"><h2>Today <span class="today-date">${esc(longDate)}</span></h2><span class="muted small">${plural(todays.length, "item")}${open.length ? ` · ${plural(open.length, "open slot")}` : ""}</span></div>
        ${todays.length || open.length ? `<ul class="slots agenda-l">${todays.map(x => agendaRow(x)).join("")}${open.map(o => `<li class="slot open ag ag-open"><span class="tm">${esc(fmtTime(o.slot.time))}</span><span class="what"><span class="ti">${esc(o.slot.slot || o.slot.platform)}</span><span class="meta">${avatar(o.w)}<span>${esc(wsLabel(o.w))} · ${esc(o.slot.platform)} · open slot</span></span></span><button class="btn small ghost" type="button" data-fill='${esc(JSON.stringify({c:o.w.id, postDate:t, time:o.slot.time, platform:o.slot.platform}))}'>Fill</button></li>`).join("")}</ul>`
          : `<p class="muted">Nothing scheduled today. A good day to batch-shoot, plan next week, or log results.</p>`}</section>
      <section class="card"><div class="wk-head"><h2>Coming up</h2><span class="muted small">next 2 weeks</span></div>
        ${soon.length ? `<ul class="slots agenda-l">${soon.slice(0, 12).map(x => agendaRow(x, true)).join("")}</ul>${soon.length > 12 ? `<p class="small" style="margin:8px 0 0"><button class="linkbtn" type="button" id="hMore">See the full week</button> · ${soon.length - 12} more</p>` : ""}` : `<p class="muted">Nothing in the next two weeks yet.</p>`}</section>
      ${projs.length ? `<section><div class="wk-head"><h2>Active projects</h2></div><div class="proj-strip">${projs.map(w => { const cd = countdown(w), dl = delivOf(w.id), done = dl.filter(x => x.status === "Delivered").length;
          return `<button type="button" class="pmini cc-${ccOf(w)}" data-c="${esc(w.id)}">${cd ? `<span class="cd"><b>${cd.n}</b><span>${esc(cd.label)}</span></span>` : ""}<b class="pn">${esc(w.name)}</b><span class="muted small">${esc([parentOf(w)?.name || "Standalone", w.phase].filter(Boolean).join(" · "))}</span>${dl.length ? `<span class="bar"><span style="width:${Math.round(done / dl.length * 100)}%"></span></span><span class="small">${done}/${dl.length} deliverables</span>` : ""}</button>`; }).join("")}</div></section>` : ""}
    </div><aside class="home-side">
      <section class="card"><div class="label">Needs attention</div>${attn.length ? `<ul class="ins" style="margin-top:8px">${attn.slice(0, 8).map(a => `<li class="t-${a.tone}">${avatar(a.c)}<button class="linkbtn" type="button" ${a.id ? `data-item="${esc(a.id)}"` : `data-go='${esc(JSON.stringify({id:a.c.id, sub:a.sub || "today"}))}'`}>${a.text}</button></li>`).join("")}</ul>${attn.length > 8 ? `<p class="small" style="margin:8px 0 0"><button class="linkbtn" type="button" id="hAttn">See all ${attn.length} in Week</button></p>` : ""}` : `<p class="muted small" style="margin:6px 0 0">All clear.</p>`}</section>
      <section class="card" id="logCard"><div class="label">Follower log</div>
        ${due.length ? `<p class="muted small" style="margin:6px 0 10px">Due for ${plural(due.length, "account")} (last logged 7+ days ago). Fill in what you have and save once.</p>
          <form id="hLog">${due.map(w => `<fieldset class="hlog"><legend>${avatar(w)}${esc(wsLabel(w))}<span class="muted small">${lastLogDate(w.id) ? " · " + esc(fmtDate(lastLogDate(w.id))) : " · never"}</span></legend><div class="logf">${(w.platforms || []).map(g => `<label>${esc(g)}<input type="number" inputmode="numeric" min="0" name="${esc(w.id)}|${esc(g)}" placeholder="${esc(latestM(w.id, g) ? String(latestM(w.id, g).followers) : "Followers")}"></label>`).join("")}</div></fieldset>`).join("")}
          <button class="btn primary small" type="submit" style="margin-top:10px">Save follower counts</button></form>` : `<p class="muted small" style="margin:6px 0 0">Everyone is logged for this week.</p>`}</section>
    </aside></div>`;
  if ($("#qLog")) $("#qLog").onclick = () => { $("#logCard").scrollIntoView({behavior:"smooth", block:"start"}); setTimeout(() => $("#hLog input")?.focus({preventScroll:true}), 400); };
  if ($("#hMore")) $("#hMore").onclick = () => go({name:"week"});
  if ($("#hAttn")) $("#hAttn").onclick = () => go({name:"week"});
  $$("[data-item]", v).forEach(b => b.onclick = () => openPost(b.dataset.item));
  $$("[data-go]", v).forEach(b => b.onclick = () => { const x = JSON.parse(b.dataset.go); go({name:"client", id:x.id, sub:x.sub}); });
  $$("[data-c]", v).forEach(b => b.onclick = () => go({name:"client", id:b.dataset.c, sub:"today"}));
  $$("[data-fill]", v).forEach(b => b.onclick = () => { const x = JSON.parse(b.dataset.fill); go({name:"post", id:"", clientId:x.c, isNew:true, preset:{postDate:x.postDate, time:x.time, platform:x.platform}}); });
  if ($("#hLog")) $("#hLog").onsubmit = async ev => {
    ev.preventDefault(); let n = 0;
    for (const [k, val] of new FormData(ev.target).entries()) {
      const [id, g] = k.split("|"), v2 = num(val); if (v2 == null) continue;
      const ex = D.metrics.find(m => m.clientId === id && m.platform === g && m.date === t);
      await save("metrics", {...(ex || {id:uid(), clientId:id, platform:g, date:t}), followers:v2}); n++;
    }
    if (!n) { $("#hLog input")?.focus(); return; }
    toast(`Logged ${plural(n, "count")}.`); renderHome();
  };
}

/* first run: nothing on this device yet */
function renderWelcome(){
  setHeader({eyebrow:"Welcome", titleHTML:`Client <span>HQ</span>`});
  $("#view").innerHTML = `<div class="welcome">
    <div class="hero"><img src="icons/icon-192.png" alt="" width="72" height="72"><div><h2>Every client and project, one place.</h2>
      <p>Plan posts and shoots, track deliverables, log results and see how each account is growing, all on this device.</p></div></div>
    <div class="wl-two"><div class="card"><div class="label">Client</div><h3>An account you grow</h3><p class="muted small">A bar, a restaurant, a brand. Ongoing: weekly posting schedule, follower goals, strategy and brand guide, monthly reports.</p></div>
      <div class="card"><div class="label">Project</div><h3>Work with a start and an end</h3><p class="muted small">A campaign, an event, a series, a brand collab, a shoot or a holiday promo. Deliverables, targets, a brief and a wrap report. Inside a client or on its own.</p></div></div>
    <div class="card wl-me"><div class="label">Make it yours (optional)</div><div class="fg" style="margin-top:8px">
      <div class="f"><label for="pf-name">Your name</label><input id="pf-name" autocomplete="name" value="${esc(profile().name || "")}" placeholder="e.g. Naku Mayo"></div>
      <div class="f"><label for="pf-biz">Business name</label><input id="pf-biz" autocomplete="organization" value="${esc(profile().business || "")}" placeholder="e.g. Mayo2Media"></div></div>
      <p class="muted small" style="margin:8px 0 0">Used in the Home greeting and on the reports you send clients. Change it any time in More → Profile.</p></div>
    <ol class="wl-steps"><li><b>Add a client or project.</b> Each one starts from a ready-made template.</li><li><b>Set the posting schedule and goals</b> in its Setup.</li><li><b>Log followers weekly and results after posting.</b> Home and the insights do the rest.</li></ol>
    <div class="btnrow wl-actions"><button class="btn primary" type="button" id="w1">Add a client</button><button class="btn" type="button" id="w2">Start a project</button><button class="btn" type="button" id="w3">Load the sample</button>
      <label class="btn ghost filebtn"><input type="file" accept="application/json,.json" id="w4">Restore a backup</label></div>
    <p class="muted small">Setting up a second device? Back up on the first one (More → Data), then use <b>Restore a backup</b> here. The sample is a made-up bar with a holiday promo, so you can try everything first.</p></div>`;
  const keep = () => { const name = $("#pf-name").value.trim(), business = $("#pf-biz").value.trim(); if (name !== (profile().name || "") || business !== (profile().business || "")) setKV("profile", {name, business}); };
  $("#pf-name").onchange = keep; $("#pf-biz").onchange = keep;
  $$(".wl-actions button, .wl-actions input").forEach(b => b.addEventListener("click", keep, true));
  $("#w1").onclick = () => go({name:"newClient", mode:"client"});
  $("#w2").onclick = () => go({name:"newClient"});
  $("#w3").onclick = async () => { await loadSample(); toast("Sample loaded."); render(); window.scrollTo({top:0}); };
  $("#w4").onchange = ev => { const f = ev.target.files[0]; ev.target.value = ""; if (f) importFile(f); };
}

/* Profile */
function renderProfile(){
  setHeader({eyebrow:"More", title:"Profile", back:true});
  const pf = profile();
  $("#view").innerHTML = `<form class="item-f" id="pfF" data-main novalidate style="max-width:640px">
    <section class="sec"><h2 class="sec-h">You</h2><div class="fg">
      <div class="f wide"><label for="pf-name">Your name</label><input id="pf-name" name="name" autocomplete="name" value="${esc(pf.name || "")}" placeholder="e.g. Naku Mayo"></div>
      <div class="f wide"><label for="pf-biz">Business name</label><input id="pf-biz" name="business" autocomplete="organization" value="${esc(pf.business || "")}" placeholder="e.g. Mayo2Media"></div></div>
      <p class="muted small" style="margin:10px 0 0">Home greets you by first name and shows the business name above the greeting. Monthly and wrap reports end with “Prepared by” your name and business.</p>
      <p class="small" style="margin:10px 0 0">Preview: <b id="pfPrev"></b></p></section>
    <div class="formbar"><span class="msg" id="pfMsg"></span><button class="btn primary" type="submit">Save</button></div></form>`;
  const f = $("#pfF");
  const prev = () => { const n = $("#pf-name").value.trim().split(/\s+/)[0]; $("#pfPrev").textContent = `${$("#pf-biz").value.trim() || "Client HQ"} · ${greet()}${n ? ", " + n : ""}`; };
  prev(); dirty = false;
  f.addEventListener("input", () => { dirty = true; prev(); });
  f.onsubmit = async ev => { ev.preventDefault(); await setKV("profile", {name:$("#pf-name").value.trim(), business:$("#pf-biz").value.trim()}); dirty = false; toast("Profile saved."); go({name:"home"}); };
}

/* More: field notes, data, about */
function renderMore(){
  setHeader({eyebrow:"Client HQ", title:"More"});
  const open = D.notes.filter(n => n.status !== "Done").length;
  const last = localStorage.getItem("chq-last-backup");
  const pf = profile();
  $("#view").innerHTML = `<ul class="more-list">
    <li><button type="button" data-to="profile"><span class="mi">☺</span><span><b>Profile</b><span class="muted small">${esc([pf.name, pf.business].filter(Boolean).join(" · ") || "Your name and business for Home and reports")}</span></span><span class="chev" aria-hidden="true">›</span></button></li>
    <li><button type="button" data-to="notes"><span class="mi">✎</span><span><b>Field notes</b><span class="muted small">${open ? `${plural(open, "open note")}` : "Ideas, bugs and wishes for the next version"}</span></span><span class="chev" aria-hidden="true">›</span></button></li>
    <li><button type="button" data-to="data"><span class="mi">⛁</span><span><b>Data and backup</b><span class="muted small">${last ? "Last backup " + esc(fmtStamp(last)) : "No backup yet"} · import, export, templates, storage</span></span><span class="chev" aria-hidden="true">›</span></button></li>
  </ul>
  <p class="muted small" style="margin:16px 4px">Client HQ · v${APP_VERSION} · Keyboard: <kbd>H</kbd> Home, <kbd>C</kbd> Clients, <kbd>N</kbd> New post, <kbd>W</kbd> Week.</p>`;
  $$("[data-to]").forEach(b => b.onclick = () => go({name:b.dataset.to}));
}

/* =====================================================================
   CLIENTS (home)
   ===================================================================== */
let clientQ = "", clientFilter = "live", kindFilter = "all";
const isLiveStatus = w => !CLOSED.has(w.status);
function renderClients(){
  setHeader({actions:`<button class="btn small primary" type="button" id="addC">Add</button>`});
  $("#addC").onclick = () => go({name:"newClient"});
  const v = $("#view");
  if (!D.clients.length) {
    v.innerHTML = `<div class="empty"><h2>Your clients and projects live here</h2>
      <p>A <b>client</b> is an account you grow over time. A <b>project</b> is time-boxed work with a start and an end: a campaign, an event, a series, a brand collab, a shoot, a holiday promo. Projects can belong to a client or stand on their own.</p>
      <div class="btnrow" style="justify-content:center;margin-top:14px"><button class="btn primary" type="button" id="e1">Add a client</button><button class="btn" type="button" id="e3">Start a project</button><button class="btn" type="button" id="e2">Load a sample</button></div>
      <p class="muted small" style="margin-top:14px">The sample is a made-up bar with a few weeks of numbers and a holiday promo project, so you can see how goals, targets and insights work. Delete it any time.</p></div>`;
    $("#e1").onclick = () => go({name:"newClient", mode:"client"});
    $("#e3").onclick = () => go({name:"newClient"});
    $("#e2").onclick = async () => { const c = await loadSample(); toast("Sample loaded."); go({name:"client", id:c.id, sub:"today"}); };
    return;
  }
  const mon = mondayOf(new Date());
  v.innerHTML = `
    <div class="filters" id="kf">${[["all","All"],["client","Clients"],["project","Projects"]].map(([k,l]) => `<button type="button" data-k="${k}" aria-pressed="${kindFilter===k}">${l}</button>`).join("")}</div>
    <div class="home-top"><input class="field-s" id="cq" type="search" placeholder="Search clients and projects" aria-label="Search clients and projects" value="${esc(clientQ)}">
      <select class="field-s" id="cf" aria-label="Show">${[["live","In progress"],["Wrapped","Wrapped"],["Archived","Archived"],["all","Everything"]].map(([k,l]) => `<option value="${k}" ${clientFilter===k?"selected":""}>${l}</option>`).join("")}</select></div>
    <div id="cGrid"></div>`;
  const draw = () => {
    const q = clientQ.toLowerCase();
    const match = c => (clientFilter === "all" || (clientFilter === "live" ? isLiveStatus(c) : c.status === clientFilter))
      && (!q || [c.name, c.type, c.contactName, ptype(c)?.label, parentOf(c)?.name, ...(Object.values(c.handles||{}))].join(" ").toLowerCase().includes(q));
    const cl = D.clients.filter(c => !isProject(c) && match(c)).sort((a,b) => CLIENT_STATUSES.indexOf(a.status) - CLIENT_STATUSES.indexOf(b.status) || byName(a,b));
    const pr = D.clients.filter(c => isProject(c) && match(c)).sort((a,b) => PROJECT_STATUSES.indexOf(a.status) - PROJECT_STATUSES.indexOf(b.status) || (a.launchDate||a.startDate||"9").localeCompare(b.launchDate||b.startDate||"9"));
    const sec = (title, list, card) => list.length ? `${kindFilter === "all" ? `<h2 class="grid-h">${title} <span class="muted">${list.length}</span></h2>` : ""}<div class="client-grid">${list.map(x => card(x, mon)).join("")}</div>` : "";
    const html = (kindFilter !== "project" ? sec("Clients", cl, clientCard) : "") + (kindFilter !== "client" ? sec("Projects", pr, projectCard) : "");
    $("#cGrid").innerHTML = html || `<p class="muted">Nothing matches.</p>`;
    $$("#cGrid [data-c]").forEach(b => b.onclick = () => go({name:"client", id:b.dataset.c, sub:"today"}));
  };
  $$("#kf button").forEach(b => b.onclick = () => { kindFilter = b.dataset.k; $$("#kf button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); draw(); });
  $("#cq").oninput = e => { clientQ = e.target.value; draw(); };
  $("#cf").onchange = e => { clientFilter = e.target.value; draw(); };
  draw();
}
function clientCard(c, mon){
  const g = (c.goals || [])[0], s = g ? goalState(c, g) : null;
  const f = weekFill(c, mon);
  const next = postsOf(c.id).filter(p => isShoot(p) && p.shootDate >= today() && p.status !== "Posted").sort((a,b) => a.shootDate.localeCompare(b.shootDate))[0];
  const warn = attention(c).filter(x => x.tone === "warn").length + projectsOf(c.id).filter(isLiveStatus).reduce((n, p) => n + attention(p, {projectOnly:true}).filter(x => x.tone === "warn").length, 0);
  const ll = lastLogDate(c.id);
  const projs = projectsOf(c.id).filter(isLiveStatus);
  return `<button type="button" class="ccard cc-${ccOf(c)}" data-c="${esc(c.id)}">
    <div class="hd">${avatar(c)}<div style="min-width:0"><h3>${esc(c.name)}${c.sample ? `<span class="sample-tag">Sample</span>` : ""}</h3><div class="sub">${esc([c.type, c.status, (c.platforms||[]).join(", ")].filter(Boolean).join(" · "))}</div></div></div>
    ${s && s.state !== "nodata" ? `<div><div class="ln"><span>${esc(g.platform)}: <b>${fmtN(s.now)}</b> / ${fmtN(s.target)}</span><span class="${s.state === "behind" || s.state === "missed" ? "flag" : "flag ok"}">${{behind:"Behind pace", onpace:"On pace", reached:"Goal reached", missed:"Goal date passed"}[s.state]}</span></div>
      <div class="bar"><span style="width:${Math.round(s.progress*100)}%"></span></div></div>` : `<div class="ln"><span class="muted">${g ? "Log followers to track the goal" : "No growth goal yet"}</span></div>`}
    <div class="ln"><span>This week</span><span><b>${f.filled}</b> planned${f.open ? ` · <span class="flag">${f.open} open</span>` : ""}</span></div>
    <div class="ln"><span>Projects</span><span>${projs.length ? projs.slice(0, 2).map(p => esc(p.name)).join(", ") + (projs.length > 2 ? ` +${projs.length - 2}` : "") : `<span class="muted">None active</span>`}</span></div>
    <div class="ln"><span>Next shoot</span><span>${next ? esc(shortDate(next.shootDate)) : `<span class="muted">None booked</span>`}</span></div>
    <div class="ln"><span>Followers logged</span><span>${ll ? (daysBetween(ll, today()) === 0 ? "Today" : plural(daysBetween(ll, today()), "day") + " ago") : `<span class="muted">Never</span>`}</span></div>
    ${warn ? `<div class="flag">${plural(warn, "thing")} need${warn === 1 ? "s" : ""} attention</div>` : ""}
  </button>`;
}
function projectCard(w){
  const dl = delivOf(w.id), done = dl.filter(x => x.status === "Delivered").length;
  const cd = countdown(w);
  const tg = (w.targets || [])[0], ts = tg ? targetState(w, tg) : null;
  const warn = attention(w, {projectOnly: !!parentOf(w)}).filter(x => x.tone === "warn").length;
  return `<button type="button" class="ccard pcard cc-${ccOf(w)}" data-c="${esc(w.id)}">
    <div class="hd">${avatar(w)}<div style="min-width:0"><h3>${esc(w.name)}${w.sample ? `<span class="sample-tag">Sample</span>` : ""}</h3><div class="sub">${esc([ptype(w)?.label || "Project", parentOf(w) ? "for " + parentOf(w).name : "Standalone"].join(" · "))}</div></div>
      ${cd ? `<div class="cd"><b>${cd.n}</b><span>${esc(cd.label)}</span></div>` : ""}</div>
    <div class="ln"><span>${esc(w.status)}</span><span>${esc(w.phase || "")}</span></div>
    ${dl.length ? `<div><div class="ln"><span>Deliverables</span><span><b>${done}</b> / ${dl.length}</span></div><div class="bar"><span style="width:${Math.round(done / dl.length * 100)}%"></span></div></div>` : ""}
    ${ts && ts.state !== "nodata" ? `<div class="ln"><span>${esc(metricLabel(tg))}</span><span>${ts.show(ts.actual)} / ${ts.show(ts.target)}</span></div>` : ""}
    <div class="ln"><span>Dates</span><span>${esc([w.startDate && fmtDate(w.startDate), w.endDate && fmtDate(w.endDate)].filter(Boolean).join(" – ") || "Not set")}</span></div>
    ${warn ? `<div class="flag">${plural(warn, "thing")} need${warn === 1 ? "s" : ""} attention</div>` : ""}
  </button>`;
}

/* pick a client for a new post (kept for old links) */
function renderPick(){ route = {name:"post", id:"", clientId:"", isNew:true}; history.replaceState(route, ""); renderPost(); }

/* =====================================================================
   ADD: new client, project for an existing client, project for a new
   client, or a standalone project
   ===================================================================== */
const MODES = [
  ["client","New client","An account you’ll manage and grow over time. Starts from the client baseline: pillars, weekly schedule, ideas, strategy docs."],
  ["project-existing","Project for an existing client","A campaign, event, series, collab, shoot or holiday promo for a client you already have. It uses that client’s platforms, pillars and follower log."],
  ["project-new","Project for a new client","Add the client and their first project in one go."],
  ["standalone","Standalone project","No client: your own channel, a personal series, a one-off job. It gets its own platforms and follower tracking."]];
function renderNewClient(){
  const mode = route.mode || (route.from ? "client" : null);
  if (!mode) {
    setHeader({eyebrow:"Add", title:"What are you setting up?", back:true});
    $("#view").innerHTML = `<ul class="picker modes">${MODES.map(([k, l, d]) => `<li><button type="button" data-m="${k}"${k === "project-existing" && !D.clients.some(c => !isProject(c)) ? " disabled" : ""}><span class="mi">${k === "client" ? "◎" : k === "standalone" ? "◇" : "▣"}</span><span><b>${l}</b><span class="muted small">${d}</span></span></button></li>`).join("")}</ul>`;
    $$("[data-m]").forEach(b => b.onclick = () => go({name:"newClient", mode:b.dataset.m, parent:route.parent}, {replace:true}));
    return;
  }
  if (mode === "client") return renderClientForm();
  renderProjectForm(mode);
}
const platRows = (sel, handles = {}) => PLATFORM_GROUPS.map(g => `<div class="plat-row"><label class="check"><input type="checkbox" name="pl" value="${esc(g)}" ${sel.includes(g)?"checked":""}>${esc(g)}</label><input type="text" name="h-${esc(g)}" value="${esc(handles[g]||"")}" placeholder="@handle" aria-label="${esc(g)} handle" autocapitalize="off" spellcheck="false" ${sel.includes(g)?"":"disabled"}></div>`).join("");
const colorRow = (id, color) => `<div class="colors" id="${id}">${Array.from({length:8}, (_, i) => `<button type="button" class="cc-${i}" data-col="${i}" aria-label="Color ${i+1}" aria-pressed="${i===color}"></button>`).join("")}</div>`;
function bindColors(id, set){ $$(`#${id} button`).forEach(b => b.onclick = () => { set(Number(b.dataset.col)); dirty = true; $$(`#${id} button`).forEach(x => x.setAttribute("aria-pressed", String(x === b))); }); }
function bindPlats(f){ $$('input[name="pl"]', f).forEach(cb => cb.onchange = () => { f.elements["h-" + cb.value].disabled = !cb.checked; dirty = true; }); }
const readPlats = fd => { const platforms = fd.getAll("pl"); return {platforms, handles:Object.fromEntries(platforms.map(g => [g, (fd.get("h-" + g) || "").trim()]).filter(([, h]) => h))}; };

function renderClientForm(){
  const src = route.from ? C(route.from) : null;
  setHeader({eyebrow: src ? "New client from " + src.name : "New client", title:"Add a client", back:true});
  let color = D.clients.length % 8;
  const defPl = src ? (src.platforms || []) : B.platforms;
  $("#view").innerHTML = `<form class="item-f" id="ncF" data-main novalidate>
    <section class="sec"><h2 class="sec-h">Client</h2><div class="fg">
      <div class="f wide"><label for="nc-name">Business name</label><input id="nc-name" name="name" autocomplete="off" placeholder="e.g. Kache Bar"></div>
      <div class="f"><label for="nc-type">Type</label><select id="nc-type" name="type">${CLIENT_TYPES.map(t => `<option>${t}</option>`).join("")}</select></div>
      <div class="f"><label for="nc-status">Status</label><select id="nc-status" name="status">${CLIENT_STATUSES.slice(0,3).map(t => `<option ${t==="Onboarding"?"selected":""}>${t}</option>`).join("")}</select></div>
      <div class="f"><label for="nc-start">Start date</label><input id="nc-start" name="startDate" type="date" value="${today()}"></div>
      <div class="f wide"><span class="flabel">Color</span>${colorRow("ncColors", color)}</div>
    </div></section>
    <section class="sec"><h2 class="sec-h">Platforms</h2><div class="plats">${platRows(defPl)}</div></section>
    <p class="muted small" style="margin:14px 2px">${src ? `Copies ${esc(src.name)}’s pillars, series, posting schedule and strategy docs, plus the baseline starter ideas. Posts, results and goals aren’t copied.` : `Starts from the client baseline: ${B.pillars.length} content pillars, a ${B.template.length}-slot weekly posting schedule, ${B.ideas.length} starter ideas, and Strategy, Brand guide and Onboarding docs. Change any of it in Setup.`}</p>
    <div class="formbar"><span class="msg" id="ncMsg"></span><button class="btn ghost" type="button" id="ncCancel">Cancel</button><button class="btn primary" type="submit">Create client</button></div></form>`;
  const f = $("#ncF");
  f.addEventListener("input", () => dirty = true);
  bindColors("ncColors", v => color = v); bindPlats(f);
  $("#ncCancel").onclick = () => { dirty = false; history.back(); };
  f.onsubmit = async ev => {
    ev.preventDefault();
    const fd = new FormData(f), name = (fd.get("name") || "").trim();
    if (!name) { $("#ncMsg").textContent = "Give the client a name."; $("#nc-name").focus(); return; }
    const c = await createClient({name, type:fd.get("type"), status:fd.get("status"), startDate:fd.get("startDate"), color, ...readPlats(fd), from:src});
    dirty = false; toast("Client created from the baseline.");
    go({name:"client", id:c.id, sub:"today"}, {replace:true});
  };
  setTimeout(() => $("#nc-name").focus(), 50);
}

function renderProjectForm(mode){
  const clients = D.clients.filter(c => !isProject(c) && c.status !== "Archived").sort(byName);
  const parent0 = mode === "project-existing" ? (C(route.parent) && !isProject(C(route.parent)) ? route.parent : clients[0]?.id) : "";
  setHeader({eyebrow: MODES.find(m => m[0] === mode)[1], title:"New project", back:true});
  let color = D.clients.length % 8, ccolor = (D.clients.length + 3) % 8;
  const tpls = D.templates.slice().sort(byName);
  const t0 = today(), d = k => isoOf(addDays(new Date(), k));
  $("#view").innerHTML = `<form class="item-f" id="npF" data-main novalidate>
    ${mode === "project-new" ? `<section class="sec"><h2 class="sec-h">New client</h2><div class="fg">
      <div class="f wide"><label for="np-cname">Business name</label><input id="np-cname" name="cname" autocomplete="off"></div>
      <div class="f"><label for="np-ctype">Type</label><select id="np-ctype" name="ctype">${CLIENT_TYPES.map(t => `<option>${t}</option>`).join("")}</select></div>
      <div class="f wide"><span class="flabel">Client color</span>${colorRow("npCColors", ccolor)}</div></div>
      <h3 class="sub-h">Platforms</h3><div class="plats">${platRows(B.platforms)}</div></section>` : ""}
    ${mode === "project-existing" ? `<section class="sec"><h2 class="sec-h">Client</h2><div class="f wide"><label for="np-parent">Which client is this for?</label><select id="np-parent" name="parentId">${clients.map(c => `<option value="${esc(c.id)}" ${c.id===parent0?"selected":""}>${esc(c.name)}</option>`).join("")}</select></div>
      <p class="muted small" style="margin:8px 0 0">The project uses this client’s platforms, pillars and follower log, and its posts show on the client’s calendar too.</p></section>` : ""}
    <section class="sec"><h2 class="sec-h">Project</h2><div class="fg">
      <div class="f wide"><label for="np-name">Project name</label><input id="np-name" name="name" autocomplete="off" placeholder="e.g. NYE 2027 promo"></div>
      <div class="f wide"><span class="flabel">Project type</span><div class="ptypes" id="ptypes">${PT().map((t, i) => `<label class="ptype"><input type="radio" name="ptype" value="${t.key}" ${i===0?"checked":""}><span><b>${esc(t.label)}</b><span class="muted small">${esc(t.blurb)}</span></span></label>`).join("")}</div></div>
      ${tpls.length ? `<div class="f wide"><label for="np-tpl">Start from</label><select id="np-tpl" name="templateId"><option value="">The project type’s baseline</option>${tpls.map(x => `<option value="${esc(x.id)}">Your template: ${esc(x.name)} (${esc(PT().find(t => t.key === x.projectType)?.label || "")})</option>`).join("")}</select></div>` : ""}
      <div class="f"><label for="np-start">Start</label><input id="np-start" name="startDate" type="date" value="${t0}"></div>
      <div class="f"><label for="np-launch">Go-live</label><input id="np-launch" name="launchDate" type="date" value="${d(14)}"></div>
      <div class="f"><label for="np-end">End</label><input id="np-end" name="endDate" type="date" value="${d(28)}"></div>
      <div class="f"><label for="np-status">Status</label><select id="np-status" name="status">${PROJECT_STATUSES.slice(0,2).map(s => `<option>${s}</option>`).join("")}</select></div>
      <div class="f wide"><span class="flabel">Color</span>${colorRow("npColors", color)}</div></div>
      <p class="muted small" style="margin:10px 0 0" id="npHint"></p></section>
    ${mode === "standalone" ? `<section class="sec"><h2 class="sec-h">Platforms</h2><div class="plats">${platRows(["Instagram","TikTok"])}</div><p class="muted small" style="margin:10px 0 0">A standalone project keeps its own follower log, so you can see how it performed.</p></section>` : ""}
    <div class="formbar"><span class="msg" id="npMsg"></span><button class="btn ghost" type="button" id="npCancel">Cancel</button><button class="btn primary" type="submit">Create project</button></div></form>`;
  const f = $("#npF");
  f.addEventListener("input", () => dirty = true);
  bindColors("npColors", v => color = v); if ($("#npCColors")) bindColors("npCColors", v => ccolor = v); bindPlats(f);
  const hint = () => {
    const tplId = $("#np-tpl")?.value, tpl = tplId && D.templates.find(x => x.id === tplId);
    const t = PT().find(x => x.key === (tpl ? tpl.projectType : f.elements.ptype.value));
    if (tpl) { $$('input[name="ptype"]', f).forEach(r => { r.checked = r.value === tpl.projectType; r.disabled = true; }); }
    else $$('input[name="ptype"]', f).forEach(r => r.disabled = false);
    const src = tpl || t;
    $("#npHint").textContent = `Starts with ${plural((src.deliverables||[]).length, "deliverable")} dated from your start and go-live dates, ${plural((src.targets||[]).length, "target")}, ${plural((src.ideas||[]).length, "starter idea")}, a project brief and ${tpl ? "the template’s documents" : (/^[aeiou]/i.test(t.extra.title) ? "an " : "a ") + t.extra.title.toLowerCase()}.`;
  };
  f.addEventListener("change", hint); hint();
  $("#npCancel").onclick = () => { dirty = false; history.back(); };
  f.onsubmit = async ev => {
    ev.preventDefault();
    const fd = new FormData(f), name = (fd.get("name") || "").trim(), msg = $("#npMsg");
    if (mode === "project-new" && !(fd.get("cname") || "").trim()) { msg.textContent = "Give the client a name."; $("#np-cname").focus(); return; }
    if (mode === "project-existing" && !fd.get("parentId")) { msg.textContent = "Choose a client."; return; }
    if (!name) { msg.textContent = "Give the project a name."; $("#np-name").focus(); return; }
    const [s0, l0, e0] = ["startDate","launchDate","endDate"].map(k => fd.get(k));
    if ((l0 && s0 && l0 < s0) || (e0 && (l0 || s0) && e0 < (l0 || s0))) { msg.textContent = "Dates go start → go-live → end."; return; }
    let parentId = fd.get("parentId") || "";
    if (mode === "project-new") { const c = await createClient({name:fd.get("cname").trim(), type:fd.get("ctype"), status:"Onboarding", startDate:today(), color:ccolor, ...readPlats(fd)}); parentId = c.id; }
    const tplId = fd.get("templateId") || "", tpl = tplId && D.templates.find(x => x.id === tplId);
    const w = await createProject({name, parentId, projectType: tpl ? tpl.projectType : (fd.get("ptype") || "campaign"), templateId:tplId, startDate:s0, launchDate:l0, endDate:e0, status:fd.get("status"), color,
      ...(mode === "standalone" ? readPlats(fd) : {})});
    dirty = false; toast(mode === "project-new" ? "Client and project created." : "Project created.");
    go({name:"client", id:w.id, sub:"today"}, {replace:true});
  };
  setTimeout(() => (mode === "project-new" ? $("#np-cname") : $("#np-name")).focus(), 50);
}

async function createClient(fields){
  const sub = s => String(s).replace(/\{\{name\}\}/g, fields.name);
  const platforms = fields.platforms || [];
  const fmts = platforms.flatMap(g => FORMATS[g] || []);
  const src = fields.from;
  const template = (src ? src.template || [] : B.template).filter(s => fmts.includes(s.platform)).map(s => ({...s}));
  const c = await save("clients", {id:uid(), kind:"client", name:fields.name, type:fields.type || "", status:fields.status || "Active", startDate:fields.startDate || today(), color:fields.color ?? 0,
    platforms, handles:fields.handles || {}, contactName:"", contactEmail:"", contactPhone:"", website:"", location:"", notes:"",
    pillars:[...(src ? src.pillars || [] : B.pillars)], series:[...(src ? src.series || [] : B.series)], template, goals:[], baselineVersion:B.version, sample:!!fields.sample});
  for (const x of B.ideas) await save("ideas", {id:uid(), clientId:c.id, pillar: src && !(c.pillars||[]).includes(x.pillar) ? "" : x.pillar, title:sub(x.title), format:x.format, hook:sub(x.hook), notes:"", used:0});
  const srcDocs = src ? docsOf(src.id) : [];
  const swap = t => src ? String(t).split(src.name).join(fields.name) : t;
  if (srcDocs.length) for (const d of srcDocs) await save("docs", {id:uid(), clientId:c.id, key:d.key, title:d.title, markdown:swap(d.markdown)});
  else for (const d of B.docs) await save("docs", {id:uid(), clientId:c.id, key:d.key, title:d.title, markdown:sub(d.markdown)});
  return c;
}
/* a new project from its type's baseline or from one of your saved templates */
async function createProject(f){
  const parent = f.parentId ? C(f.parentId) : null;
  const tpl = f.templateId ? D.templates.find(x => x.id === f.templateId) : null;
  const type = PT().find(t => t.key === f.projectType) || PT()[0];
  const src = tpl || type;
  const platforms = parent ? [...(parent.platforms || [])] : (f.platforms || []);
  const fmts = platforms.flatMap(g => FORMATS[g] || []);
  const w = await save("clients", {id:uid(), kind:"project", parentId: parent ? parent.id : "", projectType:type.key, name:f.name, status:f.status || "Planning", phase:"Pre-production",
    startDate:f.startDate || today(), launchDate:f.launchDate || "", endDate:f.endDate || "", color:f.color ?? 0,
    platforms, handles: parent ? {...(parent.handles || {})} : (f.handles || {}), pillars:[...((tpl && tpl.pillars) || (parent ? parent.pillars : B.pillars) || [])], series: parent ? [...(parent.series || [])] : [],
    template:(src.slots || []).filter(s => fmts.includes(s.platform)).map(s => ({...s})),
    targets:(src.targets || []).map(t => ({id:uid(), metric:t.metric, label:t.label || "", target:t.target, actual:null})),
    goals:[], notes:"", templateFrom: tpl ? tpl.id : "", sample:!!f.sample});
  const vars = projVars(w), sub = x => fillVars(x, vars);
  const base = from => from === "launch" ? (w.launchDate || w.startDate) : from === "end" ? (w.endDate || w.launchDate || w.startDate) : w.startDate;
  for (const x of (src.deliverables || [])) { const b = base(x.from); await save("deliverables", {id:uid(), clientId:w.id, name:sub(x.name), format:x.format || "", due: b ? isoOf(addDays(dateOf(b), Number(x.days) || 0)) : "", status:"To do", link:"", notes:""}); }
  for (const x of (src.ideas || [])) await save("ideas", {id:uid(), clientId:w.id, pillar:(w.pillars || []).includes(x.pillar) ? x.pillar : "", title:sub(x.title), format:x.format || "", hook:sub(x.hook), notes:sub(x.notes || ""), used:0});
  const docs = tpl ? tpl.docs : [{key:"brief", title:"Brief", markdown:window.CHQ_BRIEF}, type.extra];
  for (const d of docs) await save("docs", {id:uid(), clientId:w.id, key:d.key, title:d.title, markdown:sub(d.markdown)});
  return w;
}

/* =====================================================================
   CLIENT WORKSPACE: the same baseline window for every client
   ===================================================================== */
const SUBS = [["today","Today"],["calendar","Calendar"],["ideas","Ideas"],["results","Results"],["strategy","Strategy"],["setup","Setup"]];
const PSUBS = [["today","Overview"],["calendar","Calendar"],["deliverables","Deliverables"],["ideas","Ideas"],["results","Results"],["strategy","Brief"],["setup","Setup"]];
const subsFor = w => isProject(w) ? PSUBS : SUBS;
let weekOffset = 0, calMode = "month";
let calMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
let lastWs = null;

function renderClient(){
  const c = C(route.id);
  if (!c) { route = {name:"clients"}; history.replaceState(route, ""); return renderClients(); }
  if (lastWs !== c.id) { lastWs = c.id; docKey = isProject(c) ? "brief" : "strategy"; }
  const subs = subsFor(c);
  const sub = subs.some(x => x[0] === route.sub) ? route.sub : "today";
  const others = liveClients();
  if (!others.find(x => x.id === c.id)) others.push(c);
  const par = parentOf(c);
  const eyebrow = isProject(c) ? ["Project", ptype(c)?.label, par ? par.name : "Standalone", CLOSED.has(c.status) ? c.status : ""].filter(Boolean).join(" · ")
    : [c.type, c.status !== "Active" ? c.status : ""].filter(Boolean).join(" · ") || "Client";
  const opts = list => list.map(o => `<option value="${esc(o.id)}" ${o.id===c.id?"selected":""}>${esc(wsLabel(o))}</option>`).join("");
  setHeader({eyebrow, titleHTML: avatar(c) + esc(c.name), back:true,
    actions: others.length > 1 && isWide() ? `<select class="switch" id="swC" aria-label="Switch client or project"><optgroup label="Clients">${opts(others.filter(o => !isProject(o)))}</optgroup><optgroup label="Projects">${opts(others.filter(isProject))}</optgroup></select>` : ""});
  if ($("#swC")) $("#swC").onchange = e => go({name:"client", id:e.target.value, sub:"today"});
  $("#view").innerHTML = `${par ? `<p class="crumb"><button class="linkbtn" type="button" id="toParent">${avatar(par)}${esc(par.name)}</button> › ${esc(c.name)}</p>` : ""}<div class="plan-nav${subs.length > 6 ? " n7" : ""}" role="tablist" aria-label="${esc(c.name)}">${subs.map(([k,l]) => `<button type="button" role="tab" data-sub="${k}" aria-selected="${sub===k}">${l}</button>`).join("")}</div><div id="planBody"></div>`;
  if ($("#toParent")) $("#toParent").onclick = () => go({name:"client", id:par.id, sub:"today"});
  $$(".plan-nav button").forEach(b => b.onclick = () => go({name:"client", id:c.id, sub:b.dataset.sub}, {replace:true}));
  const proj = isProject(c);
  ({today: proj ? renderOverview : renderToday, calendar:renderCalendar, deliverables:renderDeliverables, ideas:renderIdeas, results:renderResults, strategy:renderStrategy, setup: proj ? renderProjectSetup : renderSetup}[sub] || renderToday)(c);
}

/* shared: weekly follower log (clients and standalone projects) */
function logForm(c){
  const plats = c.platforms || [], ll = lastLogDate(c.id);
  return plats.length ? `<form class="logf" id="logF">${plats.map(g => `<label>${esc(g)}<input type="number" inputmode="numeric" min="0" name="${esc(g)}" placeholder="${esc(latestM(c.id, g) ? String(latestM(c.id, g).followers) : "Followers")}"></label>`).join("")}
      <button class="btn small primary" type="submit">Log</button></form>
    <p class="muted small" style="margin:6px 0 0">${ll ? `Last logged ${esc(fmtDate(ll))}. ` : ""}Log once a week, same day each week.</p>` : `<p class="muted small">Turn on platforms in Setup to log followers.</p>`;
}
function bindLog(c, rerender){
  if (!$("#logF")) return;
  $("#logF").onsubmit = async ev => {
    ev.preventDefault();
    const fd = new FormData(ev.target), t = today(); let n = 0;
    for (const g of (c.platforms || [])) {
      const v = num(fd.get(g)); if (v == null) continue;
      const ex = D.metrics.find(m => m.clientId === c.id && m.platform === g && m.date === t);
      await save("metrics", {...(ex || {id:uid(), clientId:c.id, platform:g, date:t}), followers:v}); n++;
    }
    if (!n) { $("input", ev.target)?.focus(); return; }
    toast(`Logged ${plural(n, "platform")}.`); rerender();
  };
}
function weekBlock(c, days){
  const t = today();
  return days.map(d => {
    const ds = isoOf(d);
    const rows = weekRows(c, ds).map(r => r.type === "open"
      ? `<li class="slot open"><span class="tm">${esc(fmtTime(r.slot.time))}</span><span class="what"><span class="ti">${esc(r.slot.slot || r.slot.platform)}</span><span class="meta">${esc(r.slot.platform)} · open slot</span></span>
        <button class="btn small ghost" type="button" data-fill='${esc(JSON.stringify({postDate:ds, time:r.slot.time, platform:r.slot.platform}))}'>Fill</button></li>`
      : postRow(c, r.post, r.time));
    return `<section class="day${ds===t?" is-today":""}"><h3>${DOW[d.getDay()]} <span class="muted">${d.toLocaleDateString(undefined,{month:"short", day:"numeric"})}</span></h3>
      ${rows.length ? `<ul class="slots">${rows.join("")}</ul>` : `<p class="muted none">Nothing planned.</p>`}</section>`;
  }).join("");
}
function targetRows(w){
  const tg = w.targets || [];
  if (!tg.length) return `<p class="muted small">No targets yet. Add them in <button class="linkbtn" type="button" data-sub="setup">Setup</button>.</p>`;
  return tg.map(x => { const s = targetState(w, x);
    const word = {reached:`<b class="ok">Reached</b>`, ontrack:`<b class="ok">On track</b>`, behind:`<b class="warn">Behind</b>`, pending:`<span class="muted">${s.actual ? Math.round(s.progress*100) + "% before go-live" : "Counts from go-live"}${w.launchDate ? " (" + esc(shortDate(w.launchDate)) + ")" : ""}</span>`, nodata: x.metric === "custom" ? `<span class="muted">Enter the actual in Results</span>` : `<span class="muted">No numbers yet</span>`}[s.state];
    return `<div class="tg-row"><div class="ln"><span>${esc(metricLabel(x))}</span><span><b>${s.show(s.actual)}</b> / ${s.show(s.target)}</span></div>
      <div class="bar"><span style="width:${Math.round(s.progress*100)}%"></span></div><p class="small" style="margin:3px 0 0">${word}</p></div>`; }).join("");
}

/* ---------- Project overview ---------- */
function renderOverview(w){
  const body = $("#planBody"), t = today();
  const par = parentOf(w);
  const mon = addDays(mondayOf(new Date()), weekOffset * 7);
  const days = Array.from({length:7}, (_, i) => addDays(mon, i));
  const cd = countdown(w);
  const dl = delivOf(w.id), done = dl.filter(x => x.status === "Delivered").length;
  const open = dl.filter(x => x.status !== "Delivered").slice(0, 5);
  const attn = attention(w);
  const fFrom = w.startDate || t, fTo = w.endDate && w.endDate < t ? w.endDate : t;
  const gained = followersGained(w, fFrom, fTo);
  const label = weekOffset === 0 ? "This week" : weekOffset === 1 ? "Next week" : weekOffset === -1 ? "Last week" : "Week of " + mon.toLocaleDateString(undefined,{month:"short", day:"numeric"});
  const counts = Object.fromEntries(STATUSES.map(s => [s, 0])); postsOf(w.id).filter(p => !isShoot(p)).forEach(p => counts[p.status] = (counts[p.status]||0) + 1);
  body.innerHTML = `<div class="today">
    <div class="today-side">
      <div class="card o1"><div class="proj-top">${cd ? `<div class="cd big"><b>${cd.n}</b><span>${esc(cd.label)}</span></div>` : ""}
        <dl class="dates"><dt>Start</dt><dd>${esc(fmtDate(w.startDate) || "—")}</dd><dt>Go-live</dt><dd>${esc(fmtDate(w.launchDate) || "—")}</dd><dt>End</dt><dd>${esc(fmtDate(w.endDate) || "—")}</dd></dl></div>
        <div class="label" style="margin-top:12px">Phase</div>
        <div class="phases" role="group" aria-label="Phase">${PHASES.map(p => `<button type="button" data-phase="${esc(p)}" aria-pressed="${w.phase===p}">${esc(p)}</button>`).join("")}</div>
        <p class="muted small" style="margin:8px 0 0">${esc(w.status)}${par ? ` · for <button class="linkbtn" type="button" id="ovParent">${esc(par.name)}</button>` : " · Standalone"}</p></div>
      ${attn.length ? `<div class="card o3"><div class="label">Needs attention</div><ul class="ins" style="margin-top:8px">${attn.map(a => `<li class="t-${a.tone}">${a.id || a.sub ? `<button class="linkbtn" type="button" ${a.id ? `data-item="${esc(a.id)}"` : `data-sub="${esc(a.sub)}"`}>${a.text}</button>` : a.text}</li>`).join("")}</ul></div>` : ""}
      <div class="card o2"><div class="label">Deliverables</div>
        ${dl.length ? `<div class="ln" style="margin-top:6px"><span><b>${done}</b> of ${dl.length} delivered</span><span>${Math.round(done / dl.length * 100)}%</span></div><div class="bar"><span style="width:${Math.round(done / dl.length * 100)}%"></span></div>
          <ul class="mini-list">${open.map(x => `<li><span class="${x.due && x.due < t ? "warn" : ""}">${esc(x.due ? shortDate(x.due) : "No date")}</span><b>${esc(x.name)}</b>${statusPill(x.status)}</li>`).join("")}</ul>` : `<p class="muted small">No deliverables yet.</p>`}
        <p style="margin:8px 0 0"><button class="linkbtn small" type="button" data-sub="deliverables">All deliverables</button></p></div>
      <div class="card o4"><div class="label">Targets</div><div style="margin-top:6px">${targetRows(w)}</div></div>
      <div class="card goal o5"><div class="label">Followers</div>
        ${gained != null ? `<div class="goal-n"><span class="big">${gained >= 0 ? "+" : ""}${fmtN(gained)}</span><span class="muted"> since ${esc(fmtDate(fFrom))}</span></div>` : ""}
        ${par ? `<p class="muted small">Counted from ${esc(par.name)}’s follower log. <button class="linkbtn" type="button" id="ovLog">Log followers there</button>.</p>` : logForm(w)}</div>
      <div class="card o5"><div class="label">Pipeline</div><div class="pipe">${STATUSES.filter(s => s !== "Idea").map(s => `<div><b>${counts[s]||0}</b><span>${s}</span></div>`).join("")}</div></div>
    </div>
    <div class="today-main">
      <div class="wk-head"><h2>${label}</h2><div class="btnrow">
        <button class="btn small ghost" type="button" id="wkPrev" aria-label="Previous week">‹</button>
        ${weekOffset ? `<button class="btn small ghost" type="button" id="wkNow">This week</button>` : ""}
        <button class="btn small ghost" type="button" id="wkNext" aria-label="Next week">›</button>
        <button class="btn small" type="button" id="addPost">Plan a post</button></div></div>
      <div class="week">${weekBlock(w, days)}</div>
    </div></div>`;
  $("#wkPrev").onclick = () => { weekOffset--; renderOverview(w); };
  $("#wkNext").onclick = () => { weekOffset++; renderOverview(w); };
  if ($("#wkNow")) $("#wkNow").onclick = () => { weekOffset = 0; renderOverview(w); };
  $("#addPost").onclick = () => go({name:"post", id:"", clientId:w.id, isNew:true});
  if ($("#ovParent")) $("#ovParent").onclick = () => go({name:"client", id:par.id, sub:"today"});
  if ($("#ovLog")) $("#ovLog").onclick = () => go({name:"client", id:par.id, sub:"today"});
  $$("[data-phase]", body).forEach(b => b.onclick = async () => {
    w.phase = b.dataset.phase;
    if (w.phase === "Live" && w.status === "Planning") w.status = "Active";
    await save("clients", w); renderOverview(w);
  });
  $$("[data-fill]", body).forEach(b => b.onclick = () => go({name:"post", id:"", clientId:w.id, isNew:true, preset:JSON.parse(b.dataset.fill)}));
  $$("[data-item]", body).forEach(b => b.onclick = () => openPost(b.dataset.item));
  $$("[data-sub]", body).forEach(b => b.onclick = () => go({name:"client", id:w.id, sub:b.dataset.sub}, {replace:true}));
  bindLog(w, () => renderOverview(w));
}

/* ---------- Deliverables ---------- */
let delivShow = "open";
function renderDeliverables(w){
  const body = $("#planBody"), t = today();
  const all = delivOf(w.id);
  const list = all.filter(x => delivShow === "all" || x.status !== "Delivered");
  const done = all.filter(x => x.status === "Delivered").length;
  const fm = formatsOf(w);
  body.innerHTML = `<div class="res-tools">
      <div class="seg mini" role="group" aria-label="Show"><button type="button" data-show="open" aria-pressed="${delivShow==="open"}">Open</button><button type="button" data-show="all" aria-pressed="${delivShow==="all"}">All</button></div>
      <span class="muted small">${done} of ${all.length} delivered</span><span style="flex:1"></span>
      <details class="add-idea"><summary class="btn small primary">Add a deliverable</summary>
        <form id="dlF" class="fg" style="margin-top:10px">
          <div class="f wide"><label for="d-name">Name</label><input id="d-name" name="name" required placeholder="e.g. Recap Reel 30s"></div>
          <div class="f"><label for="d-format">Format</label><input id="d-format" name="format" list="dlFormats" placeholder="Instagram Reel"><datalist id="dlFormats">${fm.concat(["Photos","Video 9:16","Design","Report"]).map(x => `<option value="${esc(x)}">`).join("")}</datalist></div>
          <div class="f"><label for="d-due">Due</label><input id="d-due" name="due" type="date"></div>
          <div class="f wide"><button class="btn primary" type="submit">Save</button></div></form></details></div>
    ${all.length ? `<div class="bar" style="margin-bottom:12px"><span style="width:${Math.round(done / Math.max(1, all.length) * 100)}%"></span></div>` : ""}
    ${list.length ? `<ul class="dl-list">${list.map(x => `<li class="dl${x.status === "Delivered" ? " done" : ""}${x.due && x.due < t && x.status !== "Delivered" ? " late" : ""}" data-id="${esc(x.id)}">
        <div class="dl-main"><input class="dl-name" value="${esc(x.name)}" aria-label="Name"><span class="muted small">${esc(x.format || "")}</span></div>
        <label class="dl-f">Due<input type="date" data-k="due" value="${esc(x.due || "")}"></label>
        <label class="dl-f">Status<select data-k="status">${DELIV_STATUSES.map(s => `<option ${s===x.status?"selected":""}>${s}</option>`).join("")}</select></label>
        <label class="dl-f wide">Link<input type="url" data-k="link" value="${esc(x.link || "")}" placeholder="Delivery or asset link"></label>
        <div class="btnrow dl-act">${safeURL(x.link) ? `<a class="btn small ghost" href="${esc(safeURL(x.link))}" target="_blank" rel="noopener">Open</a>` : ""}<button class="btn small ghost" type="button" data-plan>Plan a post</button><button class="btn small ghost danger" type="button" data-del aria-label="Delete deliverable">Delete</button></div></li>`).join("")}</ul>`
      : `<div class="empty"><p>${all.length ? "Everything is delivered." : "No deliverables yet. Add each asset the project owes: posts, photo sets, edits, reports."}</p></div>`}`;
  $$("[data-show]", body).forEach(b => b.onclick = () => { delivShow = b.dataset.show; renderDeliverables(w); });
  $("#dlF").onsubmit = async ev => {
    ev.preventDefault(); const d = Object.fromEntries(new FormData(ev.target).entries());
    if (!d.name.trim()) return;
    await save("deliverables", {id:uid(), clientId:w.id, name:d.name.trim(), format:d.format, due:d.due, status:"To do", link:"", notes:""});
    toast("Deliverable added."); renderDeliverables(w);
  };
  $$(".dl", body).forEach(li => {
    const x = D.deliverables.find(r => r.id === li.dataset.id);
    const upd = async (k, v, redraw) => { x[k] = v; if (k === "status" && v === "Delivered") x.deliveredAt = today(); await save("deliverables", x); if (redraw) renderDeliverables(w); };
    $(".dl-name", li).onchange = e => e.target.value.trim() && upd("name", e.target.value.trim());
    $$("[data-k]", li).forEach(i => i.onchange = () => upd(i.dataset.k, i.value, i.dataset.k !== "link"));
    $("[data-plan]", li).onclick = () => {
      const f = x.format || "", plat = fm.find(p => f && p.toLowerCase() === f.toLowerCase()) || fm.find(p => /reel/i.test(f) ? /Reel/.test(p) : /carousel/i.test(f) ? /Carousel/.test(p) : /stor/i.test(f) ? /Story/.test(p) : /tiktok/i.test(f) ? /TikTok/.test(p) : false) || fm[0] || "Shoot";
      go({name:"post", id:"", clientId:w.id, isNew:true, preset:{title:x.name, platform:plat, postDate:x.due || "", status:"Planned"}});
    };
    $("[data-del]", li).onclick = async () => { const keep = await remove("deliverables", x.id); renderDeliverables(w); toast("Deliverable deleted.", {label:"Undo", run: async () => { await save("deliverables", keep); renderDeliverables(w); }}); };
  });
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
  const projs = projectsOf(c.id).filter(isLiveStatus);
  const ins = insights(c).slice(0, 3);
  const attn = attention(c);

  const weekHTML = weekBlock(c, days);

  const shoot = postsOf(c.id).filter(p => isShoot(p) && p.shootDate >= t && p.status !== "Posted").sort((a,b) => a.shootDate.localeCompare(b.shootDate))[0];
  const counts = Object.fromEntries(STATUSES.map(s => [s, 0])); postsOf(c.id).filter(p => !isShoot(p)).forEach(p => counts[p.status] = (counts[p.status]||0) + 1);
  const label = weekOffset === 0 ? "This week" : weekOffset === 1 ? "Next week" : weekOffset === -1 ? "Last week" : "Week of " + mon.toLocaleDateString(undefined,{month:"short", day:"numeric"});

  body.innerHTML = `<div class="today">
    <div class="today-side">
      <div class="card goal o1">${goalHTML}
        ${logForm(c)}</div>
      <div class="card o2"><div class="label">Projects</div>
        ${projs.length ? `<ul class="mini-list proj">${projs.map(p => { const cd = countdown(p); return `<li><button class="linkbtn" type="button" data-ws="${esc(p.id)}">${esc(p.name)}</button><span class="muted small">${esc([ptype(p)?.label, p.phase, cd ? cd.n + " " + cd.label : ""].filter(Boolean).join(" · "))}</span></li>`; }).join("")}</ul>` : `<p class="muted small" style="margin:4px 0 8px">No active projects. Campaigns, events, holiday promos and shoots for ${esc(c.name)} go here.</p>`}
        <button class="btn small" type="button" id="newProj" style="margin-top:8px">New project</button></div>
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
  bindLog(c, () => renderToday(c));
  $("#newProj").onclick = () => go({name:"newClient", mode:"project-existing", parent:c.id});
  $$("[data-ws]", body).forEach(b => b.onclick = () => go({name:"client", id:b.dataset.ws, sub:"today"}));
}
function postRow(c, p, time, who){
  const shoot = isShoot(p);
  return `<li class="slot${shoot ? " shoot" : ""}${who ? " cc-" + ccOf(who) : ""}"><span class="tm">${esc(fmtTime(time) || (shoot ? "Shoot" : ""))}</span>
    <button class="what" type="button" data-item="${esc(p.id)}">${who ? "" : pillarDot(c, p.pillar)}<span class="ti">${esc(p.title)}</span><span class="meta">${who ? `<span class="who">${esc(who.name)}</span> · ` : ""}${esc(shoot ? "Shoot day" + (p.location ? " · " + p.location : "") : p.platform)}${p.projectId && p.projectId !== c.id && C(p.projectId) ? ` · <span class="pj">${esc(C(p.projectId).name)}</span>` : ""}${p.series ? " · " + esc(p.series) : ""}</span></button>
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
    hook:"", shotList:"", script:"", caption:"", hashtags:"", assets:"", approval:"", notes:"", link:"", cta:"", ideaId: fromIdea || ""}, preset);
  const shoot = isShoot(p);
  const clientChoices = liveClients().concat(c && CLOSED.has(c.status) ? [c] : []);
  const chOpts = list => list.map(x => `<option value="${esc(x.id)}" ${c && x.id === c.id ? "selected" : ""}>${esc(wsLabel(x))}</option>`).join("");
  setHeader({eyebrow: (c ? wsLabel(c) : "Choose a client or project") + (existing ? (shoot ? " · Shoot day" : " · Post planner") : " · Plan a post"), title: p.title || (shoot ? "New shoot" : "New post"), back:true});
  const opt = (list, val, blank) => (blank != null ? `<option value="">${blank}</option>` : "") + list.map(o => `<option ${o===val?"selected":""}>${esc(o)}</option>`).join("");
  const sections = [["pl-idea","Idea"],["pl-dates","Dates"],["pl-shots","Shot list"],["pl-copy","Script & caption"],["pl-approve","Assets & approval"],["pl-results","Results"]];
  $("#view").innerHTML = `<form class="item-f planner" id="itF" data-main novalidate>
    <div class="editor"><nav class="steps" aria-label="Sections">${sections.map(([id,l],i) => `<a href="#${id}"><span class="k">${i+1}</span>${l}</a>`).join("")}</nav>
    <div class="pl-body">
    <section class="sec" id="pl-idea"><h2 class="sec-h">Content idea</h2>
      <div class="fg">
        <div class="f wide"><label for="i-client">Client / project</label><select id="i-client" name="clientId">${c ? "" : `<option value="" selected disabled>Choose a client or project</option>`}<optgroup label="Clients">${chOpts(clientChoices.filter(x => !isProject(x)))}</optgroup>${clientChoices.some(isProject) ? `<optgroup label="Projects">${chOpts(clientChoices.filter(isProject).sort((a,b) => wsLabel(a).localeCompare(wsLabel(b))))}</optgroup>` : ""}</select></div>
        <div class="f wide"><label for="i-title">Title</label><input id="i-title" name="title" value="${esc(p.title)}" placeholder="e.g. Friday night in 30 seconds" autocomplete="off"></div>
        <div class="f"><label for="i-platform">Platform</label><select id="i-platform" name="platform"></select></div>
        <div class="f"><label for="i-status">Status</label><select id="i-status" name="status">${opt(STATUSES, p.status)}</select></div>
        <div class="f"><label for="i-pillar">Pillar</label><select id="i-pillar" name="pillar"></select></div>
        <div class="f"><label for="i-series">Series</label><input id="i-series" name="series" list="seriesList" value="${esc(p.series)}" autocomplete="off"><datalist id="seriesList"></datalist></div>
        <div class="f wide"><label for="i-idea">From idea</label><select id="i-idea" name="ideaId"></select></div>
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
        <div class="f"><label for="i-cta">Call to action</label><select id="i-cta" name="cta"><option value="">None</option>${CTAS.concat(p.cta && !CTAS.includes(p.cta) ? [p.cta] : []).map(x => `<option ${x===p.cta?"selected":""}>${esc(x)}</option>`).join("")}</select></div>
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
    const idv = $("#i-idea").value || p.ideaId, ids = c ? ideasOf(c.id).slice().sort((a,b) => (a.title||"").localeCompare(b.title||"")) : [];
    const cur = idv && !ids.find(i => i.id === idv) ? D.ideas.find(i => i.id === idv) : null;
    $("#i-idea").innerHTML = `<option value="">None</option>` + ids.concat(cur ? [cur] : []).map(i => `<option value="${esc(i.id)}" ${i.id===idv?"selected":""}>${esc(i.title)}</option>`).join("");
    $("#eyebrow").textContent = (c ? wsLabel(c) : "Choose a client or project") + (existing ? (shoot ? " · Shoot day" : " · Post planner") : " · Plan a post");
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
    if (!c) { $("#itMsg").textContent = "Choose a client or project."; $("#i-client").focus(); return; }
    if (!data.title.trim()) { $("#itMsg").textContent = "Give it a title."; $("#i-title").focus(); return; }
    // a project's post also belongs to its client, so it fills the client's slots and counts in its results
    data.clientId = parentOf(c) ? parentOf(c).id : c.id;
    data.projectId = isProject(c) ? c.id : "";
    Object.assign(p, data, {title:data.title.trim()});
    for (const [k] of NUMS) p[k] = num(data[k]);
    await save("posts", p); dirty = false; setKV("lastClient", c.id);
    toast(existing ? "Saved." : `Added to ${wsLabel(c)}.`);
    history.length > 1 ? history.back() : go({name:"client", id:c.id, sub:"today"});
  };
  if (focus === "results") setTimeout(() => $("#pl-results")?.scrollIntoView({block:"start"}), 50);
}

/* ---------- Ideas ---------- */
let ideaFilter = "", ideaQ = "", ideaSort = "unused";
function renderIdeas(c){
  const body = $("#planBody");
  const pillars = (c.pillars || []).filter(Boolean);
  if (ideaFilter && !pillars.includes(ideaFilter)) ideaFilter = "";
  body.innerHTML = `<div class="ideas-top">
      <input class="field-s" id="iq" type="search" placeholder="Search ideas" aria-label="Search ideas" value="${esc(ideaQ)}">
      <select class="field-s" id="isort" aria-label="Sort ideas" style="flex:0 1 190px"><option value="unused" ${ideaSort==="unused"?"selected":""}>Unused first</option><option value="best" ${ideaSort==="best"?"selected":""}>Best results first</option></select>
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
      .sort(ideaSort === "best"
        ? (a,b) => ((ideaPerf(b.id).avgEr ?? -1) - (ideaPerf(a.id).avgEr ?? -1)) || (ideaTimes(b) - ideaTimes(a))
        : (a,b) => ((ideaTimes(a)?1:0) - (ideaTimes(b)?1:0)) || ((pillars.indexOf(a.pillar)+1||99) - (pillars.indexOf(b.pillar)+1||99)));
    const perfLine = i => { const f = ideaPerf(i.id), n = ideaTimes(i);
      if (f.scored) return `<p class="iperf"><b>${pct(f.avgEr)}</b> avg engagement · ${plural(f.posted, "post")} · ${fmtN(f.reach)} reach${f.best ? ` · best: <button class="linkbtn" type="button" data-item="${esc(f.best.id)}">${esc(f.best.title)}</button>` : ""}</p>`;
      if (f.posted) return `<p class="iperf muted">Posted ${plural(f.posted, "time")}. Add the results to see how it did.</p>`;
      return n ? `<p class="iperf muted">Scheduled ${n}×, not posted yet.</p>` : ""; };
    $("#ideaList").innerHTML = list.length ? list.map(i => `<li class="idea ${pillarIdx(c, i.pillar)}" data-id="${esc(i.id)}">
      <div class="ib"><h3>${esc(i.title)}</h3>${i.hook ? `<p class="hook">“${esc(i.hook)}”</p>` : ""}<p class="muted small">${esc([i.format, i.notes].filter(Boolean).join(" — "))}</p>
        ${perfLine(i)}<div class="im">${pillarDot(c, i.pillar)}<span>${esc(i.pillar || "No pillar")}</span>${ideaTimes(i) ? `<span class="used">Used ${ideaTimes(i)}×</span>` : ""}</div></div>
      <div class="ia btnrow"><button class="btn small" type="button" data-sched>Schedule</button><button class="btn small ghost danger" type="button" data-del aria-label="Delete idea">Delete</button></div></li>`).join("") : `<li class="muted" style="padding:16px 4px">No ideas match.</li>`;
    $$("#ideaList [data-item]").forEach(b => b.onclick = () => openPost(b.dataset.item));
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
  $("#isort").onchange = e => { ideaSort = e.target.value; draw(); };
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
  const proj = isProject(c), per = proj ? 0 : resPeriod;
  const inPeriod = p => p.postDate && daysBetween(p.postDate, t) >= 0 && (per === 0 || daysBetween(p.postDate, t) < per);
  const posted = postsOf(c.id).filter(p => !isShoot(p) && p.status === "Posted" && (!resPlat || groupOf(p.platform) === resPlat)).sort((a,b) => (b.postDate||"").localeCompare(a.postDate||""));
  const period = posted.filter(inPeriod);
  const scored = period.filter(p => erOf(p) != null);
  const reach = period.reduce((s, p) => s + (num(p.reach) || num(p.views) || 0), 0);
  const plats = c.platforms || [];
  const since = per ? isoOf(addDays(dateOf(t), -per)) : null;
  const pFrom = c.startDate || t, pTo = c.endDate && c.endDate < t ? c.endDate : t;
  const gained = proj ? followersGained(c, pFrom, pTo) : plats.filter(g => !resPlat || g === resPlat).reduce((s, g) => { const l = latestM(c.id, g); const s0 = since ? (valueAt(c.id, g, since) || mOf(c.id, g)[0]) : mOf(c.id, g)[0]; return l && s0 ? s + (num(l.followers) - num(s0.followers)) : s; }, 0);
  const ins = insights(c);
  const top = scored.slice().sort((a,b) => erOf(b) - erOf(a)).slice(0, 5);
  const byPillar = {}; scored.forEach(p => { const k = p.pillar || "No pillar"; (byPillar[k] = byPillar[k] || []).push(erOf(p)); });
  body.innerHTML = `<div class="res-tools">
      ${proj ? `<span class="muted small">Whole project${c.startDate ? ": " + esc(fmtDate(c.startDate)) + " – " + esc(c.endDate ? fmtDate(c.endDate) : "now") : ""}</span>` : `<div class="seg mini" role="group" aria-label="Period">${[[30,"30 days"],[90,"90 days"],[0,"All"]].map(([v,l]) => `<button type="button" data-per="${v}" aria-pressed="${resPeriod===v}">${l}</button>`).join("")}</div>`}
      <select class="field-s" id="rPlat" aria-label="Platform" style="width:auto;min-height:36px;padding:6px 10px"><option value="">All platforms</option>${plats.map(g => `<option ${g===resPlat?"selected":""}>${esc(g)}</option>`).join("")}</select>
      <span style="flex:1"></span>
      <button class="btn small" type="button" id="rCsv">Import CSV</button>
      <button class="btn small" type="button" id="rReport">${proj ? "Wrap report" : "Monthly report"}</button>
      <button class="btn small primary" type="button" id="rLog">Log a post</button></div>
    <div class="kpis"><div><div class="label">Posts</div><div class="v">${period.length}</div><div class="d">${proj ? "this project" : per ? "last " + per + " days" : "all time"}</div></div>
      <div><div class="label">Avg engagement</div><div class="v">${pct(avg(scored.map(erOf)))}</div><div class="d">${plural(scored.length, "post")} with numbers</div></div>
      <div><div class="label">Reach</div><div class="v">${fmtN(reach)}</div><div class="d">total${period.length ? ", " + fmtN(reach / Math.max(1, period.length)) + " per post" : ""}</div></div>
      <div><div class="label">Followers</div><div class="v">${gained == null ? "—" : (gained >= 0 ? "+" : "") + fmtN(gained)}</div><div class="d">${proj ? (parentOf(c) ? "on " + esc(parentOf(c).name) + " during the project" : "during the project") : resPlat || "all platforms"}</div></div></div>
    <div class="res-grid"><div class="res-main">
      <div class="card"><div class="label">Follower growth</div><div class="chart">${growthChart(c, resPlat)}</div></div>
      ${timeGrid(scored)}
      <div><div class="wk-head"><h2>Post log</h2><span class="muted small">${plural(posted.length, "posted item")}</span></div>
      ${posted.length ? `<ul class="rl">${posted.slice(0, 120).map(p => { const e = erOf(p); return `<li><button type="button" data-item="${esc(p.id)}"><span class="t">${pillarDot(c, p.pillar)}${esc(p.title)}</span><span class="er">${e != null ? pct(e) : `<span class="missing small">Add numbers</span>`}</span>
          <span class="m">${esc([shortDate(p.postDate), p.platform, p.pillar].filter(Boolean).join(" · "))}</span><span class="nums">${hasNums(p) ? `${fmtN(num(p.reach) || num(p.views))} reach · ${fmtN(interactions(p))} int.` : ""}</span></button></li>`; }).join("")}</ul>`
        : `<div class="empty"><p>Nothing posted yet${resPlat ? " on " + esc(resPlat) : ""}. When a post goes live, set its status to <b>Posted</b> and add its numbers in the Results section, or use <b>Log a post</b> for something you didn’t plan here.</p></div>`}</div>
    </div><div class="res-side">
      ${proj ? `<div class="card"><div class="label">Targets</div><div style="margin-top:6px">${targetRows(c)}</div>
        ${(c.targets || []).some(x => x.metric === "custom") ? `<form id="actF" class="act-f">${(c.targets || []).filter(x => x.metric === "custom").map(x => `<label>${esc(metricLabel(x))}<input type="number" inputmode="decimal" min="0" name="${esc(x.id)}" value="${esc(x.actual ?? "")}" placeholder="Actual"></label>`).join("")}<button class="btn small" type="submit">Update actuals</button></form>` : ""}</div>` : ""}
      <div class="card"><div class="label">${proj ? "How it’s going" : "How to grow " + esc(c.name)}</div>${ins.length ? `<ul class="ins" style="margin-top:8px">${ins.map(i => `<li class="t-${i.tone}">${i.id ? `<button class="linkbtn" type="button" data-item="${esc(i.id)}">${i.text}</button>` : i.text}</li>`).join("")}</ul>` : `<p class="muted small">Insights appear once there are posts with results and a couple of follower counts.</p>`}</div>
      ${top.length ? `<div class="card"><div class="label">Top posts</div><table class="tbl" style="margin-top:6px"><thead><tr><th>Post</th><th class="n">Eng.</th></tr></thead><tbody>${top.map(p => `<tr><td><button class="linkbtn" type="button" data-item="${esc(p.id)}">${esc(p.title)}</button><div class="muted small">${esc(p.platform)}</div></td><td class="n">${pct(erOf(p))}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${breakdown("By call to action", scored, p => p.cta, "CTA", true)}
      ${ideaTable(c, scored)}
      ${Object.keys(byPillar).length ? `<div class="card"><div class="label">By pillar</div><table class="tbl" style="margin-top:6px"><thead><tr><th>Pillar</th><th class="n">Posts</th><th class="n">Avg eng.</th></tr></thead><tbody>${Object.entries(byPillar).sort((a,b) => avg(b[1]) - avg(a[1])).map(([k, v]) => `<tr><td>${pillarDot(c, k)}${esc(k)}</td><td class="n">${v.length}</td><td class="n">${pct(avg(v))}</td></tr>`).join("")}</tbody></table></div>` : ""}
    </div></div>`;
  $$("[data-per]", body).forEach(b => b.onclick = () => { resPeriod = Number(b.dataset.per); renderResults(c); });
  $("#rPlat").onchange = e => { resPlat = e.target.value; renderResults(c); };
  $("#rLog").onclick = () => go({name:"post", id:"", clientId:c.id, isNew:true, preset:{status:"Posted", postDate:t, focus:"results"}});
  $("#rReport").onclick = () => proj ? wrapDialog(c) : reportDialog(c);
  $("#rCsv").onclick = () => csvDialog(c);
  if ($("#actF")) $("#actF").onsubmit = async ev => {
    ev.preventDefault(); const fd = new FormData(ev.target);
    for (const x of c.targets) if (x.metric === "custom") x.actual = num(fd.get(x.id));
    await save("clients", c); toast("Actuals updated."); renderResults(c);
  };
  $$("[data-sub]", body).forEach(b => b.onclick = () => go({name:"client", id:c.id, sub:b.dataset.sub}, {replace:true}));
  $$("[data-item]", body).forEach(b => b.onclick = () => openPost(b.dataset.item));
}
/* v1.4: average engagement by day and time of day */
function timeGrid(scored){
  const withT = scored.filter(p => slotOf(p.time));
  if (withT.length < 4) return `<div class="card"><div class="label">When to post</div><p class="muted small" style="margin:6px 0 0">Add post times and results for at least 4 posts to see which days and times work best.</p></div>`;
  const cell = {}; withT.forEach(p => { const k = dateOf(p.postDate).getDay() + "|" + slotOf(p.time); (cell[k] = cell[k] || []).push(erOf(p)); });
  const vals = Object.values(cell).map(avg), hi = Math.max(...vals), lo = Math.min(...vals);
  const days = [1,2,3,4,5,6,0];
  return `<div class="card"><div class="label">When to post</div><p class="muted small" style="margin:4px 0 8px">Average engagement by day and time of day. Darker is better; the number under each rate is how many posts it's based on.</p>
    <div class="tgrid" role="table" aria-label="Average engagement by day and time of day"><div role="row" class="tg-r"><span></span>${TIME_SLOTS.map(([n]) => `<span role="columnheader" class="tg-h">${n}</span>`).join("")}</div>
    ${days.map(d => `<div role="row" class="tg-r"><span role="rowheader" class="tg-h">${DOW[d]}</span>${TIME_SLOTS.map(([n]) => { const v = cell[d + "|" + n]; if (!v) return `<span role="cell" class="tg-c empty"></span>`; const a = avg(v), k = hi > lo ? (a - lo) / (hi - lo) : 1;
      return `<span role="cell" class="tg-c" style="--k:${(0.15 + k * .85).toFixed(2)}" title="${DOW[d]} ${n.toLowerCase()}: ${pct(a)} average over ${plural(v.length, "post")}"><b>${pct(a)}</b><i>${v.length}</i></span>`; }).join("")}</div>`).join("")}</div></div>`;
}
function breakdown(title, scored, key, col, clicks){
  const m = {}; scored.forEach(p => { const k = key(p); if (k) (m[k] = m[k] || []).push(p); });
  const rows = Object.entries(m).sort((a,b) => avg(b[1].map(erOf)) - avg(a[1].map(erOf)));
  if (!rows.length) return "";
  return `<div class="card"><div class="label">${esc(title)}</div><table class="tbl" style="margin-top:6px"><thead><tr><th>${esc(col)}</th><th class="n">Posts</th><th class="n">Avg eng.</th>${clicks ? `<th class="n">Clicks / post</th>` : ""}</tr></thead><tbody>${rows.map(([k, v]) => { const cl = v.map(p => num(p.clicks)).filter(x => x != null);
    return `<tr><td>${esc(k)}</td><td class="n">${v.length}</td><td class="n">${pct(avg(v.map(erOf)))}</td>${clicks ? `<td class="n">${cl.length ? fmtN(avg(cl)) : "—"}</td>` : ""}</tr>`; }).join("")}</tbody></table></div>`;
}
function ideaTable(c, scored){
  const m = {}; scored.forEach(p => { if (p.ideaId && D.ideas.find(i => i.id === p.ideaId)) (m[p.ideaId] = m[p.ideaId] || []).push(erOf(p)); });
  const rows = Object.entries(m).map(([id, v]) => [D.ideas.find(i => i.id === id), avg(v), v.length]).sort((a,b) => b[1] - a[1]).slice(0, 6);
  if (!rows.length) return "";
  return `<div class="card"><div class="label">Best ideas</div><table class="tbl" style="margin-top:6px"><thead><tr><th>Idea</th><th class="n">Posts</th><th class="n">Avg eng.</th></tr></thead><tbody>${rows.map(([i, a, n]) => `<tr><td>${esc(i.title)}</td><td class="n">${n}</td><td class="n">${pct(a)}</td></tr>`).join("")}</tbody></table>
    <p style="margin:8px 0 0"><button class="linkbtn small" type="button" data-sub="ideas">All ideas</button></p></div>`;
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

/* =====================================================================
   v1.4: import post results from a CSV export (Meta Business Suite,
   Instagram, TikTok, YouTube Studio or your own spreadsheet)
   ===================================================================== */
function parseCSV(text){
  text = text.replace(/^\uFEFF/, "");
  const first = text.split(/\r?\n/, 1)[0] || "";
  const delim = [",", "\t", ";"].map(d => [d, first.split(d).length]).sort((a,b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i+1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i+1] === "\n") i++; row.push(f); f = ""; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else f += ch;
  }
  row.push(f); if (row.some(x => x.trim())) rows.push(row);
  return rows;
}
const CSV_COLS = {
  link:["permalink","link","url","videolink","postlink","posturl"],
  date:["publishtime","posttime","publishdate","postdate","createtime","publishedat","datepublished","date","time","posted"],
  caption:["description","caption","title","videotitle","posttitle","text","message"],
  type:["posttype","type","format","contenttype","mediatype"],
  reach:["reach","accountsreached","uniquereach"],
  views:["views","plays","videoviews","totalviews","impressions"],
  likes:["likes","totallikes","reactions","likesandreactions"],
  comments:["comments","totalcomments"],
  shares:["shares","totalshares"],
  saves:["saves","totalsaves","saved"],
  follows:["follows","newfollowers","followsfromthispost","followersgained"],
  clicks:["linkclicks","clicks","websiteclicks","profilevisits","profileviews"]
};
function mapColumns(header){
  const norm = header.map(h => String(h).toLowerCase().replace(/[^a-z0-9]/g, ""));
  const used = new Set(), map = {};
  for (const [k, al] of Object.entries(CSV_COLS)) {
    let i = -1;
    for (const a of al) { i = norm.findIndex((h, j) => !used.has(j) && h === a); if (i >= 0) break; }
    if (i < 0) for (const a of al) { if (a.length < 4) continue; i = norm.findIndex((h, j) => !used.has(j) && h.includes(a)); if (i >= 0) break; }
    if (i >= 0) { map[k] = i; used.add(i); }
  }
  return map;
}
const csvNum = v => { if (v == null) return null; let x = String(v).trim().replace(/,/g, "").replace(/%$/, ""); if (!x || x === "--" || x === "-") return null; const m = x.match(/^(-?[\d.]+)\s*([kKmM])?$/); if (!m) return null; let n = Number(m[1]); if (m[2]) n *= /k/i.test(m[2]) ? 1e3 : 1e6; return isNaN(n) ? null : Math.round(n); };
function parseWhen(v){
  v = String(v || "").trim(); if (!v) return {date:"", time:""};
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/);
  if (m) return {date:`${m[1]}-${m[2]}-${m[3]}`, time:m[4] ? `${m[4].padStart(2,"0")}:${m[5]}` : ""};
  m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:,?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?)?/i);
  if (m) { let y = Number(m[3]); if (y < 100) y += 2000; let h = m[4] ? Number(m[4]) : null; if (h != null && m[6]) { if (/pm/i.test(m[6]) && h < 12) h += 12; if (/am/i.test(m[6]) && h === 12) h = 0; }
    return {date:`${y}-${m[1].padStart(2,"0")}-${m[2].padStart(2,"0")}`, time: h != null ? `${String(h).padStart(2,"0")}:${m[5]}` : ""}; }
  const d = new Date(v); if (!isNaN(d)) return {date:isoOf(d), time:/\d:\d\d/.test(v) ? `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}` : ""};
  return {date:"", time:""};
}
const normLink = u => String(u || "").trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
const wordSet = s => new Set(String(s || "").toLowerCase().match(/[a-z0-9']{3,}/g) || []);
function guessFormat(c, type, caption){
  const fm = formatsOf(c), t = String(type || "").toLowerCase();
  const pick = re => fm.find(x => re.test(x));
  return (/reel/.test(t) && pick(/Instagram Reel|Facebook Reel/)) || (/carousel|album/.test(t) && pick(/Carousel/)) || (/stor/.test(t) && pick(/Story/)) ||
    (/short/.test(t) && pick(/YouTube Short/)) || (/tiktok|video/.test(t) && pick(/TikTok/)) || (/photo|image|post|status/.test(t) && pick(/Instagram Post|Facebook Post/)) || null;
}
function csvDialog(c){
  const body = $("#planBody");
  $("#csvBox")?.remove();
  const box = document.createElement("div"); box.className = "card"; box.id = "csvBox"; box.style.marginBottom = "12px";
  const fm = formatsOf(c);
  box.innerHTML = `<h2>Import results from a CSV</h2>
    <p>Export post results as a CSV from Meta Business Suite (Insights → Content → Export), TikTok, YouTube Studio or your own spreadsheet, then choose the file. Client HQ matches each row to a post by its link, or by date and caption, and you confirm each row before anything changes.</p>
    <div class="btnrow"><label class="btn filebtn primary"><input type="file" accept=".csv,text/csv,.tsv,text/tab-separated-values" id="csvIn">Choose CSV file</label>
      <label class="small muted" style="display:flex;gap:6px;align-items:center">New posts as <select class="field-s" id="csvFmt" style="width:auto;min-height:36px;padding:6px 8px">${fm.map(x => `<option>${esc(x)}</option>`).join("")}</select></label>
      <button class="btn ghost" type="button" id="csvX">Close</button></div>
    <div id="csvOut"></div>`;
  body.prepend(box); box.scrollIntoView({block:"nearest"});
  $("#csvX").onclick = () => box.remove();
  $("#csvIn").onchange = async ev => {
    const file = ev.target.files[0]; ev.target.value = ""; if (!file) return;
    const rows = parseCSV(await file.text());
    if (rows.length < 2) { $("#csvOut").innerHTML = `<p class="warn">That file has no data rows.</p>`; return; }
    const map = mapColumns(rows[0]);
    const metricCols = ["reach","views","likes","comments","shares","saves","follows","clicks"].filter(k => k in map);
    if (!metricCols.length) { $("#csvOut").innerHTML = `<p class="warn">No result columns found (reach, views, likes, comments, shares, saves). Check that this is a post results export.</p>`; return; }
    const ps = postsOf(c.id).filter(p => !isShoot(p));
    const byLink = new Map(ps.filter(p => p.link).map(p => [normLink(p.link), p]));
    const taken = new Set();
    const items = rows.slice(1).map(r => {
      const g = k => k in map ? r[map[k]] : "";
      const when = parseWhen(g("date")), link = g("link").trim(), caption = g("caption").trim();
      const nums = Object.fromEntries(metricCols.map(k => [k, csvNum(g(k))]));
      if (!Object.values(nums).some(v => v != null)) return null;
      let match = link && byLink.get(normLink(link)), how = match ? "link" : "";
      if (!match && when.date) {
        const same = ps.filter(p => p.postDate === when.date && !taken.has(p.id));
        if (same.length === 1) { match = same[0]; how = "date"; }
        else if (same.length > 1) { const w = wordSet(caption); const best = same.map(p => [p, [...wordSet(p.title + " " + (p.caption || "") + " " + (p.hook || ""))].filter(x => w.has(x)).length]).sort((a,b) => b[1] - a[1])[0]; if (best && best[1] > 0) { match = best[0]; how = "caption"; } }
      }
      if (match) taken.add(match.id);
      const near = when.date ? ps.filter(p => Math.abs(daysBetween(p.postDate || when.date, when.date)) <= 3).sort((a,b) => Math.abs(daysBetween(a.postDate, when.date)) - Math.abs(daysBetween(b.postDate, when.date))) : [];
      return {when, link, caption, nums, type:g("type"), match, how, options:[...new Set([match, ...near].filter(Boolean))].slice(0, 12)};
    }).filter(Boolean);
    if (!items.length) { $("#csvOut").innerHTML = `<p class="warn">No rows with numbers in that file.</p>`; return; }
    const tmp = it => { const e = erOf(it.nums); return e != null ? pct(e) : "—"; };
    $("#csvOut").innerHTML = `<p class="small" style="margin:14px 0 8px"><b>${plural(items.length, "row")}</b> read · ${items.filter(i => i.match).length} matched to existing posts · columns found: ${esc(Object.keys(map).join(", "))}</p>
      <div class="tw"><table class="tbl csv-t"><thead><tr><th>Date</th><th>Post in the file</th><th class="n">Reach / views</th><th class="n">Eng.</th><th>What to do</th></tr></thead><tbody>
      ${items.map((it, n) => `<tr><td>${esc(it.when.date ? shortDate(it.when.date) : "—")}${it.when.time ? `<div class="muted small">${esc(fmtTime(it.when.time))}</div>` : ""}</td>
        <td><div class="clip">${esc(it.caption || it.link || "(no caption)")}</div>${it.how ? `<div class="muted small">matched by ${it.how}</div>` : ""}</td>
        <td class="n">${fmtN(it.nums.reach ?? it.nums.views)}</td><td class="n">${tmp(it)}</td>
        <td><select data-row="${n}" aria-label="Action for row ${n + 1}"><option value="skip">Skip</option><option value="new" ${!it.match ? "selected" : ""}>Add as a new posted item</option>${it.options.map(p => `<option value="${esc(p.id)}" ${it.match && p.id === it.match.id ? "selected" : ""}>Update: ${esc(p.title)} (${esc(shortDate(p.postDate))})</option>`).join("")}</select></td></tr>`).join("")}
      </tbody></table></div>
      <div class="btnrow" style="margin-top:12px"><button class="btn primary" type="button" id="csvGo">Apply</button><span class="muted small">Only the numbers in the file are changed. Empty cells keep what’s there.</span></div>`;
    $("#csvGo").onclick = async () => {
      let up = 0, add = 0; const fmt = $("#csvFmt").value || fm[0] || "Instagram Post";
      for (const sel of $$("#csvOut [data-row]")) {
        const it = items[Number(sel.dataset.row)], v = sel.value;
        if (v === "skip") continue;
        if (v === "new") {
          const title = (it.caption.split(/\r?\n/)[0] || "").slice(0, 70).trim() || `Imported post ${it.when.date ? shortDate(it.when.date) : ""}`.trim();
          const p = {id:uid(), clientId: parentOf(c) ? parentOf(c).id : c.id, projectId: isProject(c) ? c.id : "", title, pillar:"", series:"", platform: guessFormat(c, it.type) || fmt, status:"Posted",
            shootDate:"", postDate: it.when.date || today(), time: it.when.time, location:"", hook:"", shotList:"", script:"", caption: it.caption, hashtags:"", assets:"", approval:"", notes:"Imported from CSV", link: it.link, cta:"", ideaId:""};
          for (const [k, x] of Object.entries(it.nums)) p[k] = x;
          await save("posts", p); add++;
        } else {
          const p = D.posts.find(x => x.id === v); if (!p) continue;
          for (const [k, x] of Object.entries(it.nums)) if (x != null) p[k] = x;
          if (!p.link && it.link) p.link = it.link;
          if (!p.time && it.when.time) p.time = it.when.time;
          if (!p.postDate && it.when.date) p.postDate = it.when.date;
          p.status = "Posted";
          await save("posts", p); up++;
        }
      }
      toast(`Updated ${plural(up, "post")}, added ${add}.`); renderResults(c);
    };
  };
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
  return out + `\n_${preparedBy()}._\n`;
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
function projVars(w){ const par = parentOf(w), t = ptype(w); return {name:w.name, client: par ? par.name : "Standalone", type: t ? t.label : "Project", start: w.startDate ? fmtDate(w.startDate) : "TBD", launch: w.launchDate ? fmtDate(w.launchDate) : "TBD", end: w.endDate ? fmtDate(w.endDate) : "TBD"}; }
const fillVars = (s, v) => String(s ?? "").replace(/\{\{(\w+)\}\}/g, (m, k) => v[k] ?? m);
function docTemplates(c){
  if (!isProject(c)) return B.docs.map(d => ({...d, markdown:d.markdown.replace(/\{\{name\}\}/g, c.name)}));
  const t = ptype(c), v = projVars(c);
  return [{key:"brief", title:"Brief", markdown:window.CHQ_BRIEF}].concat(t ? [t.extra] : []).map(d => ({...d, markdown:fillVars(d.markdown, v)}));
}
function renderStrategy(c, isEditing = false){
  const body = $("#planBody");
  const order = docTemplates(c).map(d => d.key);
  const docs = docsOf(c.id).sort((x,y) => ((order.indexOf(x.key)+1)||9) - ((order.indexOf(y.key)+1)||9));
  const doc = docs.find(d => d.key === docKey) || docs[0];
  if (!doc) { body.innerHTML = `<div class="empty"><p>No ${isProject(c) ? "brief" : "strategy documents"} yet.</p><button class="btn" type="button" id="dLoad">Load the baseline docs</button></div>`;
    $("#dLoad").onclick = async () => { for (const d of docTemplates(c)) await save("docs", {id:uid(), clientId:c.id, key:d.key, title:d.title, markdown:d.markdown}); renderStrategy(c); }; return; }
  const tabs = `<div class="seg mini" role="group" aria-label="Document">${docs.map(d => `<button type="button" data-doc="${esc(d.key)}" aria-pressed="${d.id===doc.id}">${esc(d.title)}</button>`).join("")}</div>`;
  if (isEditing) {
    body.innerHTML = `<div class="doc-head">${tabs}<div class="btnrow"><button class="btn small ghost" type="button" id="dRestore">Restore template</button><button class="btn small ghost" type="button" id="dCancel">Cancel</button><button class="btn small primary" type="button" id="dSave">Save</button></div></div>
      <p class="muted small">Markdown: # headings, **bold**, *italic*, - lists, - [ ] checklists, | tables |.</p>
      <textarea class="md-edit" id="dText" aria-label="${esc(doc.title)} (Markdown)">${esc(doc.markdown)}</textarea>`;
    $("#dCancel").onclick = () => renderStrategy(c, false);
    $("#dSave").onclick = async () => { await save("docs", {...doc, markdown:$("#dText").value}); toast("Saved."); renderStrategy(c, false); };
    $("#dRestore").onclick = () => { const o = docTemplates(c).find(d => d.key === doc.key); if (o) { $("#dText").value = o.markdown; toast("Template loaded. Save to keep it."); } else toast("This document has no baseline to restore."); };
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
    $("#suDelMsg").innerHTML = `Delete <b>${esc(c.name)}</b>${projectsOf(c.id).length ? `, its ${plural(projectsOf(c.id).length, "project")}` : ""} and its ${plural(n, "post")}, ideas, results and docs from this device? <button class="btn small danger" type="button" id="suYes">Delete</button>`;
    $("#suYes").onclick = async () => {
      let kept; try { kept = await deleteClient(c.id); } catch { return toast("Couldn't delete. Nothing was changed."); } dirty = false;
      go({name:"clients"}, {replace:true});
      toast(`${c.name} deleted.`, {label:"Undo", run: async () => { await saveMany(kept); go({name:"client", id:c.id, sub:"today"}, {replace:true}); }});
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
  const w = C(cid), pairs = [];
  const ids = [cid, ...(isProject(w) ? [] : projectsOf(cid).map(p => p.id))];
  for (const s of ["posts","ideas","metrics","docs","deliverables"]) for (const r of D[s].filter(x => ids.includes(x.clientId) || (s === "posts" && ids.includes(x.projectId)))) pairs.push([s, r.id]);
  for (const id of ids) pairs.push(["clients", id]);
  return (await removeMany(pairs)).reverse();
}

/* ---------- Setup (a project) ---------- */
function renderProjectSetup(w){
  const body = $("#planBody");
  let color = w.color || 0;
  const clients = D.clients.filter(c => !isProject(c) && (c.status !== "Archived" || c.id === w.parentId)).sort(byName);
  const allFmts = () => formatsOf(w).length ? formatsOf(w) : PLATFORM_GROUPS.flatMap(g => FORMATS[g]);
  const fmtOpts = (sel, fmts) => fmts.concat(sel && !fmts.includes(sel) ? [sel] : []).map(f => `<option ${f===sel?"selected":""}>${esc(f)}</option>`).join("");
  const tplRow = s => `<div class="row-e tpl"><label>Day<select data-k="day">${DOW.map((d, i) => `<option value="${i}" ${Number(s.day)===i?"selected":""}>${d}</option>`).join("")}</select></label>
    <label>Time<input type="time" data-k="time" value="${esc(s.time||"")}"></label>
    <label>Format<select data-k="platform">${fmtOpts(s.platform, allFmts())}</select></label>
    <label>Slot name<input data-k="slot" value="${esc(s.slot||"")}" placeholder="e.g. Series episode"></label>
    <button class="btn small ghost danger rm" type="button" data-rm>Remove</button></div>`;
  const tgRow = x => `<div class="row-e tg"><label>Metric<select data-k="metric">${TARGET_METRICS.map(([k, l]) => `<option value="${k}" ${k===x.metric?"selected":""}>${esc(l)}</option>`).join("")}</select></label>
    <label>Label<input data-k="label" value="${esc(x.label||"")}" placeholder="${x.metric === "custom" ? "e.g. Tickets sold" : "Optional"}"></label>
    <label>Target<input type="number" inputmode="decimal" min="0" data-k="target" value="${esc(x.target ?? "")}"></label>
    <input type="hidden" data-k="id" value="${esc(x.id || uid())}"><input type="hidden" data-k="actual" value="${esc(x.actual ?? "")}">
    <button class="btn small ghost danger rm" type="button" data-rm>Remove</button></div>`;
  const goalRow = g => `<div class="row-e gl"><label>Platform<select data-k="platform">${(w.platforms||[]).concat(g.platform && !(w.platforms||[]).includes(g.platform) ? [g.platform] : []).map(p => `<option ${p===g.platform?"selected":""}>${esc(p)}</option>`).join("")}</select></label>
    <label>Start count<input type="number" inputmode="numeric" min="0" data-k="start" value="${esc(g.start ?? "")}" placeholder="auto"></label>
    <label>Start date<input type="date" data-k="startDate" value="${esc(g.startDate||w.startDate||"")}"></label>
    <label>Target<input type="number" inputmode="numeric" min="0" data-k="target" value="${esc(g.target ?? "")}"></label>
    <label>By<input type="date" data-k="by" value="${esc(g.by||w.endDate||"")}"></label>
    <button class="btn small ghost danger rm" type="button" data-rm>Remove</button></div>`;
  const standalone = !w.parentId;
  body.innerHTML = `<form class="item-f" id="suF" data-main novalidate style="max-width:1000px">
    <section class="sec"><h2 class="sec-h">Project</h2><div class="fg">
      <div class="f wide"><label for="s-name">Project name</label><input id="s-name" name="name" value="${esc(w.name)}" autocomplete="off"></div>
      <div class="f"><label for="s-ptype">Type</label><select id="s-ptype" name="projectType">${PT().map(t => `<option value="${t.key}" ${t.key===w.projectType?"selected":""}>${esc(t.label)}</option>`).join("")}</select></div>
      <div class="f"><label for="s-parent">Client</label><select id="s-parent" name="parentId"><option value="">None (standalone)</option>${clients.map(c => `<option value="${esc(c.id)}" ${c.id===w.parentId?"selected":""}>${esc(c.name)}</option>`).join("")}</select></div>
      <div class="f"><label for="s-status">Status</label><select id="s-status" name="status">${PROJECT_STATUSES.map(t => `<option ${t===w.status?"selected":""}>${t}</option>`).join("")}</select></div>
      <div class="f"><label for="s-phase">Phase</label><select id="s-phase" name="phase">${PHASES.map(t => `<option ${t===w.phase?"selected":""}>${t}</option>`).join("")}</select></div>
      <div class="f"><label for="s-start">Start</label><input id="s-start" name="startDate" type="date" value="${esc(w.startDate||"")}"></div>
      <div class="f"><label for="s-launch">Go-live</label><input id="s-launch" name="launchDate" type="date" value="${esc(w.launchDate||"")}"></div>
      <div class="f"><label for="s-end">End</label><input id="s-end" name="endDate" type="date" value="${esc(w.endDate||"")}"></div>
      <div class="f wide"><label for="s-notes">Notes</label><textarea id="s-notes" name="notes" placeholder="Budget, contacts, anything that doesn’t fit the brief">${esc(w.notes||"")}</textarea></div>
      <div class="f wide"><span class="flabel">Color</span>${colorRow("suColors", color)}</div>
    </div></section>
    <section class="sec" id="su-targets"><h2 class="sec-h">Targets</h2>
      <p class="muted small" style="margin:0 0 10px">Reach, views, interactions, engagement, posts, follows and clicks are added up from the project’s posted results. Followers gained comes from the follower log between the start and end dates. Custom targets (tickets, bookings, sales) take an actual you enter in Results.</p>
      <div class="rows" id="tgRows">${(w.targets||[]).map(tgRow).join("")}</div>
      <button class="btn small" type="button" id="addTg" style="margin-top:8px">Add a target</button></section>
    <section class="sec"><h2 class="sec-h">Platforms and handles</h2><div class="plats">${platRows(w.platforms || [], w.handles || {})}</div>
      <p class="muted small" style="margin:10px 0 0">${standalone ? "Standalone projects keep their own follower log on Overview." : "Followers for this project come from the client’s follower log. Platforms here decide which formats the planner offers."}</p></section>
    <section class="sec"><h2 class="sec-h">Content</h2>
      <div class="flabel" style="font-weight:700;font-size:13px;margin-bottom:6px">Content pillars (up to 6)</div>
      <div class="pill-in">${Array.from({length:6}, (_, i) => `<label><span class="pdot p-${i}" aria-hidden="true"></span><input name="pillar" value="${esc((w.pillars||[])[i]||"")}" aria-label="Pillar ${i+1}"></label>`).join("")}</div>
      <div class="f wide" style="margin-top:14px"><label for="s-series">Recurring series (one per line)</label><textarea id="s-series" name="series" style="min-height:90px">${esc((w.series||[]).join("\n"))}</textarea></div></section>
    <section class="sec"><h2 class="sec-h">Posting schedule</h2>
      <p class="muted small" style="margin:0 0 10px">Weekly slots for this project. They only show between the start and end dates.</p>
      <div class="rows" id="tplRows">${(w.template||[]).map(tplRow).join("")}</div>
      <button class="btn small" type="button" id="addTpl" style="margin-top:8px">Add a slot</button></section>
    ${standalone ? `<section class="sec" id="su-goals"><h2 class="sec-h">Follower goals</h2>
      <div class="rows" id="goalRows">${(w.goals||[]).map(goalRow).join("")}</div>
      ${(w.platforms||[]).length ? `<button class="btn small" type="button" id="addGoal" style="margin-top:8px">Add a goal</button>` : `<p class="muted small">Turn on a platform above and save first.</p>`}</section>` : ""}
    <section class="sec danger-zone"><h2 class="sec-h">Project</h2>
      <div class="btnrow"><button class="btn" type="button" id="suTpl">Save as template</button><button class="btn" type="button" id="suExport">Export this project</button><button class="btn ghost danger" type="button" id="suDel">Delete project</button></div>
      <div id="tplBox"></div>
      <p class="muted small" style="margin:10px 0 0" id="suDelMsg">A template keeps this project’s brief, documents, deliverables (with their timing), targets, ideas and schedule, so the next one starts where this one ended up.</p></section>
    <div class="formbar"><span class="msg" id="suMsg"></span><button class="btn primary" type="submit">Save setup</button></div></form>`;
  const f = $("#suF");
  dirty = false;
  f.addEventListener("input", () => dirty = true);
  bindColors("suColors", v => color = v); bindPlats(f);
  const bindRm = () => $$("[data-rm]", f).forEach(b => b.onclick = () => { b.closest(".row-e").remove(); dirty = true; });
  bindRm();
  $("#addTg").onclick = () => { $("#tgRows").insertAdjacentHTML("beforeend", tgRow({metric:"reach"})); bindRm(); dirty = true; };
  $("#addTpl").onclick = () => { $("#tplRows").insertAdjacentHTML("beforeend", tplRow({day:1, time:"12:00", platform:allFmts()[0] || "", slot:""})); bindRm(); dirty = true; };
  if ($("#addGoal")) $("#addGoal").onclick = () => { $("#goalRows").insertAdjacentHTML("beforeend", goalRow({platform:(w.platforms||[])[0], startDate:w.startDate})); bindRm(); dirty = true; };
  $("#suExport").onclick = () => exportBackup(w.id);
  $("#suTpl").onclick = () => {
    if (dirty) return toast("Save your changes first.");
    $("#tplBox").innerHTML = `<div class="tpl-new"><label for="tplName" class="flabel">Template name</label><input id="tplName" value="${esc(ptype(w)?.label || "Project")}: ${esc(w.name)}"><button class="btn small primary" type="button" id="tplGo">Save template</button></div>`;
    $("#tplName").focus(); $("#tplName").select();
    $("#tplGo").onclick = async () => { const n = $("#tplName").value.trim(); if (!n) return; await saveTemplate(w, n); $("#tplBox").innerHTML = ""; toast("Template saved. Pick it under “Start from” on your next project."); };
  };
  $("#suDel").onclick = () => {
    const n = postsOf(w.id).length;
    $("#suDelMsg").innerHTML = `Delete <b>${esc(w.name)}</b>, its ${plural(n, "post")}, deliverables, ideas and docs from this device? <button class="btn small danger" type="button" id="suYes">Delete</button>`;
    $("#suYes").onclick = async () => {
      let kept; try { kept = await deleteClient(w.id); } catch { return toast("Couldn't delete. Nothing was changed."); } const back = w.parentId || null; dirty = false;
      go(back ? {name:"client", id:back, sub:"today"} : {name:"clients"}, {replace:true});
      toast(`${w.name} deleted.`, {label:"Undo", run: async () => { await saveMany(kept.filter(([, r]) => r)); go({name:"client", id:w.id, sub:"today"}, {replace:true}); }});
    };
  };
  f.onsubmit = async ev => {
    ev.preventDefault();
    const fd = new FormData(f), name = (fd.get("name") || "").trim(), msg = $("#suMsg");
    if (!name) { msg.textContent = "Give the project a name."; $("#s-name").focus(); return; }
    const [s0, l0, e0] = ["startDate","launchDate","endDate"].map(k => fd.get(k));
    if ((l0 && s0 && l0 < s0) || (e0 && (l0 || s0) && e0 < (l0 || s0))) { msg.textContent = "Dates go start → go-live → end."; return; }
    const rowsOf = id => $$(`#${id} .row-e`).map(r => Object.fromEntries($$("[data-k]", r).map(i => [i.dataset.k, i.value])));
    const newParent = fd.get("parentId") || "";
    const {platforms, handles} = readPlats(fd);
    Object.assign(w, {name, projectType:fd.get("projectType"), status:fd.get("status"), phase:fd.get("phase"), startDate:s0, launchDate:l0, endDate:e0, notes:fd.get("notes"), color, platforms, handles,
      pillars:fd.getAll("pillar").map(x => x.trim()), series:fd.get("series").split("\n").map(x => x.trim()).filter(Boolean),
      template:rowsOf("tplRows").filter(x => x.platform).map(x => ({day:Number(x.day), time:x.time, platform:x.platform, slot:x.slot.trim() || x.platform})),
      targets:rowsOf("tgRows").filter(x => num(x.target) != null).map(x => ({id:x.id || uid(), metric:x.metric, label:x.label.trim(), target:num(x.target), actual:num(x.actual)})),
      goals: $("#goalRows") ? rowsOf("goalRows").filter(g => g.platform && num(g.target) != null).map(g => ({platform:g.platform, start:num(g.start), startDate:g.startDate, target:num(g.target), by:g.by})) : (w.goals || [])});
    while (w.pillars.length && !w.pillars[w.pillars.length - 1]) w.pillars.pop();
    if (newParent !== (w.parentId || "")) {   // moved to another client (or made standalone): its posts move with it
      w.parentId = newParent;
      for (const p of D.posts.filter(x => x.projectId === w.id)) { p.clientId = newParent || w.id; await save("posts", p); }
    }
    await save("clients", w); dirty = false; toast("Setup saved.");
    renderClient();
  };
}

/* ---------- v1.2: save a project as a reusable template ---------- */
async function saveTemplate(w, name){
  const v = projVars(w), par = parentOf(w);
  const un = s => { let x = String(s ?? "");
    if (w.name.length >= 3) x = x.split(w.name).join("{{name}}");
    if (par && par.name.length >= 3) x = x.split(par.name).join("{{client}}");
    for (const k of ["start","launch","end"]) if (v[k] !== "TBD") x = x.split(v[k]).join(`{{${k}}}`);
    return x; };
  const anchor = w.launchDate ? ["launch", w.launchDate] : ["start", w.startDate];
  const rec = {id:uid(), name, projectType:w.projectType, sourceId:w.id, sourceName:w.name,
    pillars:[...(w.pillars || [])], slots:(w.template || []).map(s => ({...s})),
    targets:(w.targets || []).map(t => ({metric:t.metric, label:t.label || "", target:t.target})),
    deliverables:delivOf(w.id).map(x => ({name:un(x.name), format:x.format || "", from: x.due && anchor[1] ? anchor[0] : "start", days: x.due && anchor[1] ? daysBetween(anchor[1], x.due) : 0})),
    ideas:ideasOf(w.id).map(i => ({title:un(i.title), format:i.format || "", hook:un(i.hook), notes:un(i.notes), pillar:i.pillar || ""})),
    docs:docsOf(w.id).map(d => ({key:d.key, title:d.title, markdown:un(clearWrapNotes(d.markdown))}))};
  await save("templates", rec);
  return rec;
}
const WRAP_RE = /^##\s+(?:\d+\.\s*)?Wrap notes.*$/im;
function wrapNotesOf(markdown){
  const m = String(markdown || "").match(WRAP_RE); if (!m) return "";
  const rest = markdown.slice(m.index + m[0].length); const nx = rest.search(/^##\s/m);
  return (nx >= 0 ? rest.slice(0, nx) : rest).trim();
}
function clearWrapNotes(markdown){
  const m = String(markdown || "").match(WRAP_RE); if (!m) return markdown;
  const rest = markdown.slice(m.index + m[0].length); const nx = rest.search(/^##\s/m);
  return markdown.slice(0, m.index + m[0].length) + "\nWhat worked, what didn't, what to repeat next time. This section goes into the wrap report.\n- \n" + (nx >= 0 ? "\n" + rest.slice(nx) : "");
}

/* ---------- v1.2: wrap report ---------- */
function wrapDialog(w){
  const body = $("#planBody");
  $("#wrapBox")?.remove();
  const box = document.createElement("div"); box.className = "card"; box.id = "wrapBox"; box.style.marginBottom = "12px";
  const ended = w.endDate && w.endDate <= today();
  box.innerHTML = `<h2>Wrap report</h2><p>Targets against actuals, deliverables, posts, follower change and your wrap notes from the brief, as a Markdown file for the client or your records.${!wrapNotesOf((docsOf(w.id).find(d => d.key === "brief") || {}).markdown) ? " <b>Tip:</b> fill in the brief’s Wrap notes first." : ""}</p>
    <div class="btnrow"><button class="btn primary" type="button" id="wrGo">Export</button><button class="btn ghost" type="button" id="wrCopy">Copy</button>
    ${w.status !== "Wrapped" ? `<button class="btn" type="button" id="wrDone">${ended ? "Mark as Wrapped" : "Mark as Wrapped now"}</button>` : ""}<button class="btn ghost" type="button" id="wrX">Close</button></div>`;
  body.prepend(box); box.scrollIntoView({block:"nearest"});
  $("#wrGo").onclick = () => shareOrDownload(`${slug(w.name)}-wrap-report.md`, new Blob([wrapReport(w)], {type:"text/markdown"}));
  $("#wrCopy").onclick = async () => { try { await navigator.clipboard.writeText(wrapReport(w)); toast("Wrap report copied."); } catch { toast("Copy isn't allowed here. Use Export instead."); } };
  if ($("#wrDone")) $("#wrDone").onclick = async () => { w.status = "Wrapped"; w.phase = "Wrap"; await save("clients", w); toast(`${w.name} marked as Wrapped.`); renderClient(); };
  $("#wrX").onclick = () => box.remove();
}
function wrapReport(w){
  const t = today(), par = parentOf(w), v = projVars(w);
  const posted = postsOf(w.id).filter(p => !isShoot(p) && p.status === "Posted").sort((a,b) => (a.postDate||"").localeCompare(b.postDate||""));
  const scored = posted.filter(p => erOf(p) != null);
  const reach = posted.reduce((s, p) => s + (num(p.reach) || num(p.views) || 0), 0);
  const to = w.endDate && w.endDate < t ? w.endDate : t;
  const gained = w.startDate ? followersGained(w, w.startDate, to) : null;
  const cell = x => String(x ?? "").replace(/\|/g, "/").replace(/\n/g, " ");
  let out = `# ${w.name}: wrap report\n\n${v.type} · ${par ? "for " + par.name : "Standalone"} · ${v.start} – ${v.end}${w.launchDate ? ` (go-live ${v.launch})` : ""}\n\n## Summary\n\n| | |\n|---|---|\n`;
  out += `| Status | ${w.status} |\n| Posts published | ${posted.length} |\n| Total reach | ${fmtN(reach)} |\n| Average engagement rate | ${pct(avg(scored.map(erOf)))} |\n| Followers gained${par ? ` (${cell(par.name)})` : ""} | ${gained == null ? "—" : (gained >= 0 ? "+" : "") + gained.toLocaleString()} |\n`;
  if ((w.targets || []).length) {
    out += `\n## Targets\n\n| Target | Goal | Actual | Result |\n|---|---:|---:|---|\n`;
    for (const x of w.targets) { const s = targetState(w, x); out += `| ${cell(metricLabel(x))} | ${s.show(s.target)} | ${s.show(s.actual)} | ${s.state === "reached" ? "Reached" : s.actual == null ? "No data" : Math.round(s.progress * 100) + "% of goal"} |\n`; }
  }
  const dl = delivOf(w.id);
  if (dl.length) {
    out += `\n## Deliverables\n\n${dl.filter(x => x.status === "Delivered").length} of ${dl.length} delivered.\n\n| Deliverable | Format | Due | Status |\n|---|---|---|---|\n`;
    dl.forEach(x => out += `| ${x.link ? `[${cell(x.name)}](${x.link})` : cell(x.name)} | ${cell(x.format)} | ${x.due ? fmtDate(x.due) : "—"} | ${x.status}${x.status === "Delivered" && x.deliveredAt && x.due ? (x.deliveredAt <= x.due ? " (on time)" : " (late)") : ""} |\n`);
  }
  if (posted.length) {
    out += `\n## Posts\n\n| Date | Post | Format | Reach | Engagement |\n|---|---|---|---:|---:|\n`;
    posted.forEach(p => out += `| ${fmtDate(p.postDate)} | ${p.link ? `[${cell(p.title)}](${p.link})` : cell(p.title)} | ${p.platform} | ${fmtN(num(p.reach) || num(p.views))} | ${pct(erOf(p))} |\n`);
    const best = scored.slice().sort((a,b) => erOf(b) - erOf(a))[0];
    if (best) out += `\nBest post: **${cell(best.title)}** (${pct(erOf(best))} engagement).\n`;
  }
  const ins = insights(w).map(i => i.text.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
  if (ins.length) out += `\n## What the numbers say\n\n${ins.map(x => "- " + x).join("\n")}\n`;
  const notes = wrapNotesOf((docsOf(w.id).find(d => d.key === "brief") || {}).markdown);
  if (notes && notes.replace(/[-\s]/g, "") && !/^What worked, what didn't/.test(notes)) out += `\n## Wrap notes\n\n${notes}\n`;
  else if (notes) { const clean = notes.split("\n").filter(l => !/^What worked, what didn't/.test(l)).join("\n").trim(); if (clean.replace(/[-\s]/g, "")) out += `\n## Wrap notes\n\n${clean}\n`; }
  return out + `\n_${preparedBy()}._\n`;
}


/* =====================================================================
   WEEK: every client's posts and shoots in one place
   ===================================================================== */
let weekAll = 0, weekWho = "";
function renderWeek(){
  setHeader({eyebrow:"All clients and projects", title:"Week"});
  const v = $("#view"), t = today();
  const live = topLevel();
  if (!live.length) { v.innerHTML = `<div class="empty"><h2>Nothing to show yet</h2><p>Add a client or a project and its posting schedule fills this week.</p><button class="btn primary" type="button" id="wAdd">Add</button></div>`; $("#wAdd").onclick = () => go({name:"newClient"}); return; }
  const shown = live.filter(c => !weekWho || c.id === weekWho);
  const mon = addDays(mondayOf(new Date()), weekAll * 7);
  const days = Array.from({length:7}, (_, i) => addDays(mon, i));
  const label = weekAll === 0 ? "This week" : weekAll === 1 ? "Next week" : weekAll === -1 ? "Last week" : "Week of " + mon.toLocaleDateString(undefined,{month:"short", day:"numeric"});
  const kids = c => projectsOf(c.id).filter(isLiveStatus);
  const attn = shown.flatMap(c => attention(c).map(a => ({...a, c})).concat(kids(c).flatMap(p => attention(p, {projectOnly:true}).map(a => ({...a, c:p})))));
  const rowsFor = (c, ds) => weekRows(c, ds).map(r => ({...r, c})).concat(kids(c).flatMap(p => weekRows(p, ds).filter(r => r.type === "open").map(r => ({...r, c:p}))));
  const dayHTML = days.map(d => {
    const ds = isoOf(d);
    const rows = shown.flatMap(c => rowsFor(c, ds)).sort((a,b) => ((a.type === "open" ? a.slot.time : a.time) || "99").localeCompare((b.type === "open" ? b.slot.time : b.time) || "99"));
    const html = rows.map(r => r.type === "open"
      ? `<li class="slot open cc-${ccOf(r.c)}"><span class="tm">${esc(fmtTime(r.slot.time))}</span><span class="what"><span class="ti">${esc(r.slot.slot || r.slot.platform)}</span><span class="meta"><span class="who">${esc(wsLabel(r.c))}</span> · ${esc(r.slot.platform)} · open</span></span>
        <button class="btn small ghost" type="button" data-fill='${esc(JSON.stringify({c:r.c.id, postDate:ds, time:r.slot.time, platform:r.slot.platform}))}'>Fill</button></li>`
      : postRow(r.c, r.post, r.time, r.c)).join("");
    return `<section class="day${ds===t?" is-today":""}"><h3>${DOW[d.getDay()]} <span class="muted">${d.toLocaleDateString(undefined,{month:"short", day:"numeric"})}</span></h3>${html ? `<ul class="slots">${html}</ul>` : `<p class="muted none">Nothing planned.</p>`}</section>`;
  }).join("");
  v.innerHTML = `<div class="filters" id="wWho"><button type="button" data-w="" aria-pressed="${!weekWho}">Everything</button>${live.map(c => `<button type="button" class="cc-${ccOf(c)}" data-w="${esc(c.id)}" aria-pressed="${weekWho===c.id}"><span class="pdot" style="--pc:var(--cc)"></span>${esc(c.name)}</button>`).join("")}</div>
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
  // one client travels with its projects; a project travels on its own
  const ids = new Set(clientId ? [clientId, ...(isProject(C(clientId)) ? [] : projectsOf(clientId).map(p => p.id))] : []);
  for (const s of STORES) {
    const rows = await all(s);
    records[s] = clientId ? rows.filter(r => s === "clients" ? ids.has(r.id) : (s === "notes" || s === "templates") ? false : ids.has(r.clientId) || (s === "posts" && ids.has(r.projectId))) : rows;
  }
  const c = clientId && C(clientId);
  const payload = {app:"client-hq", format:2, appVersion:APP_VERSION, exportedAt:nowISO(), scope: clientId ? "client" : "all", records};
  const name = clientId ? `client-hq-${slug(c?.name)}-${today()}.json` : `client-hq-backup-${today()}.json`;
  const r = await shareOrDownload(name, new Blob([JSON.stringify(payload)], {type:"application/json"}));
  if (r !== "cancelled" && !clientId) { localStorage.setItem("chq-last-backup", nowISO()); toast("Backup ready."); if (route.name === "data") renderData(); }
  else if (r !== "cancelled") toast(isProject(c) ? "Project file ready." : "Client file ready.");
}
/* a record from a backup must look like one of ours before it goes near the database */
const OWNED = new Set(["posts","ideas","metrics","docs","deliverables"]);   // stores whose records belong to a client
const isId = v => typeof v === "string" && v.length > 0 && v.length <= 100;
const isStamp = v => v == null || v === "" || (typeof v === "string" && !isNaN(Date.parse(v)));
async function importFile(file){
  const bad = "That file isn't a Client HQ backup.";
  let data;
  try { data = JSON.parse(await file.text()); } catch { return toast(bad); }
  if (!data || typeof data !== "object" || data.app !== "client-hq" || !data.records || typeof data.records !== "object" || Array.isArray(data.records)) return toast(bad);
  for (const s of STORES) if (data.records[s] != null && !Array.isArray(data.records[s])) return toast("That backup is damaged. Nothing was imported.");
  let existing;
  try { existing = {}; for (const s of STORES) existing[s] = new Map((await all(s)).map(r => [r.id, r])); }
  catch { return toast("Couldn't read this device's data. Nothing was imported."); }
  // clients known here or arriving in this file (tombstones count, so a deleted client's records still merge)
  const clientIds = new Set(existing.clients.keys());
  for (const r of data.records.clients || []) if (r && isId(r.id)) clientIds.add(r.id);
  const valid = (s, r) => r && typeof r === "object" && !Array.isArray(r) && isId(r.id) && isStamp(r.updatedAt) && isStamp(r.createdAt) &&
    (!OWNED.has(s) || (isId(r.clientId) && clientIds.has(r.clientId))) &&
    (r.projectId == null || r.projectId === "" || isId(r.projectId)) &&
    (s !== "clients" || r.parentId == null || r.parentId === "" || isId(r.parentId));
  const rows = [], seen = new Set(); let added = 0, updated = 0, skipped = 0;
  for (const s of STORES) for (const r of data.records[s] || []) {
    if (!valid(s, r)) { skipped++; continue; }
    const key = s + ":" + r.id; if (seen.has(key)) continue; seen.add(key);
    const cur = existing[s].get(r.id);
    if (cur && (cur.updatedAt || "") >= (r.updatedAt || "")) continue;
    rows.push([s, r]);
    if (!r.deleted) cur && !cur.deleted ? updated++ : added++;
  }
  // one transaction: a failure part-way leaves the device exactly as it was
  try { await writeAll(rows); } catch { return toast("Import failed. Nothing was changed."); }
  await loadAll();
  const note = skipped ? ` Skipped ${plural(skipped, "damaged record")}.` : "";
  toast((added || updated ? `Imported: ${added} new, ${updated} updated.` : "Nothing new in that file.") + note);
  render(); window.scrollTo({top:0});
}
async function renderData(){
  setHeader({eyebrow:"Your data", title:"Backup & storage"});
  const last = localStorage.getItem("chq-last-backup");
  let usage = "";
  try { const est = await navigator.storage?.estimate?.(); if (est) usage = `${(est.usage/1048576).toFixed(1)} MB used on this device`; } catch {}
  let persisted = null; try { persisted = await navigator.storage?.persisted?.(); } catch {}
  $("#view").innerHTML = `
    <div class="stats"><div><div class="label">Clients</div><div class="v">${D.clients.filter(c => !isProject(c)).length}</div></div><div><div class="label">Projects</div><div class="v">${D.clients.filter(isProject).length}</div></div><div><div class="label">Posts</div><div class="v">${D.posts.length}</div></div><div><div class="label">Notes</div><div class="v">${D.notes.length}</div></div></div>
    <div class="cards"><div class="card"><h2>Back up everything</h2>
      <p>All clients, posts, results, ideas, docs and notes live on this device only. Save a backup to Files, iCloud Drive or Google Drive every week or two. ${last ? `Last backup: <b style="color:var(--ink)">${esc(fmtStamp(last))}</b>.` : "<b style='color:var(--danger)'>No backup yet.</b>"}</p>
      <div class="btnrow"><button class="btn primary" type="button" id="bkAll">Back up now</button></div></div>
    <div class="card"><h2>Import</h2>
      <p>Restore a backup, copy everything from your iPhone to your iPad (or back), or bring in a single client file. Import merges: anything already here is kept unless the file has a newer version, and deletes carry over.</p>
      <label class="btn filebtn"><input type="file" accept="application/json,.json" id="impIn">Choose backup file</label></div>
    <div class="card"><h2>Export one client or project</h2>
      <p>One client’s setup, posts, results, ideas and docs in a single file. Useful for moving a client to another device, or handing an account to another manager who uses Client HQ.</p>
      ${D.clients.length ? `<div class="btnrow"><select class="field-s" id="exC" style="width:auto;max-width:100%"><optgroup label="Clients (with their projects)">${D.clients.filter(c => !isProject(c)).sort(byName).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</optgroup><optgroup label="Projects">${D.clients.filter(isProject).sort((a,b) => wsLabel(a).localeCompare(wsLabel(b))).map(c => `<option value="${esc(c.id)}">${esc(wsLabel(c))}</option>`).join("")}</optgroup></select><button class="btn" type="button" id="exGo">Export</button></div>` : `<p class="muted small">Nothing yet.</p>`}</div>
    <div class="card"><h2>Project templates</h2>
      <p>Templates you saved from finished projects (project Setup → Save as template). Pick one under “Start from” when you add a project.</p>
      ${D.templates.length ? `<ul class="tpl-list">${D.templates.slice().sort(byName).map(x => `<li><span><b>${esc(x.name)}</b><span class="muted small">${esc(PT().find(t => t.key === x.projectType)?.label || "")} · ${plural((x.deliverables||[]).length, "deliverable")} · ${plural((x.docs||[]).length, "doc")}</span></span><button class="btn small ghost danger" type="button" data-tdel="${esc(x.id)}">Delete</button></li>`).join("")}</ul>` : `<p class="muted small">No templates yet.</p>`}</div>
    <div class="card"><h2>Field notes for Phase 2</h2>
      <p>Export your notes as Markdown, grouped by type, ready to share with Claude when you plan the next version.</p>
      <div class="btnrow"><button class="btn" type="button" id="mdBtn">Export field notes</button><button class="btn ghost" type="button" id="mdCopy">Copy to clipboard</button></div></div>
    <div class="card"><h2>Storage</h2>
      <p>${esc(usage || "Storage details aren't available in this browser.")}${persisted === true ? " Protected from automatic clean-up." : persisted === false ? " The browser may clear it if the device runs low on space." : ""}</p>
      ${persisted === false ? `<button class="btn" type="button" id="persistBtn">Protect my data</button>` : ""}
      <p style="margin-top:12px;font-size:13px">Client HQ · Phase 1 · v${APP_VERSION} · baseline v${B.version}</p>
      <div class="btnrow">${waitingWorker ? `<button class="btn primary" type="button" id="updNow">Update to the new version</button>` : `<button class="btn" type="button" id="updCheck">Check for updates</button>`}</div></div>
    <div class="card kbd-card"><h2>Keyboard shortcuts</h2>
      <dl class="kv"><dt><kbd>H</kbd></dt><dd>Home</dd><dt><kbd>N</kbd></dt><dd>Plan a post</dd><dt><kbd>C</kbd></dt><dd>Clients and projects</dd><dt><kbd>W</kbd></dt><dd>Week (everything)</dd><dt><kbd>/</kbd></dt><dd>Search clients and projects</dd><dt><kbd>1</kbd>–<kbd>7</kbd></dt><dd>Switch views inside a client or project</dd><dt><kbd>⌘</kbd> <kbd>S</kbd></dt><dd>Save the post or setup</dd></dl></div></div>`;
  $("#bkAll").onclick = () => exportBackup(null);
  $("#impIn").onchange = ev => { const f = ev.target.files[0]; ev.target.value = ""; if (f) importFile(f); };
  if ($("#exGo")) $("#exGo").onclick = () => exportBackup($("#exC").value);
  $$("[data-tdel]").forEach(b => b.onclick = async () => { const keep = await remove("templates", b.dataset.tdel); renderData(); toast("Template deleted.", {label:"Undo", run: async () => { await save("templates", keep); renderData(); }}); });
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
  // v1.4: varied post times, calls to action, and links back to the ideas they came from
  const times = ["17:30","12:15","19:00","11:30","20:30","12:30","18:00","21:30","17:00","09:30","12:00","19:30","08:30","18:30"];
  const ctas = ["Book / reserve","Visit us","Comment","Buy tickets","Order / buy","Save / share","Visit us","Comment","Book / reserve","Visit us","Comment","Book / reserve","Order / buy","Save / share"];
  const fromIdea = {"Old Fashioned, start to finish":"Signature cocktail build", "Smoked rosemary margarita build":"Signature cocktail build", "Friday night in 30 seconds":"Open to close", "Open to close":"Open to close",
    "Meet the team: bar staff":"Meet the team", "3 questions with Chef Tony":"Meet the team", "How to order like a regular":"How to order like a regular", "Happy hour in 15 seconds":"Happy hour in 15 seconds",
    "Guest photo of the week":"Guest photo of the week", "Pairing guide: wings and beer":"Pairing guide", "Prep day POV":"Prep day"};
  const ideaFor = title => { const k = fromIdea[title]; return k ? (ideasOf(c.id).find(i => i.title.startsWith(k)) || {}).id || "" : ""; };
  for (let i = 0; i < hist.length; i++) {
    const [pillar, platform, title, reach, likes, comments, shares, saves, follows] = hist[i];
    await save("posts", {id:uid(), clientId:c.id, title, pillar, series:"", platform, status:"Posted", shootDate:"", postDate:isoOf(addDays(t, -4 - i * 4)), time:times[i % times.length], location:"",
      hook:"", shotList:"", script:"", caption:"", hashtags:"", assets:"", approval:"", notes:"", link:"", cta:ctas[i % ctas.length], ideaId:ideaFor(title),
      reach, views:Math.round(reach * 1.4), likes, comments, shares, saves, follows, clicks:Math.round(reach / (ctas[i % ctas.length] === "Book / reserve" ? 70 : 140))});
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
  const nye = await createProject({name:"New Year’s Eve promo", parentId:c.id, projectType:"holiday", startDate:isoOf(addDays(t, -10)), launchDate:isoOf(addDays(t, 12)), endDate:isoOf(addDays(t, 15)), status:"Active", color:5, sample:true});
  nye.phase = "Production";
  for (const x of nye.targets) if (x.metric === "custom") x.actual = /Reserv/.test(x.label) ? 34 : 12;
  await save("clients", nye);
  const dls = delivOf(nye.id);
  for (const x of dls.slice(0, 2)) { x.status = "Delivered"; x.deliveredAt = x.due; await save("deliverables", x); }
  if (dls[2]) { dls[2].status = "In progress"; await save("deliverables", dls[2]); }
  for (const p of D.posts.filter(x => x.clientId === c.id && /NYE/.test(x.title))) { p.projectId = nye.id; await save("posts", p); }
  await save("posts", {id:uid(), clientId:c.id, projectId:nye.id, title:"NYE announcement", pillar:P[3], series:"", platform:"Instagram Carousel", status:"Posted", shootDate:"", postDate:isoOf(addDays(t, -6)), time:"12:00", location:"", hook:"", shotList:"", script:"", caption:"", hashtags:"", assets:"", approval:"", notes:"", link:"", reach:4800, views:6500, likes:301, comments:44, shares:52, saves:118, follows:19, clicks:61});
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
  if (D.posts.length >= 5 && (!last || Date.now() - Date.parse(last) > 14*864e5)) setTimeout(() => { if (!waitingWorker && $("#toast").hidden) toast("It's been a while since your last backup.", {label:"Back up", run:() => go({name:"data"})}); }, 1200);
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
window.__chq = {D, loadSample, insights, goalState, monthlyReport, wrapReport};
})();
