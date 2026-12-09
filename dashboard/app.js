(()=>{"use strict";const DATA=window.RADAR,EV=window.RADAR_EVIDENCE||null,root=document.getElementById("board");if(!DATA||
!root)return;const state={q:"",category:"all",chain:"all",verdict:"all",view:"board",sort:"rank",dir:1,selected:null,cap:1e4,
share:8,weeks:12,focus:!1,lq:"",lb:"all",lsort:"ord",ldir:1},money=new Intl.NumberFormat("en-US",{maximumFractionDigits:0}),
fmtUsd=n=>{if(n==null||!isFinite(n))return"n/a";const s=n<0?"-":"",a=Math.abs(n);return a>=1e9?s+"$"+(a/1e9).toFixed(a>=
1e10?0:2)+"B":a>=1e6?s+"$"+(a/1e6).toFixed(a>=1e8?0:1)+"M":a>=1e3?s+"$"+(a/1e3).toFixed(a>=1e5?0:1)+"K":a<100?s+"$"+a.toFixed(
2):s+"$"+money.format(a)},fmtPct=n=>n==null||!isFinite(n)?"n/a":(n>0?"+":"")+n.toFixed(1)+"%",fmtAge=d=>d==null?"\u2014":
d>=365?(d/365).toFixed(1)+"y":Math.round(d)+"d",fmtOdds=p=>(p*100).toFixed(0)+"%",fmtX=n=>n==null?"\u2014":n.toFixed(2)+
"\xD7",clampN=(n,lo,hi)=>Math.min(Math.max(n,lo),hi),esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(
/>/g,"&gt;").replace(/"/g,"&quot;"),el=(tag,attrs,...kids)=>{const node=document.createElement(tag);return Object.entries(
attrs||{}).forEach(([k,v])=>{v!=null&&(k==="class"?node.className=v:k==="text"?node.textContent=v:k.slice(0,2)==="on"?node.
addEventListener(k.slice(2),v):node.setAttribute(k,v))}),kids.forEach(function f(c){c!=null&&(Array.isArray(c)?c.forEach(
f):typeof c=="string"||typeof c=="number"?node.appendChild(document.createTextNode(String(c))):node.appendChild(c))}),node},
frag=html=>{const t2=document.createElement("template");return t2.innerHTML=html,t2.content},svgEl=(tag,attrs)=>{const node=document.
createElementNS("http://www.w3.org/2000/svg",tag);return Object.entries(attrs||{}).forEach(([k,v])=>node.setAttribute(k,
v)),node},t=txt=>el("span",{text:txt}),td=(v,cls)=>"<td"+(cls?' class="'+cls+'"':"")+">"+v+"</td>",tdn=(v,cls)=>td(v,"nu\
m"+(cls?" "+cls:"")),field=(forId,label,ctrl)=>el("div",{class:"field"},el("label",{for:forId,text:label}),ctrl),categoryOf=r=>r.
category||"Other",chainLabel=r=>r.chains&&r.chains.length?r.chains.join(", "):"unlisted chain",unique=v=>[...new Set(v)].
sort(),econOf=(r,capUsd=state.cap,sharePct=state.share,weeks=state.weeks)=>{const cap=Math.min(capUsd,r.tvl_usd*2e-4),gross=r.
implied_value_usd*(sharePct/100)*(cap/(r.tvl_usd+cap)),fees=(weeks+2)*(r.tx_fee_usd??1),hours=.75+weeks*10/60,bench=cap*
.04*(weeks/52),netF=gross-fees,netB=netF-bench,nph=netF/hours,v=netB>0&&nph>=25?"FARM":netF>0?"MARGINAL":"SKIP";return{cap,
gross,fees,bench,netF,netB,hours,nph,v}},boardChecksum=rows=>{let h=2166136261;const s=rows.map(r=>r.slug+":"+r.implied_value_usd).
join("|");for(let i=0;i<s.length;i++)h^=s.charCodeAt(i),h=Math.imul(h,16777619);return(h>>>0).toString(16).padStart(8,"0")},
evGroup=category=>{const c=(category||"").toLowerCase();return c.includes("lend")||c.includes("cdp")||c.includes("collat\
eral")?"Credit":c.includes("dex")||c.includes("derivative")||c.includes("basis trading")||c.includes("perpetual")?"Tradi\
ng markets":c.includes("yield")||c.includes("curator")||c.includes("allocator")||c.includes("farm")||c.includes("liquidi\
ty manager")?"Yield & allocation":c.includes("staking")||c.includes("restak")?"Staking infrastructure":c.includes("rwa")||
c.includes("stable")||c.includes("index")||c.includes("anchor btc")||c.includes("decentralized btc")||c.includes("wrappe\
r")?"Asset-backed":c.includes("chain")||c.includes("payment")||c.includes("bridge")?"Infrastructure":c.includes("predict\
ion")||c.includes("insurance")||c.includes("privacy")||c.includes("ai")||c.includes("nft")||c.includes("otc")||c.includes(
"governance")||c.includes("card")?"Specialized markets":"Other protocols"},rederive=(()=>{if(!EV||!EV.value_model||!EV.odds_model||
!EV.odds_model.beta)return null;const vm=EV.value_model,om=EV.odds_model,gc=om.growth_clamp,ua=om.unknown_age_days,md=om.
mature_days,rootOf=slug=>(slug.split("-")[0]||slug).toLowerCase();return()=>{let ok=0,maxDev=0;for(const r of DATA.rows){
const g=r.change_7d??0,f=[1,Math.log10(Math.max(r.tvl_usd,1))];vm.spec.growth&&f.push(clampN(g,-gc,gc)/gc),vm.spec.age&&
f.push(Math.log1p(r.age_days??ua)/Math.log1p(md)),vm.spec.chains&&f.push(Math.log1p(r.chains.length));const pred=f.reduce(
(s,v,j)=>s+v*(vm.beta[j]||0),0)+(vm.family_offsets[evGroup(r.category)]||0)+(vm.category_offsets[r.category||"(none)"]||
0)-vm.recentre,launch=Math.max(1,Math.round(Math.pow(10,pred))),a=Math.log1p(r.age_days??ua)/Math.log1p(md),feat=[];if(om.
spec.age&&feat.push(a),om.spec.age2&&feat.push(a*a),om.spec.size&&feat.push(Math.log10(Math.max(r.tvl_usd,1))),om.spec.growth&&
feat.push(clampN(g,-gc,gc)/gc),om.spec.chains&&feat.push(Math.log1p(r.chains.length)),om.spec.famtok&&feat.push((om.fam_pos[rootOf(
r.slug)]||0)>0?1:0),om.spec.family)for(const grp of om.groups.slice(1))feat.push(evGroup(r.category)===grp?1:0);const x=[
1,...feat.map((v,j)=>j<om.means.length?(v-om.means[j])/om.stds[j]:v)],eta=clampN(x.reduce((s,v,j)=>s+v*(om.beta[j]||0),0),
-25,25),o=clampN(1/(1+Math.exp(-eta)),om.clamp[0],om.clamp[1]),implied=Math.max(1,Math.round(launch*o)),dev=Math.abs(implied-
r.implied_value_usd);dev===0&&ok++,dev>maxDev&&(maxDev=dev)}return{ok,n:DATA.rows.length,maxDev}}})(),NUMKEY=",cap,share\
,weeks,dir,ldir,",readHash=()=>{const params=new URLSearchParams(location.hash.replace(/^#/,""));"q,category,chain,verdi\
ct,view,cap,share,weeks,sort,dir,lq,lb,lsort,ldir".split(",").forEach(k=>{const v=params.get(k);v!==null&&(state[k]=NUMKEY.
includes(","+k+",")?Number(v)||state[k]:v)});const sel=params.get("p");sel!==null&&(state.selected=sel),state.focus=params.
get("focus")==="1",state.verdict==="FARM"&&params.get("sort")===null&&(state.sort="netph",state.dir=-1)},writeHash=()=>{
const params=new URLSearchParams;state.q&&params.set("q",state.q),state.selected&&params.set("p",state.selected),state.focus&&
params.set("focus","1"),state.lq&&params.set("lq",state.lq),[["view","board"],["category","all"],["chain","all"],["verdi\
ct","all"],["cap",1e4],["share",8],["weeks",12],["sort","rank"],["dir",1],["lb","all"],["lsort","ord"],["ldir",1]].forEach(
([k,d])=>{state[k]!==d&&params.set(k,String(state[k]))});const enc=params.toString();history.replaceState(null,"",enc?"#"+
enc:location.pathname+location.search)},filteredRows=(verdict=state.verdict)=>{const q=state.q.trim().toLowerCase();return DATA.
rows.filter(row=>state.category!=="all"&&categoryOf(row)!==state.category||state.chain!=="all"&&(row.chains||[]).indexOf(
state.chain)<0||verdict!=="all"&&econOf(row).v!==verdict?!1:q?[row.name,row.slug,categoryOf(row),chainLabel(row),row.evidence_group,
econOf(row).v,row.on_watchlist?"watchlist":"off-list"].join(" ").toLowerCase().indexOf(q)>=0:!0)},SORTKEY={tvl:"tvl_usd",
odds:"token_odds",launch:"launch_value_usd",implied:"implied_value_usd",rank:"rank"},sorted=list=>list.slice().sort((a,b)=>{
let av,bv;const k=SORTKEY[state.sort];return k?(av=a[k],bv=b[k]):state.sort==="name"?(av=a.name.toLowerCase(),bv=b.name.
toLowerCase()):state.sort==="growth"?(av=a.change_7d??-1/0,bv=b.change_7d??-1/0):state.sort==="age"?(av=a.age_days??1/0,
bv=b.age_days??1/0):state.sort==="netph"?(av=econOf(a).nph,bv=econOf(b).nph):(av=a.rank,bv=b.rank),av<bv?-state.dir:av>bv?
state.dir:a.slug<b.slug?-1:a.slug>b.slug?1:0}),reSort=key=>{state.sort===key?state.dir=-state.dir:(state.sort=key,state.
dir=key==="name"||key==="rank"?1:-1),writeHash(),renderMain()},rowClick=tbody=>tbody.addEventListener("click",e=>{const tr=e.
target.closest("tr[data-slug]");tr&&openDetail(tr.dataset.slug)}),BUCKETS={ranked_watchlist:["ranked \xB7 watchlist","s-\
wl"],ranked_off_floor:["ranked \xB7 off-list \u2265 floor","s-off"],ranked_below_floor:["ranked \xB7 below floor","s-ear\
ly"],comp:["priced comp","s-comp"],recorded_no_cap:["token \xB7 no cap","s-rec"],recorded_form:["token \xB7 non-indep.",
"s-rec"],recorded_extreme:["token \xB7 extreme cap/TVL","s-rec"],aside_liquid_staking:["aside \xB7 liquid staking","s-ls\
t"],aside_bridge:["aside \xB7 bridge","s-bridge"],aside_exchange:["aside \xB7 exchange","s-cex"],aside_versioned_wrapped:[
"aside \xB7 vers./wrapped","s-ver"]},ACCT_KEYS={ranked_watchlist:"ranked_watchlist",ranked_off_floor:"ranked_off_floor",
ranked_below_floor:"ranked_below_floor",comp:"comps_used",recorded_no_cap:"recorded_no_positive_cap",recorded_form:"comp\
s_excluded_form",recorded_extreme:"comps_extreme_ratio",aside_liquid_staking:"aside_liquid_staking",aside_bridge:"aside_\
bridge",aside_exchange:"aside_exchange",aside_versioned_wrapped:"aside_versioned_wrapped"},LEDGER_ORD=new Map((DATA.ledger||
[]).map((r,i)=>[r.slug,i])),ledgerFiltered=()=>{const q=state.lq.trim().toLowerCase();return(DATA.ledger||[]).filter(r=>(state.
lb==="all"||r.bucket===state.lb)&&(!q||[r.name,r.slug,r.category||"",(r.chains||[]).join(" "),r.bucket,r.reason].join(" ").
toLowerCase().indexOf(q)>=0))},ledgerSorted=list=>list.slice().sort((a,b)=>{const k=state.lsort,[av,bv]=k==="name"?[a.name.
toLowerCase(),b.name.toLowerCase()]:k==="tvl"?[a.tvl_usd,b.tvl_usd]:k==="mcap"?[a.mcap_usd??-1,b.mcap_usd??-1]:k==="rank"?
[a.rank??1e9,b.rank??1e9]:k==="age"?[a.age_days??-1,b.age_days??-1]:[LEDGER_ORD.get(a.slug)??0,LEDGER_ORD.get(b.slug)??0];
return av<bv?-state.ldir:av>bv?state.ldir:a.slug<b.slug?-1:1}),ledgerCounts=()=>{const c={};return(DATA.ledger||[]).forEach(
r=>{c[r.bucket]=(c[r.bucket]||0)+1}),c},topbar=()=>{const vm=EV&&EV.value_model,txt=vm?"launch = 10^("+vm.intercept.toFixed(
3)+" + "+vm.tvl_slope.toFixed(3)+"\xB7log\u2081\u2080TVL + offsets)":"launch = 10^(\u03B2\u2080 + \u03B2\u2081\xB7log\u2081\u2080TVL + offsets)";
return el("div",null,el("div",{class:"topbar"},el("div",{class:"brand"},el("span",{class:"signal"}),el("div",null,el("b",
{text:"Token Radar"}),el("small",{text:"pre-token launch board"}))),el("div",{class:"meta formula"},el("span",{text:txt+
" \xB7 implied = launch \xD7 odds"})),el("div",{class:"meta"},t("snapshot "+DATA.as_of),t(DATA.model_version),t(DATA.ledger_size+
" rows \xB7 local-only"))),el("p",{class:"method"},"Implied value = fitted if-launch value \xD7 token-record odds. ",el(
"b",{text:"Every term is fit on this snapshot and kept only if it improves held-out results"}),"."))},kpi=(label,value,sub)=>el(
"div",{class:"kpi"},el("span",{class:"kpi-label",text:label}),el("b",{class:"kpi-value",text:value}),sub?el("small",{class:"\
kpi-sub",text:sub}):null),kpiRow=()=>{if(!EV)return null;const fv=EV.value_terms.filter(x=>x.term==="category")[0],flat=EV.
value_terms[0],kept=EV.odds_terms.filter(x=>x.kept),odds=kept.length?kept[kept.length-1]:null,v=EV.verdicts;return el("d\
iv",{class:"kpis"},kpi("walk-forward miss",fv?fmtX(fv.wf_miss):"\u2014","vs "+(flat?fmtX(flat.wf_miss):"\u2014")+" flat \
0.25\xD7 TVL"),kpi("range honesty",Math.round(EV.honesty.cov25_75*100)+"%/"+Math.round(EV.honesty.cov10_90*100)+"%","50%\
/80% band coverage \xB7 "+EV.honesty.rolling_points+" origins"),kpi("token-record odds",odds?"AUC "+odds.fold_auc.map(a=>a.
toFixed(2)).join("/"):"\u2014",odds?"rolling Brier "+odds.wf_brier.toFixed(3)+" \xB7 AUC "+odds.wf_auc.toFixed(3):""),kpi(
"terms survived",EV.value_terms.filter(x=>x.kept).length+"/"+EV.value_terms.length+"v \xB7 "+(kept.length-1)+"/"+(EV.odds_terms.
length-1)+"o","held-out"),kpi("farm verdicts",v.farm+"/"+v.marginal+"/"+v.skip,"beats 4% cash & \u2265$25/h \xB7 default"),
kpi("watchlist",EV.integrity.watchlist_covered+"/"+EV.integrity.watchlist_size,"every flagged row ranked"))},ACCT_SEGS=a=>[
[a.ranked_watchlist,"s-wl","watchlist"],[a.ranked_off_floor,"s-off","off-list \u2265 floor"],[a.ranked_below_floor,"s-ea\
rly","below floor"],[a.comps_used,"s-comp","usable comps"],[a.recorded_no_positive_cap,"s-rec","token, no cap"],[a.comps_excluded_form,
"s-rec2","token, non-independent"],[a.comps_extreme_ratio,"s-rec3","token, extreme ratio"],[a.aside_liquid_staking,"s-ls\
t","liquid staking"],[a.aside_bridge,"s-bridge","bridges"],[a.aside_exchange,"s-cex","exchange"],[a.aside_versioned_wrapped,
"s-ver","versioned/wrapped"]],integrityStrip=()=>{const rows=DATA.rows,slugs=new Set;let monotonic=!0,nonIncreasing=!0,wl=0;
rows.forEach((r,i)=>{slugs.add(r.slug),r.rank!==i+1&&(monotonic=!1),i>0&&r.implied_value_usd>rows[i-1].implied_value_usd&&
(nonIncreasing=!1),r.on_watchlist&&wl++});const cs=boardChecksum(rows),it=EV&&EV.integrity,impliedSum=rows.reduce((n,r)=>n+
r.implied_value_usd,0),L=DATA.ledger||[],lc=ledgerCounts(),lslug=new Set(L.map(r=>r.slug)),a=EV?EV.accounting:null,ledgerOk=a?
L.length===a.total_rows&&lslug.size===L.length&&Object.keys(ACCT_KEYS).every(b=>(lc[b]||0)===a[ACCT_KEYS[b]]):L.length===
DATA.ledger_size,re=rederive?rederive():null,ok=(c,l)=>'<span class="check '+(c?'ok">\u2713 ':'bad">\u2717 ')+esc(l)+"</\
span>",strip=el("div",{class:"integrity"},frag([[monotonic,"ranks 1\u2026"+rows.length],[slugs.size===rows.length,slugs.
size+" unique slugs"],[nonIncreasing,"implied non-increasing"],[wl===DATA.watchlist_size,"watchlist "+wl+"/"+DATA.watchlist_size],
[ledgerOk,"ledger "+L.length+"/"+(a?a.total_rows:DATA.ledger_size)],[re===null||re.ok===re.n,re?"values re-derived "+re.
ok+"/"+re.n+(re.maxDev?" \xB7 max \u0394$"+money.format(re.maxDev):""):"re-derivation n/a"],[!it||it.implied_sum_usd===impliedSum,
"\u03A3 $"+money.format(impliedSum)],[!it||it.checksum===cs,"checksum "+cs]].map(([c,l])=>ok(c,l)).join("")));return a&&
(strip.appendChild(el("div",{class:"accts-bar slim",title:"Every snapshot row lands in exactly one bucket"},ACCT_SEGS(a).
map(([n,cls,name])=>el("i",{class:"seg "+cls,style:"width:"+(n/a.total_rows*100).toFixed(2)+"%",title:name+" "+n})))),strip.
appendChild(el("span",{class:"check plain",text:a.total_rows+" = "+a.ranked_independent+" ranked + "+a.token_recorded+" \
token-recorded + "+a.set_aside+" set aside \xB7 inline, offline"}))),strip},accountingPanel=()=>{if(!EV)return null;const a=EV.
accounting,total=a.total_rows,group=(title,tot,parts)=>'<div class="acct-group"><div class="acct-head"><b>'+tot+"</b><sp\
an>"+title+"</span></div><ul>"+parts.map(p=>'<li><i class="dot '+p[2]+'"></i><span class="acct-name">'+p[0]+"</span><b>"+
p[1]+"</b></li>").join("")+"</ul></div>";return el("section",{class:"panel acct-panel"},el("div",{class:"panel-head tigh\
t"},el("h2",{text:"Universe accounting \xB7 "+total+" snapshot rows"}),el("span",{class:"dim",text:"every row lands in e\
xactly one bucket"})),el("div",{class:"accts-bar"},ACCT_SEGS(a).map(([n,cls,name])=>el("i",{class:"seg "+cls,style:"widt\
h:"+(n/total*100).toFixed(2)+"%",title:name+" "+n}))),frag('<div class="acct-grid">'+group("ranked independent pre-token",
a.ranked_independent,[["watchlist",a.ranked_watchlist,"s-wl"],["off-list \u2265 $"+Math.round(DATA.floor_usd/1e6)+"M flo\
or",a.ranked_off_floor,"s-off"],["below floor",a.ranked_below_floor,"s-early"]])+group("token-recorded",a.token_recorded,
[["usable value comps",a.comps_used,"s-comp"],["no positive cap recorded",a.recorded_no_positive_cap,"s-rec"],["positive\
 cap, non-independent form",a.comps_excluded_form,"s-rec2"],["extreme cap/TVL ratio",a.comps_extreme_ratio,"s-rec3"]])+group(
"set aside (tokenless, not independent)",a.set_aside,[["liquid staking / restaking",a.aside_liquid_staking,"s-lst"],["br\
idges",a.aside_bridge,"s-bridge"],["exchange products",a.aside_exchange,"s-cex"],["versioned / wrapped",a.aside_versioned_wrapped,
"s-ver"]])+'</div><p class="never-line">never ranked \u2014 highest-TVL set aside: '+esc((a.never_ranked||[]).map(x=>x.name+
" "+fmtUsd(x.tvl_usd)+" ("+x.bucket+")").join(", "))+"</p>"))},chip=(cls,txt)=>'<span class="chip '+cls+'">'+esc(txt)+"<\
/span>",statusChip=(kept,improved)=>kept?chip("kept","retained"):chip("tested",improved?"helped":"not kept"),oddsChip=x=>x.
term==="base"?chip("tested","reference"):x.kept?chip("kept","retained"):chip("tested",x.improved?"under gate":"not kept"),
vPanel=(title,dim,head,rows,note)=>el("section",{class:"panel vpanel"},el("div",{class:"panel-head tight"},el("h2",{text:title}),
el("span",{class:"dim",text:dim})),frag('<div class="table-wrap"><table class="mini"><thead><tr><th>'+head.join("</th><t\
h>")+"</th></tr></thead><tbody>"+rows+"</tbody></table></div>"),el("p",{class:"vp-note",text:note})),secPanel=(title,sub,body,cls)=>el(
"section",{class:"panel"+(cls?" "+cls:"")},el("div",{class:"panel-head"},el("div",null,el("h2",{text:title}),sub?el("p",
{text:sub}):null)),body),valueTermsPanel=()=>vPanel("If-launch value terms",EV.value_model.comps+" comps \xB7 slug-parity f\
olds \xB7 LOO \xB7 rolling origin",["value term","fold RMSE \xD72","LOO","WF","status"],EV.value_terms.map(x=>"<tr"+(x.kept?
' class="kept-row"':"")+">"+td(esc(x.label))+tdn(x.fold_rmse[0].toFixed(2)+"/"+x.fold_rmse[1].toFixed(2))+tdn(fmtX(x.loo_miss))+
tdn(fmtX(x.wf_miss))+td(statusChip(x.kept,x.improved))+"</tr>").join(""),"\u03B2\u2080="+EV.value_model.intercept.toFixed(
3)+" \u03B2\u2081="+EV.value_model.tvl_slope.toFixed(3)+" \xB7 Huber "+EV.value_model.huber_cutoff.toFixed(2)+" \xB7 priors\
 fam n+"+EV.value_model.family_prior+" / cat n+"+EV.value_model.category_prior+" \xB7 growth & age \u2192 odds"),oddsTermsPanel=()=>{
const g=EV.odds_model.keep_gate,om=EV.odds_model;return vPanel("Token-record odds terms",om.population+" rows \xB7 "+om.
positives+" positives \xB7 base "+om.base_rate.toFixed(2),["odds term","fold Brier \xD72","fold AUC \xD72","WF Brier\xB7AUC",
"status"],EV.odds_terms.map(x=>"<tr"+(x.kept?' class="kept-row"':"")+">"+td(esc(x.label))+tdn(x.fold_brier[0].toFixed(3)+
"/"+x.fold_brier[1].toFixed(3))+tdn(x.fold_auc[0].toFixed(2)+"/"+x.fold_auc[1].toFixed(2))+tdn(x.wf_brier.toFixed(3)+"\xB7"+
x.wf_auc.toFixed(3))+td(oddsChip(x))+"</tr>").join(""),"ridge \u03BB="+om.lambda+" \xB7 walk-forward "+om.wf_origins+" o\
rigins \xB7 keep gate \u0394Brier\u2264\u2212"+g.brier+" / \u0394AUC\u2265+"+g.auc+" \u2014 see the formula panel")},honestyPanel=()=>{
const q=EV.value_model.residual_quantiles;return vPanel("Range honesty","one-step-ahead \xB7 "+EV.honesty.rolling_points+
" origins",["band","target","measured","gap"],[["q25\u2013q75 band","50%",EV.honesty.cov25_75,.5],["q10\u2013q90 band","\
80%",EV.honesty.cov10_90,.8]].map(r=>{const gap=r[2]-r[3];return"<tr>"+td(r[0])+tdn(r[1])+tdn(Math.round(r[2]*100)+"%")+
tdn((gap>=0?"+":"")+Math.round(gap*100)+"pt",gap>=-.05?"pos":"neg")+"</tr>"}).join(""),"residuals widened \xD7"+EV.honesty.
widen+": q10 "+q.q10.toFixed(2)+" \xB7 q50 "+q.q50.toFixed(2)+" \xB7 q90 "+q.q90.toFixed(2)+" \xB7 ranks bootstrapped \xD7"+
EV.bootstrap.iterations+" (seed "+EV.bootstrap.seed.toString(16)+")")},formulaPanel=()=>{if(!EV)return null;const vm=EV.
value_model,om=EV.odds_model,fams=Object.entries(vm.family_offsets).sort().map(([g,o])=>g+" "+(o>=0?"+":"")+o.toFixed(3)).
join(" \xB7 "),coefs=(om.names||[]).map((n,i)=>n+" "+(om.beta[i]>=0?"+":"")+Number(om.beta[i]).toFixed(3)).join(" \xB7 "),
box=(title,lines)=>'<div class="formula-box"><h3>'+esc(title)+"</h3>"+lines.map(l=>'<p class="mono-line">'+esc(l)+"</p>").
join("")+"</div>";return el("section",{class:"panel formula-panel"},el("div",{class:"panel-head tight"},el("h2",{text:"M\
odel formula & fitted coefficients"}),el("span",{class:"dim",text:"fitted on this snapshot \xB7 full precision in data.js \xB7\
 browser re-derives every row"})),frag('<div class="formula-grid">'+box("if-launch value \u2014 Huber ridge \u03BB="+vm.
ridge_lambda+", "+vm.comps+" priced comps",["log\u2081\u2080 cap = "+vm.intercept.toFixed(4)+" + "+vm.tvl_slope.toFixed(
4)+"\xB7log\u2081\u2080TVL + family + category \u2212 "+vm.recentre.toFixed(4),"family offsets (shrunk n+"+vm.family_prior+
"): "+fams,"category offsets: empirical-Bayes shrunk (n+"+vm.category_prior+") per exact category \u2014 shown in each row\u2019s \
cascade","residual band widened \xD7"+EV.honesty.widen+": q10 "+vm.residual_quantiles.q10.toFixed(3)+" \xB7 q25 "+vm.residual_quantiles.
q25.toFixed(3)+" \xB7 q75 "+vm.residual_quantiles.q75.toFixed(3)+" \xB7 q90 "+vm.residual_quantiles.q90.toFixed(3)])+box(
"token-record odds \u2014 ridge logistic \u03BB="+om.lambda+", "+om.population+" rows",["logit p = \u03B2\xB7x, \u03B2 = "+
coefs,"features standardised by fitted means/stds \xB7 "+om.positives+" of "+om.population+" listed rows recorded a toke\
n \xB7 base "+om.base_rate.toFixed(3),"implied EV = launch value \xD7 odds \xB7 odds clamped to ["+om.clamp.join(", ")+"\
] \xB7 rank orders EV","walk-forward "+om.wf_origins+" origins \xB7 famtok = 1 if a slug root already trades"])+"</div>"))},
evidenceView=()=>el("div",{class:"evidence-view"},formulaPanel(),accountingPanel(),EV?el("div",{class:"vgrid"},valueTermsPanel(),
oddsTermsPanel(),honestyPanel()):null),selectControl=(id,allLabel,values,current)=>{const select=el("select",{id,"aria-l\
abel":allLabel},el("option",{value:"all",text:allLabel,selected:current==="all"?"selected":null}),values.map(v=>el("opti\
on",{value:v,text:v,selected:v===current?"selected":null})));return select.addEventListener("change",()=>{state[id]=select.
value,id==="verdict"&&select.value==="FARM"&&(state.sort="netph",state.dir=-1),writeHash(),renderMain()}),select},viewButton=(id,label)=>el(
"button",{type:"button",text:label,"aria-pressed":state.view===id?"true":"false",onclick:()=>{state.view=id,writeHash(),
renderMain()}}),sortHeader=(key,label)=>{const mark=state.sort===key?state.dir>0?" \u2191":" \u2193":"";return'<button t\
ype="button" data-sort="'+key+'">'+esc(label+mark)+"</button>"},assumptionLine=()=>"cap \u22640.02% TVL \xB7 weekly actions + en\
try/exit \xB7 vs 4% cash \xB7 \u2265$25/h",scenarioControls=()=>{const capSel=el("select",{id:"cap","aria-label":"Plan c\
apital"},[1e3,3e3,1e4,3e4].map(c=>el("option",{value:c,text:"$"+c/1e3+"K",selected:state.cap===c?"selected":null})));capSel.
addEventListener("change",()=>{state.cap=Number(capSel.value),writeHash(),renderMain()});const slider=(key,min,max,fmt,label)=>{
const s=el("input",{type:"range",id:key,min,max,step:1,value:state[key],"aria-label":label});return s.addEventListener("\
input",()=>{state[key]=Number(s.value),writeHash(),renderMain()}),el("div",{class:"slider"},s,el("b",{class:"num",text:fmt(
state[key])}))},download=(name,body,type)=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([body],
{type})),a.download=name,a.click(),URL.revokeObjectURL(a.href)},fields="rank,slug,name,category,chains,tvl_usd,change_7d\
,age_days,token_odds,launch_value_usd,implied_value_usd,capital_usd,gross_reward_usd,fees_usd,benchmark_carry_usd,net_af\
ter_fees_usd,net_after_benchmark_usd,hours,net_per_hour_usd,verdict".split(","),ek={capital_usd:"cap",gross_reward_usd:"\
gross",fees_usd:"fees",benchmark_carry_usd:"bench",net_after_fees_usd:"netF",net_after_benchmark_usd:"netB",hours:"hours",
net_per_hour_usd:"nph",verdict:"v"},exportRows=()=>sorted(filteredRows()).map(r=>Object.fromEntries(fields.map(f=>[f,ek[f]?
econOf(r)[ek[f]]:r[f]]))),csvCell=v=>'"'+String(v??"").replace(/"/g,'""')+'"';return el("div",{class:"scenario"},field("\
cap","Cap",capSel),field("share","Drop",slider("share",3,15,v=>v+"%","Drop share")),field("weeks","Weeks",slider("weeks",
6,16,v=>v+"w","Horizon weeks")),el("button",{class:"button sm",type:"button",text:"CSV",onclick:()=>download("token-rada\
r-board.csv",[fields.join(",")].concat(exportRows().map(j=>fields.map(f=>csvCell(f==="chains"?(j.chains||[]).join(";"):j[f])).
join(","))).join(`
`)+`
`,"text/csv")}),el("button",{class:"button sm",type:"button",text:"JSON",onclick:()=>download("token-radar-board.json",JSON.
stringify({scenario:{cap_usd:state.cap,drop_share_pct:state.share,horizon_weeks:state.weeks},assumptions:assumptionLine(),
rows:exportRows()},null,1),"application/json")}))},viewTabs=()=>el("div",{class:"tabs view-tabs"},viewButton("board","Bo\
ard"),viewButton("ledger","Ledger \xB7 "+DATA.ledger_size),viewButton("live","Live evidence"),viewButton("evidence","Evi\
dence & tests")),controls=()=>{if(state.view!=="board")return el("div",{class:"controls"},viewTabs(),el("span",{class:"r\
esult-count",text:state.view==="ledger"?DATA.ledger_size+" ledger rows":state.view==="live"?DATA.live.length+" live rows":
"validation & accounting"}));const search=el("input",{type:"search",id:"q",value:state.q,placeholder:"Search\u2026","ari\
a-label":"Search protocols"});return search.addEventListener("input",()=>{state.q=search.value,writeHash();const caret=search.
value.length;renderMain();const next=document.getElementById("q");next&&(next.focus(),next.setSelectionRange(caret,caret))}),
el("div",{class:"controls"},viewTabs(),field("q","Search",search),field("category","Category",selectControl("category","\
All categories",unique(DATA.rows.map(categoryOf)),state.category)),field("chain","Chain",selectControl("chain","All chai\
ns",unique(DATA.rows.reduce((all,r)=>all.concat(r.chains||[]),[])),state.chain)),field("verdict","Verdict",selectControl(
"verdict","All verdicts",["FARM","MARGINAL","SKIP"],state.verdict)),scenarioControls(),el("button",{class:"button sm",type:"\
button","aria-pressed":state.focus?"true":"false",text:"Focus",onclick:()=>{state.focus=!state.focus,writeHash(),renderMain()}}),
el("span",{class:"result-count",text:filteredRows().length+"/"+DATA.rows.length}))},boardPanel=()=>{const rows=sorted(filteredRows());
if(!rows.length)return emptyPanel();const maxImplied=rows.reduce((m,r)=>Math.max(m,r.implied_value_usd),1),body=rows.map(
row=>{const lo=Math.max(row.value_p25_usd*row.token_odds,1),hi=Math.max(row.value_p75_usd*row.token_odds,lo+1),rangeText=row.
rank_p10===row.rank_p90?"":"<small>"+row.rank_p10+"\u2013"+row.rank_p90+"</small>",e=econOf(row),why=e.netF>0&&e.netB<=0?
'<small class="below-bench">fails 4%</small>':e.netB>0&&e.nph<25?'<small class="below-bench">fails $25/h</small>':"";return'\
<tr data-slug="'+esc(row.slug)+'"'+(state.selected===row.slug?' data-selected="true"':"")+' tabindex="0">'+td("<b>#"+row.
rank+"</b>"+rangeText,"rank"+(row.rank<=10?" top":""))+td('<div class="proto-head"><b>'+esc(row.name)+"</b>"+(row.on_watchlist?
'<span class="watch-tag">watchlist</span>':'<span class="off-tag">off-list</span>')+"</div><span>"+esc(categoryOf(row)+"\
 \xB7 "+chainLabel(row))+"</span>","proto")+td("<b>"+fmtUsd(row.tvl_usd)+'</b><span class="ch7 '+(row.change_7d===null?"\
nullish":row.change_7d>=0?"pos":"neg")+'">'+fmtPct(row.change_7d)+"</span>","num tvl-cell")+tdn(fmtAge(row.age_days))+td(
"<b>"+fmtOdds(row.token_odds)+'</b><div class="mini-bar"><i style="width:'+Math.max(3,Math.round(row.token_odds*100))+'%\
"></i></div>',"num odds-cell")+tdn(fmtUsd(row.launch_value_usd))+td("<b>"+fmtUsd(row.implied_value_usd)+'</b><div class=\
"value-bar"><i style="width:'+Math.max(3,Math.round(row.implied_value_usd/maxImplied*100))+'%"></i></div><small class="r\
ange">'+fmtUsd(lo)+"\u2013"+fmtUsd(hi)+"</small>","value-cell")+td('<div class="e-line">drop <b>'+fmtUsd(e.gross)+"</b> \
<i>fees</i> <b>"+fmtUsd(e.fees)+'</b></div><div class="e-line">net <b class="'+(e.netF>0?"pos":"neg")+'">'+fmtUsd(e.netF)+
'</b> <i class="dim">vs4%</i><b class="dim">'+fmtUsd(e.netB)+"</b></div>","econ-cell")+td('<span class="verdict v-'+e.v.
toLowerCase()+'">'+e.v+"</span><small>"+fmtUsd(e.nph)+"/h</small>"+why,"verdict-cell")+"</tr>"}).join(""),worst3=DATA.rows.
map(r=>({r,e:econOf(r)})).sort((a,b)=>a.e.netF-b.e.netF||a.r.rank-b.r.rank).slice(0,3),worst=worst3.map(({r,e})=>r.name+
" "+fmtUsd(e.netF)).join(" \xB7 "),worstNote=worst3.every(x=>x.e.netF<0)?"drop cannot cover fees":"smallest nets at this\
 scenario",wrap=secPanel("Ranked pre-token board \u2014 "+DATA.rows.length+" independent rows","Live economics: drop "+state.
share+"% of implied \xB7 cap "+fmtUsd(state.cap)+" \xB7 "+state.weeks+"w \xB7 fees=(weeks+2)\xB7tx \xB7 net/h \u2265$25, above 4% cash\
 \u21D2 FARM. Open a row for evidence.",frag('<div class="table-wrap board-wrap"><table><thead><tr><th>'+sortHeader("ran\
k","# \xB1boot")+"</th><th>"+sortHeader("name","Protocol")+'</th><th class="num">'+sortHeader("tvl","TVL")+" \xB7 "+sortHeader(
"growth","7d")+'</th><th class="num">'+sortHeader("age","Age")+'</th><th class="num">'+sortHeader("odds","Odds")+'</th><\
th class="num">'+sortHeader("launch","If launch")+'</th><th class="num">'+sortHeader("implied","Implied EV")+'</th><th c\
lass="num">drop\u2212fees\u2192net</th><th class="num">'+sortHeader("netph","Verdict \xB7 /h")+"</th></tr></thead><tbody\
>"+body+'</tbody></table></div><p class="worst-line">never farm at this scenario: '+esc(worst)+" ("+worstNote+")</p>"),"\
board-panel");return wrap.addEventListener("click",e=>{const s=e.target.closest("button[data-sort]");if(s){reSort(s.dataset.
sort);return}const tr=e.target.closest("tr[data-slug]");tr&&openDetail(tr.dataset.slug)}),wrap.addEventListener("keydown",
e=>{const tr=e.target.closest&&e.target.closest("tr[data-slug]");tr&&(e.key==="Enter"||e.key===" ")&&(e.preventDefault(),
openDetail(tr.dataset.slug))}),wrap},hurdleGap=e=>{if(e.netF<=0)return"drop does not cover fees \u2014 short "+fmtUsd(-e.
netF);const parts=[];return e.netB<=0&&parts.push("misses 4% cash carry by "+fmtUsd(-e.netB)),e.nph<25&&parts.push("miss\
es $25/h by "+fmtUsd(25-e.nph)+"/h"),parts.join(" \xB7 ")},marginalsPanel=()=>{if(!state.focus||state.view!=="board"||state.
sort!=="netph")return null;const pool=filteredRows("all").map(r=>({r,e:econOf(r)})).filter(x=>x.e.v!=="FARM").sort((a,b)=>b.
e.nph-a.e.nph||a.r.rank-b.r.rank).slice(0,6);if(!pool.length)return null;const wrap=el("section",{class:"panel marg-pane\
l"},el("div",{class:"panel-head tight"},el("div",null,el("h2",{text:"Closest marginals \u2014 next behind the "+filteredRows(
"FARM").length+" FARM rows"}),el("p",{text:"Highest net/hour among the misses; the last column names the hurdle each fai\
ls."}))),frag('<div class="table-wrap"><table><thead><tr><th>rank</th><th>protocol</th><th class="num">implied EV</th><t\
h class="num">drop</th><th class="num">fees</th><th class="num">net</th><th class="num">net/h</th><th>hurdle failed</th>\
</tr></thead><tbody>'+pool.map(({r,e})=>'<tr data-slug="'+esc(r.slug)+'" tabindex="0">'+tdn("#"+r.rank)+td("<b>"+esc(r.name)+
'</b> <span class="dim">'+esc(categoryOf(r))+"</span>","proto")+tdn(fmtUsd(r.implied_value_usd))+tdn(fmtUsd(e.gross))+tdn(
fmtUsd(e.fees))+tdn(fmtUsd(e.netF))+tdn(fmtUsd(e.nph)+"/h")+td(esc(hurdleGap(e)),"hurdle")+"</tr>").join("")+"</tbody></\
table></div>"));return rowClick(wrap),wrap},ledgerPanel=()=>{const list=ledgerSorted(ledgerFiltered()),a=EV?EV.accounting:
null,lsearch=el("input",{type:"search",id:"lq",value:state.lq,placeholder:"Search ledger\u2026","aria-label":"Search led\
ger"});lsearch.addEventListener("input",()=>{state.lq=lsearch.value,writeHash();const caret=lsearch.value.length;renderMain();
const next=document.getElementById("lq");next&&(next.focus(),next.setSelectionRange(caret,caret))});const lsortSel=el("s\
elect",{id:"lsort","aria-label":"Sort ledger"},[["ord","bucket"],["rank","rank"],["tvl","TVL"],["mcap","mcap"],["name","\
name"],["age","age"]].map(([v,l])=>el("option",{value:v,text:"sort: "+l,selected:state.lsort===v?"selected":null})));lsortSel.
addEventListener("change",()=>{state.lsort=lsortSel.value,writeHash(),renderMain()});const counts=ledgerCounts(),bucketSel=el(
"select",{id:"lb","aria-label":"Ledger bucket"},el("option",{value:"all",text:"all buckets \xB7 "+(DATA.ledger||[]).length,
selected:state.lb==="all"?"selected":null}),Object.keys(BUCKETS).map(b=>el("option",{value:b,text:BUCKETS[b][0]+" \xB7 "+
(counts[b]||0),selected:state.lb===b?"selected":null})));bucketSel.addEventListener("change",()=>{state.lb=bucketSel.value,
writeHash(),renderMain()});const body=list.map(r=>{const b=BUCKETS[r.bucket]||[r.bucket,"s-rec"];return'<tr class="'+(r.
rank!==null?"ledger-ranked":"ledger-other")+'"'+(r.rank!==null?' data-slug="'+esc(r.slug)+'" tabindex="0"':"")+">"+td(r.
rank!==null?"<b>#"+r.rank+"</b>":"\u2014","rank")+td("<b>"+esc(r.name)+"</b><span>"+esc(" "+categoryOf(r)+(r.bucket==="r\
anked_watchlist"?" \xB7 watchlist":""))+"</span>","proto")+td(esc(chainLabel(r)),"dim chains-col")+tdn(fmtUsd(r.tvl_usd))+
tdn(fmtPct(r.change_7d),r.change_7d===null?"nullish":r.change_7d>=0?"pos":"neg")+tdn(fmtUsd(r.mcap_usd))+tdn(fmtAge(r.age_days))+
td('<span class="ledger-chip '+b[1]+'">'+esc(b[0])+"</span>")+td(esc(r.reason),"dim reason-col")+"</tr>"}).join(""),wrap=el(
"section",{class:"panel board-panel"},el("div",{class:"panel-head"},el("div",null,el("h2",{text:"Full ledger \u2014 every sna\
pshot row, once"}),el("p",{text:list.length+" shown"+(a?" \xB7 "+a.total_rows+" = "+a.ranked_independent+" ranked + "+a.
token_recorded+" token-recorded + "+a.set_aside+" set aside":"")+" \xB7 ranked rows open their detail"})),el("div",{class:"\
ledger-tools"},lsearch,bucketSel,lsortSel,el("button",{class:"button sm",type:"button",text:state.ldir>0?"asc":"desc",onclick:()=>{
state.ldir=-state.ldir,writeHash(),renderMain()}}))),frag('<div class="table-wrap ledger-wrap"><table class="ledger-tabl\
e"><thead><tr><th>rank</th><th>protocol</th><th>chains</th><th class="num">TVL</th><th class="num">7d</th><th class="num\
">mcap</th><th class="num">age</th><th>bucket</th><th>reason</th></tr></thead><tbody>'+body+"</tbody></table></div>"));return rowClick(
wrap),wrap},livePanel=()=>{const body=DATA.live.map(row=>"<tr>"+td("<b>"+esc(row.name)+"</b><span>"+esc(categoryOf(row)+
" \xB7 "+chainLabel(row))+"</span>","proto")+tdn(fmtUsd(row.tvl_usd))+tdn(fmtPct(row.change_7d),row.change_7d>=0?"pos":"\
neg")+tdn(fmtUsd(row.mcap_usd))+tdn(row.ratio===null?"n/a":row.ratio.toFixed(2)+"\xD7")+td('<span class="badge">'+esc(row.
evidence_group)+"</span>")+td(chip("tested","already trades"))+"</tr>").join("");return secPanel("Live-token evidence se\
t","Recorded-token rows fit the size curve and odds; never ranked. The full split is in the ledger.",frag('<div class="t\
able-wrap"><table><thead><tr><th>Protocol</th><th class="num">TVL</th><th class="num">7d TVL</th><th class="num">Market \
cap</th><th class="num">Cap/TVL</th><th>Peer group</th><th>Status</th></tr></thead><tbody>'+body+"</tbody></table></div>"))},
emptyPanel=()=>el("section",{class:"panel empty"},el("h2",{text:"No protocol matches this filter"}),el("p",{text:"Clear \
the search or filters."}),el("button",{class:"button primary",type:"button",text:"Clear filters",onclick:()=>{state.q="",
state.category="all",state.chain="all",state.verdict="all",writeHash(),renderMain()}})),openDetail=slug=>{const row=DATA.
rows.filter(r=>r.slug===slug)[0];if(!row)return;state.selected=slug,writeHash();let dialog=document.getElementById("deta\
il-dialog");dialog||(dialog=el("dialog",{class:"detail",id:"detail-dialog"}),document.body.appendChild(dialog),dialog.addEventListener(
"close",()=>{state.selected=null,writeHash(),renderMain()})),dialog.textContent="",dialog.appendChild(detailContent(row)),
dialog.open||dialog.showModal()},detailStat=(label,value)=>'<div class="detail-stat"><span>'+esc(label)+"</span><b>"+esc(
value)+"</b></div>",cascade=row=>{const vm=EV.value_model,lt=Math.log10(Math.max(row.tvl_usd,1));let cur=vm.intercept+vm.
tvl_slope*lt;const fam=vm.family_offsets[row.evidence_group]||0,cat=vm.category_offsets[row.category||"(none)"]||0;return'\
<div class="cascade">'+[["TVL","",fmtUsd(row.tvl_usd)],["size curve","10^("+vm.intercept.toFixed(3)+" + "+vm.tvl_slope.toFixed(
3)+"\xB7"+lt.toFixed(3)+")",fmtUsd(Math.pow(10,cur))],["family offset \xB7 "+row.evidence_group,"\xD710^"+(fam>=0?"+":"")+
fam.toFixed(4),fmtUsd(Math.pow(10,cur+=fam))],["category offset \xB7 "+categoryOf(row),"\xD710^"+(cat>=0?"+":"")+cat.toFixed(
4),fmtUsd(Math.pow(10,cur+=cat))],["recentring","\xD710^"+(-vm.recentre>=0?"+":"")+(-vm.recentre).toFixed(4),fmtUsd(Math.
pow(10,cur-=vm.recentre))],["if-launch value","",fmtUsd(row.launch_value_usd)],["token-record odds","\xD7"+row.token_odds.
toFixed(4),fmtUsd(row.implied_value_usd)]].map(r=>'<div class="casc-row"><span>'+esc(r[0])+'</span><span class="casc-mid\
">'+esc(r[1])+'</span><b class="num">'+esc(r[2])+"</b></div>").join("")+"</div>"},cfTable=row=>{const cf=row.counterfactuals;
if(!cf)return"";const base=row.implied_value_usd,line=(label,v)=>{const d=v/base;return"<tr>"+td(esc(label))+tdn(fmtUsd(
v))+tdn("\xD7"+d.toFixed(2),d<1?"neg":"pos")+tdn((d>=1?"+":"\u2212")+Math.abs(Math.round((d-1)*100))+"%",d<1?"neg":"pos")+
"</tr>"};return'<div class="table-wrap"><table class="mini cf-table"><thead><tr><th>input moved</th><th class="num">impl\
ied</th><th class="num">ratio</th><th class="num">\u0394</th></tr></thead><tbody><tr class="kept-row">'+td("as recorded \
\u2014 baseline")+tdn(fmtUsd(base))+tdn("\xD71.00")+tdn("\u2014")+"</tr>"+line("TVL halves \u2192 "+fmtUsd(row.tvl_usd/2),
cf.tvl_half_usd)+line("TVL doubles \u2192 "+fmtUsd(row.tvl_usd*2),cf.tvl_double_usd)+line("7d growth \u221220pp \u2192 "+
fmtPct((row.change_7d??0)-20),cf.growth_down_usd)+line("7d growth +20pp \u2192 "+fmtPct((row.change_7d??0)+20),cf.growth_up_usd)+
line("one year older \u2192 "+fmtAge((row.age_days??365)+365),cf.age_plus_usd)+"</tbody></table></div>"},sizeCurveChart=row=>{
const vm=EV&&EV.value_model;if(!vm)return null;const pts=[];if((DATA.groups||[]).forEach(g=>g.examples.forEach(c=>{c.tvl_usd>
0&&c.mcap_usd>0&&pts.push({x:Math.log10(c.tvl_usd),y:Math.log10(c.mcap_usd),same:g.group===row.evidence_group})})),!pts.
length)return null;const W=380,H=190,L=40,R=8,T=8,B=24,lx=Math.log10(row.tvl_usd),ly=Math.log10(row.launch_value_usd),lineY=x=>vm.
intercept+vm.tvl_slope*x,x0=Math.min(lx,...pts.map(p=>p.x))-.12,x1=Math.max(lx,...pts.map(p=>p.x))+.12,q=vm.residual_quantiles,
y0=Math.min(ly,lineY(x0)+q.q10,...pts.map(p=>p.y))-.08,y1=Math.max(ly,lineY(x1)+q.q90,...pts.map(p=>p.y))+.08,X=x=>L+(x-
x0)/(x1-x0)*(W-L-R),Y=y=>T+(1-(y-y0)/(y1-y0))*(H-T-B),f1=n=>n.toFixed(1),pt=(x,y)=>f1(X(x))+","+f1(Y(y)),svg=svgEl("svg",
{class:"chart",viewBox:"0 0 "+W+" "+H,role:"img","aria-label":"log TVL vs log market cap for the priced comparables, the\
 fitted size curve and this protocol"});svg.appendChild(svgEl("polygon",{fill:"rgba(14,122,91,.12)",points:pt(x0,lineY(x0)+
q.q10)+" "+pt(x1,lineY(x1)+q.q10)+" "+pt(x1,lineY(x1)+q.q90)+" "+pt(x0,lineY(x0)+q.q90)})),pts.forEach(p=>svg.appendChild(
svgEl("circle",{cx:f1(X(p.x)),cy:f1(Y(p.y)),r:p.same?3:2.2,fill:p.same?"#2b5f96":"rgba(29,42,58,.35)"}))),svg.appendChild(
svgEl("line",{x1:f1(X(x0)),y1:f1(Y(lineY(x0))),x2:f1(X(x1)),y2:f1(Y(lineY(x1))),stroke:"#0e7a5b","stroke-width":2})),svg.
appendChild(svgEl("line",{x1:f1(X(lx)),y1:f1(Y(y0)),x2:f1(X(lx)),y2:f1(Y(ly)),stroke:"#a06207","stroke-dasharray":"3 3"})),
svg.appendChild(svgEl("circle",{cx:f1(X(lx)),cy:f1(Y(ly)),r:5.5,fill:"none",stroke:"#a06207","stroke-width":2})),svg.appendChild(
svgEl("circle",{cx:f1(X(lx)),cy:f1(Y(ly)),r:1.8,fill:"#a06207"}));const label=(x,y,txt,anchor)=>{const n=svgEl("text",{x:f1(
x),y:f1(y),"text-anchor":anchor||"start"});n.textContent=txt,svg.appendChild(n)};return label(X(lx)+8,Y(ly)+3,"if it lau\
nches "+fmtUsd(row.launch_value_usd),X(lx)>W*.6?"end":"start"),label(L,H-8,"TVL "+fmtUsd(Math.pow(10,x0))),label(W-R,H-8,
fmtUsd(Math.pow(10,x1)),"end"),el("div",null,svg,el("p",{class:"note",text:"log\u2013log \xB7 "+pts.length+" comps (blue\
=same group) \xB7 line/band=fitted curve/p10\u2013p90 \xB7 ring="+row.name}))},peersTable=row=>{const g=(DATA.groups||[]).
filter(x=>x.group===row.evidence_group)[0];return!g||!g.examples.length?'<p class="note">No same-group comps in the clea\
n set; this row rides the global curve plus recentred offsets.</p>':'<div class="table-wrap"><table class="mini peers"><\
thead><tr><th>token</th><th class="num">cap/TVL</th><th class="num">held-out</th><th class="num">miss</th></tr></thead><\
tbody>'+g.examples.slice().sort((a,b)=>(a.category===row.category?0:1)-(b.category===row.category?0:1)||Math.abs(Math.log10(
a.tvl_usd/row.tvl_usd))-Math.abs(Math.log10(b.tvl_usd/row.tvl_usd))||(a.slug<b.slug?-1:1)).slice(0,5).map(c=>"<tr>"+td("\
<b>"+esc(c.name)+'</b><div class="dim">'+esc((c.category||"(none)")+" \xB7 "+fmtUsd(c.tvl_usd)+"\u2192"+fmtUsd(c.mcap_usd))+
"</div>")+tdn(c.ratio.toFixed(2)+"\xD7")+tdn(fmtUsd(c.loo_cap_usd))+tdn(c.loo_miss.toFixed(2)+"\xD7")+"</tr>").join("")+
"</tbody></table></div>"},econGrid=row=>{const e=econOf(row),txs=state.weeks+2;return'<div class="econ-grid">'+detailStat(
"Scenario capital",fmtUsd(e.cap))+detailStat("Drop "+state.share+"%",fmtUsd(e.gross))+detailStat("Fees "+txs+" tx",fmtUsd(
e.fees))+detailStat("Net after fees",fmtUsd(e.netF))+detailStat("4% cash bench",fmtUsd(e.bench))+detailStat("Net vs 4% b\
ench",fmtUsd(e.netB))+detailStat("Hands-on hours",e.hours.toFixed(2)+"h")+detailStat("Net / hour",fmtUsd(e.nph))+'<div c\
lass="detail-stat"><span>Verdict</span><b class="verdict v-'+e.v.toLowerCase()+'">'+e.v+'</b></div></div><p class="note"\
>Capital = min(plan cap, 0.02% TVL) \xB7 fees = '+txs+" tx \xD7 "+fmtUsd(row.tx_fee_usd)+" = "+fmtUsd(e.fees)+" \xB7 ~"+
e.hours.toFixed(1)+"h hands-on. FARM: net>4% cash and \u2265$25/h; MARGINAL clears fees only.</p>"},sensitivity=row=>{const shares=[
3,5,8,10,15],caps=[1e3,3e3,1e4,3e4],cell=(s,c)=>{const e=econOf(row,c,s,state.weeks);return'<td class="num sens-cell'+(s===
state.share&&c===state.cap?" active":"")+'"><span class="'+(e.netB>0?"pos":"neg")+'">'+fmtUsd(e.netB)+"</span></td>"};return'\
<div class="table-wrap"><table class="mini sens"><thead><tr><th>share</th>'+caps.map(c=>'<th class="num">$'+c/1e3+"K</th\
>").join("")+"</tr></thead><tbody>"+shares.map(s=>"<tr>"+td(s+"%")+caps.map(c=>cell(s,c)).join("")+"</tr>").join("")+"</\
tbody></table></div>"},breakEven=row=>{const cap=Math.min(state.cap,row.tvl_usd*2e-4),c=cap/(row.tvl_usd+cap),fees=(state.
weeks+2)*(row.tx_fee_usd??1),hours=.75+state.weeks*10/60,hurdle=Math.max(fees+cap*.04*(state.weeks/52),fees+25*hours),shareNeed=hurdle/
(row.implied_value_usd*c),oddsNeed=hurdle/(state.share/100*row.launch_value_usd*c),shareTxt=shareNeed>1?"no drop share b\
elow 100% clears FARM here":"clears FARM at drop share \u2265"+(shareNeed*100).toFixed(1)+"%",oddsTxt=oddsNeed>1?"no odd\
s \u2264100% at "+state.share+"% share":"or odds \u2265"+(oddsNeed*100).toFixed(1)+"% at "+state.share+"% share";return'\
<p class="note breakeven">Break-even \u2014 '+esc(shareTxt+"; "+oddsTxt)+".</p>"},exitTrigger=row=>{const pct=EV?EV.exit_weekly_drop_pct:
0;return'<p class="note">Exit trigger \u2014 stop adding if 7d TVL prints the 5th-percentile snapshot drop ('+pct.toFixed(
2)+"%), i.e. below "+fmtUsd(row.tvl_usd*(1+pct/100))+" on "+fmtUsd(row.tvl_usd)+" today; a review level, not a predictio\
n.</p>"},stepParts=step=>{const costAt=step.indexOf(" Cost: ");if(costAt<0)return{action:step,cost:"",time:""};const meta=step.
slice(costAt+7),timeAt=meta.lastIndexOf(" Time: ");return timeAt<0?{action:step.slice(0,costAt),cost:meta.replace(/\.$/,
""),time:""}:{action:step.slice(0,costAt),cost:meta.slice(0,timeAt).replace(/\.$/,""),time:meta.slice(timeAt+7).replace(
/\.$/,"")}},stepWhen=(i,n,weeks)=>i<=1?"day 0":i===2?"enter":i===3?"after entry":i===n-2?"every session":i===n-1?"after \
exit":i===n-3?"exit test":"weekly \xD7"+weeks,detailContent=row=>{const e=econOf(row),n=row.farm_steps.length,txs=state.
weeks+2,dSec=(span,title,html)=>'<section class="d-sec" style="grid-column:span '+span+'"><h3>'+esc(title)+"</h3>"+html+
"</section>",wrap=el("div",{class:"detail-inner"},el("div",{class:"detail-top"},el("div",null,el("span",{class:"eyebrow",
text:"rank #"+row.rank+(row.rank_p10!==row.rank_p90?" (boot "+row.rank_p10+"\u2013"+row.rank_p90+")":"")+" \xB7 "+row.evidence_group+
(row.on_watchlist?" \xB7 watchlist":" \xB7 off-list")}),el("h2",{text:row.name}),el("p",{text:categoryOf(row)+" on "+chainLabel(
row)})),el("button",{class:"close",type:"button","aria-label":"Close detail",text:"\xD7",onclick:()=>document.getElementById(
"detail-dialog").close()})),frag('<div class="detail-grid">'+detailStat("If-launch value",fmtUsd(row.launch_value_usd))+
detailStat("Token-record odds",fmtOdds(row.token_odds))+detailStat("Implied expected value",fmtUsd(row.implied_value_usd))+
detailStat("Launch band p25\u2013p75",fmtUsd(row.value_p25_usd)+"\u2013"+fmtUsd(row.value_p75_usd))+detailStat("TVL",fmtUsd(
row.tvl_usd))+detailStat("7d TVL \xB7 age",fmtPct(row.change_7d)+" \xB7 "+fmtAge(row.age_days))+'</div><div class="d-mai\
n">'+dSec(4,"How the figure is made",cascade(row)+'<h3 style="margin-top:8px">What-if \u2014 counterfactuals</h3>'+cfTable(
row))+dSec(4,"Scenario economics \xB7 live",econGrid(row)+'<h3 style="margin-top:8px">Sensitivity \xB7 net after 4% cash</h\
3>'+sensitivity(row)+breakEven(row)+exitTrigger(row))+dSec(4,"On the size curve",'<div class="chart-slot"></div><h3 styl\
e="margin-top:8px">Nearest priced peers</h3>'+peersTable(row)+'<p class="note">Same group/category first, then closest l\
og TVL; held-out cap is predicted without that comp.</p>')+'</div><section class="d-sec plan-wide"><div class="plan-head\
"><h3>Farm plan \xB7 '+n+' steps</h3><div class="plan-chips"><span class="plan-chip">\u2248'+fmtUsd(e.cap)+' capital</sp\
an><span class="plan-chip">'+state.weeks+'w window</span><span class="plan-chip">'+txs+" tx \xD7 "+fmtUsd(row.tx_fee_usd)+
" = "+fmtUsd(e.fees)+' fees</span><span class="plan-chip">~'+e.hours.toFixed(1)+'h hands-on</span></div></div><div class\
="table-wrap"><table class="mini plan-table"><thead><tr><th>#</th><th>when</th><th>what to do</th><th>cost</th><th>time<\
/th></tr></thead><tbody>'+row.farm_steps.map((step,i)=>{const s=stepParts(step);return'<tr><td class="num">'+(i+1)+'</td\
><td><span class="when-chip">'+stepWhen(i,n,state.weeks)+'</span></td><td class="plan-action">'+esc(s.action)+"</td><td>"+
esc(s.cost||"\u2014")+"</td><td>"+esc(s.time||"\u2014")+"</td></tr>"}).join("")+"</tbody></table></div></section>")),chart=sizeCurveChart(
row),slot=wrap.querySelector(".chart-slot");return slot&&chart&&slot.replaceWith(chart),wrap},renderMain=()=>{if(root.textContent=
"",root.appendChild(topbar()),state.view==="board"&&!state.focus){const kpis=kpiRow();kpis&&root.appendChild(kpis),root.
appendChild(integrityStrip())}else(state.view==="ledger"||state.view==="live")&&root.appendChild(integrityStrip());if(root.
appendChild(controls()),state.view==="board"){root.appendChild(boardPanel());const marg=marginalsPanel();marg&&root.appendChild(
marg)}else state.view==="ledger"?root.appendChild(ledgerPanel()):state.view==="live"?root.appendChild(livePanel()):state.
view==="evidence"&&root.appendChild(evidenceView());if(state.selected&&(state.view==="board"||state.view==="ledger")){const row=DATA.
rows.filter(r=>r.slug===state.selected)[0];row&&setTimeout(()=>openDetail(row.slug),0)}};readHash(),renderMain()})();
