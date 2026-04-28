const STORAGE_KEY = "lhutovnicek.caseFiles.v2";
const OLD_STORAGE_KEY = "lhutovnicek.caseFiles.v1";
const SETTINGS_KEY = "lhutovnicek.userSettings.v1";
const APP_PIN = "158158";
const $ = (id) => document.getElementById(id);
let cases = loadCases();
let unlocked = false;
let pendingFinishId = null;
let pendingExtend = null;
let pendingZprId = null;
let userSettings = loadSettings();

const els = {
  appShell: $("appShell"), loginScreen: $("loginScreen"), welcomePin: $("welcomePin"), welcomeError: $("welcomeError"), welcomeUnlockBtn: $("welcomeUnlockBtn"),
  list: $("caseList"), empty: $("emptyState"), addBtn: $("addBtn"), dialog: $("caseDialog"), form: $("caseForm"),
  closeDialog: $("closeDialog"), deleteBtn: $("deleteBtn"), search: $("searchInput"), filter: $("filterSelect"), sort: $("sortSelect"),
  countAll: $("countAll"), countUrgent: $("countUrgent"), countOverdue: $("countOverdue"), countTC: $("countTC"), countPR: $("countPR"), countCJ: $("countCJ"),
  defaultDeadlineBtn: $("defaultDeadlineBtn"), todayBtn: $("todayBtn"), caseTypeInfo: $("caseTypeInfo"),
  helpDialog: $("helpDialog"), helpBtn: $("helpBtn"), closeHelp: $("closeHelp"), okHelp: $("okHelp"),
  backupBtn: $("backupBtn"), backupDialog: $("backupDialog"), closeBackup: $("closeBackup"), exportJsonBtn: $("exportJsonBtn"), importJsonBtn: $("importJsonBtn"), exportCsvBtn: $("exportCsvBtn"), wipeBtn: $("wipeBtn"), importInput: $("importInput"),
  settingsBtn: $("settingsBtn"), settingsDialog: $("settingsDialog"), closeSettings: $("closeSettings"),
  finishConfirmDialog: $("finishConfirmDialog"), closeFinishConfirm: $("closeFinishConfirm"), cancelFinishConfirm: $("cancelFinishConfirm"), confirmFinishBtn: $("confirmFinishBtn"), finishConfirmTarget: $("finishConfirmTarget"),
  extendConfirmDialog: $("extendConfirmDialog"), closeExtendConfirm: $("closeExtendConfirm"), cancelExtendConfirm: $("cancelExtendConfirm"), confirmExtendBtn: $("confirmExtendBtn"), extendConfirmTarget: $("extendConfirmTarget"),
  zprConfirmDialog: $("zprConfirmDialog"), closeZprConfirm: $("closeZprConfirm"), cancelZprConfirm: $("cancelZprConfirm"), confirmZprBtn: $("confirmZprBtn"), zprConfirmTarget: $("zprConfirmTarget"),
  setupDialog: $("setupDialog"), setupForm: $("setupForm"), setupRegion: $("setupRegion"), setupUnit: $("setupUnit"), setupExample: $("setupExample"),
  caseKind: $("caseKind"), caseYear: $("caseYear"), caseSerial: $("caseSerial")
};

const CASE_TYPES = {
  TC: { code:"TC", label:"Trestné činy", short:"TČ", deadlineLabel:"2 měsíce", days:null, months:2 },
  PR: { code:"PR", label:"Přestupky", short:"PŘ", deadlineLabel:"30 dní", days:30, months:null },
  CJ: { code:"CJ", label:"Čísla jednací", short:"ČJ", deadlineLabel:"30 dní", days:30, months:null }
};
const TYPE_ORDER = ["TC", "PR", "CJ"];

const REGIONS = [
  { code:"A", name:"Hlavní město Praha", prefix:"KRPA" },
  { code:"B", name:"Jihomoravský kraj", prefix:"KRPB" },
  { code:"C", name:"Jihočeský kraj", prefix:"KRPC" },
  { code:"E", name:"Pardubický kraj", prefix:"KRPE" },
  { code:"H", name:"Královéhradecký kraj", prefix:"KRPH" },
  { code:"J", name:"Kraj Vysočina", prefix:"KRPJ" },
  { code:"K", name:"Karlovarský kraj", prefix:"KRPK" },
  { code:"L", name:"Liberecký kraj", prefix:"KRPL" },
  { code:"M", name:"Olomoucký kraj", prefix:"KRPM" },
  { code:"P", name:"Plzeňský kraj", prefix:"KRPP" },
  { code:"S", name:"Středočeský kraj", prefix:"KRPS" },
  { code:"T", name:"Moravskoslezský kraj", prefix:"KRPT" },
  { code:"U", name:"Ústecký kraj", prefix:"KRPU" },
  { code:"Z", name:"Zlínský kraj", prefix:"KRPZ" }
];

function todayISO(){ return new Date().toISOString().slice(0,10); }
function parseLocalDate(s){ const [y,m,d]=String(s).split("-").map(Number); return new Date(y||1970,(m||1)-1,d||1); }
function toISO(date){ const z=new Date(date.getTime()-date.getTimezoneOffset()*60000); return z.toISOString().slice(0,10); }
function addMonthsISO(dateISO, months){ const d=parseLocalDate(dateISO); const day=d.getDate(); d.setMonth(d.getMonth()+months); if(d.getDate()!==day)d.setDate(0); return toISO(d); }
function addDaysISO(dateISO, days){ const d=parseLocalDate(dateISO); d.setDate(d.getDate()+days); return toISO(d); }
function diffDays(from,to){ const a=parseLocalDate(from), b=parseLocalDate(to); a.setHours(0,0,0,0); b.setHours(0,0,0,0); return Math.round((b-a)/86400000); }
function fmtDate(s){ return parseLocalDate(s).toLocaleDateString("cs-CZ"); }
function escapeHtml(str=""){ return String(str).replace(/[&<>'"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;","\"":"&quot;"}[c])); }
function normalizeText(str=""){ return String(str).toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g,""); }
function detectCaseType(caseNumber=""){
  const n = normalizeText(caseNumber);
  if(/(^|[^A-Z0-9])TC($|[^A-Z0-9])|\/TC|TC-/.test(n)) return "TC";
  if(/(^|[^A-Z0-9])PR($|[^A-Z0-9])|\/PR|PR-/.test(n)) return "PR";
  if(/(^|[^A-Z0-9])CJ($|[^A-Z0-9])|\/CJ|CJ-/.test(n)) return "CJ";
  return "CJ";
}
function typeInfo(fileOrNumber){ const code = typeof fileOrNumber === "string" ? detectCaseType(fileOrNumber) : (fileOrNumber.caseType || detectCaseType(fileOrNumber.caseNumber)); return CASE_TYPES[code] || CASE_TYPES.CJ; }
function defaultDeadlineFor(startDate, caseNumber){
  const t = typeInfo(caseNumber);
  return t.months ? addMonthsISO(startDate, t.months) : addDaysISO(startDate, t.days);
}
function deadlineTextFor(caseNumber){ const t=typeInfo(caseNumber); return `${t.short} – ${t.label}, základní lhůta ${t.deadlineLabel}`; }

function loadCases(){
  try{
    const existing=JSON.parse(localStorage.getItem(STORAGE_KEY));
    if(Array.isArray(existing)) return existing;
    const old=JSON.parse(localStorage.getItem(OLD_STORAGE_KEY));
    if(Array.isArray(old)){ localStorage.setItem(STORAGE_KEY, JSON.stringify(old)); return old; }
  }catch{}
  return [];
}
function saveCases(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(cases)); }
function loadSettings(){
  try{ return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || null; }catch{ return null; }
}
function saveSettings(settings){ userSettings=settings; localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }
function currentPrefix(){ return userSettings?.prefix || "KRPT"; }
function currentUnit(){ return userSettings?.unitCode || ""; }
function typeShortFromCode(code){ return CASE_TYPES[code]?.short || "ČJ"; }
function buildCaseNumber(){
  const serial = String(els.caseSerial?.value || "").replace(/\D/g, "");
  const type = els.caseKind?.value || "CJ";
  const year = els.caseYear?.value || String(new Date().getFullYear());
  const unit = currentUnit();
  const prefix = currentPrefix();
  const number = serial ? `${prefix}-${serial}/${typeShortFromCode(type)}-${year}${unit ? `-${unit}` : ""}` : `${prefix}-/${typeShortFromCode(type)}-${year}${unit ? `-${unit}` : ""}`;
  if($("caseNumber")) $("caseNumber").value = number.toUpperCase();
  return number.toUpperCase();
}
function parseCaseNumberParts(cn=""){
  const n = String(cn).toUpperCase();
  const m = n.match(/^(KRP[A-Z])-([0-9]+)\/(TČ|TC|PŘ|PR|ČJ|CJ)-([0-9]{4})(?:-([A-Z0-9]+))?/);
  if(!m) return null;
  return { prefix:m[1], serial:m[2], type:detectCaseType(m[3]), year:m[4], unit:m[5]||"" };
}
function populateYears(){
  if(!els.caseYear) return;
  const y=new Date().getFullYear();
  els.caseYear.innerHTML="";
  for(let year=y+1; year>=y-6; year--){
    const opt=document.createElement("option"); opt.value=String(year); opt.textContent=String(year);
    if(year===y) opt.selected=true;
    els.caseYear.appendChild(opt);
  }
}
function populateRegions(){
  if(!els.setupRegion) return;
  els.setupRegion.innerHTML=REGIONS.map(r=>`<option value="${r.code}">${r.name} (${r.prefix})</option>`).join("");
  if(userSettings?.regionCode) els.setupRegion.value=userSettings.regionCode;
  if(userSettings?.unitCode) els.setupUnit.value=userSettings.unitCode;
  updateSetupExample();
}
function updateSetupExample(){
  if(!els.setupExample || !els.setupRegion) return;
  const region=REGIONS.find(r=>r.code===els.setupRegion.value) || REGIONS.find(r=>r.code==="T");
  const unit=String(els.setupUnit?.value || "070214").toUpperCase().replace(/[^A-Z0-9]/g, "");
  els.setupExample.textContent = `${region.prefix}-12345/TČ-${new Date().getFullYear()}-${unit || "070214"}`;
}
function showSetupIfNeeded(){
  if(!userSettings?.prefix || !userSettings?.unitCode){
    populateRegions();
    setTimeout(()=>els.setupDialog.showModal(), 100);
    return true;
  }
  return false;
}
function getStatus(file){
  if(file.isFinished) return {text:"Vyřízeno", cls:"done"};
  const r=diffDays(todayISO(), file.deadlineDate);
  if(r<0) return {text:"Po lhůtě", cls:"danger"};
  if(r<=7) return {text:"Nutno řešit", cls:"danger"};
  if(r<=14) return {text:"Blíží se lhůta", cls:"warn"};
  return {text:"V pořádku", cls:"ok"};
}
function visibleCases(){
  const q=els.search.value.trim().toLowerCase();
  const filter=els.filter.value;
  const today=todayISO();
  return cases.filter(file=>{
    const rem=diffDays(today, file.deadlineDate);
    const type=(file.caseType || detectCaseType(file.caseNumber));
    const txt=`${file.caseNumber} ${file.title||""} ${file.note||""}`.toLowerCase();
    const matches=!q || txt.includes(q);
    const byFilter=filter==="all" ||
      (filter==="active" && !file.isFinished) ||
      (filter==="urgent" && !file.isFinished && rem>=0 && rem<=7) ||
      (filter==="warning" && !file.isFinished && rem>=0 && rem<=14) ||
      (filter==="overdue" && !file.isFinished && rem<0) ||
      (filter==="finished" && file.isFinished) ||
      (filter==="typeTC" && type==="TC") ||
      (filter==="typePR" && type==="PR") ||
      (filter==="typeCJ" && type==="CJ");
    return matches && byFilter;
  }).sort((a,b)=>{
    if(a.isFinished!==b.isFinished) return Number(a.isFinished)-Number(b.isFinished);
    const az = !a.isFinished && !!a.zprStartedAt;
    const bz = !b.isFinished && !!b.zprStartedAt;
    if(az!==bz) return Number(bz)-Number(az);
    switch(els.sort.value){
      case "typeAsc": return TYPE_ORDER.indexOf((a.caseType || detectCaseType(a.caseNumber)))-TYPE_ORDER.indexOf(b.caseType || detectCaseType(b.caseNumber)) || parseLocalDate(a.deadlineDate)-parseLocalDate(b.deadlineDate);
      case "deadlineDesc": return parseLocalDate(b.deadlineDate)-parseLocalDate(a.deadlineDate);
      case "reviewDesc": return diffDays(b.startDate,todayISO())-diffDays(a.startDate,todayISO());
      case "createdDesc": return String(b.updatedAt||b.createdAt||"").localeCompare(String(a.updatedAt||a.createdAt||""));
      case "titleAsc": return String(a.title||a.caseNumber).localeCompare(String(b.title||b.caseNumber),"cs");
      default: return parseLocalDate(a.deadlineDate)-parseLocalDate(b.deadlineDate);
    }
  });
}
function renderCaseCard(file){
  const today=todayISO(), rem=diffDays(today,file.deadlineDate), review=diffDays(file.startDate,today), status=getStatus(file), t=typeInfo(file);
  const remText=file.isFinished?"uzavřeno":rem<0?`${Math.abs(rem)} dní po lhůtě`:`${rem} dní zbývá`;
  const reminderText=file.isFinished?"—":`T-${file.reminderDays??7} dní`;
  const zprActive = !file.isFinished && !!file.zprStartedAt;
  const zprRemaining = zprActive ? diffDays(today, file.zprDeadlineDate || addDaysISO(file.zprStartedAt, 14)) : null;
  const zprPanel = zprActive ? `<div class="zpr-panel"><strong>ZPŘ zahájeno</strong><span>Lhůta ZPŘ do ${fmtDate(file.zprDeadlineDate || addDaysISO(file.zprStartedAt, 14))} · ${zprRemaining < 0 ? `${Math.abs(zprRemaining)} dní po lhůtě` : `${zprRemaining} dní zbývá`}</span><small>Doporučení: spis mít u státního zástupce nejpozději 10. den.</small></div>` : "";
  return `<article class="case-card ${zprActive ? "zpr-active" : ""}" data-id="${file.id}">
    <div class="case-main"><div><div class="case-number">${escapeHtml(file.caseNumber)}</div><div class="case-title">${escapeHtml(file.title||"Bez názvu")}</div></div><div class="badge-stack"><span class="type-badge ${t.code.toLowerCase()}">${t.short}</span>${zprActive ? `<span class="badge zpr-badge">ZPŘ</span>` : ""}<span class="badge ${status.cls}">${status.text}</span></div></div>
    ${zprPanel}
    <div class="meta">
      <div><small>Typ spisu</small><strong>${t.label}</strong></div><div><small>Základní lhůta</small><strong>${t.deadlineLabel}</strong></div>
      <div><small>Do konce lhůty</small><strong>${remText}</strong></div><div><small>Prověřováno</small><strong>${Math.max(0,review)} dní</strong></div>
      <div><small>Zahájeno</small><strong>${fmtDate(file.startDate)}</strong></div><div><small>Lhůta do</small><strong>${fmtDate(file.deadlineDate)}</strong></div>
      <div><small>Upozornění</small><strong>${reminderText}</strong></div><div><small>Upraveno</small><strong>${file.updatedAt?new Date(file.updatedAt).toLocaleDateString("cs-CZ"):"—"}</strong></div>
    </div>${file.note?`<div class="note">${escapeHtml(file.note)}</div>`:""}
    <div class="card-actions"><button class="secondary-btn" data-action="edit" data-id="${file.id}">Upravit</button>${(!file.isFinished && t.code === "TC") ? `${!zprActive ? `<button class="primary-btn" data-action="zpr" data-id="${file.id}">ZPŘ</button>` : ""}<button class="secondary-btn" data-action="extend" data-months="1" data-id="${file.id}">+1 měsíc</button><button class="secondary-btn" data-action="extend" data-months="2" data-id="${file.id}">+2 měsíce</button>` : ""}<button class="secondary-btn" data-action="finish" data-id="${file.id}">${file.isFinished?"Vrátit mezi aktivní":"Vyřízeno"}</button></div>
  </article>`;
}
function render(){
  if(!unlocked) return;
  const today=todayISO();
  const active=cases.filter(c=>!c.isFinished);
  els.countAll.textContent=active.length;
  els.countUrgent.textContent=active.filter(c=>{const r=diffDays(today,c.deadlineDate); return r>=0&&r<=7;}).length;
  els.countOverdue.textContent=active.filter(c=>diffDays(today,c.deadlineDate)<0).length;
  els.countTC.textContent=active.filter(c=>(c.caseType || detectCaseType(c.caseNumber))==="TC").length;
  els.countPR.textContent=active.filter(c=>(c.caseType || detectCaseType(c.caseNumber))==="PR").length;
  els.countCJ.textContent=active.filter(c=>(c.caseType || detectCaseType(c.caseNumber))==="CJ").length;
  const items=visibleCases();
  els.empty.hidden=items.length>0;
  const grouped = TYPE_ORDER.map(type=>({type, items:items.filter(c=>(c.caseType || detectCaseType(c.caseNumber))===type)})).filter(g=>g.items.length);
  els.list.innerHTML=grouped.map(g=>{
    const t=CASE_TYPES[g.type];
    return `<section class="case-section"><div class="section-head"><h2>${t.short} – ${t.label}</h2><span>${g.items.length}</span></div>${g.items.map(renderCaseCard).join("")}</section>`;
  }).join("");
}
function unlock(){
  if(els.welcomePin.value===APP_PIN){
    unlocked=true;
    els.welcomeError.hidden=true;
    els.loginScreen.hidden=true;
    els.loginScreen.style.display="none";
    els.appShell.hidden=false;
    els.appShell.style.display="block";
    window.scrollTo({top:0, behavior:"instant"});
    populateYears(); render();
    if(!showSetupIfNeeded()){ setTimeout(()=>{ if(!localStorage.getItem("lhutovnicek.helpSeen")){ els.helpDialog.showModal(); localStorage.setItem("lhutovnicek.helpSeen","1"); } },500); }
  }else{ els.welcomeError.hidden=false; els.welcomePin.select(); }
}
function updateTypeHint(){
  buildCaseNumber();
  const typeCode = els.caseKind?.value || "CJ";
  const start=$("startDate").value || todayISO();
  const t = CASE_TYPES[typeCode] || CASE_TYPES.CJ;
  els.caseTypeInfo.textContent = `${t.short} – ${t.label}, základní lhůta ${t.deadlineLabel}. Výsledné ČJ: ${$("caseNumber").value}`;
  els.defaultDeadlineBtn.textContent = `Nastavit základní lhůtu: ${t.deadlineLabel}`;
  if(!$("caseId").value && start){ $("deadlineDate").value=defaultDeadlineFor(start, $("caseNumber").value); }
}
function openNew(){
  if(!userSettings?.prefix || !userSettings?.unitCode){ populateRegions(); els.setupDialog.showModal(); return; }
  els.form.reset(); populateYears(); $("caseId").value=""; $("dialogTitle").textContent="Přidat spis"; els.caseKind.value="TC"; els.caseYear.value=String(new Date().getFullYear()); els.caseSerial.value=""; $("startDate").value=todayISO(); $("deadlineDate").value=defaultDeadlineFor(todayISO(), "TČ"); $("reminderDays").value=7; els.deleteBtn.hidden=true; updateTypeHint(); els.dialog.showModal();
}
function openEdit(id){ const f=cases.find(c=>c.id===id); if(!f)return; populateYears(); const parts=parseCaseNumberParts(f.caseNumber); $("caseId").value=f.id; if(parts){ els.caseSerial.value=parts.serial; els.caseKind.value=f.caseType || parts.type; if([...els.caseYear.options].some(o=>o.value===parts.year)) els.caseYear.value=parts.year; else { const opt=document.createElement("option"); opt.value=parts.year; opt.textContent=parts.year; els.caseYear.prepend(opt); els.caseYear.value=parts.year; } } else { els.caseSerial.value=""; els.caseKind.value=f.caseType || detectCaseType(f.caseNumber); } $("caseNumber").value=String(f.caseNumber||"").toUpperCase(); $("caseTitle").value=String(f.title||"").toUpperCase(); $("startDate").value=f.startDate; $("deadlineDate").value=f.deadlineDate; $("reminderDays").value=f.reminderDays??7; $("note").value=f.note||""; $("isFinished").checked=!!f.isFinished; $("dialogTitle").textContent="Upravit spis"; els.deleteBtn.hidden=false; updateTypeHint(); els.dialog.showModal(); }
function downloadFile(name, content, type){ const blob=new Blob([content],{type}); const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download=name; a.click(); URL.revokeObjectURL(url); }
function csvCell(v){ return `"${String(v??"").replaceAll('"','""')}"`; }

els.welcomeUnlockBtn.addEventListener("click", unlock);
els.welcomePin.addEventListener("keydown", e=>{ if(e.key==="Enter") unlock(); });
els.addBtn.addEventListener("click", openNew);
els.closeDialog.addEventListener("click",()=>els.dialog.close());
els.defaultDeadlineBtn.addEventListener("click",()=>{$("deadlineDate").value=defaultDeadlineFor($("startDate").value||todayISO(), $("caseNumber").value);});
els.todayBtn.addEventListener("click",()=>{$("startDate").value=todayISO(); $("deadlineDate").value=defaultDeadlineFor(todayISO(), $("caseNumber").value); updateTypeHint();});
function forceUpperInput(el){ const start=el.selectionStart; const end=el.selectionEnd; el.value=el.value.toUpperCase(); try{ el.setSelectionRange(start,end); }catch{} }
els.caseKind.addEventListener("change", updateTypeHint);
els.caseYear.addEventListener("change", updateTypeHint);
els.caseSerial.addEventListener("input", e=>{ e.target.value=e.target.value.replace(/\D/g, ""); updateTypeHint(); });
$("caseTitle").addEventListener("input", e=>forceUpperInput(e.target));
$("startDate").addEventListener("change",()=>{ if(!$("caseId").value) $("deadlineDate").value=defaultDeadlineFor($("startDate").value, $("caseNumber").value); updateTypeHint(); });
els.search.addEventListener("input",render); els.filter.addEventListener("change",render); els.sort.addEventListener("change",render);
document.querySelectorAll("[data-quick-filter]").forEach(btn=>btn.addEventListener("click",()=>{els.filter.value=btn.dataset.quickFilter; render();}));
els.form.addEventListener("submit", e=>{ e.preventDefault(); const id=$("caseId").value || (crypto.randomUUID?crypto.randomUUID():String(Date.now())); const previous=cases.find(c=>c.id===id); const now=new Date().toISOString(); const cn=buildCaseNumber().trim().toUpperCase(); const title=$("caseTitle").value.trim().toUpperCase(); const data={id, caseNumber:cn, caseType:els.caseKind.value || detectCaseType(cn), title:title, startDate:$("startDate").value, deadlineDate:$("deadlineDate").value, reminderDays:Number($("reminderDays").value||7), note:$("note").value.trim(), isFinished:$("isFinished").checked, zprStartedAt:previous?.zprStartedAt||null, zprDeadlineDate:previous?.zprDeadlineDate||null, createdAt:previous?.createdAt||now, updatedAt:now}; const idx=cases.findIndex(c=>c.id===id); if(idx>=0) cases[idx]=data; else cases.push(data); saveCases(); render(); els.dialog.close(); });
els.deleteBtn.addEventListener("click",()=>{ const id=$("caseId").value; if(confirm("Opravdu smazat tento spis?")){ cases=cases.filter(c=>c.id!==id); saveCases(); render(); els.dialog.close(); } });
els.list.addEventListener("click", e=>{
  const btn=e.target.closest("button[data-action]");
  if(!btn)return;
  const id=btn.dataset.id;
  const f=cases.find(c=>c.id===id);
  if(!f)return;
  if(btn.dataset.action==="edit") openEdit(id);
  if(btn.dataset.action==="extend"){
    if((f.caseType || detectCaseType(f.caseNumber))!=="TC") return;
    const months = Number(btn.dataset.months||1);
    pendingExtend = { id, months };
    const newDeadline = addMonthsISO(f.deadlineDate, months);
    els.extendConfirmTarget.innerHTML=`<strong>${escapeHtml(f.caseNumber)}</strong><br>${escapeHtml(f.title||"Bez názvu")}<br><small>Aktuální lhůta: ${fmtDate(f.deadlineDate)} → nová lhůta: ${fmtDate(newDeadline)} (+${months} měsíc${months===1?"":"e"})</small>`;
    els.confirmExtendBtn.textContent = `Ano, prodloužit o ${months} měsíc${months===1?"":"e"}`;
    els.extendConfirmDialog.showModal();
  }
  if(btn.dataset.action==="zpr"){
    if((f.caseType || detectCaseType(f.caseNumber))!=="TC") return;
    pendingZprId=id;
    els.zprConfirmTarget.innerHTML=`<strong>${escapeHtml(f.caseNumber)}</strong><br>${escapeHtml(f.title||"Bez názvu")}`;
    els.zprConfirmDialog.showModal();
  }
  if(btn.dataset.action==="finish"){
    if(f.isFinished){
      f.isFinished=false;
      f.updatedAt=new Date().toISOString();
      saveCases(); render();
    } else {
      pendingFinishId=id;
      els.finishConfirmTarget.innerHTML=`<strong>${escapeHtml(f.caseNumber)}</strong><br>${escapeHtml(f.title||"Bez názvu")}`;
      els.finishConfirmDialog.showModal();
    }
  }
});

els.closeFinishConfirm.addEventListener("click",()=>{ pendingFinishId=null; els.finishConfirmDialog.close(); });
els.cancelFinishConfirm.addEventListener("click",()=>{ pendingFinishId=null; els.finishConfirmDialog.close(); });
els.confirmFinishBtn.addEventListener("click",()=>{
  const f=cases.find(c=>c.id===pendingFinishId);
  if(f){ f.isFinished=true; f.updatedAt=new Date().toISOString(); saveCases(); render(); }
  pendingFinishId=null;
  els.finishConfirmDialog.close();
});


els.closeExtendConfirm.addEventListener("click",()=>{ pendingExtend=null; els.extendConfirmDialog.close(); });
els.cancelExtendConfirm.addEventListener("click",()=>{ pendingExtend=null; els.extendConfirmDialog.close(); });
els.confirmExtendBtn.addEventListener("click",()=>{
  if(!pendingExtend){ els.extendConfirmDialog.close(); return; }
  const f=cases.find(c=>c.id===pendingExtend.id);
  if(f && (f.caseType || detectCaseType(f.caseNumber))==="TC"){
    f.deadlineDate=addMonthsISO(f.deadlineDate, pendingExtend.months);
    f.updatedAt=new Date().toISOString();
    saveCases(); render();
  }
  pendingExtend=null;
  els.extendConfirmDialog.close();
});
els.closeZprConfirm.addEventListener("click",()=>{ pendingZprId=null; els.zprConfirmDialog.close(); });
els.cancelZprConfirm.addEventListener("click",()=>{ pendingZprId=null; els.zprConfirmDialog.close(); });
els.confirmZprBtn.addEventListener("click",()=>{
  const f=cases.find(c=>c.id===pendingZprId);
  if(f && (f.caseType || detectCaseType(f.caseNumber))==="TC"){
    const start=todayISO();
    f.zprStartedAt=start;
    f.zprDeadlineDate=addDaysISO(start,14);
    f.updatedAt=new Date().toISOString();
    saveCases(); render();
    alert("Bylo započato ZPŘ. Lhůta ZPŘ je 14 dní, ale nezapomeň, že státní zástupce chce mít nejčastěji zkompletovaný spis 10. den u sebe");
  }
  pendingZprId=null;
  els.zprConfirmDialog.close();
});

els.helpBtn.addEventListener("click",()=>els.helpDialog.showModal()); els.closeHelp.addEventListener("click",()=>els.helpDialog.close()); els.okHelp.addEventListener("click",()=>els.helpDialog.close());
els.backupBtn.addEventListener("click",()=>els.backupDialog.showModal()); els.closeBackup.addEventListener("click",()=>els.backupDialog.close());
els.exportJsonBtn.addEventListener("click",()=>downloadFile(`lhutovnicek-zaloha-${todayISO()}.json`, JSON.stringify({version:"2.8",exportedAt:new Date().toISOString(),cases},null,2),"application/json"));
els.exportCsvBtn.addEventListener("click",()=>{ const rows=[["Typ","CJ","Nazev","Zahajeno","Lhuta do","Dni zbyva","Proverovano dni","Stav","Poznamka"],...cases.map(c=>[typeInfo(c).short,c.caseNumber,c.title,c.startDate,c.deadlineDate,diffDays(todayISO(),c.deadlineDate),diffDays(c.startDate,todayISO()),getStatus(c).text,c.note])]; downloadFile(`lhutovnicek-export-${todayISO()}.csv`, rows.map(r=>r.map(csvCell).join(";")).join("\n"),"text/csv;charset=utf-8"); });
els.importJsonBtn.addEventListener("click",()=>els.importInput.click());
els.importInput.addEventListener("change", async()=>{ const file=els.importInput.files[0]; if(!file)return; try{ const parsed=JSON.parse(await file.text()); const imported=Array.isArray(parsed)?parsed:parsed.cases; if(!Array.isArray(imported)) throw new Error(); if(confirm(`Importovat ${imported.length} spisů? Aktuální data budou nahrazena.`)){ cases=imported.map(c=>({...c, caseType: detectCaseType(c.caseNumber)})); saveCases(); render(); els.backupDialog.close(); } }catch{ alert("Soubor se nepodařilo načíst jako zálohu Lhůtovníčku."); } els.importInput.value=""; });
els.wipeBtn.addEventListener("click",()=>{ if(confirm("Opravdu smazat všechny spisy v tomto zařízení?")){ cases=[]; saveCases(); render(); els.backupDialog.close(); } });
els.settingsBtn.addEventListener("click",()=>els.settingsDialog.showModal()); els.closeSettings.addEventListener("click",()=>els.settingsDialog.close());
populateYears();
populateRegions();
els.setupRegion.addEventListener("change", updateSetupExample);
els.setupUnit.addEventListener("input", e=>{ e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); updateSetupExample(); });
els.setupForm.addEventListener("submit", e=>{
  e.preventDefault();
  const region=REGIONS.find(r=>r.code===els.setupRegion.value) || REGIONS.find(r=>r.code==="T");
  const unit=String(els.setupUnit.value||"").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if(!unit){ alert("Zadej označení útvaru."); return; }
  saveSettings({ regionCode:region.code, regionName:region.name, prefix:region.prefix, unitCode:unit });
  els.setupDialog.close();
  if(!localStorage.getItem("lhutovnicek.helpSeen")){ els.helpDialog.showModal(); localStorage.setItem("lhutovnicek.helpSeen","1"); }
});
els.welcomePin.focus();
