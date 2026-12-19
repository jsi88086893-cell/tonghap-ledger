(function(){
"use strict";
/* ================= 유틸 ================= */
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const esc=v=>String(v==null?"":v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num=v=>{const n=Number(String(v==null?"":v).replace(/[^0-9.-]/g,""));return isFinite(n)?n:0};
const won=n=>Math.round(n||0).toLocaleString("ko-KR");
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const today=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10)};
const ym=d=>(d||"").slice(0,7);
const addDays=(s,n)=>{const d=new Date(s+"T00:00:00");d.setDate(d.getDate()+n);const z=new Date(d);z.setMinutes(z.getMinutes()-z.getTimezoneOffset());return z.toISOString().slice(0,10)};
const WD=["일","월","화","수","목","금","토"];
const fmtD=s=>{if(!s)return"미정";const d=new Date(s+"T00:00:00");return `${d.getMonth()+1}/${d.getDate()}(${WD[d.getDay()]})`};
const safeUrl=u=>typeof u==="string"&&(/^https:\/\//.test(u)||/^\/_blob\//.test(u)||/^data:(image\/|application\/pdf)/.test(u))?u:"";
const clean=o=>JSON.parse(JSON.stringify(o));
const fmtPhone=p=>{const d=String(p||"").replace(/\D/g,"");if(d.length===11)return d.replace(/(\d{3})(\d{4})(\d{4})/,"$1-$2-$3");if(d.length===10)return d.replace(/(\d{2,3})(\d{3,4})(\d{4})/,"$1-$2-$3");return p||""};
function toast(m){const r=$("#toastRoot");r.innerHTML=`<div class="toast">${esc(m)}</div>`;clearTimeout(toast.t);toast.t=setTimeout(()=>r.innerHTML="",2400)}
const ls={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}}};

/* ================= 상태 / 저장소 ================= */
const COLS=["contracts","customers","vendors","ledger"];
const DEFAULT_SETTINGS={id:"settings",shop:"청원가구마을",stores:["109호","110호"],brands:["삼익가구","홍대홈루가레스","아진인테리어가구"],methods:["현금","계좌이체","카드","할부/기타"],vendorKinds:["제조사/본사","대리점","배송/설치","자재","기타"],expenseKinds:["임대료","관리비","인건비","광고","운반비","소모품","기타"]};
const S={contracts:[],customers:[],vendors:[],ledger:[],settings:{...DEFAULT_SETTINGS},mode:"loading",canWrite:true,loaded:{}};
let db=null,assets=null,downloads=null,desktopCap=null,acct=null;
const SEL={on:false,col:"",ids:new Set()},VIS={ids:[]};

function withTimeout(p,ms){return Promise.race([p,new Promise(r=>setTimeout(()=>r(null),ms))])}
async function useCap(n){try{return window.claude&&typeof window.claude.use==="function"?await withTimeout(window.claude.use(n),10000):null}catch(e){return null}}

async function initStore(){
  db=await useCap("db");
  if(db){
    S.mode="cloud";
    let first=0;const loadTimer=setTimeout(()=>{if(first<COLS.length){S.loadErr=true;render()}},10000);
    COLS.forEach(c=>{
      db.collection(c).limit(1000).onSnapshot(snap=>{
        S[c]=snap.docs.map(d=>({...d.data(),id:d.id}));
        if(!S.loaded[c]){S.loaded[c]=true;first++;if(first>=COLS.length)clearTimeout(loadTimer)}
        scheduleRender();
      },err=>{S.loadErr=err&&err.message||"오류";scheduleRender()});
    });
    db.doc("meta/settings").onSnapshot(s=>{if(s.exists)S.settings={...DEFAULT_SETTINGS,...s.data()};scheduleRender()},()=>{});
    useCap("assets").then(a=>{assets=a});
    useCap("account").then(async a=>{acct=a;if(a){try{S.acctEmail=await a.email()}catch(e){}scheduleRender()}});
    useCap("user").then(async u=>{if(u&&u.can){try{const w=await u.can("data.write");if(w===false){S.canWrite=false;scheduleRender()}}catch(e){}}});
  }else{
    S.mode="local";
    COLS.forEach(c=>S[c]=ls.get("fl_"+c,[]));
    S.settings={...DEFAULT_SETTINGS,...ls.get("fl_settings",{})};
  }
  useCap("downloads").then(d=>{downloads=d;if(route==="setup")render()});
  useCap("desktop").then(async d=>{if(d&&d.install){desktopCap=d;try{S.inst=await d.install.state()}catch(e){S.inst="unavailable"}scheduleRender()}});
  render();
}
let rq=0;function scheduleRender(){if(rq)return;rq=requestAnimationFrame(()=>{rq=0;render()})}

async function save(col,obj){
  if(!obj.id)obj.id=uid();
  obj.updatedAt=Date.now();if(!obj.createdAt)obj.createdAt=obj.updatedAt;
  const data=clean(obj);
  const arr=S[col];const i=arr.findIndex(x=>x.id===obj.id);if(i>=0)arr[i]=data;else arr.push(data);
  if(S.mode==="cloud"){const{id,...rest}=data;try{await db.collection(col).doc(id).set(rest)}catch(e){toast("저장하지 못했습니다: "+(e&&e.message||"권한 또는 연결을 확인해 주세요"));throw e}}
  else if(!ls.set("fl_"+col,arr)){toast("이 기기 저장 공간이 부족합니다. 첨부파일을 줄여 주세요.")}
  scheduleRender();return data;
}
async function removeDoc(col,id){
  S[col]=S[col].filter(x=>x.id!==id);
  if(S.mode==="cloud"){try{await db.collection(col).doc(id).delete()}catch(e){toast("삭제하지 못했습니다");}}
  else ls.set("fl_"+col,S[col]);
  scheduleRender();
}
async function saveSettings(st){
  S.settings={...S.settings,...st};
  if(S.mode==="cloud"){const{id,...rest}=clean(S.settings);try{await db.doc("meta/settings").set(rest)}catch(e){toast("설정을 저장하지 못했습니다")}}
  else ls.set("fl_settings",S.settings);
  scheduleRender();
}

/* ================= 계산 ================= */
const rcvd=c=>(c.payments||[]).filter(p=>!p.planned);
function calc(c){
  const items=c.items||[];
  const sub=items.reduce((s,i)=>s+num(i.qty)*num(i.price),0);
  const goods=Math.max(0,sub-num(c.discount));
  const fee=num(c.deliveryFee),dcost=num(c.deliveryCost);
  const total=goods+fee;
  const paid=rcvd(c).reduce((s,p)=>s+num(p.amount),0);
  const icost=items.reduce((s,i)=>s+num(i.qty)*num(i.cost),0);
  const cost=icost+dcost;
  return{sub,goods,fee,dcost,icost,total,paid,balance:total-paid,cost,margin:total-cost};
}
const isCancel=c=>c.status==="취소";
function ledCalc(l){const a=num(l.amount),p=num(l.paid);return{amount:a,paid:p,due:a-p}}
function nextContractNo(date){
  const p=(date||today()).slice(2,4)+(date||today()).slice(5,7);
  const nums=S.contracts.map(c=>c.no||"").filter(n=>n.startsWith(p+"-")).map(n=>parseInt(n.split("-")[1],10)||0);
  return p+"-"+String((nums.length?Math.max(...nums):0)+1).padStart(3,"0");
}
const vendorName=id=>{const v=S.vendors.find(x=>x.id===id);return v?v.name:""};
const custOf=c=>S.customers.find(x=>x.id===c.customerId);
function storePill(s){const i=S.settings.stores.indexOf(s);return s?`<span class="pill ${i===0?"s109":i===1?"s110":""}">${esc(s)}</span>`:""}
function balPill(c){const k=calc(c);if(isCancel(c))return`<span class="pill">취소</span>`;if(k.total===0)return"";if(k.balance<=0)return`<span class="pill good">완납</span>`;return`<span class="pill bad">잔액 ${won(k.balance)}</span>`}
function delPill(c){if(isCancel(c))return"";const st=c.deliveryStatus||"미정";if(st==="완료")return`<span class="pill good">배송완료</span>`;if(st==="보류")return`<span class="pill warn">배송보류</span>`;if(!c.deliveryDate)return`<span class="pill warn">배송일 미정</span>`;
  const late=c.deliveryDate<today();return`<span class="pill ${late?"bad":"info"}">${late?"지연 ":"배송 "}${fmtD(c.deliveryDate)}${c.deliveryTime?" "+esc(c.deliveryTime):""}</span>`}
const sampleTag=o=>o.sample?`<span class="pill sample">예시</span>`:"";
function payParts(c){const o={dep:0,mid:0,rest:0,etc:0};rcvd(c).forEach(p=>{const a=num(p.amount);if(p.kind==="계약금")o.dep+=a;else if(p.kind==="중도금")o.mid+=a;else if(p.kind==="잔금")o.rest+=a;else o.etc+=a});return o}
function mg(c){const k=calc(c);const has=k.icost>0;return{k,has,margin:has?k.margin:null,rate:has&&k.total?k.margin/k.total*100:null}}
function moneyStrip(c){const k=calc(c),pp=payParts(c),g=mg(c);const done=k.balance<=0&&k.total>0;
  return`<div class="money"><div><span>총판매금</span><b>${won(k.total)}</b></div><div><span>계약금</span><b>${won(pp.dep)}</b></div><div class="${isCancel(c)?"":done?"ok":k.balance>0?"due":""}"><span>${done?"잔금 (완납)":"잔금"}</span><b>${won(Math.max(0,k.balance))}</b></div>
   <div><span>제품원가</span><b${g.has?"":' style="color:var(--warn);font-size:12px"'}>${g.has?won(k.icost):"미입력"}</b></div><div><span>배송비${k.fee?` (받음 ${won(k.fee)})`:""}</span><b>${won(k.dcost)}</b></div><div><span>총마진${g.has?" "+pct(g.rate):""}</span><b style="color:${g.has?rateColor(g.rate,true):"var(--muted)"}">${g.has?won(g.margin):"-"}</b></div></div>`}

/* ================= 내비 ================= */
const IC={
 home:'<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
 contracts:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
 delivery:'<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
 ledger:'<path d="M4 4h16v16H4zM4 9h16M9 9v11"/>',
 vendors:'<path d="M3 21V8l6-4v17M9 21h12V11l-6-3"/><path d="M13 14h4M13 17h4"/>',
 customers:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.4 3.5 5.2"/>',
 setup:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'
};
IC.report='<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>';
IC.margin='<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>';
const ROUTES=[["home","홈"],["daily","판매일보"],["contracts","계약·주문"],["money","입금·잔금"],["delivery","배송일정"],["stock","매장 재고"],["hq","삼익가구 본사"],["report","월별리포트"],["margin","마진분석"],["ledger","매입매출"],["vendors","거래처"],["customers","고객"],["setup","설정·백업"]];
const TABS=[["home","홈"],["daily","일보"],["contracts","계약"],["money","입금"],["delivery","배송"],["customers","고객"],["ledger","매입"],["more","더보기"]];
IC.daily='<path d="M6 3h12v18H6z"/><path d="M9 7h6M9 11h6M9 15h4"/><path d="M3 7h3M3 12h3M3 17h3"/>';
IC.money='<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>';
IC.stock='<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>';
IC.hq='<path d="M4 21V5l8-3 8 3v16"/><path d="M9 21v-5h6v5M8 8h2M14 8h2M8 12h2M14 12h2"/>';
IC.more='<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>';
const svg=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${IC[k]}</svg>`;
let route="home";
function readRoute(){const h=(location.hash||"").slice(1);route=ROUTES.map(r=>r[0]).includes(h)?h:"home"}
function go(r){if(location.hash!=="#"+r)location.hash=r;else{readRoute();render()}}
window.addEventListener("hashchange",()=>{const prev=route;readRoute();if(SEL.on&&!(SEL.col==="contracts"&&(route==="contracts"||route==="delivery")&&(prev==="contracts"||prev==="delivery"))){SEL.on=false;SEL.ids.clear()}render();window.scrollTo(0,0)});

function renderNav(){
  const all=ROUTES;
  $("#side").innerHTML=`<div class="brand"><b>${esc(S.settings.shop||"통합대장")}</b><span>${esc((S.settings.stores||[]).join(" · "))} 통합대장</span></div>`+
   all.map(([k,l])=>`<button class="navbtn" data-go="${k}" ${route===k?'aria-current="page"':""}>${svg(k)}${l}</button>`).join("")+
   `<div class="spacer"></div><div class="hint" style="padding:0 10px">${S.mode==="cloud"?"모든 기기에 자동 저장됩니다":"이 기기에만 저장 중"}</div>`;
  const inTabs=TABS.some(t=>t[0]===route);
  $("#tabbar").innerHTML=TABS.map(([k,l])=>`<button ${k==="more"?'data-more="1"':`data-go="${k}"`} ${route===k||(k==="more"&&!inTabs)?'aria-current="page"':""}>${svg(k)}<span>${l}</span></button>`).join("");
  const sub={hq:"본사 여신 · 입출금 · 입출고 · 가격 · DC · 판매",stock:"매장별 재고 · 입고 · 출고 · 이동",money:"고객 입금 · 남은 잔금 · 거래처 미지급",daily:"하루 판매 · 입금 · 출고 · 지출",margin:"상품 마진 · 경비 뺀 이익",report:"월별 매출 · 출고 상세",home:"오늘의 현황",contracts:"고객 계약서 · 주문 · 입금",delivery:"배송 · 설치 일정과 수금",ledger:"매입 · 매출 · 경비",vendors:"업체별 매입 · 출금 · 입금 · 잔금",customers:"등급 · 구매 이력 · 상담 · A/S · 연락 일정",setup:"설정 · 내보내기 · 백업"}[route];
  $("#ttl").innerHTML=`${esc(all.find(r=>r[0]===route)[1])}<span class="sub">${esc(S.settings.shop)} · ${esc(sub)}</span>`;
  const fab={hq:"입고 등록",stock:"입고 등록",money:"새 계약",daily:"새 계약",home:"새 계약",contracts:"새 계약",delivery:"새 계약",ledger:"매입·경비 등록",vendors:"거래처 추가",customers:"고객 추가",setup:""}[route];
  $("#fab").hidden=!fab||!S.canWrite;$("#fabtxt").textContent=fab;
}

/* ================= 화면: 홈 ================= */
const F={month:today().slice(0,7),q:"",store:"",brand:"",status:"",onlyBal:false,ltype:"",lvendor:"",onlyDue:false,calMonth:today().slice(0,7),calDay:"",dview:"upcoming",vq:"",cq:"",mq:"",mall:false,mm:today().slice(0,7),sq:"",sbrand:"",sonly:false,sstore:"",hb:"",ht:"sum",hy:today().slice(0,4),vdue:false,sm:today().slice(0,7)};

function monthOpts(sel,allLabel){
  const set=new Set([today().slice(0,7)]);
  S.contracts.forEach(c=>c.date&&set.add(ym(c.date)));S.ledger.forEach(l=>l.date&&set.add(ym(l.date)));
  const arr=[...set].sort().reverse();
  return (allLabel?`<option value="">${allLabel}</option>`:"")+arr.map(m=>`<option value="${m}" ${m===sel?"selected":""}>${m.slice(0,4)}년 ${+m.slice(5)}월</option>`).join("");
}
function opts(list,sel,allLabel){return (allLabel!=null?`<option value="">${esc(allLabel)}</option>`:"")+list.map(v=>`<option ${v===sel?"selected":""}>${esc(v)}</option>`).join("")}

function viewHome(){
  const m=F.month,act=S.contracts.filter(c=>!isCancel(c));
  const mc=act.filter(c=>ym(c.date)===m);
  const sales=mc.reduce((s,c)=>s+calc(c).total,0);
  let inflow=0;act.forEach(c=>rcvd(c).forEach(p=>{if(ym(p.date)===m)inflow+=num(p.amount)}));
  S.ledger.forEach(l=>{if(l.type==="기타매출"&&ym(l.date)===m)inflow+=num(l.paid)});
  const buy=S.ledger.filter(l=>l.type==="매입"&&ym(l.date)===m).reduce((s,l)=>s+num(l.amount),0);
  const exp=S.ledger.filter(l=>l.type==="경비"&&ym(l.date)===m).reduce((s,l)=>s+num(l.amount),0);
  const recv=act.reduce((s,c)=>s+Math.max(0,calc(c).balance),0);
  const payable=S.ledger.filter(l=>l.type!=="기타매출").reduce((s,l)=>s+Math.max(0,ledCalc(l).due),0);
  const t=today(),w=addDays(t,6);
  const upcoming=act.filter(c=>c.deliveryStatus!=="완료"&&c.deliveryDate&&c.deliveryDate<=w).sort((a,b)=>(a.deliveryDate+(a.deliveryTime||"")).localeCompare(b.deliveryDate+(b.deliveryTime||"")));
  const unsched=act.filter(c=>c.deliveryStatus!=="완료"&&!c.deliveryDate).length;
  const topBal=act.filter(c=>calc(c).balance>0).sort((a,b)=>calc(b).balance-calc(a).balance).slice(0,6);
  // brand x store
  const stores=S.settings.stores,brands=[...S.settings.brands];
  const grid={};mc.forEach(c=>{const k=calc(c);const ratio=k.sub>0?k.goods/k.sub:1;(c.items||[]).forEach(i=>{const b=i.brand||"기타";if(!brands.includes(b))brands.push(b);grid[b]=grid[b]||{};grid[b][c.store||""]=(grid[b][c.store||""]||0)+num(i.qty)*num(i.price)*ratio})});
  const colTot=stores.map(s=>brands.reduce((a,b)=>a+((grid[b]||{})[s]||0),0));
  // chart 6개월
  const months=[];{let d=new Date(m+"-01T00:00:00");for(let i=5;i>=0;i--){const x=new Date(d.getFullYear(),d.getMonth()-i,1);months.push(x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0"))}}
  const series=months.map(mm=>({m:mm,s:act.filter(c=>ym(c.date)===mm).reduce((a,c)=>a+calc(c).total,0),b:S.ledger.filter(l=>l.type!=="기타매출"&&ym(l.date)===mm).reduce((a,l)=>a+num(l.amount),0)}));
  const mx=Math.max(1,...series.map(x=>Math.max(x.s,x.b)));
  const W=600,H=200,pl=56,pb=26,pt=12,bw=(W-pl-10)/6;
  const step=niceStep(mx/4),top=Math.ceil(mx/step)*step||1;
  const y=v=>pt+(H-pt-pb)*(1-v/top);
  let ch=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 6개월 매출과 매입">`;
  for(let v=0;v<=top+1;v+=step){ch+=`<line x1="${pl}" x2="${W-6}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${pl-6}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="var(--muted)">${shortWon(v)}</text>`}
  series.forEach((x,i)=>{const cx=pl+bw*i+bw/2;const w2=Math.min(22,bw/3);
    ch+=`<rect x="${cx-w2-2}" y="${y(x.s)}" width="${w2}" height="${Math.max(0,H-pb-y(x.s))}" rx="3" fill="var(--accent)"><title>${x.m} 계약매출 ${won(x.s)}원</title></rect>`;
    ch+=`<rect x="${cx+2}" y="${y(x.b)}" width="${w2}" height="${Math.max(0,H-pb-y(x.b))}" rx="3" fill="var(--c110)" opacity=".85"><title>${x.m} 매입·경비 ${won(x.b)}원</title></rect>`;
    ch+=`<text x="${cx}" y="${H-8}" text-anchor="middle" font-size="11" fill="${x.m===m?"var(--fg)":"var(--muted)"}" font-weight="${x.m===m?700:400}">${+x.m.slice(5)}월</text>`;
    ch+=`<rect x="${pl+bw*i}" y="${pt}" width="${bw}" height="${H-pt}" fill="transparent"${dr({k:"items",m:x.m})}><title>${+x.m.slice(5)}월 상세 보기</title></rect>`});
  ch+=`</svg>`;
  return `${banner()}${quickBar()}${homeTop()}
  <div class="sec">
    <div class="sech"><h2><button class="hlink" data-go="report" data-rm="${m}">${+m.slice(5)}월 현황</button></h2><select class="inp" style="width:auto" id="fMonth">${monthOpts(m)}</select></div>
    <div class="kpis">
      <button class="kpi"${dr({k:"items",m})}><div class="l">총판매금</div><div class="v num">${won(sales)}<small>원</small></div><div class="d">${mc.length}건 계약</div></button>
      ${(()=>{const ms=mStats(itemRows({m}));const has=ms.cost>0;return`<button class="kpi" data-go="margin" data-rm="${m}"><div class="l">총마진</div><div class="v num" style="color:${rateColor(ms.rate,has)}">${has?won(ms.margin):"-"}<small>${has?"원":""}</small></div><div class="d">${has?`마진율 ${pct(ms.rate)}`:"원가를 입력하면 계산됩니다"}${ms.noCnt&&has?` · 원가 없음 ${ms.noCnt}`:""}</div></button>`})()}
      <button class="kpi"${dr({k:"pays",m})}><div class="l">입금액</div><div class="v num">${won(inflow)}<small>원</small></div><div class="d">계약금·잔금 등</div></button>
      <button class="kpi"${dr({k:"ledger",m,types:["매입","경비"]})}><div class="l">매입 · 경비</div><div class="v num">${won(buy+exp)}<small>원</small></div><div class="d">매입 ${won(buy)} / 경비 ${won(exp)}</div></button>
      <button class="kpi ${recv>0?"alert":""}"${dr({k:"contracts",bal:1})}><div class="l">받을 잔금 (전체)</div><div class="v num">${won(recv)}<small>원</small></div><div class="d">${act.filter(c=>calc(c).balance>0).length}건 미수</div></button>
      <button class="kpi ${payable>0?"alert":""}"${dr({k:"ledger",types:["매입","경비"],due:1})}><div class="l">줄 돈 (거래처 미지급)</div><div class="v num">${won(payable)}<small>원</small></div><div class="d">매입·경비 미지급</div></button>
      ${(()=>{const sd=[...stockData().values()];if(!sd.length)return`<button class="kpi" data-go="stock"><div class="l">매장 재고</div><div class="v num">-</div><div class="d">입고를 등록하면 보입니다</div></button>`;const tot=sd.reduce((a,r)=>a+Math.max(0,r.stock),0),sh=sd.filter(r=>r.avail<0).length;return`<button class="kpi ${sh?"alert":""}" data-go="stock"><div class="l">매장 재고</div><div class="v num">${won(tot)}<small>개</small></div><div class="d">${S.settings.stores.map(s=>`${esc(s)} ${won(sd.reduce((a,r)=>a+Math.max(0,r.ss[s]||0),0))}`).join(" · ")}${sh?` · 부족 ${sh}`:""}</div></button>`})()}
    </div>
  </div>
  <div class="sec"><div>
    <div class="panel sec" style="gap:10px">
      <div class="sech"><h2><button class="hlink" data-go="delivery">이번 주 배송</button></h2><small>${unsched?`날짜 미정 ${unsched}건 · `:""}<a href="#delivery">전체 일정</a></small></div>
      ${upcoming.length?`<div class="list">${upcoming.map(deliveryCard).join("")}</div>`:`<div class="empty">7일 안에 잡힌 배송이 없습니다.</div>`}
    </div>
  </div></div>
  <div class="sec">
    <div class="panel sec" style="gap:10px">
      <div class="sech"><h2><button class="hlink"${dr({k:"items",m})}>브랜드 · 매장별 ${+m.slice(5)}월 매출</button></h2><small>칸을 누르면 상세</small></div>
      <div class="tablewrap"><table><thead><tr><th>브랜드</th>${stores.map(s=>`<th class="r"${dr({k:"items",m,store:s})}>${esc(s)} ›</th>`).join("")}<th class="r">합계</th></tr></thead>
      <tbody>${brands.map(b=>{const r=grid[b]||{};const tot=stores.reduce((a,s)=>a+(r[s]||0),0)+(r[""]||0);return`<tr${dr({k:"items",m,brand:b})}><td>${esc(b)} <span style="color:var(--muted)">›</span></td>${stores.map(s=>`<td class="r num"${dr({k:"items",m,brand:b,store:s})}>${won(r[s]||0)}</td>`).join("")}<td class="r num"><b>${won(tot)}</b></td></tr>`}).join("")}</tbody>
      <tfoot><tr${dr({k:"items",m})}><td>합계</td>${colTot.map((v,i)=>`<td class="r num"${dr({k:"items",m,store:stores[i]})}>${won(v)}</td>`).join("")}<td class="r num">${won(sales)}</td></tr></tfoot></table></div>
    </div>
  </div>`;
}
function niceStep(v){if(v<=0)return 1;const p=Math.pow(10,Math.floor(Math.log10(v)));const n=v/p;return(n<=1?1:n<=2?2:n<=5?5:10)*p}
function shortWon(v){if(v>=1e8)return(v/1e8).toFixed(v%1e8?1:0)+"억";if(v>=1e4)return Math.round(v/1e4).toLocaleString()+"만";return String(v)}
function banner(){
  if(S.mode==="local")return`<div class="banner">저장소에 연결되지 않아 지금은 <b>이 기기에만</b> 저장됩니다. 인터넷 연결과 로그인 상태를 확인해 주세요.</div>`;
  if(S.loadErr)return`<div class="banner">장부를 불러오는 데 시간이 걸리고 있습니다. 인터넷 연결을 확인해 주세요.</div>`;
  if(!S.canWrite)return`<div class="banner">보기 전용 권한입니다. 수정하려면 소유자에게 편집 권한을 요청하세요.</div>`;
  return"";
}

/* ================= 카드 ================= */
function itemsSummary(c){const it=(c.items||[]).filter(i=>i.name);if(!it.length)return"품목 없음";return it.slice(0,3).map(i=>`${i.name}${num(i.qty)>1?" ×"+num(i.qty):""}`).join(", ")+(it.length>3?` 외 ${it.length-3}`:"")}
function contractCard(c,selectable){const k=calc(c),cu=custOf(c)||{};const pick=selectable===true&&SEL.on&&SEL.col==="contracts",on=pick&&SEL.ids.has(c.id);
  return`<button class="card${on?" picked":""}" ${pick?`data-pick="${esc(c.id)}" aria-pressed="${on}"`:`data-open="contract" data-id="${esc(c.id)}"`}>
    <div class="t">${pick?`<span class="ck">${on?"✓":""}</span>`:""}${storePill(c.store)}<b>${esc(cu.name||c.customerName||"이름 없음")}</b><span class="m num">${esc(c.no||"")}</span>${sampleTag(c)}<span class="grow"></span>${balPill(c)}</div>
    <div class="m">${esc(itemsSummary(c))}</div>
    <div class="m">${esc(c.date||"")} 계약 · ${delPill(c)}</div>
    ${moneyStrip(c)}${pick?"":`<div class="editrow"><span>계약서 보기 · 수정</span><span>›</span></div>`}</button>`}
function deliveryCard(c,selectable){const k=calc(c),cu=custOf(c)||{};const done=c.deliveryStatus==="완료";const pick=selectable===true&&SEL.on&&SEL.col==="contracts",on=pick&&SEL.ids.has(c.id);
  if(pick)return`<button class="card${on?" picked":""}" data-pick="${esc(c.id)}" aria-pressed="${on}"><div class="t"><span class="ck">${on?"✓":""}</span>${storePill(c.store)}<b>${esc(fmtD(c.deliveryDate))} ${esc(c.deliveryTime||"")}</b><span>${esc(cu.name||c.customerName||"")}</span><span class="grow"></span>${delPill(c)}</div><div class="m">${esc(itemsSummary(c))}${c.installer?` · 기사 ${esc(c.installer)}`:""}</div></button>`;
  return`<div class="card">
    <div class="t">${storePill(c.store)}<b>${esc(fmtD(c.deliveryDate))} ${esc(c.deliveryTime||"")}</b><span>${esc(cu.name||c.customerName||"")}</span>${sampleTag(c)}<span class="grow"></span>${delPill(c)}</div>
    <div class="m">${esc(c.deliveryAddress||cu.address||"주소 미입력")}${(cu.phone||c.customerPhone)?` · <span class="num">${esc(fmtPhone(cu.phone||c.customerPhone))}</span> <button class="copy" data-copy="${esc(cu.phone||c.customerPhone)}">복사</button>`:""}</div>
    <div class="m">${esc(itemsSummary(c))}${c.installer?` · 기사 ${esc(c.installer)}`:""}${c.deliveryMemo?` · ${esc(c.deliveryMemo)}`:""}</div>
    ${moneyStrip(c)}
    <div class="b"><span class="m">배송 시 받을 금액 <b class="amt" style="color:${k.balance>0?"var(--bad)":"var(--good)"}">${won(Math.max(0,k.balance))}원</b></span>
      <span class="row">${S.canWrite&&k.balance>0?`<button class="btn sm" data-act="pay" data-id="${esc(c.id)}">수금</button>`:""}${S.canWrite&&!done?`<button class="btn sm pri" data-act="delivered" data-id="${esc(c.id)}">배송완료</button>`:""}<button class="btn sm" data-open="contract" data-id="${esc(c.id)}">수정</button></span></div></div>`}

/* ================= 화면: 계약 ================= */
// 계약 목록이 비었을 때: 기간 때문에 안 보이는 계약이 있으면 몇 건인지 알려 주고 "전체 기간 보기"를 띄운다
// (다른 달에 계약이 있는데 "첫 계약을 등록하세요"가 떠서 장부가 사라진 것처럼 보이지 않게)
function emptyContracts(){
  const others=F.month?S.contracts.filter(c=>ym(c.date)!==F.month).length:0;
  if(others)return`<div class="empty">${+F.month.slice(5)}월에는 조건에 맞는 계약이 없습니다.<br>다른 달에 계약 <b>${others}건</b>이 있습니다.<div style="margin-top:10px"><button class="btn pri" data-allmonths="1">전체 기간 보기</button></div></div>`;
  return`<div class="empty">조건에 맞는 계약이 없습니다.${S.canWrite&&!S.contracts.length?" 오른쪽 아래 <b>새 계약</b>으로 첫 계약을 등록하세요.":""}</div>`;
}
function viewContracts(){
  const q=F.q.trim().toLowerCase();
  let list=S.contracts.filter(c=>{
    if(F.month&&ym(c.date)!==F.month)return false;
    if(F.store&&c.store!==F.store)return false;
    if(F.brand&&!(c.items||[]).some(i=>i.brand===F.brand))return false;
    if(F.status==="진행"&&(isCancel(c)||c.deliveryStatus==="완료"))return false;
    if(F.status&&F.status!=="진행"&&c.status!==F.status&&!(F.status==="배송완료"&&c.deliveryStatus==="완료"))return false;
    if(F.onlyBal&&(isCancel(c)||calc(c).balance<=0))return false;
    if(q){const cu=custOf(c)||{};const hay=[c.no,cu.name,cu.phone,c.customerName,c.customerPhone,c.deliveryAddress,cu.address,c.memo,...(c.items||[]).map(i=>i.name+" "+i.brand)].join(" ").toLowerCase();if(!hay.includes(q)&&!hay.replace(/-/g,"").includes(q.replace(/-/g,"")))return false}
    return true}).sort((a,b)=>(b.date||"").localeCompare(a.date||"")||(b.no||"").localeCompare(a.no||""));
  const act=list.filter(c=>!isCancel(c));
  const tot=act.reduce((s,c)=>s+calc(c).total,0),bal=act.reduce((s,c)=>s+Math.max(0,calc(c).balance),0),paid=act.reduce((s,c)=>s+calc(c).paid,0);
  return`${banner()}<div class="sec">
   <div class="filters">
     <input class="inp" type="search" id="fQ" placeholder="고객명 · 전화 · 품목 · 계약번호 검색" value="${esc(F.q)}">
     <select class="inp" id="fMonth">${monthOpts(F.month,"전체 기간")}</select>
     <select class="inp" id="fStore">${opts(S.settings.stores,F.store,"전체 매장")}</select>
     <select class="inp" id="fStatus">${opts(["진행","계약","배송완료","취소"],F.status,"전체 상태")}</select>
     <button class="chip" id="fBal" aria-pressed="${F.onlyBal}">잔액 있는 계약만</button>
   </div>
   ${S.canWrite?`<div class="filters"><button class="btn sm" data-selmode="contracts" aria-pressed="${SEL.on}">${SEL.on?"선택 끝내기":"여러 건 선택해서 수정"}</button><button class="btn sm" data-grid="1">품목·원가 표로 수정</button></div>`:""}
   <div class="filters"><button class="chip" data-cview="card" aria-pressed="${F.cview!=="table"}">카드로 보기</button><button class="chip" data-cview="table" aria-pressed="${F.cview==="table"}">표로 보기 (총금액·계약금·잔금)</button></div>
   ${(()=>{const T=f=>act.reduce((a,c)=>a+f(c),0);const tm=T(c=>mg(c).has?calc(c).margin:0),tc=T(c=>mg(c).has?calc(c).total:0),nc=act.filter(c=>!mg(c).has).length;
     return`<div class="sumbox"><div${dr({k:"contracts",m:F.month,store:F.store})}><span>계약 건수</span><b>${act.length}건</b></div><div${dr({k:"items",m:F.month,store:F.store,brand:F.brand})}><span>총판매금</span><b>${won(tot)}원</b></div><div${dr({k:"pays",m:F.month,store:F.store})}><span>계약금</span><b>${won(T(c=>payParts(c).dep))}원</b></div><div class="bal"${dr({k:"contracts",m:F.month,store:F.store,bal:1})}><span>잔금</span><b>${won(bal)}원</b></div>
      <div${dr({k:"items",m:F.month,store:F.store,brand:F.brand})}><span>제품원가</span><b>${won(T(c=>calc(c).icost))}원</b></div><div><span>배송비 (기사)</span><b>${won(T(c=>calc(c).dcost))}원</b></div><div data-go="margin" data-rm="${F.month||today().slice(0,7)}" style="cursor:pointer"><span>총마진 ${tc?pct(tm/tc*100):""} ›</span><b style="color:${tc?rateColor(tm/tc*100,true):"inherit"}">${won(tm)}원</b></div><div><span>입금 합계</span><b>${won(paid)}원</b></div></div>${nc?`<div class="hint">제품원가가 없는 계약 ${nc}건은 총마진에서 빠졌습니다.</div>`:""}`})()}

   ${(VIS.ids=list.map(c=>c.id),"")}
   ${list.length?(F.cview==="table"&&!SEL.on?contractTable(list):`<div class="list">${list.map(c=>contractCard(c,true)).join("")}</div>`):emptyContracts()}
  </div>`;
}

function contractTable(list){
  const act=list.filter(c=>!isCancel(c));const T=f=>act.reduce((a,c)=>a+f(c),0);
  const tm=T(c=>mg(c).has?calc(c).margin:0),tc=T(c=>mg(c).has?calc(c).total:0);
  return`<div class="panel" style="padding:0"><div class="tablewrap"><table class="ctable"><thead><tr><th>계약일</th><th>번호</th><th>매장</th><th>고객</th><th>품목</th><th class="r">총판매금</th><th class="r">계약금</th><th class="r">중도·잔금 입금</th><th class="r">잔금</th><th class="r">제품원가</th><th class="r">배송비 받음</th><th class="r">배송비 (기사)</th><th class="r">총마진</th><th class="r">마진율</th><th>배송</th></tr></thead><tbody>
   ${list.map(c=>{const k=calc(c),pp=payParts(c),cu=custOf(c)||{},g=mg(c);return`<tr data-open="contract" data-id="${esc(c.id)}" tabindex="0" style="cursor:pointer;${isCancel(c)?"opacity:.5":""}"><td class="num">${esc(c.date||"")}</td><td class="num">${esc(c.no||"")}</td><td>${esc(c.store||"")}</td><td>${esc(cu.name||c.customerName||"")}${isCancel(c)?' <span class="pill">취소</span>':""}</td><td style="white-space:normal;min-width:150px">${esc(itemsSummary(c))}</td><td class="r num"><b>${won(k.total)}</b></td><td class="r num">${won(pp.dep)}</td><td class="r num">${pp.mid+pp.rest+pp.etc?won(pp.mid+pp.rest+pp.etc):"-"}</td><td class="r num" style="font-weight:700;color:${k.balance>0?"var(--bad)":"var(--good)"}">${k.balance>0?won(k.balance):"완납"}</td><td class="r num">${g.has?won(k.icost):'<span class="pill warn">미입력</span>'}</td><td class="r num">${k.fee?won(k.fee):"-"}</td><td class="r num">${k.dcost?won(k.dcost):"-"}</td><td class="r num" style="font-weight:700;color:${g.has?rateColor(g.rate,true):"var(--muted)"}">${g.has?won(g.margin):"-"}</td><td class="r num" style="color:${g.has?rateColor(g.rate,true):"var(--muted)"}">${g.has?pct(g.rate):"-"}</td><td>${delPill(c)}</td></tr>`}).join("")}
  </tbody><tfoot><tr><td colspan="5">합계 (취소 제외 ${act.length}건)</td><td class="r num">${won(T(c=>calc(c).total))}</td><td class="r num">${won(T(c=>payParts(c).dep))}</td><td class="r num">${won(T(c=>{const x=payParts(c);return x.mid+x.rest+x.etc}))}</td><td class="r num">${won(T(c=>Math.max(0,calc(c).balance)))}</td><td class="r num">${won(T(c=>calc(c).icost))}</td><td class="r num">${won(T(c=>calc(c).fee))}</td><td class="r num">${won(T(c=>calc(c).dcost))}</td><td class="r num">${won(tm)}</td><td class="r num">${tc?pct(tm/tc*100):"-"}</td><td></td></tr></tfoot></table></div>
   <div class="hint" style="padding:8px 12px">총마진 = 총판매금 − 제품원가 − 배송비(기사). 제품원가가 없는 계약은 마진 합계에서 빠집니다.</div></div>`;
}

/* ================= 화면: 배송 ================= */
function viewDelivery(){
  const act=S.contracts.filter(c=>!isCancel(c));
  const [Y,M]=F.calMonth.split("-").map(Number);
  const first=new Date(Y,M-1,1),start=new Date(Y,M-1,1-first.getDay());
  const t=today();let cells="";
  for(let i=0;i<42;i++){const d=new Date(start.getFullYear(),start.getMonth(),start.getDate()+i);const ds=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
    const dl=act.filter(c=>c.deliveryDate===ds);const open=dl.filter(c=>c.deliveryStatus!=="완료").length;
    if(i===35&&d.getMonth()!==M-1)break;
    cells+=`<button data-day="${ds}" class="${d.getMonth()!==M-1?"out":""} ${ds===t?"today":""}" aria-pressed="${F.calDay===ds}"><span style="color:${d.getDay()===0?"var(--bad)":d.getDay()===6?"var(--info)":"inherit"}">${d.getDate()}</span>${dl.length?`<span class="cnt ${open?"":"done"}">${open||dl.length}</span>`:""}</button>`}
  let list,title;
  if(F.calDay){list=act.filter(c=>c.deliveryDate===F.calDay);title=fmtD(F.calDay)+" 배송"}
  else if(F.dview==="unsched"){list=act.filter(c=>!c.deliveryDate&&c.deliveryStatus!=="완료");title="배송일 미정"}
  else if(F.dview==="done"){list=act.filter(c=>c.deliveryStatus==="완료").sort((a,b)=>(b.deliveryDate||"").localeCompare(a.deliveryDate||""));title="배송 완료"}
  else{list=act.filter(c=>c.deliveryDate&&c.deliveryStatus!=="완료");title="예정 · 지연 배송"}
  if(F.dview!=="done"||F.calDay)list.sort((a,b)=>((a.deliveryDate||"9")+(a.deliveryTime||"")).localeCompare((b.deliveryDate||"9")+(b.deliveryTime||"")));
  const collect=list.filter(c=>c.deliveryStatus!=="완료").reduce((s,c)=>s+Math.max(0,calc(c).balance),0);
  const cnt=k=>k==="unsched"?act.filter(c=>!c.deliveryDate&&c.deliveryStatus!=="완료").length:k==="done"?act.filter(c=>c.deliveryStatus==="완료").length:act.filter(c=>c.deliveryDate&&c.deliveryStatus!=="완료").length;
  return`${banner()}<div class="two" style="align-items:start">
   <div class="panel sec" style="gap:10px">
     <div class="sech"><div class="row"><button class="btn sm" data-cal="-1" aria-label="이전 달">‹</button><h2>${Y}년 ${M}월</h2><button class="btn sm" data-cal="1" aria-label="다음 달">›</button></div><button class="btn sm" data-cal="0">오늘</button></div>
     <div class="cal">${WD.map(w=>`<div class="h">${w}</div>`).join("")}${cells}</div>
     <div class="hint">숫자는 남은 배송 건수입니다. 날짜를 누르면 그날 일정만 봅니다.</div>
   </div>
   <div class="sec" style="gap:10px">
     <div class="filters">
       ${[["upcoming","예정·지연"],["unsched","날짜 미정"],["done","완료"]].map(([k,l])=>`<button class="chip" data-dview="${k}" aria-pressed="${!F.calDay&&F.dview===k}">${l} ${cnt(k)}</button>`).join("")}
       ${F.calDay?`<button class="chip" data-day="" aria-pressed="true">${esc(fmtD(F.calDay))} ✕</button>`:""}
       ${S.canWrite?`<button class="btn sm" data-selmode="contracts">${SEL.on?"선택 끝내기":"여러 건 선택 (배송일·기사 일괄 변경)"}</button>`:""}
     </div>
     <div class="sech"><h2>${esc(title)}</h2><small>${list.length}건 · 수금 예정 ${won(collect)}원</small></div>
     ${(VIS.ids=list.map(c=>c.id),"")}
     ${list.length?`<div class="list">${list.map(c=>deliveryCard(c,true)).join("")}</div>`:`<div class="empty">해당 배송이 없습니다. 계약서의 <b>배송</b> 칸에 날짜를 넣으면 여기에 나타납니다.</div>`}
   </div></div>`;
}

/* ================= 상세(드릴다운) ================= */
const dr=spec=>` data-drill="${esc(JSON.stringify(spec))}" tabindex="0"`;
const monL=m=>m?`${m.slice(0,4)}년 ${+m.slice(5)}월`:"전체 기간";
function itemRows(spec){
  const by=spec.by||"date";
  return S.contracts.filter(c=>!isCancel(c)&&(!spec.store||c.store===spec.store)&&(!spec.m||(c[by]&&ym(c[by])===spec.m))&&(!spec.done||c.deliveryStatus==="완료")&&(by!=="deliveryDate"||c.deliveryDate))
   .sort((a,b)=>((a[by]||"")+(a.no||"")).localeCompare((b[by]||"")+(b.no||"")))
   .flatMap(c=>{const k=calc(c),cu=custOf(c)||{};const ratio=k.sub>0?k.goods/k.sub:1;
     return(c.items||[]).filter(i=>(i.name||i.price)&&(!spec.brand||(i.brand||"기타")===spec.brand)&&(!spec.item||i.name===spec.item)&&(!spec.noCost||!num(i.cost))).map(i=>({c,cu,k,date:c[by],i,qty:num(i.qty),gross:num(i.qty)*num(i.price),net:Math.round(num(i.qty)*num(i.price)*ratio),cost:num(i.qty)*num(i.cost)}))});
}
function groupTable(title,groups,{qty=false,note=""}={}){
  if(!groups.length)return"";const tot=groups.reduce((s,g)=>s+g.amt,0);
  return`<div class="group"><div class="gh"><b>${esc(title)}</b>${note?`<span class="drillnote">${esc(note)}</span>`:""}</div><div class="tablewrap"><table><thead><tr><th></th>${qty?`<th class="r">수량</th>`:""}<th class="r">금액</th><th class="r">비중</th></tr></thead><tbody>
   ${groups.map(g=>`<tr${g.drill?dr(g.drill):g.open?` data-open="${g.open[0]}" data-id="${esc(g.open[1])}"`:""}><td>${esc(g.label)}${g.drill||g.open?' <span style="color:var(--muted)">›</span>':""}</td>${qty?`<td class="r num">${g.qty}</td>`:""}<td class="r num">${won(g.amt)}</td><td><div style="text-align:right"><span class="num">${tot>0?Math.round(g.amt/tot*100):0}%</span></div></td></tr>`).join("")}
  </tbody></table></div></div>`;
}
function groupBy(rows,keyFn,amtFn,qtyFn){const g=new Map();rows.forEach(r=>{const k=keyFn(r);const o=g.get(k)||{label:k,amt:0,qty:0};o.amt+=amtFn(r);if(qtyFn)o.qty+=qtyFn(r);g.set(k,o)});return[...g.values()].sort((a,b)=>b.amt-a.amt)}
function lastMonths(m,n){const out=[];const d=new Date(m+"-01T00:00:00");for(let i=n-1;i>=0;i--){const x=new Date(d.getFullYear(),d.getMonth()-i,1);out.push(x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0"))}return out}
function drillTitle(s){
  const parts=[s.k==="items"||s.k==="contracts"||s.k==="pays"?monL(s.m):s.m?monL(s.m):"전체 기간",s.store,s.brand,s.item,s.vendorId&&vendorName(s.vendorId)].filter(Boolean);
  const name={items:(s.noCost?"원가 미입력 ":"")+(s.by==="deliveryDate"?(s.done?"출고 완료 상세":"출고 상세"):"매출 상세"),contracts:s.bal?"잔금 남은 계약":"계약 현황",pays:"입금 상세",ledger:s.due?"미지급 상세":(s.types||[]).join("·")+" 상세"}[s.k];
  return parts.join(" · ")+" "+name;
}
function drillItems(s){
  const rows=itemRows(s);const ids=[...new Set(rows.map(r=>r.c.id))];
  const net=rows.reduce((a,r)=>a+r.net,0),qty=rows.reduce((a,r)=>a+r.qty,0),cost=rows.reduce((a,r)=>a+r.cost,0);
  const bal=ids.reduce((a,id)=>a+Math.max(0,calc(S.contracts.find(c=>c.id===id)).balance),0);
  const ship=s.by==="deliveryDate";
  let h=`<div class="sumbox"><div><span>계약 건수</span><b>${ids.length}건</b></div><div><span>품목 수량</span><b>${qty}개</b></div><div><span>금액 (할인 반영)</span><b>${won(net)}원</b></div><div class="bal"><span>해당 계약 잔금</span><b>${won(bal)}원</b></div>${cost?(()=>{const ms=mStats(rows);return`<div><span>상품 마진 (원가 입력분)</span><b style="color:${rateColor(ms.rate,true)}">${won(ms.margin)}원 · ${pct(ms.rate)}</b></div>`})():""}</div>`;
  const filt=[];if(s.brand||s.store||s.item)filt.push(`<button class="chip" ${dr({...s,brand:"",store:"",item:""})}>필터 해제하고 전체 보기</button>`);
  if(ship&&!s.done)filt.push(`<button class="chip" ${dr({...s,done:1})}>출고 완료만</button>`);if(s.done)filt.push(`<button class="chip" ${dr({...s,done:0})}>예정 포함</button>`);
  if(filt.length)h+=`<div class="filters">${filt.join("")}</div>`;
  if(s.m){const ms=lastMonths(s.m,6);h+=groupTable("최근 6개월 추이",ms.map(m=>({label:`${+m.slice(5)}월${m===s.m?" (현재)":""}`,amt:itemRows({...s,m}).reduce((a,r)=>a+r.net,0),drill:m===s.m?null:{...s,m}})).reverse(),{note:"달을 누르면 그 달로 이동"})}
  if(!s.store)h+=groupTable("매장별",groupBy(rows,r=>r.c.store||"-",r=>r.net,r=>r.qty).map(g=>({...g,drill:{...s,store:g.label}})),{qty:true});
  if(!s.brand)h+=groupTable("브랜드별",groupBy(rows,r=>r.i.brand||"기타",r=>r.net,r=>r.qty).map(g=>({...g,drill:{...s,brand:g.label}})),{qty:true});
  if(!s.item)h+=groupTable("품목별 (상위 10)",groupBy(rows,r=>r.i.name||"(이름 없음)",r=>r.net,r=>r.qty).slice(0,10).map(g=>({...g,drill:{...s,item:g.label}})),{qty:true});
  h+=rows.length?`<div class="group"><div class="gh"><b>품목 내역 ${rows.length}줄</b><span class="drillnote">줄을 누르면 계약서가 열립니다</span></div><div class="tablewrap"><table><thead><tr><th>${ship?"출고일":"계약일"}</th><th>번호</th><th>매장</th><th>고객</th><th>브랜드</th><th>품목</th><th class="r">수량</th><th class="r">금액</th>${cost?`<th class="r">원가</th><th class="r">마진</th><th class="r">마진율</th>`:""}<th>${ship?"상태":"배송"}</th></tr></thead><tbody>
   ${rows.map(r=>`<tr data-open="contract" data-id="${esc(r.c.id)}" tabindex="0"><td class="num">${esc(r.date||"")}</td><td class="num">${esc(r.c.no||"")}</td><td>${esc(r.c.store||"")}</td><td>${esc(r.cu.name||r.c.customerName||"")}</td><td>${esc(r.i.brand||"")}</td><td style="white-space:normal;min-width:140px">${esc(r.i.name||"")}</td><td class="r num">${r.qty}</td><td class="r num">${won(r.net)}</td>${cost?(r.cost?`<td class="r num">${won(r.cost)}</td><td class="r num">${won(r.net-r.cost)}</td><td class="r num" style="color:${rateColor(r.net?(r.net-r.cost)/r.net*100:0,true)}">${r.net?pct((r.net-r.cost)/r.net*100):"-"}</td>`:`<td class="r" colspan="3"><span class="pill warn">원가 없음</span></td>`):""}<td>${delPill(r.c)}</td></tr>`).join("")}
   </tbody><tfoot><tr><td colspan="6">합계</td><td class="r num">${qty}</td><td class="r num">${won(net)}</td>${cost?`<td class="r num">${won(cost)}</td><td class="r num">${won(mStats(rows).margin)}</td><td class="r num">${pct(mStats(rows).rate)}</td>`:""}<td></td></tr></tfoot></table></div></div>`:`<div class="empty">해당 내역이 없습니다.</div>`;
  return h;
}
function drillContracts(s){
  let list=S.contracts.filter(c=>!isCancel(c)&&(!s.m||ym(c.date)===s.m)&&(!s.store||c.store===s.store)&&(!s.bal||calc(c).balance>0));
  list.sort((a,b)=>s.bal?calc(b).balance-calc(a).balance:(b.date||"").localeCompare(a.date||""));
  const tot=list.reduce((a,c)=>a+calc(c).total,0),paid=list.reduce((a,c)=>a+calc(c).paid,0),bal=list.reduce((a,c)=>a+Math.max(0,calc(c).balance),0);
  const overdue=list.filter(c=>calc(c).balance>0&&c.deliveryStatus==="완료");
  let h=`<div class="sumbox"><div><span>계약 건수</span><b>${list.length}건</b></div><div><span>계약 합계</span><b>${won(tot)}원</b></div><div><span>입금 합계</span><b>${won(paid)}원</b></div><div class="bal"><span>남은 잔금</span><b>${won(bal)}원</b></div>${s.bal?`<div class="bal"><span>배송 끝났는데 잔금 남음</span><b>${overdue.length}건 · ${won(overdue.reduce((a,c)=>a+calc(c).balance,0))}원</b></div>`:""}</div>`;
  if(!s.store)h+=groupTable("매장별",groupBy(list,c=>c.store||"-",c=>s.bal?calc(c).balance:calc(c).total).map(g=>({...g,drill:{...s,store:g.label}})));
  h+=list.length?`<div class="list">${list.map(contractCard).join("")}</div>`:`<div class="empty">해당 계약이 없습니다.</div>`;
  return h;
}
function drillPays(s){
  const rows=[];S.contracts.filter(c=>!isCancel(c)&&(!s.store||c.store===s.store)).forEach(c=>rcvd(c).forEach(p=>{if(!s.m||ym(p.date)===s.m)rows.push({c,cu:custOf(c)||{},p,amt:num(p.amount)})}));
  if(!s.store)S.ledger.filter(l=>l.type==="기타매출"&&(!s.m||ym(l.date)===s.m)&&num(l.paid)).forEach(l=>rows.push({l,p:{date:l.date,kind:"기타매출",method:l.method,memo:l.title},amt:num(l.paid)}));
  rows.sort((a,b)=>(b.p.date||"").localeCompare(a.p.date||""));
  const tot=rows.reduce((a,r)=>a+r.amt,0);
  let h=`<div class="sumbox"><div><span>입금 건수</span><b>${rows.length}건</b></div><div><span>입금 합계</span><b>${won(tot)}원</b></div></div>`;
  h+=groupTable("결제 방법별",groupBy(rows,r=>r.p.method||"-",r=>r.amt));
  h+=groupTable("구분별",groupBy(rows,r=>r.p.kind||"-",r=>r.amt));
  if(!s.store)h+=groupTable("매장별",groupBy(rows.filter(r=>r.c),r=>r.c.store||"-",r=>r.amt).map(g=>({...g,drill:{...s,store:g.label}})));
  h+=rows.length?`<div class="group"><div class="gh"><b>입금 내역</b></div><div class="tablewrap"><table><thead><tr><th>날짜</th><th>매장</th><th>고객/내용</th><th>구분</th><th>방법</th><th class="r">금액</th><th>메모</th></tr></thead><tbody>
   ${rows.map(r=>`<tr ${r.c?`data-open="contract" data-id="${esc(r.c.id)}"`:`data-open="ledger" data-id="${esc(r.l.id)}"`}><td class="num">${esc(r.p.date||"")}</td><td>${esc(r.c?r.c.store:r.l.store||"")}</td><td>${esc(r.c?(r.cu.name||r.c.customerName||"")+" "+(r.c.no||""):r.l.title||"")}</td><td>${esc(r.p.kind||"")}</td><td>${esc(r.p.method||"")}</td><td class="r num">${won(r.amt)}</td><td>${esc(r.p.memo||"")}</td></tr>`).join("")}
   </tbody></table></div></div>`:`<div class="empty">입금 내역이 없습니다.</div>`;
  return h;
}
function drillLedger(s){
  const types=s.types||["매입","경비"];
  const list=S.ledger.filter(l=>types.includes(l.type)&&(!s.m||ym(l.date)===s.m)&&(!s.store||l.store===s.store)&&(!s.vendorId||l.vendorId===s.vendorId)&&(!s.brand||l.brand===s.brand)&&(!s.due||ledCalc(l).due>0)).sort((a,b)=>(b.date||"").localeCompare(a.date||""));
  const amt=list.reduce((a,l)=>a+num(l.amount),0),paid=list.reduce((a,l)=>a+num(l.paid),0),due=list.reduce((a,l)=>a+Math.max(0,ledCalc(l).due),0);
  let h=`<div class="sumbox"><div><span>건수</span><b>${list.length}건</b></div><div><span>금액 합계</span><b>${won(amt)}원</b></div><div><span>지급한 금액</span><b>${won(paid)}원</b></div><div class="bal"><span>미지급</span><b>${won(due)}원</b></div></div>`;
  if(s.vendorId)h+=`<div class="filters"><button class="chip" data-open="vendor" data-id="${esc(s.vendorId)}">거래처 정보 열기</button></div>`;
  if(!s.vendorId)h+=groupTable("거래처별",groupBy(list,l=>l.vendorId||"",l=>s.due?ledCalc(l).due:num(l.amount)).map(g=>({...g,label:vendorName(g.label)||"거래처 없음",drill:g.label?{...s,vendorId:g.label}:null})));
  h+=groupTable("항목별",groupBy(list,l=>l.category||l.type,l=>s.due?ledCalc(l).due:num(l.amount)));
  if(!s.store)h+=groupTable("매장별",groupBy(list,l=>l.store||"공통",l=>s.due?ledCalc(l).due:num(l.amount)).map(g=>({...g,drill:g.label==="공통"?null:{...s,store:g.label}})));
  h+=list.length?`<div class="group"><div class="gh"><b>내역</b><span class="drillnote">줄을 누르면 수정 화면이 열립니다</span></div><div class="tablewrap"><table><thead><tr><th>날짜</th><th>구분</th><th>거래처</th><th>내용</th><th class="r">금액</th><th class="r">미지급</th><th>지급예정</th></tr></thead><tbody>
   ${list.map(l=>{const k=ledCalc(l);return`<tr data-open="ledger" data-id="${esc(l.id)}"><td class="num">${esc(l.date)}</td><td>${esc(l.type)}</td><td>${esc(vendorName(l.vendorId))}</td><td style="white-space:normal;min-width:140px">${esc(l.title||l.category||"")}</td><td class="r num">${won(k.amount)}</td><td class="r num" style="color:${k.due>0?"var(--bad)":"var(--muted)"}">${k.due>0?won(k.due):"-"}</td><td class="num">${esc(l.dueDate||"")}</td></tr>`}).join("")}
   </tbody></table></div></div>`:`<div class="empty">해당 내역이 없습니다.</div>`;
  return h;
}
function openDrill(spec,stack=[]){
  const body={items:drillItems,contracts:drillContracts,pays:drillPays,ledger:drillLedger}[spec.k](spec);
  openSheet(drillTitle(spec),body,{});sheetCtx.drill=spec;setStack(stack);
}
function curStack(){return sheetCtx?[...(sheetCtx.stack||[]),sheetCtx.drill].filter(Boolean):[]}
function setStack(stack){if(!sheetCtx)return;sheetCtx.stack=stack;if(stack.length){const h=$("#sheetRoot header");if(h&&!$("#sheetRoot [data-act=back]"))h.insertAdjacentHTML("afterbegin",`<button class="iconbtn" data-act="back" aria-label="뒤로" title="이전 상세로">‹</button>`);const x=$("#sheetRoot header [data-act=close]");if(x)x.dataset.act="closeall"}}

/* ================= 선택 · 일괄 수정 ================= */
function renderBulkbar(){
  const bar=$("#bulkbar");const show=SEL.on&&((SEL.col==="contracts"&&(route==="contracts"||route==="delivery"))||(SEL.col==="ledger"&&route==="ledger"));
  bar.hidden=!show;if(!show){bar.innerHTML="";return}
  const n=SEL.ids.size,all=VIS.ids.length&&VIS.ids.every(id=>SEL.ids.has(id));
  bar.innerHTML=`<div class="in"><b>${n}건 선택</b><button class="btn sm" data-selall="1">${all?"모두 해제":"보이는 것 모두 선택"}</button><button class="btn sm pri" data-bulk="1" ${n?"":"disabled"}>일괄 수정</button><button class="btn sm" data-selmode="${SEL.col}">끝내기</button></div>`;
}
const keepOpt=(list,label="변경 안 함")=>`<option value="">${label}</option>`+list.map(v=>`<option>${esc(v)}</option>`).join("");
function openBulkContracts(){
  const ids=[...SEL.ids].filter(id=>S.contracts.some(c=>c.id===id));if(!ids.length)return;const st=S.settings;
  const names=ids.map(id=>{const c=S.contracts.find(x=>x.id===id),cu=custOf(c)||{};return`${c.no||""} ${cu.name||c.customerName||""}`});
  const body=`<div class="hint">선택한 <b>${ids.length}건</b>: ${esc(names.slice(0,8).join(", "))}${names.length>8?` 외 ${names.length-8}건`:""}</div>
  <div class="group"><div class="gh"><b>바꿀 항목만 고르세요</b><span class="hint">비워 둔 칸은 그대로 둡니다</span></div><div class="fgrid">
   <div class="f"><label for="bStore">매장</label><select class="inp" id="bStore">${keepOpt(st.stores)}</select></div>
   <div class="f"><label for="bStatus">계약 상태</label><select class="inp" id="bStatus">${keepOpt(["계약","배송완료","취소"])}</select></div>
   <div class="f"><label for="bStaff">담당 직원</label><input class="inp" id="bStaff" placeholder="변경 안 함"></div>
   <div class="f"><label for="bDStatus">배송 상태</label><select class="inp" id="bDStatus">${keepOpt(["예정","완료","보류"])}</select></div>
   <div class="f"><label for="bDDate">배송일</label><input class="inp" type="date" id="bDDate"></div>
   <div class="f"><label for="bDTime">배송 시간</label><input class="inp" id="bDTime" placeholder="변경 안 함"></div>
   <div class="f w2"><label for="bInst">배송기사 · 설치팀</label><input class="inp" id="bInst" placeholder="변경 안 함" list="instList2"></div>
   <div class="f w2"><label class="row" style="gap:6px"><input type="checkbox" id="bDClear"> 배송일 지우기 (날짜 미정으로)</label></div>
   <div class="f w2"><label for="bMemo">메모에 덧붙이기</label><input class="inp" id="bMemo" placeholder="예) 12월 프로모션 대상"></div>
  </div><datalist id="instList2">${[...new Set(S.contracts.map(x=>x.installer).filter(Boolean))].map(v=>`<option value="${esc(v)}">`).join("")}</datalist></div>`;
  openSheet(`계약 ${ids.length}건 일괄 수정`,body,{saveLabel:`${ids.length}건에 적용`,
    onSave:async()=>{const ch={store:fv("bStore"),status:fv("bStatus"),staff:fv("bStaff"),deliveryStatus:fv("bDStatus"),deliveryDate:fv("bDDate"),deliveryTime:fv("bDTime"),installer:fv("bInst")};const clear=$("#bDClear").checked,memo=fv("bMemo");
      const any=Object.values(ch).some(Boolean)||clear||memo;if(!any){toast("바꿀 항목을 하나 이상 골라 주세요");return false}
      const before=ids.map(id=>clean(S.contracts.find(c=>c.id===id)));
      for(const b of before){const o=clean(b);Object.entries(ch).forEach(([k,v])=>{if(v)o[k]=v});if(clear){o.deliveryDate="";o.deliveryTime=""}if(memo)o.memo=(o.memo?o.memo+"\n":"")+memo;if(o.deliveryStatus==="완료"&&o.status==="계약")o.status="배송완료";await save("contracts",o)}
      SEL.ids.clear();toastUndo(`${before.length}건을 수정했습니다`,async()=>{for(const b of before)await save("contracts",b);toast("수정 전으로 되돌렸습니다")})},
    onDelete:async()=>{const before=ids.map(id=>clean(S.contracts.find(c=>c.id===id)));for(const b of before)await removeDoc("contracts",b.id);SEL.ids.clear();toastUndo(`${before.length}건을 삭제했습니다`,async()=>{for(const b of before)await save("contracts",b);toast("되살렸습니다")})}});
  sheetCtx.dirty=false;
}
function openBulkLedger(){
  const ids=[...SEL.ids].filter(id=>S.ledger.some(l=>l.id===id));if(!ids.length)return;const st=S.settings;
  const tot=ids.reduce((a,id)=>a+Math.max(0,ledCalc(S.ledger.find(l=>l.id===id)).due),0);
  const body=`<div class="hint">선택한 <b>${ids.length}건</b> · 미지급 합계 <b>${won(tot)}원</b></div>
  <div class="group"><div class="gh"><b>바꿀 항목만 고르세요</b><span class="hint">비워 둔 칸은 그대로 둡니다</span></div><div class="fgrid">
   <div class="f w2"><label class="row" style="gap:6px"><input type="checkbox" id="bPaidAll"> 모두 전액 지급 처리</label></div>
   <div class="f"><label for="bPayDate">지급 예정일</label><input class="inp" type="date" id="bPayDate"></div>
   <div class="f"><label for="bMethod">결제 방법</label><select class="inp" id="bMethod">${keepOpt(st.methods)}</select></div>
   <div class="f"><label for="bLStore">매장</label><select class="inp" id="bLStore">${keepOpt(st.stores)}</select></div>
   <div class="f"><label for="bLType">구분</label><select class="inp" id="bLType">${keepOpt(["매입","경비","기타매출"])}</select></div>
   <div class="f w2"><label for="bVendor">거래처</label><select class="inp" id="bVendor"><option value="">변경 안 함</option>${S.vendors.map(v=>`<option value="${esc(v.id)}">${esc(v.name)}</option>`).join("")}</select></div>
   <div class="f w2"><label for="bTax">세금계산서 · 영수증</label><select class="inp" id="bTax">${keepOpt(["발행","미발행","카드영수증","간이영수증","해당없음"])}</select></div>
  </div></div>`;
  openSheet(`매입매출 ${ids.length}건 일괄 수정`,body,{saveLabel:`${ids.length}건에 적용`,
    onSave:async()=>{const ch={dueDate:fv("bPayDate"),method:fv("bMethod"),store:fv("bLStore"),type:fv("bLType"),vendorId:fv("bVendor"),tax:fv("bTax")};const pa=$("#bPaidAll").checked;
      if(!Object.values(ch).some(Boolean)&&!pa){toast("바꿀 항목을 하나 이상 골라 주세요");return false}
      const before=ids.map(id=>clean(S.ledger.find(l=>l.id===id)));
      for(const b of before){const o=clean(b);Object.entries(ch).forEach(([k,v])=>{if(v)o[k]=v});if(pa)o.paid=num(o.amount);await save("ledger",o)}
      SEL.ids.clear();toastUndo(`${before.length}건을 수정했습니다`,async()=>{for(const b of before)await save("ledger",b);toast("수정 전으로 되돌렸습니다")})},
    onDelete:async()=>{const before=ids.map(id=>clean(S.ledger.find(l=>l.id===id)));for(const b of before)await removeDoc("ledger",b.id);SEL.ids.clear();toastUndo(`${before.length}건을 삭제했습니다`,async()=>{for(const b of before)await save("ledger",b);toast("되살렸습니다")})}});
  sheetCtx.dirty=false;
}

/* ================= 품목 · 원가 표 편집 ================= */
const GRID={spec:{},edits:{}};
function gridLines(spec){
  return S.contracts.filter(c=>(!spec.m||ym(c.date)===spec.m)&&(!spec.store||c.store===spec.store)&&(spec.withCancel||!isCancel(c))).sort((a,b)=>(a.date||"").localeCompare(b.date||"")||(a.no||"").localeCompare(b.no||""))
   .flatMap(c=>(c.items||[]).map((i,ix)=>({c,i,ix})).filter(x=>(x.i.name||x.i.price)&&(!spec.brand||(x.i.brand||"기타")===spec.brand)&&(!spec.noCost||!num(x.i.cost)||GRID.edits[x.c.id+"|"+x.ix+"|cost"]!=null)));
}
const gv=(c,ix,k,orig)=>{const e=GRID.edits[c.id+"|"+ix+"|"+k];return e!=null?e:orig};
function gridBody(){
  const s=GRID.spec,st=S.settings,lines=gridLines(s);const nEd=new Set(Object.keys(GRID.edits).map(k=>k.split("|").slice(0,2).join("|"))).size;
  const ms=[...new Set([today().slice(0,7),...S.contracts.map(c=>ym(c.date)).filter(Boolean)])].sort().reverse();
  return`<div class="filters"><select class="inp" id="gM"><option value="">전체 기간</option>${ms.map(m=>`<option value="${m}" ${m===s.m?"selected":""}>${m.slice(0,4)}년 ${+m.slice(5)}월</option>`).join("")}</select>
   <select class="inp" id="gStore">${opts(st.stores,s.store,"전체 매장")}</select><select class="inp" id="gBrand">${opts(st.brands,s.brand,"전체 브랜드")}</select>
   <button class="chip" id="gNoCost" aria-pressed="${!!s.noCost}">원가 없는 것만</button></div>
  <div class="hint">칸에 바로 입력하세요. 바뀐 줄은 노란색으로 표시되고, 아래 <b>저장</b>을 눌러야 반영됩니다. 표에서 <kbd>Enter</kbd>를 누르면 아래 칸으로 이동합니다.${nEd?` · 바뀐 품목 <b>${nEd}줄</b>`:""}</div>
  ${lines.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table class="grid"><thead><tr><th>계약일</th><th>번호 · 고객</th><th>브랜드</th><th>품목</th><th class="r">수량</th><th class="r">판매 단가</th><th class="r">원가 (1개)</th><th class="r">마진율</th></tr></thead><tbody>
  ${lines.map(({c,i,ix})=>{const cu=custOf(c)||{};const key=c.id+"|"+ix;const ch=["brand","name","qty","price","cost"].some(k=>GRID.edits[key+"|"+k]!=null);
    const q=num(gv(c,ix,"qty",i.qty)),p=num(gv(c,ix,"price",i.price)),co=num(gv(c,ix,"cost",i.cost));const r=p?(p-co)/p*100:0;const br=gv(c,ix,"brand",i.brand||"");
    return`<tr class="${ch?"changed":""}" data-row="${esc(key)}"><td class="num">${esc(c.date||"")}</td><td>${esc((c.no||"")+" "+(cu.name||c.customerName||""))}${isCancel(c)?' <span class="pill">취소</span>':""}</td>
     <td><select data-g="${esc(key)}|brand">${opts(st.brands.includes(br)||!br?st.brands:[...st.brands,br],br)}<option ${br==="기타"?"selected":""}>기타</option></select></td>
     <td><input class="nm" data-g="${esc(key)}|name" value="${esc(gv(c,ix,"name",i.name||""))}"></td>
     <td><input class="q num" inputmode="numeric" data-g="${esc(key)}|qty" value="${esc(q)}"></td>
     <td><input class="n num" inputmode="numeric" data-money data-g="${esc(key)}|price" value="${p?won(p):""}"></td>
     <td><input class="n num" inputmode="numeric" data-money data-g="${esc(key)}|cost" value="${co?won(co):""}" placeholder="입력"></td>
     <td class="r num" data-rate="${esc(key)}" style="color:${rateColor(r,co>0)};font-weight:700">${co>0&&p?pct(r):"-"}</td></tr>`}).join("")}
  </tbody></table></div></div>`:`<div class="empty">조건에 맞는 품목이 없습니다.</div>`}`;
}
function openGrid(spec){GRID.spec={...spec};GRID.edits={};openSheet("품목 · 원가 표로 수정",gridBody(),{saveLabel:"변경 저장",onSave:saveGrid});$("#sheetRoot .sheet").classList.add("wide");sheetCtx.grid=true;sheetCtx.dirty=false}
function refreshGrid(){const b=$("#sbody");if(b){const y=b.scrollTop;b.innerHTML=gridBody();b.scrollTop=y}}
async function saveGrid(){
  const by={};Object.entries(GRID.edits).forEach(([k,v])=>{const[cid,ix,f]=k.split("|");(by[cid]=by[cid]||[]).push([+ix,f,v])});
  const ids=Object.keys(by);if(!ids.length){toast("바뀐 내용이 없습니다");return false}
  const before=[];
  for(const cid of ids){const c=S.contracts.find(x=>x.id===cid);if(!c)continue;before.push(clean(c));const o=clean(c);by[cid].forEach(([ix,f,v])=>{if(!o.items[ix])return;o.items[ix][f]=(f==="name"||f==="brand")?String(v).trim():num(v)});await save("contracts",o)}
  GRID.edits={};if(sheetCtx)sheetCtx.dirty=false;refreshGrid();
  toastUndo(`계약 ${before.length}건의 품목을 저장했습니다`,async()=>{for(const b of before)await save("contracts",b);toast("되돌렸습니다");refreshGrid()});
  return false;
}

/* ================= 전체 검색 ================= */
function openSearch(){openSheet("전체 검색",`<input class="inp" type="search" id="gsq" placeholder="고객명 · 전화번호 · 계약번호 · 품목 · 거래처 · 내용" autocomplete="off"><div class="sres" id="gsr"><div class="hint">두 글자 이상 입력하세요. 어디서든 <kbd>Ctrl</kbd>+<kbd>K</kbd> 또는 <kbd>/</kbd> 키로 열 수 있습니다.</div></div>`,{});setTimeout(()=>{const i=$("#gsq");i&&i.focus()},30)}
function searchHTML(q){
  q=q.trim().toLowerCase();if(q.length<2)return`<div class="hint">두 글자 이상 입력하세요.</div>`;const qd=q.replace(/[-\s]/g,"");
  const hit=arr=>arr.join(" ").toLowerCase().includes(q)||(qd.length>=3&&/\d/.test(qd)&&arr.join(" ").replace(/[-\s]/g,"").includes(qd));
  const cs=S.contracts.filter(c=>{const cu=custOf(c)||{};return hit([c.no,cu.name,cu.phone,c.customerName,c.customerPhone,c.deliveryAddress,cu.address,c.memo,c.installer,c.staff,...(c.items||[]).map(i=>i.name+" "+i.brand)])}).sort((a,b)=>(b.date||"").localeCompare(a.date||""));
  const cus=S.customers.filter(u=>hit([u.name,u.phone,u.phone2,u.address,u.memo,u.tags,u.interest,...(u.logs||[]).map(l=>l.text)]));
  const vs=S.vendors.filter(v=>hit([v.name,v.manager,v.phone,v.bizNo,v.memo,v.brand]));
  const ls_=S.ledger.filter(l=>hit([l.title,l.category,l.memo,vendorName(l.vendorId),l.type]));
  let h="";
  if(cs.length)h+=`<h4>계약 ${cs.length}건</h4>`+cs.slice(0,10).map(contractCard).join("");
  if(cus.length)h+=`<h4>고객 ${cus.length}명</h4>`+cus.slice(0,8).map(u=>`<button class="card" data-open="customer" data-id="${esc(u.id)}"><div class="t"><b>${esc(u.name||"")}</b><span class="m num">${esc(fmtPhone(u.phone))}</span></div><div class="m">${esc(u.address||"")}</div></button>`).join("");
  if(vs.length)h+=`<h4>거래처 ${vs.length}곳</h4>`+vs.slice(0,8).map(v=>`<button class="card" data-open="vendor" data-id="${esc(v.id)}"><div class="t"><b>${esc(v.name)}</b>${v.kind?`<span class="pill">${esc(v.kind)}</span>`:""}</div><div class="m">${esc([v.manager,fmtPhone(v.phone)].filter(Boolean).join(" · "))}</div></button>`).join("");
  if(ls_.length)h+=`<h4>매입매출 ${ls_.length}건</h4>`+ls_.slice(0,8).map(l=>`<button class="card" data-open="ledger" data-id="${esc(l.id)}"><div class="t"><span class="pill">${esc(l.type)}</span><b>${esc(l.title||l.category||"")}</b><span class="grow"></span><span class="amt">${won(l.amount)}원</span></div><div class="m">${esc(l.date||"")} · ${esc(vendorName(l.vendorId)||"")}</div></button>`).join("");
  return h||`<div class="empty">"${esc(q)}"에 맞는 항목이 없습니다.</div>`;
}

/* ================= 휴대폰 연동 ================= */
// 새 앱 주소: 지금 열려 있는 주소를 그대로 쓴다 (Vercel 배포 주소)
const APP_URL=location.origin;
function syncLabel(){return S.mode==="cloud"?(S.loadErr?"연결 확인 필요":"실시간 연동 중"):"이 기기에만 저장"}
function openMobile(){
  const body=`<div class="group" style="align-items:center;text-align:center">
    <b style="font-family:var(--f-display);font-size:16px">휴대폰 카메라로 찍으면 바로 열립니다</b>
    <div id="qrBox" style="background:#fff;padding:14px;border-radius:12px;line-height:0;display:inline-block"></div>
    <div class="num" style="font-size:13px;overflow-wrap:anywhere;user-select:all">${esc(APP_URL)}</div>
    <div class="row" style="justify-content:center"><button class="btn pri" id="copyLink">링크 복사</button></div>
    <div class="hint">링크를 복사해서 카카오톡 "나와의 채팅"에 보내 두면 휴대폰에서 눌러 열 수도 있습니다.</div>
  </div>
  <div class="group"><div class="gh"><b>처음 한 번만 설정</b></div>
    <ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
      <li>휴대폰 브라우저(Safari·Chrome)로 아래 QR 코드나 링크를 엽니다.</li>
      <li>PC와 <b>같은 비밀번호</b>로 로그인합니다.</li>
      <li>한 번 로그인하면 다음부터는 바로 열립니다.</li>
    </ol></div>
  <div class="group"><div class="gh"><b>휴대폰 홈 화면에 아이콘 만들기</b></div>
    <div class="fgrid">
      <div class="f w2"><b style="font-size:13px">아이폰 (Safari)</b><span class="hint">Safari에서 링크 열기 → 아래 <b>공유</b> 버튼 → <b>홈 화면에 추가</b> → 이름을 "통합대장"으로 → 추가</span></div>
      <div class="f w2"><b style="font-size:13px">갤럭시 (Chrome · 삼성 인터넷)</b><span class="hint">링크 열기 → 오른쪽 위 <b>⋮</b> 또는 아래 <b>≡</b> → <b>홈 화면에 추가</b> → 추가</span></div>
    </div>
    <div class="hint">이후로는 앱 아이콘처럼 눌러서 바로 들어올 수 있습니다.</div></div>
  <div class="group"><div class="gh"><b>연동 상태</b><span class="pill ${S.mode==="cloud"&&!S.loadErr?"good":"warn"}">${esc(syncLabel())}</span></div>
    <div class="hint">${S.mode==="cloud"?"PC에서 고치면 휴대폰에, 휴대폰에서 고치면 PC에 몇 초 안에 반영됩니다. 새로고침할 필요가 없습니다. 휴대폰으로 찍은 계약서·영수증 사진도 PC에서 바로 보입니다.":"지금 화면은 저장소에 연결되지 않았습니다. 인터넷 연결과 로그인 상태를 확인해 주세요."}</div>
    <div class="hint">직원 휴대폰도 함께 쓰려면 장부 페이지의 <b>공유(Share)</b> 메뉴에서 직원 계정을 초대하고 편집 권한을 주세요.</div></div>`;
  openSheet("휴대폰에서 열기",body,{});
  const box=$("#qrBox");
  try{if(box&&window.QRCode){new QRCode(box,{text:APP_URL,width:200,height:200,colorDark:"#000000",colorLight:"#ffffff",correctLevel:QRCode.CorrectLevel.M})}else if(box){box.style.lineHeight="1.4";box.style.color="#333";box.textContent="QR 코드를 불러오지 못했습니다. 아래 링크를 복사해 쓰세요."}}catch(e){}
}

/* ================= 되돌리기 토스트 ================= */
function toastUndo(msg,fn){const r=$("#toastRoot");r.innerHTML=`<div class="toast" role="status">${esc(msg)}<button class="undo" id="undoBtn">되돌리기</button></div>`;clearTimeout(toast.t);toast.undo=fn;toast.t=setTimeout(()=>{r.innerHTML="";toast.undo=null},8000)}

/* ================= 화면: 판매일보 ================= */
F.day=today();F.dstore="";try{F.cview=localStorage.getItem("fl_cview")||"card"}catch(e){F.cview="card"}
function dayData(day,store){
  const act=S.contracts.filter(c=>!isCancel(c)&&(!store||c.store===store));
  const sales=act.filter(c=>c.date===day);
  const pays=[];act.forEach(c=>rcvd(c).forEach(p=>{if(p.date===day)pays.push({c,p,amt:num(p.amount)})}));
  S.ledger.filter(l=>l.type==="기타매출"&&l.date===day&&(!store||l.store===store)&&num(l.paid)).forEach(l=>pays.push({l,p:{date:l.date,kind:"기타매출",method:l.method||"",memo:l.title},amt:num(l.paid)}));
  const ship=act.filter(c=>c.deliveryDate===day);
  const outs=S.ledger.filter(l=>l.type!=="기타매출"&&l.date===day&&(!store||l.store===store));
  const salesAmt=sales.reduce((a,c)=>a+calc(c).total,0),payAmt=pays.reduce((a,x)=>a+x.amt,0),outAmt=outs.reduce((a,l)=>a+num(l.amount),0),outPaid=outs.reduce((a,l)=>a+num(l.paid),0);
  const byMethod={};pays.forEach(x=>{const m=x.p.method||"기타";byMethod[m]=(byMethod[m]||0)+x.amt});
  const margin=sales.reduce((a,c)=>{const k=calc(c);return a+(k.icost?k.margin:0)},0),marginBase=sales.reduce((a,c)=>{const k=calc(c);return a+(k.icost?k.total:0)},0);
  const dep=sales.reduce((a,c)=>a+payParts(c).dep,0);
  return{sales,pays,ship,outs,salesAmt,payAmt,outAmt,outPaid,byMethod,margin,marginBase,dep};
}
function dayText(day,store){const d=dayData(day,store);const L=[];
  L.push(`[${S.settings.shop} 판매일보] ${day} ${fmtD(day).replace(/^.*\(/,"(")}${store?" "+store:""}`);
  L.push(`판매 ${d.sales.length}건 / 총판매금 ${won(d.salesAmt)}원 / 계약금 ${won(d.dep)}원`+(d.marginBase?` / 총마진 ${won(d.margin)}원(${pct(d.margin/d.marginBase*100)})`:""));
  d.sales.forEach(c=>{const cu=custOf(c)||{},k=calc(c);L.push(` - ${c.store||""} ${cu.name||c.customerName||""} ${itemsSummary(c)} | 판매 ${won(k.total)} 계약금 ${won(payParts(c).dep)} 잔금 ${won(Math.max(0,k.balance))}`+(k.icost?` 원가 ${won(k.icost)} 배송 ${won(k.dcost)} 마진 ${won(k.margin)}`:""))});
  L.push(`입금 ${won(d.payAmt)}원`+(Object.keys(d.byMethod).length?" ("+Object.entries(d.byMethod).map(([m,v])=>m+" "+won(v)).join(", ")+")":""));
  L.push(`출고 ${d.ship.length}건 (완료 ${d.ship.filter(c=>c.deliveryStatus==="완료").length})`);
  L.push(`지출 ${won(d.outAmt)}원`);
  return L.join("\n");
}
function viewDaily(){
  const day=F.day,st=F.dstore,d=dayData(day,st);
  const m=day.slice(0,7),[Y,M]=m.split("-").map(Number),last=new Date(Y,M,0).getDate();
  const methods=[...new Set([...S.settings.methods,...Object.keys(d.byMethod)])];
  const rows=[];for(let i=1;i<=last;i++){const ds=m+"-"+String(i).padStart(2,"0");if(ds>today()&&ds!==day)break;rows.push([ds,dayData(ds,st)])}
  const T=k=>rows.reduce((a,[,x])=>a+x[k],0);
  const mTot={};rows.forEach(([,x])=>Object.entries(x.byMethod).forEach(([k,v])=>mTot[k]=(mTot[k]||0)+v));
  const mcols=methods.filter(k=>mTot[k]);
  return`${banner()}<div class="sec">
   <div class="sech"><div class="daynav"><button class="btn sm" data-dayshift="-1" aria-label="전날">‹</button><input class="inp" type="date" id="fDay" value="${esc(day)}"><button class="btn sm" data-dayshift="1" aria-label="다음날">›</button><button class="btn sm" data-dayshift="0">오늘</button></div>
     <div class="row"><select class="inp" style="width:auto" id="fDStore">${opts(S.settings.stores,st,"전체 매장")}</select><button class="btn sm pri" id="copyDay">카톡 보고용 복사</button></div></div>
   <div class="daybig">${esc(day.slice(0,4))}년 ${+day.slice(5,7)}월 ${+day.slice(8)}일 (${WD[new Date(day+"T00:00:00").getDay()]}) 판매일보${st?" · "+esc(st):""}</div>
   <div class="kpis">
     <button class="kpi" data-jump="dSales"><div class="l">총판매금</div><div class="v num">${won(d.salesAmt)}<small>원</small></div><div class="d">${d.sales.length}건 · 계약금 ${won(d.dep)}</div></button>
     <button class="kpi" data-jump="dSales"><div class="l">총마진</div><div class="v num" style="color:${d.marginBase?rateColor(d.margin/d.marginBase*100,true):"inherit"}">${d.marginBase?won(d.margin):"-"}<small>${d.marginBase?"원":""}</small></div><div class="d">${d.marginBase?"마진율 "+pct(d.margin/d.marginBase*100):"제품원가를 넣으면 계산"}</div></button>
     <button class="kpi" data-jump="dPays"><div class="l">입금</div><div class="v num">${won(d.payAmt)}<small>원</small></div><div class="d">${Object.entries(d.byMethod).map(([k,v])=>esc(k)+" "+won(v)).join(" · ")||"없음"}</div></button>
     <button class="kpi" data-jump="dShip"><div class="l">출고 (배송)</div><div class="v num">${d.ship.length}<small>건</small></div><div class="d">완료 ${d.ship.filter(c=>c.deliveryStatus==="완료").length} · 남음 ${d.ship.filter(c=>c.deliveryStatus!=="완료").length}</div></button>
     <button class="kpi" data-jump="dOuts"><div class="l">지출 (매입·경비)</div><div class="v num">${won(d.outAmt)}<small>원</small></div><div class="d">${d.outs.length}건 · 지급 ${won(d.outPaid)}</div></button>
     <div class="kpi"><div class="l">오늘 현금 흐름</div><div class="v num" style="color:${d.payAmt-d.outPaid>=0?"var(--good)":"var(--bad)"}">${won(d.payAmt-d.outPaid)}<small>원</small></div><div class="d">입금 − 지급한 지출</div></div>
   </div>
  </div>
  <div class="sec" id="dSales"><div class="panel sec" style="gap:10px"><div class="sech"><h2>판매 내역</h2><small>줄을 누르면 계약서 수정</small></div>
   ${d.sales.length?`<div class="tablewrap"><table><thead><tr><th>번호</th><th>매장</th><th>고객</th><th>품목</th><th class="r">총판매금</th><th class="r">계약금</th><th class="r">잔금</th><th class="r">제품원가</th><th class="r">배송비 (기사)</th><th class="r">총마진</th><th>담당</th></tr></thead><tbody>
    ${d.sales.map(c=>{const k=calc(c),cu=custOf(c)||{};const got=rcvd(c).filter(p=>p.date===day).reduce((a,p)=>a+num(p.amount),0);return`<tr data-open="contract" data-id="${esc(c.id)}" tabindex="0"><td class="num">${esc(c.no||"")}</td><td>${esc(c.store||"")}</td><td>${esc(cu.name||c.customerName||"")}</td><td style="white-space:normal;min-width:160px">${esc(itemsSummary(c))}</td><td class="r num"><b>${won(k.total)}</b></td><td class="r num">${won(payParts(c).dep)}</td><td class="r num" style="color:${k.balance>0?"var(--bad)":"var(--muted)"}">${k.balance>0?won(k.balance):"완납"}</td><td class="r num">${k.icost?won(k.icost):'<span class="pill warn">미입력</span>'}</td><td class="r num">${k.dcost?won(k.dcost):"-"}</td><td class="r num" style="font-weight:700;color:${k.icost?rateColor(k.total?k.margin/k.total*100:0,true):"var(--muted)"}">${k.icost?won(k.margin)+" ("+pct(k.total?k.margin/k.total*100:0)+")":"-"}</td><td>${esc(c.staff||"")}</td></tr>`}).join("")}
   </tbody><tfoot><tr><td colspan="4">합계</td><td class="r num">${won(d.salesAmt)}</td><td class="r num">${won(d.sales.reduce((a,c)=>a+payParts(c).dep,0))}</td><td class="r num">${won(d.sales.reduce((a,c)=>a+Math.max(0,calc(c).balance),0))}</td><td class="r num">${won(d.sales.reduce((a,c)=>a+calc(c).icost,0))}</td><td class="r num">${won(d.sales.reduce((a,c)=>a+calc(c).dcost,0))}</td><td class="r num">${won(d.margin)}</td><td></td></tr></tfoot></table></div>`:`<div class="empty">이날 계약이 없습니다.${S.canWrite?` <button class="btn sm pri" data-newday="1">이 날짜로 새 계약</button>`:""}</div>`}
  </div></div>
  <div class="sec"><div class="two" style="align-items:start">
   <div class="panel sec" id="dPays" style="gap:10px"><div class="sech"><h2>입금 내역</h2><small>${Object.entries(d.byMethod).map(([k,v])=>esc(k)+" "+won(v)).join(" · ")}</small></div>
    ${d.pays.length?`<div class="tablewrap"><table><thead><tr><th>고객 · 내용</th><th>구분</th><th>방법</th><th class="r">금액</th></tr></thead><tbody>${d.pays.map(x=>`<tr ${x.c?`data-open="contract" data-id="${esc(x.c.id)}"`:`data-open="ledger" data-id="${esc(x.l.id)}"`} tabindex="0"><td>${esc(x.c?((custOf(x.c)||{}).name||x.c.customerName||"")+" "+(x.c.no||""):x.l.title||"")}</td><td>${esc(x.p.kind||"")}</td><td>${esc(x.p.method||"")}</td><td class="r num">${won(x.amt)}</td></tr>`).join("")}</tbody><tfoot><tr><td colspan="3">합계</td><td class="r num">${won(d.payAmt)}</td></tr></tfoot></table></div>`:`<div class="empty">이날 입금이 없습니다.</div>`}
   </div>
   <div class="panel sec" id="dShip" style="gap:10px"><div class="sech"><h2>출고 · 배송</h2><small><a href="#delivery">배송일정</a></small></div>
    ${d.ship.length?`<div class="list">${d.ship.map(deliveryCard).join("")}</div>`:`<div class="empty">이날 잡힌 배송이 없습니다.</div>`}
   </div>
  </div></div>
  <div class="sec" id="dOuts"><div class="panel sec" style="gap:10px"><div class="sech"><h2>지출 · 매입</h2>${S.canWrite?`<button class="btn sm" data-newout="1">+ 이 날짜로 지출 등록</button>`:""}</div>
   ${d.outs.length?`<div class="tablewrap"><table><thead><tr><th>구분</th><th>항목</th><th>내용</th><th>거래처</th><th class="r">금액</th><th class="r">지급</th></tr></thead><tbody>${d.outs.map(l=>`<tr data-open="ledger" data-id="${esc(l.id)}" tabindex="0"><td>${esc(l.type)}</td><td>${esc(l.category||"")}</td><td style="white-space:normal">${esc(l.title||"")}</td><td>${esc(vendorName(l.vendorId))}</td><td class="r num">${won(l.amount)}</td><td class="r num">${won(l.paid)}</td></tr>`).join("")}</tbody><tfoot><tr><td colspan="4">합계</td><td class="r num">${won(d.outAmt)}</td><td class="r num">${won(d.outPaid)}</td></tr></tfoot></table></div>`:`<div class="empty">이날 지출이 없습니다.</div>`}
  </div></div>
  <div class="sec"><div class="panel sec" style="gap:10px"><div class="sech"><h2>${M}월 일별 판매일보</h2><small>날짜를 누르면 그날 일보로 이동</small></div>
   <div class="tablewrap"><table><thead><tr><th>날짜</th><th class="r">판매 건수</th><th class="r">총판매금</th><th class="r">총마진</th><th class="r">입금</th>${mcols.map(k=>`<th class="r">${esc(k)}</th>`).join("")}<th class="r">출고</th><th class="r">지출</th></tr></thead><tbody>
    ${rows.slice().reverse().map(([ds,x])=>`<tr data-setday="${ds}" tabindex="0" style="cursor:pointer;${ds===day?"background:var(--accent-soft);font-weight:700":""}"><td>${+ds.slice(8)}일 (${WD[new Date(ds+"T00:00:00").getDay()]})</td><td class="r num">${x.sales.length||"-"}</td><td class="r num">${x.salesAmt?won(x.salesAmt):"-"}</td><td class="r num">${x.marginBase?won(x.margin):"-"}</td><td class="r num">${x.payAmt?won(x.payAmt):"-"}</td>${mcols.map(k=>`<td class="r num">${x.byMethod[k]?won(x.byMethod[k]):"-"}</td>`).join("")}<td class="r num">${x.ship.length||"-"}</td><td class="r num">${x.outAmt?won(x.outAmt):"-"}</td></tr>`).join("")}
   </tbody><tfoot><tr><td>합계</td><td class="r num">${rows.reduce((a,[,x])=>a+x.sales.length,0)}</td><td class="r num">${won(T("salesAmt"))}</td><td class="r num">${won(T("margin"))}</td><td class="r num">${won(T("payAmt"))}</td>${mcols.map(k=>`<td class="r num">${won(mTot[k])}</td>`).join("")}<td class="r num">${rows.reduce((a,[,x])=>a+x.ship.length,0)}</td><td class="r num">${won(T("outAmt"))}</td></tr></tfoot></table></div>
  </div></div>`;
}
function openMore(){
  const items=ROUTES.filter(r=>!TABS.some(t=>t[0]===r[0]));
  openSheet("전체 메뉴",`<div class="morelist">${items.map(([k,l])=>`<button data-go="${k}">${svg(k)}${esc(l)}</button>`).join("")}<button id="btnMobile3">${svg("customers")}휴대폰에서 열기</button></div>`,{});
}

/* ================= 화면: 마진 분석 ================= */
F.mg={m:today().slice(0,7),store:"",by:"date"};
function mStats(rows){const o={net:0,netC:0,cost:0,noNet:0,noCnt:0,qty:0};rows.forEach(r=>{o.net+=r.net;o.qty+=r.qty;if(r.cost>0){o.netC+=r.net;o.cost+=r.cost}else{o.noNet+=r.net;o.noCnt++}});o.margin=o.netC-o.cost;o.rate=o.netC?o.margin/o.netC*100:0;return o}
const pct=v=>(Math.round(v*10)/10).toFixed(1)+"%";
function rateColor(r,has){if(!has)return"var(--muted)";return r<15?"var(--bad)":r<30?"var(--warn)":"var(--good)"}
function expenseOf(m,store){return S.ledger.filter(l=>(!m||ym(l.date)===m)&&(!store||l.store===store));}
function marginTable(title,groups,note){
  if(!groups.length)return"";const maxM=Math.max(1,...groups.map(g=>Math.abs(g.s.margin)));
  return`<div class="panel sec" style="gap:10px"><div class="sech"><h2>${esc(title)}</h2>${note?`<small>${esc(note)}</small>`:""}</div><div class="tablewrap"><table><thead><tr><th></th><th class="r">매출</th><th class="r">원가</th><th class="r">마진</th><th class="r">마진율</th></tr></thead><tbody>
   ${groups.map(g=>{const s=g.s,has=s.cost>0;return`<tr${g.drill?dr(g.drill):g.open?` data-open="${g.open[0]}" data-id="${esc(g.open[1])}" tabindex="0"`:""}><td style="white-space:normal;min-width:110px">${esc(g.label)}${g.drill||g.open?' <span style="color:var(--muted)">›</span>':""}${s.noCnt&&has?` <span class="pill warn" title="원가 미입력 품목">원가 없음 ${s.noCnt}</span>`:""}</td><td class="r num">${won(s.net)}</td><td class="r num">${has?won(s.cost):"-"}</td><td class="r num" style="font-weight:700;color:${has&&s.margin<0?"var(--bad)":"inherit"}">${has?won(s.margin):"-"}</td><td class="r num" style="font-weight:700;color:${rateColor(s.rate,has)}">${has?pct(s.rate):"원가 없음"}</td></tr>`}).join("")}
  </tbody></table></div></div>`;
}
function viewMargin(){
  const{m,store,by}=F.mg;const y=m.slice(0,4),mo=+m.slice(5);
  const base={m,store,by};const rows=itemRows(base);const s=mStats(rows);
  const led=expenseOf(m,store);const exp=led.filter(l=>l.type==="경비").reduce((a,l)=>a+num(l.amount),0),buy=led.filter(l=>l.type==="매입").reduce((a,l)=>a+num(l.amount),0),otherInc=led.filter(l=>l.type==="기타매출").reduce((a,l)=>a+num(l.amount),0);
  const dlv=S.contracts.filter(c=>!isCancel(c)&&(!store||c.store===store)&&c[by]&&ym(c[by])===m).reduce((a,c)=>{const k=calc(c);a.fee+=k.fee;a.cost+=k.dcost;return a},{fee:0,cost:0});
  const dm=dlv.fee-dlv.cost;
  const after=s.margin+dm-exp,cash=s.net+dlv.fee+otherInc-buy-exp;
  const years=[...new Set([today().slice(0,4),...S.contracts.map(c=>(c.date||"").slice(0,4))].filter(Boolean))].sort().reverse();
  const monthSel=`<select class="inp" id="fMgMonth">${years.flatMap(yy=>Array.from({length:12},(_,i)=>yy+"-"+String(12-i).padStart(2,"0"))).map(v=>`<option value="${v}" ${v===m?"selected":""}>${v.slice(0,4)}년 ${+v.slice(5)}월</option>`).join("")}</select>`;
  // 12개월
  const yr=Array.from({length:12},(_,i)=>y+"-"+String(i+1).padStart(2,"0")).map(mm=>{const st=mStats(itemRows({m:mm,store,by}));const l=expenseOf(mm,store);const e=l.filter(x=>x.type==="경비").reduce((a,x)=>a+num(x.amount),0),b=l.filter(x=>x.type==="매입").reduce((a,x)=>a+num(x.amount),0),oi=l.filter(x=>x.type==="기타매출").reduce((a,x)=>a+num(x.amount),0);return{mm,st,e,b,cash:st.net+oi-b-e}});
  const Y=yr.reduce((a,r)=>({net:a.net+r.st.net,netC:a.netC+r.st.netC,cost:a.cost+r.st.cost,margin:a.margin+r.st.margin,e:a.e+r.e,cash:a.cash+r.cash}),{net:0,netC:0,cost:0,margin:0,e:0,cash:0});
  // 그룹
  const grp=(keyFn)=>{const g=new Map();rows.forEach(r=>{const k=keyFn(r);if(!g.has(k))g.set(k,[]);g.get(k).push(r)});return[...g.entries()].map(([k,rs])=>({label:k,s:mStats(rs)})).sort((a,b)=>b.s.margin-a.s.margin)};
  const brands=grp(r=>r.i.brand||"기타").map(g=>({...g,drill:{k:"items",...base,brand:g.label}}));
  const stores=store?[]:grp(r=>r.c.store||"-").map(g=>({...g,drill:{k:"items",...base,store:g.label}}));
  const staff=grp(r=>r.c.staff||"담당 미지정");
  const items=grp(r=>(r.i.brand?r.i.brand+" · ":"")+(r.i.name||"")).filter(g=>g.s.cost>0);
  const cmap=new Map();rows.forEach(r=>{if(!cmap.has(r.c.id))cmap.set(r.c.id,{c:r.c,cu:r.cu,rs:[]});cmap.get(r.c.id).rs.push(r)});
  const cons=[...cmap.values()].map(x=>({label:`${x.c.no||""} ${x.cu.name||x.c.customerName||""}${num(x.c.discount)?` (할인 ${won(x.c.discount)})`:""}`,s:mStats(x.rs),open:["contract",x.c.id]})).filter(g=>g.s.cost>0).sort((a,b)=>a.s.rate-b.s.rate);
  const low=cons.filter(g=>g.s.rate<15).length;
  return`${banner()}<div class="sec">
   <div class="filters">${monthSel}<select class="inp" id="fMgStore">${opts(S.settings.stores,store,"전체 매장")}</select>
     <button class="chip" data-mgby="date" aria-pressed="${by==="date"}">계약일 기준</button><button class="chip" data-mgby="deliveryDate" aria-pressed="${by==="deliveryDate"}">출고일 기준</button></div>
   ${s.noCnt?`<div class="banner" ${dr({k:"items",...base,noCost:1})} style="cursor:pointer">원가가 입력되지 않은 품목이 <b>${s.noCnt}줄 (${won(s.noNet)}원)</b> 있어 마진 계산에서 빠졌습니다. 눌러서 확인하세요 ›</div><div class="filters">${S.canWrite?`<button class="btn pri" data-grid="nocost">원가 없는 품목 표로 한 번에 입력</button>`:""}</div>`:""}
   <div class="kpis">
     <button class="kpi"${dr({k:"items",...base})}><div class="l">${mo}월 순매출</div><div class="v num">${won(s.net)}<small>원</small></div><div class="d">할인 반영 · ${s.qty}개</div></button>
     <button class="kpi"${dr({k:"items",...base})}><div class="l">상품 원가</div><div class="v num">${won(s.cost)}<small>원</small></div><div class="d">원가 입력분 매출 ${won(s.netC)}</div></button>
     <button class="kpi"${dr({k:"items",...base})}><div class="l">상품 마진</div><div class="v num" style="color:${rateColor(s.rate,s.cost>0)}">${won(s.margin)}<small>원</small></div><div class="d">마진율 <b style="color:${rateColor(s.rate,s.cost>0)}">${s.cost?pct(s.rate):"-"}</b></div></button>
     <button class="kpi ${after<0?"alert":""}"${dr({k:"ledger",m,store,types:["경비"]})}><div class="l">경비 뺀 이익</div><div class="v num">${won(after)}<small>원</small></div><div class="d">${dlv.fee||dlv.cost?`배송 손익 ${won(dm)} 포함 · `:""}경비 ${won(exp)} 차감</div></button>
     <button class="kpi ${cash<0?"alert":""}"${dr({k:"ledger",m,store,types:["매입","경비","기타매출"]})}><div class="l">장부 기준 손익</div><div class="v num">${won(cash)}<small>원</small></div><div class="d">매출−매입−경비</div></button>
   </div>
   <div class="hint">상품 마진 = 판매금액(할인 반영) − 계약서 품목 원가. 경비 뺀 이익 = 상품 마진 + (배송비 − 배송·설치 비용) − 이 달 경비. 장부 기준 손익은 실제 매입 장부로 계산해 입고 시점에 따라 상품 마진과 다를 수 있습니다.</div>
  </div>
  <div class="sec"><div class="panel sec" style="gap:10px"><div class="sech"><h2>${y}년 월별 마진</h2><small>행을 누르면 그 달로 이동 · 숫자를 누르면 상세</small></div>
   <div class="tablewrap"><table><thead><tr><th>월</th><th class="r">순매출</th><th class="r">원가</th><th class="r">상품 마진</th><th class="r">마진율</th><th class="r">경비</th><th class="r">경비 뺀 이익</th><th class="r">장부 기준 손익</th></tr></thead><tbody>
   ${yr.map(r=>{const has=r.st.cost>0;const b={k:"items",m:r.mm,store,by};return`<tr data-mgm="${r.mm}" tabindex="0" style="cursor:pointer;${r.mm===m?"background:var(--accent-soft);font-weight:700":""}"><td>${+r.mm.slice(5)}월 ›</td><td class="r num"${r.st.net?dr(b):""}>${r.st.net?won(r.st.net):"-"}</td><td class="r num"${has?dr(b):""}>${has?won(r.st.cost):"-"}</td><td class="r num"${has?dr(b):""} style="color:${has&&r.st.margin<0?"var(--bad)":"inherit"}">${has?won(r.st.margin):"-"}</td><td class="r num" style="color:${rateColor(r.st.rate,has)}">${has?pct(r.st.rate):"-"}</td><td class="r num"${r.e?dr({k:"ledger",m:r.mm,store,types:["경비"]}):""}>${r.e?won(r.e):"-"}</td><td class="r num">${has||r.e?won(r.st.margin-r.e):"-"}</td><td class="r num" style="color:${r.cash<0?"var(--bad)":"inherit"}">${r.st.net||r.b||r.e?won(r.cash):"-"}</td></tr>`}).join("")}
   </tbody><tfoot><tr><td>합계</td><td class="r num">${won(Y.net)}</td><td class="r num">${won(Y.cost)}</td><td class="r num">${won(Y.margin)}</td><td class="r num">${Y.netC?pct(Y.margin/Y.netC*100):"-"}</td><td class="r num">${won(Y.e)}</td><td class="r num">${won(Y.margin-Y.e)}</td><td class="r num">${won(Y.cash)}</td></tr></tfoot></table></div></div></div>
  <div class="sec"><div class="two" style="align-items:start">
   ${marginTable(`${mo}월 브랜드별 마진`,brands,"줄을 누르면 상세")||`<div class="empty">${mo}월 매출이 없습니다.</div>`}
   ${stores.length?marginTable(`${mo}월 매장별 마진`,stores,"줄을 누르면 상세"):""}
   ${staff.length>1||(staff[0]&&staff[0].label!=="담당 미지정")?marginTable(`${mo}월 담당 직원별 마진`,staff):""}
   ${marginTable(`${mo}월 품목별 마진 상위 10`,items.slice(0,10))}
  </div></div>
  <div class="sec">${cons.length?marginTable(`${mo}월 계약별 마진 (마진율 낮은 순)`,cons.slice(0,20),low?`마진율 15% 미만 ${low}건`:"누르면 계약서"):""}</div>`;
}

/* ================= 화면: 월별 리포트 ================= */
F.rmonth=today().slice(0,7);F.rtab="sales";F.rstore="";F.rbrand="";
function reportData(m){
  const st=F.rstore,br=F.rbrand;
  const act=S.contracts.filter(c=>!isCancel(c)&&(!st||c.store===st));
  const lineRows=(c,dateKey)=>{const k=calc(c),cu=custOf(c)||{};const ratio=k.sub>0?k.goods/k.sub:1;
    return (c.items||[]).filter(i=>(i.name||i.price)&&(!br||i.brand===br)).map(i=>({c,cu,k,date:c[dateKey],i,qty:num(i.qty),price:num(i.price),gross:num(i.qty)*num(i.price),net:Math.round(num(i.qty)*num(i.price)*ratio),cost:num(i.qty)*num(i.cost)}))};
  const sales=act.filter(c=>ym(c.date)===m).sort((a,b)=>(a.date||"").localeCompare(b.date||"")||(a.no||"").localeCompare(b.no||"")).flatMap(c=>lineRows(c,"date"));
  const ship=act.filter(c=>c.deliveryDate&&ym(c.deliveryDate)===m).sort((a,b)=>((a.deliveryDate||"")+(a.deliveryTime||"")).localeCompare((b.deliveryDate||"")+(b.deliveryTime||""))).flatMap(c=>lineRows(c,"deliveryDate"));
  return{sales,ship};
}
function monthSummary(y){
  const st=F.rstore,br=F.rbrand;const out=[];
  for(let mo=1;mo<=12;mo++){const m=y+"-"+String(mo).padStart(2,"0");const{sales,ship}=reportData(m);
    const done=ship.filter(r=>r.c.deliveryStatus==="완료");
    let inflow=0;if(!br)S.contracts.filter(c=>!isCancel(c)&&(!st||c.store===st)).forEach(c=>rcvd(c).forEach(p=>{if(ym(p.date)===m)inflow+=num(p.amount)}));
    const buy=S.ledger.filter(l=>l.type!=="기타매출"&&ym(l.date)===m&&(!st||l.store===st)&&(!br||l.brand===br)).reduce((s,l)=>s+num(l.amount),0);
    out.push({m,cnt:new Set(sales.map(r=>r.c.id)).size,sales:sales.reduce((s,r)=>s+r.net,0),inflow,shipCnt:new Set(ship.map(r=>r.c.id)).size,shipAmt:ship.reduce((s,r)=>s+r.net,0),doneAmt:done.reduce((s,r)=>s+r.net,0),buy})}
  return out;
}
function viewReport(){
  const m=F.rmonth,y=m.slice(0,4),mo=+m.slice(5);
  const sum=monthSummary(y);const T=k=>sum.reduce((s,r)=>s+r[k],0);
  const{sales,ship}=reportData(m);
  const years=[...new Set([today().slice(0,4),...S.contracts.map(c=>(c.date||"").slice(0,4)),...S.contracts.map(c=>(c.deliveryDate||"").slice(0,4))].filter(Boolean))].sort().reverse();
  const monthSel=`<select class="inp" id="fRMonth">${years.flatMap(yy=>Array.from({length:12},(_,i)=>yy+"-"+String(12-i).padStart(2,"0"))).map(v=>`<option value="${v}" ${v===m?"selected":""}>${v.slice(0,4)}년 ${+v.slice(5)}월</option>`).join("")}</select>`;
  const brandSub=rows=>{const g={};rows.forEach(r=>{const b=r.i.brand||"기타";g[b]=g[b]||{qty:0,net:0,cost:0};g[b].qty+=r.qty;g[b].net+=r.net;g[b].cost+=r.cost});return Object.entries(g).sort((a,b)=>b[1].net-a[1].net)};
  const storeSub=rows=>{const g={};rows.forEach(r=>{const s=r.c.store||"-";g[s]=(g[s]||0)+r.net});return g};
  let detail;
  if(F.rtab==="sales"){
    const gross=sales.reduce((s,r)=>s+r.gross,0),net=sales.reduce((s,r)=>s+r.net,0),cost=sales.reduce((s,r)=>s+r.cost,0);
    const ids=[...new Set(sales.map(r=>r.c.id))];const paid=ids.reduce((s,id)=>s+calc(S.contracts.find(c=>c.id===id)).paid,0);const bal=ids.reduce((s,id)=>s+Math.max(0,calc(S.contracts.find(c=>c.id===id)).balance),0);
    const ss=storeSub(sales);
    const B={k:"items",m,by:"date",store:F.rstore,brand:F.rbrand};
    detail=`<div class="sumbox"><div${dr(B)}><span>계약 건수 · 품목 수</span><b>${ids.length}건 · ${sales.reduce((s,r)=>s+r.qty,0)}개</b></div><div${dr(B)}><span>순매출 (할인 반영)</span><b>${won(net)}원</b></div><div><span>할인 합계</span><b>${won(gross-net)}원</b></div><div class="bal"${dr({k:"contracts",m,store:F.rstore,bal:1})}><span>이 달 계약 중 남은 잔금</span><b>${won(bal)}원</b></div>
      <div${dr({k:"pays",m,store:F.rstore})}><span>입금된 금액</span><b>${won(paid)}원</b></div>${cost?`<div${dr(B)}><span>예상 마진</span><b>${won(net-cost)}원 (${net?Math.round((net-cost)/net*100):0}%)</b></div>`:""}${Object.entries(ss).map(([s,v])=>`<div${dr({...B,store:s})}><span>${esc(s)} 매출</span><b>${won(v)}원</b></div>`).join("")}</div>
     ${sales.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table><thead><tr><th>계약일</th><th>계약번호</th><th>매장</th><th>고객</th><th>브랜드</th><th>품목</th><th class="r">수량</th><th class="r">단가</th><th class="r">금액</th><th class="r">할인반영</th><th>배송</th></tr></thead><tbody>
      ${sales.map(r=>`<tr data-open="contract" data-id="${esc(r.c.id)}" style="cursor:pointer"><td class="num">${esc(r.date)}</td><td class="num">${esc(r.c.no||"")}</td><td>${esc(r.c.store||"")}</td><td>${esc(r.cu.name||r.c.customerName||"")}</td><td>${esc(r.i.brand||"")}</td><td style="white-space:normal;min-width:160px">${esc(r.i.name||"")}</td><td class="r num">${r.qty}</td><td class="r num">${won(r.price)}</td><td class="r num">${won(r.gross)}</td><td class="r num">${won(r.net)}</td><td>${r.c.deliveryStatus==="완료"?`<span class="pill good">완료</span>`:r.c.deliveryDate?`<span class="pill info">${esc(fmtD(r.c.deliveryDate))}</span>`:`<span class="pill warn">미정</span>`}</td></tr>`).join("")}
      </tbody><tfoot><tr><td colspan="6">합계</td><td class="r num">${sales.reduce((s,r)=>s+r.qty,0)}</td><td></td><td class="r num">${won(gross)}</td><td class="r num">${won(net)}</td><td></td></tr></tfoot></table></div></div>`:`<div class="empty">${mo}월에 등록된 계약이 없습니다.</div>`}`;
    detail+=brandTable(brandSub(sales),`${mo}월 브랜드별 매출`,B);
  }else{
    const done=ship.filter(r=>r.c.deliveryStatus==="완료"),wait=ship.filter(r=>r.c.deliveryStatus!=="완료");
    const ids=[...new Set(ship.map(r=>r.c.id))];const collect=ids.map(id=>S.contracts.find(c=>c.id===id)).filter(c=>c.deliveryStatus!=="완료").reduce((s,c)=>s+Math.max(0,calc(c).balance),0);
    const ss=storeSub(done);
    const B={k:"items",m,by:"deliveryDate",store:F.rstore,brand:F.rbrand};
    detail=`<div class="sumbox"><div${dr({...B,done:1})}><span>출고 완료</span><b>${new Set(done.map(r=>r.c.id)).size}건 · ${won(done.reduce((s,r)=>s+r.net,0))}원</b></div><div${dr(B)}><span>출고 예정 · 보류</span><b>${new Set(wait.map(r=>r.c.id)).size}건 · ${won(wait.reduce((s,r)=>s+r.net,0))}원</b></div><div${dr(B)}><span>출고 품목 수</span><b>${ship.reduce((s,r)=>s+r.qty,0)}개</b></div><div class="bal" data-go="delivery"><span>출고 때 받을 잔금</span><b>${won(collect)}원</b></div>${Object.entries(ss).map(([s,v])=>`<div${dr({...B,store:s,done:1})}><span>${esc(s)} 출고완료 매출</span><b>${won(v)}원</b></div>`).join("")}</div>
     ${ship.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table><thead><tr><th>출고일</th><th>시간</th><th>상태</th><th>매장</th><th>고객</th><th>배송지</th><th>브랜드</th><th>품목</th><th class="r">수량</th><th class="r">금액(할인반영)</th><th>기사</th><th class="r">잔금</th></tr></thead><tbody>
      ${ship.map((r,ix)=>{const firstOf=ix===0||ship[ix-1].c.id!==r.c.id;const st=r.c.deliveryStatus||"예정";return`<tr data-open="contract" data-id="${esc(r.c.id)}" style="cursor:pointer"><td class="num">${esc(r.date)}</td><td>${esc(r.c.deliveryTime||"")}</td><td><span class="pill ${st==="완료"?"good":st==="보류"?"warn":r.date<today()?"bad":"info"}">${st==="예정"&&r.date<today()?"지연":esc(st)}</span></td><td>${esc(r.c.store||"")}</td><td>${esc(r.cu.name||r.c.customerName||"")}</td><td style="white-space:normal;min-width:160px">${firstOf?esc(r.c.deliveryAddress||r.cu.address||""):""}</td><td>${esc(r.i.brand||"")}</td><td style="white-space:normal;min-width:150px">${esc(r.i.name||"")}</td><td class="r num">${r.qty}</td><td class="r num">${won(r.net)}</td><td>${esc(r.c.installer||"")}</td><td class="r num" style="color:${firstOf&&r.k.balance>0?"var(--bad)":"var(--muted)"}">${firstOf?(r.k.balance>0?won(r.k.balance):"완납"):""}</td></tr>`}).join("")}
      </tbody><tfoot><tr><td colspan="8">합계</td><td class="r num">${ship.reduce((s,r)=>s+r.qty,0)}</td><td class="r num">${won(ship.reduce((s,r)=>s+r.net,0))}</td><td></td><td></td></tr></tfoot></table></div></div>`:`<div class="empty">${mo}월 배송일로 잡힌 출고가 없습니다. 계약서의 배송일 기준으로 모입니다.</div>`}`;
    detail+=brandTable(brandSub(done),`${mo}월 브랜드별 출고 완료`,{...B,done:1});
  }
  return`${banner()}<div class="sec">
   <div class="filters">${monthSel}<select class="inp" id="fRStore">${opts(S.settings.stores,F.rstore,"전체 매장")}</select><select class="inp" id="fRBrand">${opts(S.settings.brands,F.rbrand,"전체 브랜드")}</select>
     <button class="btn pri" data-go="margin" data-rm="${m}">마진 분석 ›</button>
     ${downloads?`<button class="btn" data-rexp="sales">매출 상세 엑셀</button><button class="btn" data-rexp="ship">출고 상세 엑셀</button>`:""}</div>
   <div class="panel sec" style="gap:10px"><div class="sech"><h2>${y}년 월별 요약</h2><small>행을 누르면 그 달 상세로 이동</small></div>
    <div class="tablewrap"><table><thead><tr><th>월</th><th class="r">계약</th><th class="r">계약 매출</th><th class="r">입금액</th><th class="r">출고</th><th class="r">출고 매출(예정 포함)</th><th class="r">출고 완료 매출</th><th class="r">매입·경비</th></tr></thead><tbody>
     ${sum.map(r=>{const b={m:r.m,store:F.rstore,brand:F.rbrand};const d=(v,spec)=>v?dr(spec):"";return`<tr data-rmonth="${r.m}" tabindex="0" style="cursor:pointer;${r.m===m?"background:var(--accent-soft);font-weight:700":""}"><td>${+r.m.slice(5)}월 ›</td><td class="r num"${d(r.cnt,{k:"contracts",m:r.m,store:F.rstore})}>${r.cnt||"-"}</td><td class="r num"${d(r.sales,{k:"items",...b})}>${r.sales?won(r.sales):"-"}</td><td class="r num"${d(!F.rbrand&&r.inflow,{k:"pays",m:r.m,store:F.rstore})}>${F.rbrand?"·":r.inflow?won(r.inflow):"-"}</td><td class="r num"${d(r.shipCnt,{k:"items",by:"deliveryDate",...b})}>${r.shipCnt||"-"}</td><td class="r num"${d(r.shipAmt,{k:"items",by:"deliveryDate",...b})}>${r.shipAmt?won(r.shipAmt):"-"}</td><td class="r num"${d(r.doneAmt,{k:"items",by:"deliveryDate",done:1,...b})}>${r.doneAmt?won(r.doneAmt):"-"}</td><td class="r num"${d(r.buy,{k:"ledger",types:["매입","경비"],...b})}>${r.buy?won(r.buy):"-"}</td></tr>`}).join("")}
    </tbody><tfoot><tr><td>합계</td><td class="r num">${T("cnt")}</td><td class="r num">${won(T("sales"))}</td><td class="r num">${F.rbrand?"·":won(T("inflow"))}</td><td class="r num">${T("shipCnt")}</td><td class="r num">${won(T("shipAmt"))}</td><td class="r num">${won(T("doneAmt"))}</td><td class="r num">${won(T("buy"))}</td></tr></tfoot></table></div>
    ${F.rbrand?`<div class="hint">브랜드를 고르면 입금액은 계약 단위라 표시하지 않습니다.</div>`:""}</div>
   <div class="filters"><button class="chip" data-rtab="sales" aria-pressed="${F.rtab==="sales"}">${mo}월 매출 상세 (계약일 기준)</button><button class="chip" data-rtab="ship" aria-pressed="${F.rtab==="ship"}">${mo}월 출고 상세 (배송일 기준)</button></div>
   ${detail}
  </div>`;
}
function brandTable(rows,title,base){if(!rows.length)return"";const tot=rows.reduce((s,[,v])=>s+v.net,0);
  return`<div class="panel sec" style="gap:10px"><h2><button class="hlink"${dr(base)}>${esc(title)}</button></h2><div class="tablewrap"><table><thead><tr><th>브랜드</th><th class="r">수량</th><th class="r">금액</th><th class="r">비중</th></tr></thead><tbody>${rows.map(([b,v])=>`<tr${dr({...base,brand:b})}><td>${esc(b)} <span style="color:var(--muted)">›</span></td><td class="r num">${v.qty}</td><td class="r num">${won(v.net)}</td><td><div style="text-align:right"><span class="num">${tot?Math.round(v.net/tot*100):0}%</span></div></td></tr>`).join("")}</tbody></table></div></div>`}
function exportReport(kind){const m=F.rmonth;const{sales,ship}=reportData(m);let rows;
  if(kind==="sales"){rows=[["계약일","계약번호","매장","고객","연락처","브랜드","품목","수량","단가","금액","할인반영금액","원가","배송상태","배송일"]];sales.forEach(r=>rows.push([r.date,r.c.no,r.c.store,r.cu.name||r.c.customerName,fmtPhone(r.cu.phone||r.c.customerPhone),r.i.brand,r.i.name,r.qty,r.price,r.gross,r.net,r.cost||"",r.c.deliveryStatus,r.c.deliveryDate]))}
  else{rows=[["출고일","시간","상태","매장","계약번호","고객","연락처","배송지","브랜드","품목","수량","금액(할인반영)","기사","계약 잔금"]];ship.forEach(r=>rows.push([r.date,r.c.deliveryTime,r.c.deliveryStatus,r.c.store,r.c.no,r.cu.name||r.c.customerName,fmtPhone(r.cu.phone||r.c.customerPhone),r.c.deliveryAddress||r.cu.address,r.i.brand,r.i.name,r.qty,r.net,r.c.installer,r.k.balance]))}
  saveFile(`${S.settings.shop}_${m}_${kind==="sales"?"월매출상세":"월출고상세"}${F.rstore?"_"+F.rstore:""}${F.rbrand?"_"+F.rbrand:""}.csv`,csv(rows),"text/csv");
}

/* ================= 화면: 매입매출 ================= */
function viewLedger(){
  const rows=[];
  if(F.ltype===""||F.ltype==="계약매출"){S.contracts.filter(c=>!isCancel(c)&&(!F.month||ym(c.date)===F.month)&&(!F.store||c.store===F.store)).forEach(c=>{const k=calc(c),cu=custOf(c)||{};rows.push({kind:"계약매출",date:c.date,store:c.store,title:`${cu.name||c.customerName||""} · ${itemsSummary(c)}`,who:c.no,amount:k.total,paid:k.paid,due:k.balance,ref:["contract",c.id],sample:c.sample})})}
  S.ledger.filter(l=>(!F.month||ym(l.date)===F.month)&&(!F.store||l.store===F.store)&&(!F.ltype||F.ltype===l.type)&&(!F.lvendor||l.vendorId===F.lvendor)).forEach(l=>{const k=ledCalc(l);rows.push({kind:l.type,date:l.date,store:l.store,title:(l.title||"")+(l.category?` (${l.category})`:"")+((l.attachments||[]).length?` · 사진 ${(l.attachments||[]).length}장`:""),who:vendorName(l.vendorId),amount:k.amount,paid:k.paid,due:k.due,ref:["ledger",l.id],sample:l.sample,brand:l.brand})});
  let list=rows.filter(r=>!F.onlyDue||r.due>0);
  if(F.lvendor)list=list.filter(r=>r.ref[0]==="ledger");
  const q=F.q.trim().toLowerCase();if(q)list=list.filter(r=>(r.title+" "+r.who+" "+(r.brand||"")).toLowerCase().includes(q));
  list.sort((a,b)=>(b.date||"").localeCompare(a.date||""));
  const sum=k=>list.filter(r=>r.kind===k).reduce((s,r)=>s+r.amount,0);
  const inc=sum("계약매출")+sum("기타매출"),out=sum("매입")+sum("경비");
  const due=list.filter(r=>r.kind==="매입"||r.kind==="경비").reduce((s,r)=>s+Math.max(0,r.due),0);
  const pill=k=>({계약매출:"good",기타매출:"good",매입:"warn",경비:"bad"}[k]||"");
  return`${banner()}<div class="sec">
   <div class="filters">
     <input class="inp" type="search" id="fQ" placeholder="내용 · 거래처 검색" value="${esc(F.q)}">
     <select class="inp" id="fMonth">${monthOpts(F.month,"전체 기간")}</select>
     <select class="inp" id="fStore">${opts(S.settings.stores,F.store,"전체 매장")}</select>
     <select class="inp" id="fLtype">${opts(["계약매출","기타매출","매입","경비"],F.ltype,"전체 구분")}</select>
     <select class="inp" id="fLvendor"><option value="">전체 거래처</option>${S.vendors.map(v=>`<option value="${esc(v.id)}" ${v.id===F.lvendor?"selected":""}>${esc(v.name)}</option>`).join("")}</select>
     <button class="chip" id="fDue" aria-pressed="${F.onlyDue}">미수·미지급만</button>
   </div>
   ${S.canWrite?`<div class="filters"><button class="btn sm" data-selmode="ledger">${SEL.on?"선택 끝내기":"매입·경비 여러 건 선택해서 수정"}</button></div>`:""}
   ${(VIS.ids=list.filter(r=>r.ref[0]==="ledger").map(r=>r.ref[1]),"")}
   <div class="sumbox"><div${dr({k:"items",m:F.month,store:F.store})}><span>매출 (계약+기타)</span><b>${won(inc)}원</b></div><div${dr({k:"ledger",m:F.month,store:F.store,vendorId:F.lvendor,types:["매입","경비"]})}><span>매입 + 경비</span><b>${won(out)}원</b></div><div><span>차액</span><b style="color:${inc-out>=0?"var(--good)":"var(--bad)"}">${won(inc-out)}원</b></div><div class="bal"${dr({k:"ledger",m:F.month,store:F.store,vendorId:F.lvendor,types:["매입","경비"],due:1})}><span>거래처 미지급</span><b>${won(due)}원</b></div></div>
   ${list.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table><thead><tr>${SEL.on&&SEL.col==="ledger"?"<th></th>":""}<th>날짜</th><th>구분</th><th>매장</th><th>내용</th><th>거래처/번호</th><th class="r">금액</th><th class="r">입금·지급</th><th class="r">잔액</th></tr></thead><tbody>
     ${list.map(r=>{const pk=SEL.on&&SEL.col==="ledger",isL=r.ref[0]==="ledger",on=pk&&isL&&SEL.ids.has(r.ref[1]);return`<tr ${pk?(isL?`data-pick="${esc(r.ref[1])}" class="${on?"picked":""}"`:`style="opacity:.5"`):`data-open="${r.ref[0]}" data-id="${esc(r.ref[1])}"`} tabindex="0" style="cursor:pointer">${pk?`<td>${isL?`<span class="ck">${on?"✓":""}</span>`:""}</td>`:""}<td class="num">${esc(r.date||"")}</td><td><span class="pill ${pill(r.kind)}">${esc(r.kind)}</span>${r.sample?" "+sampleTag(r):""}</td><td>${esc(r.store||"")}</td><td style="white-space:normal;min-width:180px">${esc(r.title)}</td><td>${esc(r.who||"")}</td><td class="r num">${won(r.amount)}</td><td class="r num">${won(r.paid)}</td><td class="r num" style="color:${r.due>0?"var(--bad)":"var(--muted)"}">${r.due>0?won(r.due):"-"}</td></tr>`}).join("")}
   </tbody></table></div></div>`:`<div class="empty">내역이 없습니다. <b>매입·경비 등록</b>으로 거래처 매입이나 경비를 기록하세요. 계약 매출은 계약을 등록하면 자동으로 잡힙니다.</div>`}
  </div>`;
}


/* ================= 화면: 입금·잔금 ================= */
function slotInfo(c,kind){const ps=(c.payments||[]).filter(p=>p.kind===kind);const got=ps.filter(p=>!p.planned),pl=ps.filter(p=>p.planned);
  const a=got.reduce((s,p)=>s+num(p.amount),0),b=pl.reduce((s,p)=>s+num(p.amount),0);
  if(a)return`<span class="ok">${won(a)}</span>${got[0].date?` <small>${fmtD(got[0].date)}${got[0].method?" "+esc(got[0].method):""}</small>`:""}`;
  if(b)return`<span class="plan">${won(b)} 예정</span>${pl[0].date?` <small>${fmtD(pl[0].date)}</small>`:""}`;
  return`<span class="none">-</span>`}
function viewMoney(){
  const q=F.mq.trim().toLowerCase();
  const act=S.contracts.filter(c=>!isCancel(c)&&(!F.store||c.store===F.store));
  const total=act.reduce((s,c)=>s+calc(c).total,0),paid=act.reduce((s,c)=>s+calc(c).paid,0),bal=act.reduce((s,c)=>s+Math.max(0,calc(c).balance),0);
  let list=act.filter(c=>F.mall||calc(c).balance>0);
  if(q)list=list.filter(c=>{const cu=custOf(c)||{};return[cu.name,c.customerName,cu.phone,c.customerPhone,c.no,itemsSummary(c)].join(" ").toLowerCase().includes(q)});
  list.sort((a,b)=>(a.deliveryDate||"9999").localeCompare(b.deliveryDate||"9999")||(a.date||"").localeCompare(b.date||""));
  const ins=[];act.forEach(c=>rcvd(c).forEach(p=>{if(ym(p.date)===F.mm)ins.push({p,c})}));ins.sort((a,b)=>(b.p.date||"").localeCompare(a.p.date||""));
  const inSum=ins.reduce((s,x)=>s+num(x.p.amount),0);
  const vend=S.vendors.map(v=>{const ls_=S.ledger.filter(l=>l.vendorId===v.id&&l.type!=="기타매출");return{v,amt:ls_.reduce((s,l)=>s+num(l.amount),0),paid:ls_.reduce((s,l)=>s+num(l.paid),0),due:ls_.reduce((s,l)=>s+Math.max(0,ledCalc(l).due),0),n:ls_.length}}).filter(x=>x.n).sort((a,b)=>b.due-a.due);
  const vdue=vend.reduce((s,x)=>s+x.due,0);
  return`${banner()}<div class="sec">
   <div class="sumbox"><div><span>총판매금</span><b>${won(total)}원</b></div><div><span>받은 돈</span><b style="color:var(--good)">${won(paid)}원</b></div><div class="bal"><span>남은 잔금</span><b>${won(bal)}원</b></div><div><span>거래처 미지급</span><b style="color:${vdue>0?"var(--bad)":"inherit"}">${won(vdue)}원</b></div></div>
   <div class="filters">
     <input class="inp" type="search" id="fMq" placeholder="고객명 · 전화 · 계약번호" value="${esc(F.mq)}">
     <select class="inp" id="fStore">${opts(S.settings.stores,F.store,"전체 매장")}</select>
     <button class="chip" id="fMall" aria-pressed="${!F.mall}">잔금 남은 것만</button>
   </div>
   <h2 class="mh">고객 입금 · 잔금 <small>${list.length}건${F.mall?"":` · 남은 잔금 ${won(list.reduce((s,c)=>s+Math.max(0,calc(c).balance),0))}원`}</small></h2>
   ${list.length?`<div class="list">${list.map(c=>{const k=calc(c),cu=custOf(c)||{};const done=k.balance<=0&&k.total>0;
     return`<div class="card paycard"><button class="t" data-open="contract" data-id="${esc(c.id)}"><b>${esc(cu.name||c.customerName||"이름 없음")}</b>${storePill(c.store)}${sampleTag(c)}<span class="grow"></span>${delPill(c)}</button>
      <div class="m">${esc(itemsSummary(c))}</div>
      <div class="pgrid"><div><span>총금액</span><b>${won(k.total)}</b></div><div><span>받은 돈</span><b class="ok">${won(k.paid)}</b></div><div class="${done?"done":"due"}"><span>${done?"완납":"남은 돈"}</span><b>${won(Math.max(0,k.balance))}</b></div></div>
      <div class="slots3"><div><span>계약금</span>${slotInfo(c,"계약금")}</div><div><span>중도금</span>${slotInfo(c,"중도금")}</div><div><span>잔금</span>${slotInfo(c,"잔금")}</div></div>
      ${S.canWrite&&!done?`<div class="row"><span class="grow"></span><button class="btn sm pri" data-act="pay" data-id="${esc(c.id)}">입금 받음 기록</button></div>`:""}</div>`}).join("")}</div>`:`<div class="empty">${F.mall?"계약이 없습니다.":"잔금이 남은 계약이 없습니다. 모두 받았습니다."}</div>`}
   <h2 class="mh">입금 내역 <select class="inp" id="fMm" style="width:auto;min-height:36px;padding:4px 8px;font-size:15px">${monthOpts(F.mm)}</select><small>${ins.length}건 · ${won(inSum)}원</small></h2>
   ${ins.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table><thead><tr><th>날짜</th><th>고객</th><th>구분</th><th>방법</th><th class="r">금액</th></tr></thead><tbody>${ins.map(({p,c})=>{const cu=custOf(c)||{};return`<tr data-open="contract" data-id="${esc(c.id)}" style="cursor:pointer"><td class="num">${esc(p.date||"")}</td><td>${esc(cu.name||c.customerName||"")}</td><td>${esc(p.kind||"")}</td><td>${esc(p.method||"")}</td><td class="r num">${won(p.amount)}</td></tr>`}).join("")}</tbody></table></div></div>`:`<div class="hint">이 달에 받은 입금이 없습니다.</div>`}
   <h2 class="mh">거래처 지급 · 미지급</h2>
   ${vend.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table><thead><tr><th>거래처</th><th class="r">매입 합계</th><th class="r">지급한 돈</th><th class="r">미지급</th></tr></thead><tbody>${vend.map(x=>`<tr data-open="vendor" data-id="${esc(x.v.id)}" style="cursor:pointer"><td>${esc(x.v.name)}</td><td class="r num">${won(x.amt)}</td><td class="r num">${won(x.paid)}</td><td class="r num" style="color:${x.due>0?"var(--bad)":"var(--muted)"}">${x.due>0?won(x.due):"-"}</td></tr>`).join("")}</tbody></table></div></div>`:`<div class="hint">거래처 매입 내역이 없습니다.</div>`}
  </div>`;
}


/* ================= 화면: 재고 · 입출고 ================= */
const pkey=(b,n)=>(b||"")+"|"+String(n||"").replace(/\s+/g,"").toLowerCase();
function stockData(){const m=new Map(),direct=new Map();const stores=S.settings.stores||[],st0=stores[0]||"";const SS=s=>s&&stores.includes(s)?s:st0;
  const adj=S.settings.stockAdj||{},adjS=S.settings.stockAdjS||{},moves=S.settings.stockMoves||[];
  const add=(o,s,q)=>{o[s]=(o[s]||0)+q};
  const get=(b,n)=>{const k=pkey(b,n);if(!m.has(k))m.set(k,{key:k,brand:b||"",name:String(n||"").trim(),dirQ:0,inQ:0,outQ:0,resQ:0,adj:0,cost:0,ss:{},rs:{},adjS:{},ins:[],outs:[],res:[],moves:[],xouts:[],xoutQ:0});return m.get(k)};
  const byKey=(k)=>{if(m.has(k))return m.get(k);const[b,...n]=k.split("|");return get(b,n.join("|"))};
  S.ledger.filter(l=>l.type==="매입").slice().sort((a,b)=>(a.date||"").localeCompare(b.date||"")).forEach(l=>(l.items||[]).forEach(i=>{if(!i.name||i.dest==="기타")return;const r=get(i.brand,i.name),q=num(i.qty);if(num(i.cost))r.cost=num(i.cost);
    if(i.dest==="고객"){r.dirQ+=q;r.ins.push({date:l.date,qty:q,l,dest:"고객",cid:i.contractId});if(i.contractId){const dk=i.contractId+"|"+r.key;direct.set(dk,(direct.get(dk)||0)+q)}}
    else{const s=SS(l.store);r.inQ+=q;add(r.ss,s,q);r.ins.push({date:l.date,qty:q,l,store:s})}}));
  S.contracts.filter(c=>!isCancel(c)).forEach(c=>(c.items||[]).forEach(i=>{if(!i.name)return;const r=get(i.brand,i.name);if(!r.cost&&num(i.cost))r.cost=num(i.cost);let q=num(i.qty);const dk=c.id+"|"+r.key,dv=direct.get(dk)||0;if(dv){const cv=Math.min(dv,q);direct.set(dk,dv-cv);q-=cv}if(q<=0)return;
    const s=SS(c.store);
    if(c.deliveryStatus==="완료"){r.outQ+=q;add(r.ss,s,-q);r.outs.push({date:c.deliveryDate||c.date,qty:q,c,store:s})}else{r.resQ+=q;add(r.rs,s,q);r.res.push({date:c.deliveryDate||"",qty:q,c,store:s})}}));
  Object.entries(adjS).forEach(([k,o])=>{const r=byKey(k);Object.entries(o||{}).forEach(([s,v])=>{v=num(v);if(!v)return;r.adj+=v;add(r.ss,s,v);add(r.adjS,s,v)})});
  Object.entries(adj).forEach(([k,v])=>{if(adjS[k])return;v=num(v);if(!v)return;const r=byKey(k);r.adj+=v;add(r.ss,st0,v);add(r.adjS,st0,v)});
  moves.forEach(x=>{const r=byKey(x.key);const q=num(x.qty);add(r.ss,x.from,-q);add(r.ss,x.to,q);r.moves.push(x)});
  (S.settings.stockOuts||[]).forEach(x=>{const r=byKey(x.key);const q=num(x.qty);add(r.ss,SS(x.store),-q);r.xoutQ+=q;r.xouts.push(x)});
  m.forEach(r=>{r.stock=r.adj+r.inQ-r.outQ-r.xoutQ;r.avail=r.stock-r.resQ});
  return m}
const sQty=(r,s)=>s?(r.ss[s]||0):r.stock;
const sRes=(r,s)=>s?(r.rs[s]||0):r.resQ;
function prodNames(){const s=new Set();stockData().forEach(r=>r.name&&s.add(r.name));return[...s].sort((a,b)=>a.localeCompare(b,"ko"))}
function viewStock(){
  const all=[...stockData().values()];
  const q=F.sq.trim().toLowerCase();
  const stores=S.settings.stores,ST=F.sstore;
  let list=all.filter(r=>(!F.sbrand||r.brand===F.sbrand)&&(!q||(r.brand+" "+r.name).toLowerCase().includes(q))&&(!F.sonly||sQty(r,ST)>0));
  list.sort((a,b)=>(a.brand||"").localeCompare(b.brand||"","ko")||a.name.localeCompare(b.name,"ko"));
  const totQ=list.reduce((s,r)=>s+Math.max(0,sQty(r,ST)),0),totV=list.reduce((s,r)=>s+Math.max(0,sQty(r,ST))*r.cost,0),resQ=list.reduce((s,r)=>s+sRes(r,ST),0),short=list.filter(r=>sQty(r,ST)-sRes(r,ST)<0).length;
  const perStore=stores.map(s=>({s,q:list.reduce((a,r)=>a+Math.max(0,r.ss[s]||0),0)}));
  const mv=[];all.forEach(r=>{r.ins.forEach(x=>{if(ym(x.date)===F.sm&&(!ST||x.store===ST))mv.push({kind:x.dest==="고객"?"직배송":"입고",date:x.date,r,qty:x.qty,st:x.dest==="고객"?"고객 집":x.store,who:vendorName(x.l.vendorId)+(x.dest==="고객"&&x.cid?" → "+cName(x.cid):""),ref:["ledger",x.l.id]})});r.outs.forEach(x=>{if(ym(x.date)===F.sm&&(!ST||x.store===ST)){const cu=custOf(x.c)||{};mv.push({kind:"출고",date:x.date,r,qty:x.qty,st:x.store,who:cu.name||x.c.customerName||"",ref:["contract",x.c.id]})}});
    r.moves.forEach(x=>{if(ym(x.date)===F.sm&&(!ST||x.from===ST||x.to===ST))mv.push({kind:"이동",date:x.date,r,qty:num(x.qty),st:`${x.from} → ${x.to}`,who:"매장 간 이동",stock:r.key})});
    r.xouts.forEach(x=>{if(ym(x.date)===F.sm&&(!ST||x.store===ST))mv.push({kind:"기타 출고",date:x.date,r,qty:num(x.qty),st:x.store,who:[x.reason,x.memo].filter(Boolean).join(" · "),stock:r.key})})});
  mv.sort((a,b)=>(b.date||"").localeCompare(a.date||""));
  const mIn=mv.filter(x=>x.kind==="입고"||x.kind==="직배송").reduce((s,x)=>s+x.qty,0),mOut=mv.filter(x=>x.kind==="출고"||x.kind==="기타 출고").reduce((s,x)=>s+x.qty,0);
  return`${banner()}<div class="sec">
   <div class="vtabs" style="grid-template-columns:repeat(${stores.length+1},1fr)"><button data-sstore="" aria-pressed="${!ST}">전체 매장</button>${stores.map(s=>`<button data-sstore="${esc(s)}" aria-pressed="${ST===s}">${esc(s)}</button>`).join("")}</div>
   <div class="sumbox"><div><span>${ST?esc(ST)+" 재고":"현재 재고 (전체)"}</span><b>${won(totQ)}개</b>${ST?"":`<small style="color:var(--muted)">${perStore.map(x=>`${esc(x.s)} ${won(x.q)}`).join(" · ")}</small>`}</div><div><span>재고 금액 (원가)</span><b>${won(totV)}원</b></div><div><span>출고 대기 (계약됨)</span><b>${won(resQ)}개</b></div><div class="${short?"bal":""}"><span>재고 부족 품목</span><b>${short}개</b></div></div>
   <div class="filters">
     <input class="inp" type="search" id="fSq" placeholder="품목명 검색" value="${esc(F.sq)}">
     <select class="inp" id="fSbrand">${opts(S.settings.brands,F.sbrand,"전체 브랜드")}</select>
     <button class="chip" id="fSonly" aria-pressed="${F.sonly}">재고 있는 것만</button>
   </div>
   <h2 class="mh">상품별 재고 <small>${list.length}개 품목 · 눌러서 상세 · 기초 수량 입력</small></h2>
   ${list.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table class="stk"><thead><tr><th>품목</th>${ST?`<th class="r">들어옴</th><th class="r">나감</th><th class="r">현재고</th>`:stores.map(s=>`<th class="r">${esc(s)}</th>`).join("")+`<th class="r">합계</th>`}<th class="r">대기</th><th class="r">판매가능</th></tr></thead><tbody>
     ${list.map(r=>{const sq=sQty(r,ST),rq=sRes(r,ST),av=sq-rq;const sin=ST?r.ins.filter(x=>x.store===ST).reduce((a,x)=>a+x.qty,0)+(r.adjS[ST]||0)+r.moves.filter(x=>x.to===ST).reduce((a,x)=>a+num(x.qty),0):0,sout=ST?r.outs.filter(x=>x.store===ST).reduce((a,x)=>a+x.qty,0)+r.moves.filter(x=>x.from===ST).reduce((a,x)=>a+num(x.qty),0)+r.xouts.filter(x=>x.store===ST).reduce((a,x)=>a+num(x.qty),0):0;
       return`<tr data-stock="${esc(r.key)}" style="cursor:pointer"><td style="white-space:normal;min-width:104px"><small style="color:var(--muted)">${esc(r.brand||"브랜드 없음")}</small><br><b>${esc(r.name)}</b></td>${ST?`<td class="r num">${won(sin)}</td><td class="r num">${won(sout)}</td><td class="r num"><b>${won(sq)}</b></td>`:stores.map(s=>`<td class="r num">${won(r.ss[s]||0)}</td>`).join("")+`<td class="r num"><b>${won(sq)}</b></td>`}<td class="r num">${rq?won(rq):"-"}</td><td class="r num" style="font-weight:700;color:${av<0?"var(--bad)":av===0?"var(--muted)":"var(--good)"}">${won(av)}</td></tr>`}).join("")}
   </tbody></table></div></div><div class="hint">입고 = 매장으로 들어온 수량 + 기초 수량 (고객 집 직배송은 빠짐) · 출고 = 배송완료된 계약 · 대기 = 계약했지만 아직 배송 전 · 판매가능 = 현재고 − 대기 · 상품을 누르면 매장별 수량 맞추기와 매장 간 이동</div>`:`<div class="empty">아직 상품이 없습니다. 거래처에서 물건이 들어오면 <b>입고 등록</b>을 눌러 품목과 수량을 적으세요.</div>`}
   <h2 class="mh">입출고 내역 <select class="inp" id="fSm" style="width:auto;min-height:36px;padding:4px 8px;font-size:15px">${monthOpts(F.sm)}</select><small>입고 ${won(mIn)}개 · 출고 ${won(mOut)}개</small></h2>
   ${mv.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table><thead><tr><th>날짜</th><th>구분</th><th>품목</th><th class="r">수량</th><th>매장</th><th>거래처 · 고객</th></tr></thead><tbody>${mv.map(x=>`<tr ${x.ref?`data-open="${x.ref[0]}" data-id="${esc(x.ref[1])}"`:`data-stock="${esc(x.stock)}"`} style="cursor:pointer"><td class="num">${esc(x.date||"")}</td><td><span class="pill ${x.kind==="입고"?"info":x.kind==="직배송"?"bad":x.kind==="이동"?"warn":"good"}">${x.kind}</span></td><td style="white-space:normal">${esc(x.r.name)}</td><td class="r num">${won(x.qty)}</td><td>${esc(x.st||"")}</td><td>${esc(x.who||"")}</td></tr>`).join("")}</tbody></table></div></div>`:`<div class="hint">이 달 입출고가 없습니다.</div>`}
  </div>`;
}
function openStock(key){const r=stockData().get(key);if(!r)return;const stores=S.settings.stores;
  const rows=[...r.ins.map(x=>({d:x.date,k:x.dest==="고객"?"직배송":"입고",q:x.qty,st:x.dest==="고객"?"고객 집":x.store,who:vendorName(x.l.vendorId)+(x.dest==="고객"&&x.cid?" → "+cName(x.cid):""),o:"ledger",id:x.l.id})),
    ...r.outs.map(x=>({d:x.date,k:"출고",q:x.qty,st:x.store,who:(custOf(x.c)||{}).name||x.c.customerName||"",o:"contract",id:x.c.id})),
    ...r.res.map(x=>({d:x.date,k:"대기",q:x.qty,st:x.store,who:(custOf(x.c)||{}).name||x.c.customerName||"",o:"contract",id:x.c.id})),
    ...r.moves.map(x=>({d:x.date,k:"이동",q:num(x.qty),st:`${x.from} → ${x.to}`,who:"",mv:x.id})),
    ...r.xouts.map(x=>({d:x.date,k:"기타 출고",q:num(x.qty),st:x.store,who:[x.reason,x.memo].filter(Boolean).join(" · "),xo:x.id}))].sort((a,b)=>(b.d||"9999").localeCompare(a.d||"9999"));
  openSheet(r.name,`<div class="sumbox">${stores.map(s=>{const q=r.ss[s]||0,rq=r.rs[s]||0;return`<div class="${q-rq<0?"bal":""}"><span>${esc(s)} 재고</span><b>${won(q)}개</b><small style="color:var(--muted)">${rq?`출고 대기 ${won(rq)} · `:""}판매 가능 ${won(q-rq)}</small></div>`}).join("")}<div><span>전체</span><b>${won(r.stock)}개</b><small style="color:var(--muted)">판매 가능 ${won(r.avail)}</small></div><div><span>고객 직배송</span><b>${won(r.dirQ)}개</b><small style="color:var(--muted)">${r.cost?"최근 원가 "+won(r.cost)+"원":""}</small></div></div>
   <div class="group"><div class="gh"><b>매장별 기초 · 조정 수량</b><span class="hint">앱 쓰기 전부터 있던 재고, 세어 본 수와 차이</span></div>
    <div class="fgrid">${stores.map((s,i)=>`<div class="f w2"><label for="sAdj${i}">${esc(s)} (빼려면 −)</label><input class="inp num" id="sAdj${i}" inputmode="numeric" value="${r.adjS[s]||""}" placeholder="0"></div>`).join("")}</div>
    <div class="hint">예) ${esc(stores[0]||"")}에 실제로 3개 있는데 화면에 2개면 조정 수량에 1을 더 적으세요. 저장을 누르면 반영됩니다.</div></div>
   ${stores.length>1?`<div class="group"><div class="gh"><b>매장 간 이동</b><span class="hint">진열을 옮겼을 때</span></div>
    <div class="fgrid"><div class="f"><label for="mvFrom">보낸 매장</label><select class="inp" id="mvFrom">${opts(stores,stores[0])}</select></div><div class="f"><label for="mvTo">받은 매장</label><select class="inp" id="mvTo">${opts(stores,stores[1])}</select></div>
    <div class="f"><label for="mvQty">수량</label><input class="inp num" id="mvQty" inputmode="numeric" value="1"></div><div class="f"><label for="mvDate">날짜</label><input class="inp" type="date" id="mvDate" value="${today()}"></div></div>
    ${S.canWrite?`<div><button class="btn pri" data-smove="${esc(key)}">이동 기록</button></div>`:""}</div>`:""}
   ${S.canWrite?`<div class="group"><div class="gh"><b>기타 출고</b><span class="hint">본사 반품, 파손·폐기, 계약 없이 나간 물건</span></div><div><button class="btn" data-sout="${esc(r.brand)}" data-key="${esc(key)}">+ 기타 출고 기록</button></div></div>`:""}
   <div class="group"><div class="gh"><b>입출고 기록</b><span class="hint">${esc(r.brand)}</span></div>
    ${rows.length?`<div class="tablewrap"><table class="hist"><thead><tr><th>날짜</th><th>구분</th><th class="r">수량</th><th>매장</th><th>거래처 · 고객</th></tr></thead><tbody>${rows.map(x=>`<tr ${x.o?`data-open="${x.o}" data-id="${esc(x.id)}" style="cursor:pointer"`:""}><td class="num">${esc(x.d||"미정")}</td><td><span class="pill ${x.k==="입고"?"info":x.k==="출고"?"good":x.k==="직배송"?"bad":"warn"}">${x.k}</span></td><td class="r num">${won(x.q)}</td><td>${esc(x.st||"")}</td><td>${esc(x.who)}${x.mv&&S.canWrite?` <button class="btn sm" data-rmmove="${esc(x.mv)}" data-key="${esc(key)}">지우기</button>`:""}${x.xo&&S.canWrite?` <button class="btn sm" data-rmxout="${esc(x.xo)}" data-key="${esc(key)}">지우기</button>`:""}</td></tr>`).join("")}</tbody></table></div>`:`<div class="hint">기록이 없습니다.</div>`}</div>`,
  {onSave:async()=>{const o={};stores.forEach((s,i)=>{const v=parseInt(String(fv("sAdj"+i)).replace(/[^\d-]/g,""),10)||0;if(v)o[s]=v});
    const adjS={...(S.settings.stockAdjS||{})},adj={...(S.settings.stockAdj||{})};if(Object.keys(o).length)adjS[key]=o;else delete adjS[key];delete adj[key];
    await saveSettings({stockAdjS:adjS,stockAdj:adj});toast("재고 수량을 저장했습니다")}});
}


/* ================= 화면: 브랜드 본사 (삼익가구) ================= */
function hqCfg(b){return(S.settings.hq||{})[b]||{}}
function hqVendor(b){const c=hqCfg(b);let v=c.vendorId&&S.vendors.find(x=>x.id===c.vendorId);if(!v)v=S.vendors.find(x=>x.brand===b&&/본사/.test(x.kind||""))||S.vendors.find(x=>x.brand===b);return v||null}
function dcFor(b,k,d){d=d||today();return(S.settings.dcs||[]).filter(x=>x.brand===b&&(!x.key||x.key===k)&&(!x.from||x.from<=d)&&(!x.to||d<=x.to))}
function lastSale(k){let best=null;S.contracts.forEach(c=>{if(isCancel(c))return;(c.items||[]).forEach(i=>{if(i.name&&num(i.price)&&pkey(i.brand,i.name)===k&&(!best||(c.date||"")>best.d))best={d:c.date||"",p:num(i.price)}})});return best?best.p:0}
function priceRows(b){const pl=(S.settings.prices||{})[b]||[];const sd=stockData();const seen=new Set();
  const rows=pl.map(p=>{const k=pkey(b,p.name);seen.add(k);return{...p,key:k,st:sd.get(k),reg:true}});
  sd.forEach(r=>{if(r.brand===b&&!seen.has(r.key))rows.push({id:"",name:r.name,key:r.key,st:r,reg:false,cost:r.cost})});
  rows.forEach(r=>{const d=dcFor(b,r.key);r.dcRate=d.reduce((a,x)=>a+num(x.rate),0);r.dcAmt=d.reduce((a,x)=>a+num(x.amt),0);r.cost=num(r.cost);r.net=r.cost?Math.max(0,Math.round(r.cost*(1-r.dcRate/100)-r.dcAmt)):0;r.ls=lastSale(r.key);r.sp=num(r.sale)||r.ls;r.mg=r.sp&&r.net?r.sp-r.net:null});
  return rows.sort((a,c)=>(a.reg===c.reg?0:a.reg?-1:1)||a.name.localeCompare(c.name,"ko"))}
function hqMoney(b){const v=hqVendor(b);if(!v)return{v:null,ev:[]};return{v,ev:vendEvents(v.id).filter(e=>e.g!=="출고")}}
function yearOpts(sel){const ys=new Set([today().slice(0,4)]);S.contracts.forEach(c=>c.date&&ys.add(c.date.slice(0,4)));S.ledger.forEach(l=>l.date&&ys.add(l.date.slice(0,4)));return[...ys].sort().reverse().map(y=>`<option value="${y}" ${y===sel?"selected":""}>${y}년</option>`).join("")}
function viewHq(){
  const brands=S.settings.brands;const b=brands.includes(F.hb)?F.hb:brands[0];F.hb=b;const cfg=hqCfg(b),v=hqVendor(b);const vs=v?vendStat(v.id):null;
  const m=today().slice(0,7),Y=F.hy;
  const tabs=[["sum","현황"],["in","명세서·입고"],["money","입출금"],["stock","입출고"],["price","제품 가격"],["dc","본사 DC"],["sales","판매"],["out","기타 출고"]];
  const head=`<div class="filters">${brands.map(x=>`<button class="chip" data-hb="${esc(x)}" aria-pressed="${x===b}">${esc(x)}</button>`).join("")}</div>
   <div class="htabs">${tabs.map(([k,l])=>`<button data-ht="${k}" aria-pressed="${F.ht===k}">${l}</button>`).join("")}</div>`;
  const noV=!v?`<div class="empty">${esc(b)} 본사 거래처가 아직 없습니다. <b>거래처</b>에서 ${esc(b)} 본사를 추가하고 <b>관련 브랜드</b>를 ${esc(b)}로 고르거나, 아래 <b>본사 · 여신 설정</b>에서 고르세요.</div>`:"";
  let body="";
  if(F.ht==="sum"){
    const used=vs?Math.max(0,vs.due):0,lim=num(cfg.limit),left=lim-used;
    const rowsM=itemRows({brand:b,m}),ms=mStats(rowsM);const rowsY=itemRows({brand:b}).filter(r=>(r.date||"").slice(0,4)===Y),ys=mStats(rowsY);
    const buyM=v?vs.ls.filter(l=>l.type!=="기타매출"&&ym(l.date)===m).reduce((a,l)=>a+num(l.amount),0):0;
    const payM=v?vendEvents(v.id).filter(e=>e.g==="지급"&&ym(e.date)===m).reduce((a,e)=>a+e.out,0):0;
    const sd=[...stockData().values()].filter(r=>r.brand===b);const sq=sd.reduce((a,r)=>a+Math.max(0,r.stock),0),sv=sd.reduce((a,r)=>a+Math.max(0,r.stock)*r.cost,0);
    const dcOn=(S.settings.dcs||[]).filter(x=>x.brand===b&&(!x.from||x.from<=today())&&(!x.to||today()<=x.to)).length;
    body=`${noV}
    <h2 class="mh">본사 여신 <small>${v?esc(v.name):"본사 미지정"}${cfg.payDay?` · 결제 ${esc(cfg.payDay)}`:""}</small></h2>
    <div class="sumbox"><div><span>여신 한도</span><b>${lim?won(lim)+"원":"미입력"}</b></div><div class="bal"><span>사용 (본사에 줄 돈)</span><b>${won(used)}원</b></div><div><span>여신 잔액 (더 쓸 수 있는 돈)</span><b style="color:${lim&&left<0?"var(--bad)":"var(--good)"}">${lim?won(left)+"원":"-"}</b></div><div><span>사용률</span><b style="color:${lim&&used/lim>.9?"var(--bad)":lim&&used/lim>.7?"var(--warn)":"inherit"}">${lim?pct(used/lim*100):"-"}</b></div></div>
    ${S.canWrite?`<div class="vbtns"><button class="btn" data-hqcfg="${esc(b)}">본사 · 여신 설정</button>${v?`<button class="btn" data-vpay="${esc(v.id)}" ${used>0?"":"disabled"}>본사 지급 기록</button><button class="btn pri" data-stmtnew="${esc(v.id)}">+ 입고 등록</button>`:""}</div>`:""}
    <h2 class="mh">${+m.slice(5)}월 <small>이번 달</small></h2>
    <div class="sumbox"><div><span>본사 매입</span><b>${won(buyM)}원</b></div><div><span>본사 지급</span><b>${won(payM)}원</b></div><div><span>${esc(b)} 판매</span><b>${won(ms.net)}원</b><small style="color:var(--muted)">${won(ms.qty)}개</small></div><div><span>판매 마진</span><b style="color:${rateColor(ms.rate,ms.cost>0)}">${ms.cost>0?won(ms.margin)+"원":"-"}</b><small style="color:var(--muted)">${ms.cost>0?pct(ms.rate):"원가 입력 필요"}</small></div></div>
    <h2 class="mh">${Y}년 누계 · 재고</h2>
    <div class="sumbox"><div><span>${Y}년 판매</span><b>${won(ys.net)}원</b><small style="color:var(--muted)">${won(ys.qty)}개</small></div><div><span>${Y}년 마진</span><b>${ys.cost>0?won(ys.margin)+"원":"-"}</b><small style="color:var(--muted)">${ys.cost>0?pct(ys.rate):""}</small></div><div><span>현재 재고</span><b>${won(sq)}개</b><small style="color:var(--muted)">원가 ${won(sv)}원</small></div><div><span>진행 중 본사 DC</span><b>${dcOn}건</b></div></div>`;
  }
  else if(F.ht==="in"){
    const ls=v?S.ledger.filter(l=>l.vendorId===v.id&&l.type!=="기타매출"&&(l.date||"").slice(0,4)===Y).sort((x,y)=>(y.date||"").localeCompare(x.date||"")):[];
    const T=ls.reduce((o,l)=>{(l.items||[]).forEach(i=>{const q=num(i.qty),u=num(i.cost),L=num(i.list);o.sup+=q*u;if(L&&u<L)o.dc+=q*(L-u);if(i.dest==="기타")o.etc+=q;else o.q+=q});o.amt+=num(l.amount);o.due+=Math.max(0,ledCalc(l).due);o.ph+=(l.attachments||[]).length;return o},{sup:0,dc:0,amt:0,due:0,q:0,etc:0,ph:0});
    body=`${noV}${v?`${S.canWrite?`<div class="vbtns"><button class="btn pri" data-hqin="${esc(b)}">+ 거래명세서 사진으로 입고</button><button class="btn" data-hqetc="${esc(b)}">+ 재고 외 물품 입고</button><button class="btn" data-sout="${esc(b)}">+ 기타 출고 (반품 · 폐기)</button></div>`:""}
    <div class="filters"><select class="inp" id="fHy" style="width:auto">${yearOpts(Y)}</select></div>
    <div class="sumbox"><div><span>${Y}년 입고 금액 (합계)</span><b>${won(T.amt)}원</b><small style="color:var(--muted)">공급가액 ${won(T.sup)}원</small></div><div><span>본사 DC 받은 금액</span><b style="color:var(--good)">${won(T.dc)}원</b></div><div><span>입고 수량</span><b>${won(T.q)}개</b><small style="color:var(--muted)">재고 외 ${won(T.etc)}개</small></div><div class="bal"><span>미지급</span><b>${won(T.due)}원</b><small style="color:var(--muted)">명세서 사진 ${T.ph}장</small></div></div>
    ${ls.length?`<div class="evlist">${ls.map(l=>{const its=(l.items||[]).filter(i=>i.name);const sup=its.reduce((a,i)=>a+num(i.qty)*num(i.cost),0),due=ledCalc(l).due;const ph=(l.attachments||[]).filter(a=>/^image\//.test(a.type||"")&&safeUrl(a.url)).slice(0,4);
      return`<div class="card hqin"><button class="t" data-open="ledger" data-id="${esc(l.id)}"><span class="evd">${l.date?fmtD(l.date):""}</span><b>${esc(l.title||"입고")}</b><span class="grow"></span><b class="num">${won(l.amount)}원</b></button>
       ${ph.length?`<div class="thumbs">${ph.map(a=>`<a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener"><img src="${esc(safeUrl(a.url))}" alt="${esc(a.name)}"></a>`).join("")}</div>`:`<div class="hint">명세서 사진 없음 · 눌러서 추가</div>`}
       ${its.length?`<div class="tablewrap"><table class="hist mini"><thead><tr><th>품목</th><th class="r">수량</th><th class="r">출고가</th><th class="r">DC</th><th class="r">단가</th><th class="r">공급가</th></tr></thead><tbody>${its.map(i=>`<tr><td style="white-space:normal">${esc(i.name)}${i.spec?` <small style="color:var(--muted)">${esc(i.spec)}</small>`:""}${i.dest==="고객"?` <span class="pill bad">직배송</span>`:i.dest==="기타"?` <span class="pill">재고 외</span>`:""}</td><td class="r num">${won(i.qty)}</td><td class="r num">${num(i.list)?won(i.list):"-"}</td><td class="r num" style="color:var(--good)">${num(i.dcRate)||num(i.dcAmt)?[num(i.dcRate)?pct(num(i.dcRate)):"",num(i.dcAmt)?won(i.dcAmt):""].filter(Boolean).join("+"):"-"}</td><td class="r num">${won(i.cost)}</td><td class="r num">${won(num(i.qty)*num(i.cost))}</td></tr>`).join("")}</tbody></table></div>`:""}
       <div class="evf">공급가액 ${won(sup)}원${l.vat==="별도"?` · 세액 ${won(num(l.amount)-sup)}원`:""} · 합계 ${won(l.amount)}원 · ${due>0?`<b style="color:var(--bad)">미지급 ${won(due)}원</b>`:`<span style="color:var(--good)">지급 완료</span>`}</div></div>`}).join("")}</div>`:`<div class="empty">${Y}년 ${esc(b)} 입고 기록이 없습니다. <b>+ 거래명세서 사진으로 입고</b>를 누르세요.</div>`}`:""}`;
  }
  else if(F.ht==="out"){
    const L=(S.settings.stockOuts||[]).filter(x=>x.brand===b).slice().sort((x,y)=>(y.date||"").localeCompare(x.date||""));
    body=`${S.canWrite?`<div class="vbtns" style="grid-template-columns:1fr"><button class="btn pri" data-sout="${esc(b)}">+ 기타 출고 기록 (본사 반품 · 파손 · 폐기 · 계약 없이 나간 물건)</button></div>`:""}
    <div class="hint">고객 계약으로 나가는 출고는 계약을 <b>배송완료</b>하면 자동으로 잡힙니다. 여기는 그 밖에 재고에서 빠진 물건을 적습니다.</div>
    ${L.length?`<div class="evlist">${L.map(x=>`<div class="ev" style="cursor:default"><div class="evh"><span class="evd">${x.date?fmtD(x.date):""}</span><span class="pill warn">${esc(x.reason||"기타")}</span><span class="evt">${esc(x.name)}</span>${x.spec?`<small style="color:var(--muted)">${esc(x.spec)}</small>`:""}<span class="grow"></span><b class="num">${won(x.qty)}개</b></div><div class="evf">${esc(x.store||"")}${x.memo?" · "+esc(x.memo):""}${S.canWrite?` <button class="btn sm" data-rmxout="${esc(x.id)}">지우기</button>`:""}</div></div>`).join("")}</div>`:`<div class="empty">기타 출고 기록이 없습니다.</div>`}`;
  }
  else if(F.ht==="money"){
    const {ev}=hqMoney(b);const months=Array.from({length:12},(_,i)=>Y+"-"+String(i+1).padStart(2,"0"));
    let bal=0;const startBal=ev.filter(e=>(e.date||"")<Y+"-01-01"&&e.bal!=null).pop();bal=startBal?startBal.bal:0;
    const rows=months.map(mm=>{const es=ev.filter(e=>ym(e.date)===mm);const buy=es.reduce((a,e)=>a+(e.buy||0),0),out=es.reduce((a,e)=>a+(e.out||0),0),inc=es.reduce((a,e)=>a+(e.inc||0),0);bal+=buy-out;return{mm,buy,out,inc,bal,n:es.length}});const f0=rows.find(r=>r.n||r.bal);const cur=today().slice(0,7);
    const rowsV=rows.filter(r=>r.n||(f0&&r.mm>=f0.mm&&r.mm<=cur));rows.length=0;rows.push(...rowsV);
    const T=rows.reduce((o,r)=>{o.buy+=r.buy;o.out+=r.out;o.inc+=r.inc;return o},{buy:0,out:0,inc:0});
    body=`${noV}${v?`<div class="filters"><select class="inp" id="fHy" style="width:auto">${yearOpts(Y)}</select>${S.canWrite?`<button class="btn" data-vpay="${esc(v.id)}">본사 지급 기록</button><button class="btn" data-vin="${esc(v.id)}">본사 입금 · 환급</button>`:""}</div>
    <div class="sumbox"><div><span>${Y}년 매입</span><b>${won(T.buy)}원</b></div><div><span>${Y}년 지급 (출금)</span><b>${won(T.out)}원</b></div><div><span>${Y}년 입금 (환급 등)</span><b style="color:var(--good)">${won(T.inc)}원</b></div><div class="bal"><span>현재 잔액 (줄 돈)</span><b>${won(Math.max(0,vs.due))}원</b></div></div>
    <h2 class="mh">월별 입출금 <small>월말 잔액 = 그달까지 매입 − 지급</small></h2>
    <div class="panel" style="padding:0"><div class="tablewrap"><table class="stk"><thead><tr><th>월</th><th class="r">매입</th><th class="r">지급</th><th class="r">입금</th><th class="r">월말 잔액</th></tr></thead><tbody>${rows.length?"":`<tr><td colspan="5" class="hint">${Y}년 거래가 없습니다.</td></tr>`}${rows.map(r=>`<tr><td>${+r.mm.slice(5)}월</td><td class="r num">${r.buy?won(r.buy):"-"}</td><td class="r num">${r.out?won(r.out):"-"}</td><td class="r num">${r.inc?won(r.inc):"-"}</td><td class="r num"><b style="color:${r.bal>0?"var(--bad)":"inherit"}">${won(r.bal)}</b></td></tr>`).join("")}</tbody></table></div></div>
    <h2 class="mh">입출금 내역 <small>눌러서 수정</small></h2>
    <div class="evlist">${ev.filter(e=>(e.date||"").slice(0,4)===Y).reverse().map(evHTML).join("")||`<div class="hint">${Y}년 거래가 없습니다.</div>`}</div>`:""}`;
  }
  else if(F.ht==="stock"){
    const stores=S.settings.stores;const sd=[...stockData().values()].filter(r=>r.brand===b).sort((x,y)=>x.name.localeCompare(y.name,"ko"));
    const mv=[];sd.forEach(r=>{r.xouts.forEach(x=>{if(ym(x.date)===m)mv.push({k:"기타 출고",d:x.date,r,q:num(x.qty),st:(x.store||"")+" · "+(x.reason||""),ref:null})});r.ins.forEach(x=>{if(ym(x.date)===m)mv.push({k:x.dest==="고객"?"직배송":"입고",d:x.date,r,q:x.qty,st:x.dest==="고객"?"고객 집"+(x.cid?" · "+cName(x.cid):""):x.store,ref:["ledger",x.l.id]})});r.outs.forEach(x=>{if(ym(x.date)===m)mv.push({k:"출고",d:x.date,r,q:x.qty,st:x.store+" → "+(cName(x.c.id)||"고객"),ref:["contract",x.c.id]})});r.res.forEach(x=>mv.push({k:"출고 예정",d:x.date,r,q:x.qty,st:x.store+" → "+(cName(x.c.id)||"고객"),ref:["contract",x.c.id]}))});
    mv.sort((a,c)=>(c.d||"9999").localeCompare(a.d||"9999"));
    const mi=mv.filter(x=>x.k==="입고"||x.k==="직배송").reduce((a,x)=>a+x.q,0),mo=mv.filter(x=>x.k==="출고"||x.k==="기타 출고").reduce((a,x)=>a+x.q,0);
    body=`<div class="sumbox"><div><span>현재 재고</span><b>${won(sd.reduce((a,r)=>a+Math.max(0,r.stock),0))}개</b></div><div><span>출고 대기</span><b>${won(sd.reduce((a,r)=>a+r.resQ,0))}개</b></div><div><span>${+m.slice(5)}월 입고</span><b>${won(mi)}개</b></div><div><span>${+m.slice(5)}월 출고</span><b>${won(mo)}개</b></div></div>
    ${sd.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table class="stk"><thead><tr><th>품목</th>${stores.map(s=>`<th class="r">${esc(s)}</th>`).join("")}<th class="r">합계</th><th class="r">대기</th><th class="r">판매가능</th></tr></thead><tbody>${sd.map(r=>`<tr data-stock="${esc(r.key)}" style="cursor:pointer"><td style="white-space:normal;min-width:104px"><b>${esc(r.name)}</b></td>${stores.map(s=>`<td class="r num">${won(r.ss[s]||0)}</td>`).join("")}<td class="r num"><b>${won(r.stock)}</b></td><td class="r num">${r.resQ?won(r.resQ):"-"}</td><td class="r num" style="font-weight:700;color:${r.avail<0?"var(--bad)":"var(--good)"}">${won(r.avail)}</td></tr>`).join("")}</tbody></table></div></div>`:`<div class="empty">${esc(b)} 입고 기록이 없습니다.</div>`}
    <h2 class="mh">${+m.slice(5)}월 입고 · 출고 · 출고 예정</h2>
    ${mv.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table><thead><tr><th>날짜</th><th>구분</th><th>품목</th><th class="r">수량</th><th>어디서 → 어디로</th></tr></thead><tbody>${mv.map(x=>`<tr ${x.ref?`data-open="${x.ref[0]}" data-id="${esc(x.ref[1])}"`:`data-stock="${esc(x.r.key)}"`} style="cursor:pointer"><td class="num">${esc(x.d||"미정")}</td><td><span class="pill ${x.k==="입고"?"info":x.k==="직배송"?"bad":x.k==="출고"?"good":""}">${x.k}</span></td><td style="white-space:normal">${esc(x.r.name)}</td><td class="r num">${won(x.q)}</td><td style="white-space:normal">${esc(x.st||"")}</td></tr>`).join("")}</tbody></table></div></div>`:`<div class="hint">이번 달 입출고가 없습니다.</div>`}`;
  }
  else if(F.ht==="price"){
    const rows=priceRows(b);
    body=`<div class="filters">${S.canWrite?`<button class="btn pri" data-pricenew="${esc(b)}">+ 제품 가격 등록</button>`:""}<span class="hint">본사 출고가에 진행 중인 본사 DC를 빼서 실제 매입가와 마진을 계산합니다.</span></div>
    ${rows.length?`<div class="evlist">${rows.map(r=>{const rt=r.mg!=null&&r.sp?r.mg/r.sp*100:null;return`<button class="ev" data-price="${esc(r.id||"")}" data-pkey="${esc(r.key)}"><div class="evh"><span class="evt">${esc(r.name)}</span>${r.model?`<small style="color:var(--muted)">${esc(r.model)}</small>`:""}<span class="grow"></span>${r.reg?"":`<span class="pill warn">가격 미등록 · 눌러서 등록</span>`}<span class="pill">재고 ${r.st?won(r.st.stock):0}</span></div>
      <div class="pgrid"><div><span>본사 출고가</span><b>${r.cost?won(r.cost):"-"}</b></div><div><span>본사 DC</span><b style="color:var(--good)">${r.dcRate||r.dcAmt?[r.dcRate?pct(r.dcRate):"",r.dcAmt?won(r.dcAmt):""].filter(Boolean).join("+"):"-"}</b></div><div><span>실매입가</span><b>${r.net?won(r.net):"-"}</b></div></div>
      <div class="pgrid"><div><span>${num(r.sale)?"판매가":r.ls?"최근 판매가":"판매가"}</span><b>${r.sp?won(r.sp):"-"}</b></div><div><span>마진</span><b style="color:${rt==null?"var(--muted)":rateColor(rt,true)}">${r.mg!=null?won(r.mg):"-"}</b></div><div><span>마진율</span><b style="color:${rt==null?"var(--muted)":rateColor(rt,true)}">${rt!=null?pct(rt):"-"}</b></div></div>${num(r.list)?`<div class="evf">소비자가 ${won(r.list)}원</div>`:""}</button>`}).join("")}</div>`:`<div class="empty">등록된 ${esc(b)} 제품이 없습니다. <b>+ 제품 가격 등록</b>으로 본사 출고가와 판매가를 적으세요. 입고한 제품은 자동으로 목록에 나옵니다.</div>`}`;
  }
  else if(F.ht==="dc"){
    const L=(S.settings.dcs||[]).filter(x=>x.brand===b).slice().sort((x,y)=>(y.from||"").localeCompare(x.from||""));const t=today();
    const est=x=>{let q=0,amt=0;S.ledger.filter(l=>l.type==="매입"&&(!x.from||(l.date||"")>=x.from)&&(!x.to||(l.date||"")<=x.to)).forEach(l=>(l.items||[]).forEach(i=>{if(!i.name||(i.brand||"")!==b)return;if(x.key&&pkey(i.brand,i.name)!==x.key)return;const qq=num(i.qty);q+=qq;amt+=qq*(num(i.cost)*num(x.rate)/100+num(x.amt))}));return{q,amt:Math.round(amt)}};
    const all=L.map(x=>({x,e:est(x),st:x.from&&t<x.from?"예정":x.to&&t>x.to?"종료":"진행 중"}));
    body=`<div class="filters">${S.canWrite?`<button class="btn pri" data-dcnew="${esc(b)}">+ 본사 DC 등록</button>`:""}<span class="hint">본사가 제품별로 해 주는 할인을 기간과 함께 적어 두면 제품 가격표와 마진에 자동 반영됩니다.</span></div>
    <div class="sumbox"><div><span>진행 중 DC</span><b>${all.filter(a=>a.st==="진행 중").length}건</b></div><div><span>예정</span><b>${all.filter(a=>a.st==="예정").length}건</b></div><div><span>${Y}년 DC 받은 금액 (추정)</span><b style="color:var(--good)">${won(all.filter(a=>(a.x.from||"").slice(0,4)===Y||(a.x.to||"").slice(0,4)===Y).reduce((s,a)=>s+a.e.amt,0))}원</b></div><div><span>전체 등록</span><b>${all.length}건</b></div></div>
    ${all.length?`<div class="evlist">${all.map(({x,e,st})=>`<button class="ev" data-dc="${esc(x.id)}"><div class="evh"><span class="pill ${st==="진행 중"?"good":st==="예정"?"info":""}">${st}</span><span class="evt">${esc(x.name||"전체 품목")}</span><span class="grow"></span><b class="num" style="color:var(--good)">${[num(x.rate)?pct(num(x.rate)):"",num(x.amt)?won(x.amt)+"원":""].filter(Boolean).join(" + ")||"-"}</b></div><div class="evf">${esc(x.from||"처음")} ~ ${esc(x.to||"계속")}${x.memo?" · "+esc(x.memo):""}</div><div class="evf">기간 내 입고 ${won(e.q)}개 · DC 받은 금액 약 <b style="color:var(--good)">${won(e.amt)}원</b></div></button>`).join("")}</div>`:`<div class="empty">등록된 본사 DC가 없습니다.</div>`}`;
  }
  else if(F.ht==="sales"){
    const rowsAll=itemRows({brand:b});const months=Array.from({length:12},(_,i)=>Y+"-"+String(i+1).padStart(2,"0"));
    let mrows=months.map(mm=>({mm,s:mStats(rowsAll.filter(r=>ym(r.date)===mm))}));{const f0=mrows.find(x=>x.s.qty),cur=today().slice(0,7);mrows=mrows.filter(x=>x.s.qty||(f0&&x.mm>=f0.mm&&x.mm<=cur))}
    const years=[...new Set(rowsAll.map(r=>(r.date||"").slice(0,4)).filter(Boolean))].sort().reverse();
    const yrows=years.map(y=>({y,s:mStats(rowsAll.filter(r=>(r.date||"").slice(0,4)===y))}));
    const prod={};rowsAll.filter(r=>(r.date||"").slice(0,4)===Y).forEach(r=>{const k=pkey(r.i.brand,r.i.name);(prod[k]=prod[k]||{n:r.i.name,rs:[]}).rs.push(r)});
    const prows=Object.values(prod).map(({n,rs})=>({n,s:mStats(rs)})).sort((a,c)=>c.s.net-a.s.net);
    const ys=mStats(rowsAll.filter(r=>(r.date||"").slice(0,4)===Y));
    const tr=(label,s,attr="")=>`<tr ${attr}><td>${label}</td><td class="r num">${won(s.qty)}</td><td class="r num">${won(s.net)}</td><td class="r num">${s.cost?won(s.cost):"-"}</td><td class="r num" style="color:${rateColor(s.rate,s.cost>0)}">${s.cost?won(s.margin)+`<br><small>${pct(s.rate)}</small>`:"-"}</td></tr>`;
    const th=`<thead><tr><th></th><th class="r">수량</th><th class="r">판매금액</th><th class="r">원가</th><th class="r">마진</th></tr></thead>`;
    body=`<div class="filters"><select class="inp" id="fHy" style="width:auto">${yearOpts(Y)}</select></div>
    <div class="sumbox"><div><span>${Y}년 판매</span><b>${won(ys.net)}원</b></div><div><span>수량</span><b>${won(ys.qty)}개</b></div><div><span>원가</span><b>${won(ys.cost)}원</b></div><div><span>마진</span><b style="color:${rateColor(ys.rate,ys.cost>0)}">${ys.cost?won(ys.margin)+"원 · "+pct(ys.rate):"-"}</b></div></div>
    <h2 class="mh">월별 판매 <small>${Y}년 · 계약일 기준 · 할인 반영 · 마진은 원가 입력된 품목만</small></h2>
    <div class="panel" style="padding:0"><div class="tablewrap"><table class="stk">${th}<tbody>${mrows.length?"":`<tr><td colspan="5" class="hint">${Y}년 판매가 없습니다.</td></tr>`}${mrows.map(x=>tr(`${+x.mm.slice(5)}월`,x.s,`${dr({k:"items",m:x.mm,brand:b})} style="cursor:pointer"`)).join("")}</tbody></table></div></div>
    <h2 class="mh">년별 판매</h2>
    ${yrows.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table class="stk">${th}<tbody>${yrows.map(x=>tr(x.y+"년",x.s)).join("")}</tbody></table></div></div>`:`<div class="hint">판매 기록이 없습니다.</div>`}
    <h2 class="mh">제품별 판매 <small>${Y}년</small></h2>
    ${prows.length?`<div class="panel" style="padding:0"><div class="tablewrap"><table class="stk">${th}<tbody>${prows.map(x=>tr(esc(x.n),x.s)).join("")}</tbody></table></div></div>`:`<div class="hint">${Y}년 판매가 없습니다.</div>`}`;
  }
  return`${banner()}<div class="sec">${head}${body}</div>`;
}
function openStockOut(b,key){const all=stockData();const r0=key?all.get(key):null;const stores=S.settings.stores,brands=S.settings.brands;
  const names=[...all.values()].filter(r=>!b||r.brand===b).sort((x,y)=>x.name.localeCompare(y.name,"ko"));
  openSheet("기타 출고 기록",`<div class="fgrid">
   <div class="f w4"><label for="xoN"><b>제품명</b> (목록에서 고르거나 직접 적기)</label><input class="inp" id="xoN" list="xoList" value="${esc(r0?r0.name:"")}" placeholder="예) 삼익 호텔침대 퀸" style="font-size:17px;font-weight:600" autocomplete="off"><datalist id="xoList">${names.map(r=>`<option value="${esc(r.name)}">재고 ${won(r.stock)}</option>`).join("")}</datalist></div>
   <div class="f w2"><label for="xoB">브랜드</label><select class="inp" id="xoB">${opts(brands,r0?r0.brand:(b||brands[0]))}</select></div>
   <div class="f w2"><label for="xoSp">규격 · 색상</label><input class="inp" id="xoSp" placeholder="예) 퀸 / 월넛"></div>
   <div class="f"><label for="xoS">매장</label><select class="inp" id="xoS">${opts(stores,stores[0])}</select></div>
   <div class="f"><label for="xoQ">수량</label><input class="inp num" id="xoQ" inputmode="numeric" value="1"></div>
   <div class="f"><label for="xoD">날짜</label><input class="inp" type="date" id="xoD" value="${today()}"></div>
   <div class="f"><label for="xoR">사유</label><select class="inp" id="xoR">${opts(["본사 반품","파손 · 폐기","전시품 처분","A/S 교체","계약 없이 판매","기타"],"본사 반품")}</select></div>
   <div class="f w4"><label for="xoM">메모</label><input class="inp" id="xoM" placeholder="예) 반품 확인서 번호, 받을 돈"></div></div>
   <div class="hint" id="xoInfo"></div>
   <div class="hint">본사 반품으로 돈을 돌려받으면 <b>입출금 → 본사 입금·환급</b>에 금액을 적으세요.</div>`,
  {saveLabel:"출고 기록",onSave:async()=>{const nm=fv("xoN").trim(),br=fv("xoB"),q=parseInt(String(fv("xoQ")).replace(/[^\d]/g,""),10)||0;
    if(!nm){toast("제품명을 입력해 주세요");$("#xoN").focus();return false}if(q<=0){toast("수량을 입력해 주세요");return false}
    const k=pkey(br,nm);const ex=all.get(k);
    await saveSettings({stockOuts:[...(S.settings.stockOuts||[]),{id:uid(),date:fv("xoD")||today(),key:k,brand:br,name:ex?ex.name:nm,spec:fv("xoSp"),store:fv("xoS"),qty:q,reason:fv("xoR"),memo:fv("xoM")}]});toast(`${nm} ${q}개 출고를 기록했습니다`)}});
  stockOutInfo();
}
function stockOutInfo(){const el=$("#xoInfo");if(!el)return;const nm=fv("xoN").trim();if(!nm){el.textContent="";return}const r=stockData().get(pkey(fv("xoB"),nm));
  el.innerHTML=r?`현재 재고 <b>${won(r.stock)}개</b> (${S.settings.stores.map(s=>`${esc(s)} ${won(r.ss[s]||0)}`).join(" · ")})`:`<span style="color:var(--warn)">재고에 없는 제품입니다. 그대로 저장하면 재고가 마이너스로 잡힙니다.</span>`}
function openHqCfg(b){const c=hqCfg(b),v=hqVendor(b);
  openSheet(`${b} 본사 · 여신 설정`,`<div class="fgrid">
   <div class="f w4"><label for="hqV">본사 거래처</label><select class="inp" id="hqV"><option value="">선택</option>${S.vendors.map(x=>`<option value="${esc(x.id)}" ${v&&v.id===x.id?"selected":""}>${esc(x.name)}${x.brand?" ("+esc(x.brand)+")":""}</option>`).join("")}</select></div>
   <div class="f w2"><label for="hqL">여신 한도 (본사가 외상으로 주는 최대 금액)</label><input class="inp num" id="hqL" inputmode="numeric" data-money value="${c.limit?won(c.limit):""}"></div>
   <div class="f w2"><label for="hqD">결제 조건</label><input class="inp" id="hqD" value="${esc(c.payDay||"")}" placeholder="예) 월말 마감 익월 10일"></div>
   <div class="f w4"><label for="hqM">메모</label><input class="inp" id="hqM" value="${esc(c.memo||"")}" placeholder="담당자, 담보, 특약 등"></div></div>
   <div class="hint">본사 거래처가 목록에 없으면 거래처 화면에서 먼저 추가하세요.</div>`,
  {onSave:async()=>{const hq={...(S.settings.hq||{})};hq[b]={vendorId:fv("hqV"),limit:num(fv("hqL")),payDay:fv("hqD"),memo:fv("hqM")};await saveSettings({hq});toast("본사 설정을 저장했습니다")}});
}
function openPrice(b,id,key){const pl=(S.settings.prices||{})[b]||[];let p=id?pl.find(x=>x.id===id):null;
  if(!p){const r=key&&priceRows(b).find(x=>x.key===key);p={name:r?r.name:"",cost:r?r.cost:0,sale:r?r.ls:0}}
  openSheet(id?`${p.name} 가격`:"제품 가격 등록",`<div class="fgrid">
   <div class="f w2"><label for="prN">제품명 (입고 · 계약서와 같은 이름)</label><input class="inp" id="prN" list="prodList" value="${esc(p.name||"")}"></div>
   <div class="f w2"><label for="prM">모델 · 규격 · 색상</label><input class="inp" id="prM" value="${esc(p.model||"")}"></div>
   <div class="f w2"><label for="prC">본사 출고가 (원가, DC 전)</label><input class="inp num" id="prC" inputmode="numeric" data-money value="${p.cost?won(p.cost):""}"></div>
   <div class="f w2"><label for="prL">소비자가 (정가)</label><input class="inp num" id="prL" inputmode="numeric" data-money value="${p.list?won(p.list):""}"></div>
   <div class="f w2"><label for="prS">우리 판매가</label><input class="inp num" id="prS" inputmode="numeric" data-money value="${p.sale?won(p.sale):""}"></div>
   <div class="f w2"><label for="prMemo">메모</label><input class="inp" id="prMemo" value="${esc(p.memo||"")}"></div></div>
   <div class="hint">본사 DC는 <b>본사 DC</b> 탭에서 기간과 함께 등록하면 자동으로 빠집니다.</div>`,
  {onSave:async()=>{const name=fv("prN").trim();if(!name){toast("제품명을 입력해 주세요");return false}
    const o={id:id||uid(),name,model:fv("prM"),cost:num(fv("prC")),list:num(fv("prL")),sale:num(fv("prS")),memo:fv("prMemo")};
    const all={...(S.settings.prices||{})};const arr=(all[b]||[]).filter(x=>x.id!==o.id);arr.push(o);all[b]=arr;await saveSettings({prices:all});toast("가격을 저장했습니다")},
   onDelete:id?async()=>{const all={...(S.settings.prices||{})};all[b]=(all[b]||[]).filter(x=>x.id!==id);await saveSettings({prices:all});toast("가격을 지웠습니다")}:null});
}
function openDc(b,id){const L=S.settings.dcs||[];const x=id?L.find(d=>d.id===id)||{}:{from:today()};
  const names=priceRows(b).map(r=>({key:r.key,name:r.name}));
  openSheet(id?"본사 DC 수정":"본사 DC 등록",`<div class="fgrid">
   <div class="f w4"><label for="dcK">대상 제품</label><select class="inp" id="dcK"><option value="">${esc(b)} 전체 품목</option>${names.map(n=>`<option value="${esc(n.key)}" ${n.key===x.key?"selected":""}>${esc(n.name)}</option>`).join("")}</select></div>
   <div class="f w2"><label for="dcF">시작일</label><input class="inp" type="date" id="dcF" value="${esc(x.from||"")}"></div>
   <div class="f w2"><label for="dcT">종료일 (비우면 계속)</label><input class="inp" type="date" id="dcT" value="${esc(x.to||"")}"></div>
   <div class="f w2"><label for="dcR">DC율 (%)</label><input class="inp num" id="dcR" inputmode="decimal" value="${x.rate||""}" placeholder="예) 5"></div>
   <div class="f w2"><label for="dcA">DC 금액 (1개당)</label><input class="inp num" id="dcA" inputmode="numeric" data-money value="${x.amt?won(x.amt):""}" placeholder="예) 50,000"></div>
   <div class="f w4"><label for="dcM">내용</label><input class="inp" id="dcM" value="${esc(x.memo||"")}" placeholder="예) 12월 프로모션, 전시품 특별 DC"></div></div>
   <div class="hint">제품 목록에 없으면 먼저 <b>제품 가격</b> 탭에서 등록하거나 입고하세요.</div>`,
  {onSave:async()=>{const rate=parseFloat(String(fv("dcR")).replace(/[^\d.]/g,""))||0,amt=num(fv("dcA"));if(!rate&&!amt){toast("DC율이나 DC 금액을 입력해 주세요");return false}
    const k=fv("dcK");const n=names.find(z=>z.key===k);const o={id:id||uid(),brand:b,key:k,name:n?n.name:"",from:fv("dcF"),to:fv("dcT"),rate,amt,memo:fv("dcM")};
    await saveSettings({dcs:[...L.filter(d=>d.id!==o.id),o]});toast("본사 DC를 저장했습니다")},
   onDelete:id?async()=>{await saveSettings({dcs:L.filter(d=>d.id!==id)});toast("본사 DC를 지웠습니다")}:null});
}

/* ================= 화면: 거래처 ================= */
function vendStat(id){const ls_=S.ledger.filter(l=>l.vendorId===id);let buy=0,paid=0,inc=0,rdue=0,qIn=0,qDir=0,lastIn="",lastPay="";
  ls_.forEach(l=>{
    if(l.type==="기타매출"){inc+=num(l.paid);rdue+=Math.max(0,num(l.amount)-num(l.paid));return}
    buy+=num(l.amount);paid+=num(l.paid);
    (l.items||[]).forEach(i=>{if(!i.name||i.dest==="기타")return;if(i.dest==="고객")qDir+=num(i.qty);else qIn+=num(i.qty)});
    if(l.type==="매입"&&(l.date||"")>lastIn)lastIn=l.date||"";
    const lg=l.payLog||[];lg.forEach(x=>{if((x.date||"")>lastPay)lastPay=x.date||""});if(num(l.paid)&&!lg.length&&(l.date||"")>lastPay)lastPay=l.date||"";
  });
  return{ls:ls_,buy,paid,inc,rdue,due:buy-paid,qIn,qDir,lastIn,lastPay,stm:ls_.reduce((s,l)=>s+(l.attachments||[]).length,0)}}
function cName(cid){const c=S.contracts.find(x=>x.id===cid);if(!c)return"";const cu=custOf(c)||{};return cu.name||c.customerName||""}
function vendEvents(id){const ev=[],store=new Set(),direct=new Set();
  S.ledger.filter(l=>l.vendorId===id).forEach(l=>{
    if(l.type==="기타매출"){ev.push({date:l.date,kind:num(l.paid)?"입금":"미수금",g:"입금",text:l.title||l.category||"거래처 입금",inc:num(l.paid),rdue:Math.max(0,num(l.amount)-num(l.paid)),open:["ledger",l.id]});return}
    const its=(l.items||[]).filter(i=>i.name);
    its.forEach(i=>{if(i.dest==="고객"){if(i.contractId)direct.add(i.contractId+"|"+pkey(i.brand,i.name))}else if(i.dest!=="기타")store.add(pkey(i.brand,i.name))});
    ev.push({date:l.date,kind:l.type==="매입"?"입고":l.type,g:"입고",text:l.title||l.category||"",items:its,buy:num(l.amount),due:ledCalc(l).due,att:(l.attachments||[]).length,open:["ledger",l.id]});
    const paid=num(l.paid),lg=l.payLog||[],ls=lg.reduce((s,x)=>s+num(x.amount),0);
    if(ls&&ls<=paid){lg.forEach(x=>ev.push({date:x.date,kind:"지급",g:"지급",method:x.method,memo:x.memo,out:num(x.amount),open:["ledger",l.id]}));if(paid-ls)ev.push({date:l.date,kind:"지급",g:"지급",method:l.method,out:paid-ls,open:["ledger",l.id]})}
    else if(paid)ev.push({date:l.date,kind:"지급",g:"지급",method:l.method,out:paid,open:["ledger",l.id]});
  });
  // 같은 날 · 같은 방법 · 같은 메모 지급은 한 줄로
  const pays={};const rest=[];ev.forEach(e=>{if(e.g!=="지급"){rest.push(e);return}const k=[e.date,e.method||"",e.memo||""].join("|");if(pays[k])pays[k].out+=e.out;else{pays[k]={...e};rest.push(pays[k])}});
  // 매장 입고분이 고객에게 나간 것 (출고 · 출고 예정)
  S.contracts.filter(c=>!isCancel(c)).forEach(c=>{const its=(c.items||[]).filter(i=>i.name&&store.has(pkey(i.brand,i.name))&&!direct.has(c.id+"|"+pkey(i.brand,i.name)));if(!its.length)return;
    const done=c.deliveryStatus==="완료";rest.push({date:c.deliveryDate||"",kind:done?"출고":"출고 예정",g:"출고",text:`매장 → ${cName(c.id)||"고객"} 집`,items:its,open:["contract",c.id]})});
  const sk=e=>e.date||"9999-99-99";
  rest.sort((x,y)=>sk(x).localeCompare(sk(y))||((x.buy?0:1)-(y.buy?0:1)));
  let bal=0;rest.forEach(e=>{if(e.buy||e.out){bal+=(e.buy||0)-(e.out||0);e.bal=bal}});
  return rest}
function evHTML(e){const d=e.date?fmtD(e.date):"날짜 미정";const cls={미수금:"bad",입고:"info",매입:"info",경비:"info",지급:"warn",입금:"good",출고:"good","출고 예정":""}[e.kind]||"";
  const amt=e.buy?`<b class="num">+${won(e.buy)}</b>`:e.out?`<b class="num" style="color:var(--warn)">−${won(e.out)}</b>`:e.g==="입금"?(e.inc?`<b class="num" style="color:var(--good)">+${won(e.inc)}</b>`:`<b class="num" style="color:var(--bad)">미수 ${won(e.rdue)}</b>`):"";
  const its=(e.items||[]).map(i=>`<div class="evi"><span>${esc(i.name)} <b>×${won(num(i.qty)||1)}</b></span>${e.g==="입고"?(i.dest==="고객"?`<span class="pill bad">고객 집 직배송${i.contractId?" · "+esc(cName(i.contractId)):""}</span>`:i.dest==="기타"?`<span class="pill">재고 외</span>`:`<span class="pill info">매장 진열</span>`):""}</div>${e.g==="입고"&&(num(i.list)||num(i.cost))?`<div class="evf">${num(i.list)?`출고가 ${won(i.list)}`:""}${num(i.dcRate)||num(i.dcAmt)?` · DC ${[num(i.dcRate)?pct(num(i.dcRate)):"",num(i.dcAmt)?won(i.dcAmt):""].filter(Boolean).join("+")}`:""}${num(i.cost)?` · 단가 ${won(i.cost)}`:""}</div>`:""}`).join("");
  const foot=[];
  if(e.g==="입고"){if(e.due>0)foot.push(`<span style="color:var(--bad)">미지급 ${won(e.due)}원</span>`);else if(e.buy)foot.push(`<span style="color:var(--good)">지급 완료</span>`);if(e.att)foot.push(`사진 ${e.att}장`)}
  if(e.g==="지급")foot.push(esc([e.method,e.memo].filter(Boolean).join(" · ")||"지급"));
  if(e.g==="입금"&&e.rdue&&e.inc)foot.push(`<span style="color:var(--bad)">미수금 ${won(e.rdue)}원</span>`);
  if(e.bal!=null)foot.push(`잔금 <b style="color:${e.bal>0?"var(--bad)":"inherit"}">${won(e.bal)}원</b>`);
  return`<button class="ev" data-g="${e.g}" data-open="${e.open[0]}" data-id="${esc(e.open[1])}"><div class="evh"><span class="evd">${d}</span><span class="pill ${cls}">${esc(e.kind)}</span><span class="evt">${esc(e.text||"")}</span><span class="grow"></span>${amt}</div>${its}${foot.length?`<div class="evf">${foot.join(" · ")}</div>`:""}</button>`}
function viewVendors(){
  const q=F.vq.trim().toLowerCase();
  let list=S.vendors.filter(v=>!q||[v.name,v.manager,v.phone,v.brand,v.kind,v.memo].join(" ").toLowerCase().includes(q)).map(v=>({v,s:vendStat(v.id)}));
  const T=list.reduce((o,x)=>{o.buy+=x.s.buy;o.paid+=x.s.paid;o.due+=Math.max(0,x.s.due);o.inc+=x.s.inc;o.rdue+=x.s.rdue;return o},{buy:0,paid:0,due:0,inc:0,rdue:0});
  if(F.vdue)list=list.filter(x=>x.s.due>0||x.s.rdue>0);
  list.sort((a,b)=>((b.s.due>0)||(b.s.rdue>0))-((a.s.due>0)||(a.s.rdue>0))||(a.v.name||"").localeCompare(b.v.name||"","ko"));
  return`${banner()}<div class="sec">
   <div class="sumbox"><div><span>매입 합계</span><b>${won(T.buy)}원</b></div><div><span>출금 (지급한 돈)</span><b>${won(T.paid)}원</b></div><div class="bal"><span>잔금 (미지급)</span><b>${won(T.due)}원</b></div><div><span>입금 (받은 돈)</span><b style="color:var(--good)">${won(T.inc)}원</b>${T.rdue?`<small style="color:var(--bad)">미수금 ${won(T.rdue)}원</small>`:""}</div></div>
   <div class="filters"><input class="inp" type="search" id="fVq" placeholder="거래처명 · 담당자 · 전화 검색" value="${esc(F.vq)}"><button class="chip" id="fVdue" aria-pressed="${!!F.vdue}">잔금 남은 곳만</button></div>
   ${list.length?`<div class="list">${list.map(({v,s})=>`<div class="card paycard"><button class="t" data-open="vendor" data-id="${esc(v.id)}"><b>${esc(v.name)}</b>${v.kind?`<span class="pill">${esc(v.kind)}</span>`:""}${v.brand?`<span class="pill info">${esc(v.brand)}</span>`:""}${sampleTag(v)}</button>
     <div class="m">${esc([v.manager,fmtPhone(v.phone)].filter(Boolean).join(" · ")||"연락처 미입력")}${s.lastIn?` · 최근 입고 ${fmtD(s.lastIn)}`:""}${s.lastPay?` · 최근 지급 ${fmtD(s.lastPay)}`:""}</div>
     ${s.qIn||s.qDir?`<div class="m">입고 <b>${won(s.qIn+s.qDir)}개</b> (매장 진열 ${won(s.qIn)} · 고객 직배송 ${won(s.qDir)})${s.stm?` · 명세서 ${s.stm}장`:""}</div>`:""}
     <div class="pgrid"><div><span>매입</span><b>${won(s.buy)}</b></div><div><span>출금 (지급)</span><b>${won(s.paid)}</b></div><div class="${s.due>0?"due":"done"}"><span>${s.due>0?"잔금":s.due<0?"초과 지급":"잔금 없음"}</span><b>${won(Math.abs(s.due))}</b></div></div>
     ${s.inc||s.rdue||(S.canWrite&&s.due>0)?`<div class="row">${s.inc?`<span class="m">입금 <b style="color:var(--good)">${won(s.inc)}원</b></span>`:""}${s.rdue?`<span class="m">미수금 <b style="color:var(--bad)">${won(s.rdue)}원</b></span>`:""}<span class="grow"></span>${S.canWrite&&s.due>0?`<button class="btn sm pri" data-vpay="${esc(v.id)}">지급(출금) 기록</button>`:""}</div>`:""}</div>`).join("")}</div>`:`<div class="empty">${F.vdue?"잔금이 남은 거래처가 없습니다.":"등록된 거래처가 없습니다. 본사·대리점·배송기사 등을 등록하세요."}</div>`}
  </div>`;
}

/* ================= 화면: 고객 ================= */
F.cf="all";F.csort="recent";
function custStats(cu){
  const cs=S.contracts.filter(c=>c.customerId===cu.id&&!isCancel(c));
  const tot=cs.reduce((a,c)=>a+calc(c).total,0),bal=cs.reduce((a,c)=>a+Math.max(0,calc(c).balance),0);
  const mar=cs.reduce((a,c)=>{const k=calc(c);return a+(k.icost?k.margin:0)},0);
  const dates=cs.map(c=>c.date).filter(Boolean).sort();
  const logs=(cu.logs||[]).slice().sort((x,y)=>(y.date||"").localeCompare(x.date||""));
  const asOpen=logs.filter(l=>l.type==="A/S"&&l.asStatus!=="완료").length;
  const grade=cu.vip||tot>=5000000?"VIP":cs.length>=2?"단골":cs.length?"구매":"가망";
  return{cs,tot,bal,mar,first:dates[0]||"",last:dates[dates.length-1]||"",logs,asOpen,grade};
}
const gradePill=g=>`<span class="pill ${g==="VIP"?"vip":g==="단골"?"good":g==="가망"?"warn":"info"}">${g==="가망"?"가망 고객":g}</span>`;
function nextPill(cu){if(!cu.nextContact)return"";const t=today();return cu.nextContact<t?`<span class="pill bad">연락 지남 ${fmtD(cu.nextContact)}</span>`:cu.nextContact===t?`<span class="pill bad">오늘 연락</span>`:`<span class="pill info">연락 ${fmtD(cu.nextContact)}</span>`}
const tagsOf=cu=>String(cu.tags||"").split(/[,#]/).map(s=>s.trim()).filter(Boolean);
function customerCard(x){const{cu,st}=x;
  return`<button class="card" data-open="customer" data-id="${esc(cu.id)}">
   <div class="t"><b>${esc(cu.name||"이름 없음")}</b>${gradePill(st.grade)}${tagsOf(cu).slice(0,3).map(t=>`<span class="pill tag">#${esc(t)}</span>`).join("")}${sampleTag(cu)}<span class="grow"></span>${nextPill(cu)}${st.asOpen?`<span class="pill warn">A/S ${st.asOpen}</span>`:""}</div>
   <div class="m"><span class="num">${esc(fmtPhone(cu.phone)||"연락처 없음")}</span>${cu.address?` · ${esc(cu.address)}`:""}</div>
   <div class="money"><div><span>총구매액</span><b>${won(st.tot)}</b></div><div><span>계약</span><b>${st.cs.length}건</b></div><div class="${st.bal>0?"due":st.cs.length?"ok":""}"><span>잔금</span><b>${won(st.bal)}</b></div></div>
   <div class="m">${st.last?`최근 구매 ${esc(st.last)}`:cu.interest?`관심: ${esc(cu.interest)}`:"구매 이력 없음"}${st.logs[0]?` · 최근 기록 ${esc(st.logs[0].date||"")} ${esc(st.logs[0].type)}: ${esc(String(st.logs[0].text||"").slice(0,40))}`:""}</div>
   <div class="editrow"><span>고객 정보 · 기록 보기</span><span>›</span></div></button>`}
function viewCustomers(){
  const t=today(),m=t.slice(0,7);
  const all=S.customers.map(cu=>({cu,st:custStats(cu)}));
  const q=F.cq.trim().toLowerCase().replace(/-/g,"");
  const fil={all:()=>true,lead:x=>x.st.grade==="가망",buy:x=>x.st.cs.length>0,vip:x=>x.st.grade==="VIP"||x.st.grade==="단골",bal:x=>x.st.bal>0,call:x=>x.cu.nextContact&&x.cu.nextContact<=t,as:x=>x.st.asOpen>0};
  const cnt=k=>all.filter(fil[k]).length;
  let list=all.filter(x=>fil[F.cf](x)&&(!q||[x.cu.name,x.cu.phone,x.cu.phone2,x.cu.address,x.cu.memo,x.cu.tags,x.cu.interest,x.cu.source].join(" ").toLowerCase().replace(/-/g,"").includes(q)));
  const ts=x=>Math.max(x.cu.updatedAt||0,...x.st.cs.map(c=>c.updatedAt||0));
  const sorters={recent:(a,b)=>ts(b)-ts(a),buy:(a,b)=>b.st.tot-a.st.tot,bal:(a,b)=>b.st.bal-a.st.bal,name:(a,b)=>(a.cu.name||"").localeCompare(b.cu.name||"","ko"),call:(a,b)=>(a.cu.nextContact||"9").localeCompare(b.cu.nextContact||"9")};
  list.sort(sorters[F.csort]||sorters.recent);
  const newM=all.filter(x=>x.cu.createdAt&&new Date(x.cu.createdAt).toISOString().slice(0,7)===m).length;
  const balSum=all.reduce((a,x)=>a+x.st.bal,0),buySum=all.reduce((a,x)=>a+x.st.tot,0);
  const chips=[["all","전체"],["lead","가망 고객"],["buy","구매 고객"],["vip","VIP·단골"],["bal","잔금 있음"],["call","연락할 고객"],["as","A/S 진행"]];
  return`${banner()}<div class="sec">
   <div class="kpis">
     <button class="kpi" data-cf="all"><div class="l">전체 고객</div><div class="v num">${all.length}<small>명</small></div><div class="d">이번 달 신규 ${newM}명</div></button>
     <button class="kpi" data-cf="lead"><div class="l">가망 고객</div><div class="v num">${cnt("lead")}<small>명</small></div><div class="d">상담만 하고 계약 전</div></button>
     <button class="kpi" data-cf="vip"><div class="l">VIP · 단골</div><div class="v num">${cnt("vip")}<small>명</small></div><div class="d">총구매 ${won(buySum)}원</div></button>
     <button class="kpi ${balSum>0?"alert":""}" data-cf="bal"><div class="l">잔금 남은 고객</div><div class="v num">${won(balSum)}<small>원</small></div><div class="d">${cnt("bal")}명</div></button>
     <button class="kpi ${cnt("call")?"alert":""}" data-cf="call"><div class="l">연락할 고객</div><div class="v num">${cnt("call")}<small>명</small></div><div class="d">오늘까지 연락 예정 · A/S ${cnt("as")}건</div></button>
   </div>
   <div class="filters"><input class="inp" type="search" id="fCq" placeholder="이름 · 전화 · 주소 · 태그 · 관심 품목 검색" value="${esc(F.cq)}">
     <select class="inp" id="fCsort">${[["recent","최근 활동순"],["buy","구매액 많은 순"],["bal","잔금 많은 순"],["call","연락일 빠른 순"],["name","이름순"]].map(([k,l])=>`<option value="${k}" ${F.csort===k?"selected":""}>${l}</option>`).join("")}</select></div>
   <div class="filters">${chips.map(([k,l])=>`<button class="chip" data-cf="${k}" aria-pressed="${F.cf===k}">${l} ${cnt(k)}</button>`).join("")}</div>
   <div class="hint">등급은 자동으로 정해집니다: 총구매 500만 원 이상 또는 직접 지정 = VIP, 계약 2건 이상 = 단골, 1건 = 구매, 계약 없음 = 가망 고객.</div>
   ${list.length?`<div class="list">${list.map(customerCard).join("")}</div>`:`<div class="empty">${S.customers.length?"조건에 맞는 고객이 없습니다.":"고객이 없습니다. 계약을 등록하면 고객이 자동으로 만들어지고, 상담만 한 손님은 <b>고객 추가</b>로 가망 고객으로 등록하세요."}</div>`}
  </div>`;
}

/* ================= 화면: 설정 ================= */
function viewSetup(){
  const st=S.settings;const samples=COLS.reduce((s,c)=>s+S[c].filter(x=>x.sample).length,0);
  return`${banner()}<div class="sec"><div class="two" style="align-items:start">
   <div class="panel sec" style="gap:12px">
     <h2>매장 · 브랜드</h2>
     <div class="f"><label for="sShop">상호(전체 이름)</label><input class="inp" id="sShop" value="${esc(st.shop)}"></div>
     <div class="f"><label for="sStores">매장 (한 줄에 하나)</label><textarea class="inp" id="sStores">${esc(st.stores.join("\n"))}</textarea></div>
     <div class="f"><label for="sBrands">브랜드 (한 줄에 하나)</label><textarea class="inp" id="sBrands" style="min-height:96px">${esc(st.brands.join("\n"))}</textarea></div>
     <div class="f"><label for="sMethods">결제 방법</label><textarea class="inp" id="sMethods">${esc(st.methods.join("\n"))}</textarea></div>
     <div class="f"><label for="sVK">거래처 종류</label><textarea class="inp" id="sVK">${esc(st.vendorKinds.join("\n"))}</textarea></div>
     <div class="f"><label for="sEK">경비 항목</label><textarea class="inp" id="sEK">${esc(st.expenseKinds.join("\n"))}</textarea></div>
     ${S.canWrite?`<div><button class="btn pri" id="saveSetup">설정 저장</button></div>`:""}
   </div>
   <div class="sec" style="gap:14px">
     ${acct?acctPanel():""}
     ${S.canWrite?`<div class="panel sec" style="gap:10px">
       <h2>휴대폰 연락처 가져오기</h2>
       <p class="hint" style="margin:0">아이폰 연락처를 파일(.vcf)로 내보내 올리면, 이름이 <b>25.1 청원구 3,500,000</b>처럼 적힌 연락처를 고객·계약으로 옮깁니다. 프로필 사진은 계약서 사진으로 첨부됩니다. 같은 연락처는 두 번 들어가지 않습니다.</p>
       <label class="bigupl">연락처 파일 올리기<input type="file" id="vcfIn" accept=".vcf,text/vcard,text/x-vcard" hidden></label>
     </div>`:""}
     <div class="panel sec" style="gap:10px">
       <h2>엑셀로 내보내기</h2>
       <p class="hint" style="margin:0">CSV 파일은 엑셀에서 바로 열립니다. 세무사 전달이나 보관용으로 쓰세요.</p>
       ${downloads?`<div class="row"><button class="btn" data-exp="contracts">계약 목록</button><button class="btn" data-exp="ledger">매입매출 장부</button><button class="btn" data-exp="customers">고객 목록</button><button class="btn" data-exp="vendors">거래처 목록</button></div>`:`<div class="hint">이 화면에서는 파일 저장을 쓸 수 없습니다.</div>`}
     </div>
     <div class="panel sec" style="gap:10px">
       <h2>전체 백업 · 복원</h2>
       <p class="hint" style="margin:0">모든 장부를 파일 하나로 받아 둘 수 있습니다. 복원하면 파일의 내용이 같은 항목 위에 덮어써집니다.</p>
       <div class="row">${downloads?`<button class="btn" id="backup">백업 파일 받기</button>`:""}${S.canWrite?`<label class="btn">백업 파일로 복원<input type="file" id="restore" accept=".json,application/json" hidden></label>`:""}</div>
     </div>
     ${samples&&S.canWrite?`<div class="panel sec" style="gap:10px"><h2>예시 데이터</h2><p class="hint" style="margin:0">처음 화면을 보여 드리려고 넣은 <b>예시</b> 표시 항목이 ${samples}개 있습니다. 실제 장부를 시작할 때 지우세요.</p><div><button class="btn danger" id="clearSamples">예시 데이터 모두 삭제</button></div></div>`:""}
     ${S.inst==="available"||S.inst==="installed"?`<div class="panel sec" style="gap:10px"><h2>데스크톱 앱</h2><p class="hint" style="margin:0">${S.inst==="installed"?"이 컴퓨터에 앱으로 설치되어 있습니다. Dock이나 Launchpad에서 바로 열 수 있습니다.":"이 장부를 별도 창과 아이콘이 있는 앱으로 설치합니다. 설치한 뒤에도 휴대폰과 같은 장부를 씁니다."}</p>${S.inst==="available"?`<div><button class="btn pri" id="installApp">데스크톱 앱으로 설치</button></div>`:""}</div>`:""}
     <div class="panel sec" style="gap:10px"><h2>휴대폰 연동</h2><p class="hint" style="margin:0">QR 코드로 휴대폰에서 바로 열고, 홈 화면에 아이콘을 만드는 방법을 안내합니다. 상태: <b>${esc(syncLabel())}</b></p><div><button class="btn pri" id="btnMobile2">휴대폰에서 열기</button></div></div>
     <div class="panel sec" style="gap:8px"><h2>저장 상태</h2><div class="hint">${S.mode==="cloud"?"클라우드 저장 사용 중: 이 페이지를 연 모든 기기(PC·휴대폰)에서 같은 장부를 보고 고칠 수 있고, 수정하면 바로 다른 화면에도 반영됩니다.":"이 기기 브라우저에만 저장 중입니다."}<br>계약 ${S.contracts.length} · 고객 ${S.customers.length} · 거래처 ${S.vendors.length} · 매입매출 ${S.ledger.length}건</div></div>
   </div></div></div>`;
}

/* ================= 렌더 ================= */
function render(){
  renderNav();
  const v={hq:viewHq,stock:viewStock,money:viewMoney,daily:viewDaily,margin:viewMargin,report:viewReport,home:viewHome,contracts:viewContracts,delivery:viewDelivery,ledger:viewLedger,vendors:viewVendors,customers:viewCustomers,setup:viewSetup}[route];
  const ae=document.activeElement,aid=ae&&ae.id,sel=ae&&ae.selectionStart;
  if(S.mode==="cloud"&&Object.keys(S.loaded).length<COLS.length&&!S.loadErr){$("#main").innerHTML=`<div class="empty">장부를 불러오는 중입니다…</div>`;return}
  VIS.ids=[];$("#main").innerHTML=v();
  let dl=document.getElementById("prodList");if(!dl){dl=document.createElement("datalist");dl.id="prodList";document.body.appendChild(dl)}dl.innerHTML=prodNames().map(n=>`<option value="${esc(n)}">`).join("");renderBulkbar();if(SEL.on)$("#fab").hidden=true;
  if(aid&&$("#main #"+aid)){const el=$("#"+aid);el.focus();try{if(sel!=null)el.setSelectionRange(sel,sel)}catch(e){}}
}

/* ================= 시트(편집창) ================= */
let sheetCtx=null;
function openSheet(title,body,{onSave,onDelete,saveLabel="저장",extraFoot=""}={}){
  sheetCtx={onSave,onDelete,dirty:false};
  $("#sheetRoot").innerHTML=`<div class="scrim" id="scrim"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
   <header><h3>${esc(title)}</h3>${onSave&&S.canWrite?`<button class="btn sm pri" data-act="save">${esc(saveLabel)}</button>`:""}<button class="iconbtn" data-act="close" aria-label="닫기">✕</button></header>
   <div class="body" id="sbody">${body}</div>
   <footer>${onDelete&&S.canWrite?`<button class="btn danger" data-act="del">삭제</button>`:""}${extraFoot}<span class="grow"></span><button class="btn" data-act="close">닫기</button>${onSave&&S.canWrite?`<button class="btn pri" data-act="save">${esc(saveLabel)}</button>`:""}</footer>
  </div></div>`;
  document.body.style.overflow="hidden";
  const first=$("#sbody input:not([type=file]),#sbody select");if(first&&window.innerWidth>760)first.focus();
}
function closeSheet(silent){const st=sheetCtx&&sheetCtx.stack;$("#sheetRoot").innerHTML="";sheetCtx=null;document.body.style.overflow="";
  if(!silent&&st&&st.length)openDrill(st[st.length-1],st.slice(0,-1))}
const fv=id=>{const e=$("#"+id);return e?e.value.trim():""};
function requestClose(all){
  if(sheetCtx&&sheetCtx.dirty&&sheetCtx.onSave&&S.canWrite){const f=$("#sheetRoot footer");if(!f||f.dataset.confirm)return;
    f.dataset.confirm="1";f.dataset.orig=f.innerHTML;
    f.innerHTML=`<div class="confirmbar"><span>저장하지 않은 변경이 있습니다</span><button class="btn" data-act="keep">계속 수정</button><button class="btn danger" data-act="discard" data-all="${all?1:""}">저장 안 하고 닫기</button><button class="btn pri" data-act="save">저장하고 닫기</button></div>`;return}
  closeSheet(all?true:undefined);
}

/* ---- 첨부 ---- */
let draftAtt=[];
function attHTML(){return`<div class="atts" id="atts">${draftAtt.map((a,i)=>{const u=safeUrl(a.url);const img=/^image\//.test(a.type||"");
  return`<div class="att">${u?`<a href="${esc(u)}" target="_blank" rel="noopener">`:"<div>"}${img&&u?`<img src="${esc(u)}" alt="${esc(a.name)}">`:`<div class="doc">${esc((a.name||"").split(".").pop().toUpperCase().slice(0,4)||"파일")}</div>`}<div class="nm" title="${esc(a.name)}">${esc(a.name)}</div>${u?"</a>":"</div>"}${S.canWrite?`<button class="rm" data-rmatt="${i}" aria-label="첨부 빼기">×</button>`:""}</div>`}).join("")}
  ${S.canWrite?`<label class="upl">+ 사진·서류<br>첨부<input type="file" id="attIn" multiple accept="image/*,application/pdf,.pdf,.xlsx,.xls,.hwp,.doc,.docx"></label>`:""}</div>`}
async function addFiles(files){
  for(const f of files){
    let blob=f,type=f.type||"application/octet-stream",name=f.name;
    if(/^image\//.test(type)&&f.size>1.2e6&&type!=="image/gif"){try{blob=await shrinkImage(f,2000,.85);type="image/jpeg";name=name.replace(/\.\w+$/,"")+".jpg"}catch(e){}}
    try{
      if(S.mode==="cloud"){
        if(!assets){toast("첨부 기능을 쓸 수 없는 권한입니다");return}
        toast("올리는 중… "+name);
        const r=await assets.upload(blob,{type});
        draftAtt.push({id:r.id,url:r.url||("/_blob/"+r.id),name,type:r.contentType||type,size:r.sizeBytes});
      }else{
        if(blob.size>1.5e6){toast("이 기기 저장 모드에서는 1.5MB 이하 파일만 첨부할 수 있습니다");continue}
        const url=await new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=rej;fr.readAsDataURL(blob)});
        draftAtt.push({id:uid(),url,name,type,size:blob.size});
      }
      if(sheetCtx)sheetCtx.dirty=true;
    }catch(e){toast("첨부하지 못했습니다: "+(e&&e.code==="too_large"?"파일이 너무 큽니다(20MB 이하)":e&&e.code==="unsupported_type"?"받지 않는 파일 종류입니다 (사진·PDF·엑셀·워드·한글만 첨부할 수 있습니다)":(e&&e.message)||"다시 시도해 주세요"))}
  }
  const a=$("#atts");if(a)a.outerHTML=attHTML();toast("첨부했습니다. 저장을 눌러 주세요");
}
function shrinkImage(file,max,q){return new Promise((res,rej)=>{const url=URL.createObjectURL(file);const im=new Image();im.onload=()=>{let w=im.naturalWidth,h=im.naturalHeight;const s=Math.min(1,max/Math.max(w,h));w=Math.round(w*s);h=Math.round(h*s);const cv=document.createElement("canvas");cv.width=w;cv.height=h;cv.getContext("2d").drawImage(im,0,0,w,h);URL.revokeObjectURL(url);cv.toBlob(b=>b?res(b):rej(),"image/jpeg",q)};im.onerror=rej;im.src=url})}

/* ---- 계약 폼 ---- */
function itemRow(i={}){const st=S.settings;return`<div class="line item">
  <div class="f ib"><label>브랜드</label><select class="inp" data-k="brand">${opts(st.brands.includes(i.brand)||!i.brand?st.brands:[...st.brands,i.brand],i.brand||st.brands[0])}<option ${i.brand==="기타"?"selected":""}>기타</option></select></div>
  <div class="f in"><label>품목명 (모델 · 색상)</label><input class="inp" data-k="name" list="prodList" value="${esc(i.name||"")}" placeholder="예) 호텔침대 퀸 + 매트리스"></div>
  <div class="f iq"><label>수량</label><input class="inp num" data-k="qty" inputmode="numeric" value="${esc(i.qty==null?1:i.qty)}"></div>
  <div class="f ip"><label>제품가 (1개 판매가)</label><input class="inp num" data-k="price" inputmode="numeric" value="${i.price?won(i.price):""}" data-money placeholder="0"></div>
  <div class="f ic"><label>원가 (1개 매입가)</label><input class="inp num" data-k="cost" inputmode="numeric" value="${i.cost?won(i.cost):""}" data-money placeholder="0"></div>
  <div class="linesum" data-linesum></div>
  <button class="x" data-rmline aria-label="품목 삭제" title="품목 삭제">×</button></div>`}
function payRow(p={}){const st=S.settings;return`<div class="line pay">
  <div class="f c2"><label>날짜</label><input class="inp" type="date" data-k="date" value="${esc(p.date||today())}"></div>
  <div class="f c2"><label>구분</label><select class="inp" data-k="kind">${opts(["계약금","중도금","잔금","기타"],p.kind||"계약금")}</select></div>
  <div class="f c2"><label>방법</label><select class="inp" data-k="method">${opts(st.methods.includes(p.method)||!p.method?st.methods:[...st.methods,p.method],p.method||st.methods[0])}</select></div>
  <div class="f c3"><label>금액</label><input class="inp num" data-k="amount" inputmode="numeric" value="${p.amount?won(p.amount):""}" data-money></div>
  <div class="f c3"><label>메모</label><input class="inp" data-k="memo" value="${esc(p.memo||"")}" placeholder="입금자명 등"></div>
  <button class="x" data-rmline aria-label="입금 삭제">×</button></div>`}
const SLOTS=["계약금","중도금","잔금"];
function slotRow(kind,p,c){const st=S.settings;p=p||{};const has=!!p.amount;const got=has?!p.planned:kind==="계약금";
  const date=p.date||(kind==="계약금"?(c.date||today()):kind==="잔금"?(c.deliveryDate||""):"");
  return`<div class="slot${has&&got?" got":""}" data-slot="${kind}"><div class="sh"><b>${kind}</b><label class="rcv"><input type="checkbox" data-s="rcv" ${got?"checked":""}> 받음</label></div>
   <input class="inp num big" data-s="amount" data-money inputmode="numeric" value="${has?won(p.amount):""}" placeholder="0" ${kind==="잔금"&&!has?'data-auto="1"':'data-auto="0"'} aria-label="${kind} 금액">
   <div class="row2"><input class="inp" type="date" data-s="date" value="${esc(date)}" aria-label="${kind} 날짜"><select class="inp" data-s="method" aria-label="${kind} 결제 방법">${opts(st.methods.includes(p.method)||!p.method?st.methods:[...st.methods,p.method],p.method||st.methods[0])}</select></div>
   ${kind==="잔금"?`<div class="hint">자동 계산 (직접 고쳐도 됩니다)</div>`:""}</div>`}
function readSlots(){return SLOTS.map(kind=>{const r=$('[data-slot="'+kind+'"]');if(!r)return null;const g=k=>r.querySelector("[data-s="+k+"]");const amount=num(g("amount").value);if(!amount)return null;const planned=!g("rcv").checked;return{kind,amount,date:g("date").value||(planned?"":today()),method:g("method").value,planned,memo:""}}).filter(Boolean)}
function readLines(sel){return $$(sel).map(r=>{const o={};$$("[data-k]",r).forEach(e=>{o[e.dataset.k]=e.hasAttribute("data-money")||e.dataset.k==="qty"?num(e.value):e.value.trim()});return o})}

function openContract(id,preset={}){
  const c=id?clean(S.contracts.find(x=>x.id===id)||{}):{date:today(),store:S.settings.stores[0],status:"계약",deliveryStatus:"예정",items:[{}],payments:[],...preset};
  if(id&&!c.id){toast("계약을 찾을 수 없습니다");return}
  const cu=custOf(c)||{};draftAtt=(c.attachments||[]).slice();
  const st=S.settings;
  const body=`<div class="paybar" id="cBar" data-jumppay="1" title="눌러서 결제 칸으로 이동"></div>
  <div class="group"><div class="gh"><b>1. 고객 · 계약</b>${c.no?`<span class="pill">${esc(c.no)}</span>`:""}</div><div class="fgrid">
    <div class="f"><label for="cName">고객명</label><input class="inp" id="cName" placeholder="이름 또는 전화번호 2글자" value="${esc(cu.name||c.customerName||"")}" autocomplete="off"></div>
    <div class="f"><label for="cPhone">연락처</label><input class="inp num" id="cPhone" inputmode="tel" value="${esc(fmtPhone(cu.phone||c.customerPhone||""))}"></div>
    <div class="f w4 sres" id="custSug" hidden></div>
    <div class="f w2"><label for="cAddr">주소</label><input class="inp" id="cAddr" value="${esc(cu.address||"")}"></div>
    <div class="f"><label for="cDate">계약일</label><input class="inp" type="date" id="cDate" value="${esc(c.date||"")}"></div>
    <div class="f"><label for="cStore">매장</label><select class="inp" id="cStore">${opts(st.stores,c.store)}</select></div>
    <div class="f"><label for="cStaff">담당</label><input class="inp" id="cStaff" value="${esc(c.staff||"")}"></div>
    <div class="f"><label for="cStatus">상태</label><select class="inp" id="cStatus">${opts(["계약","배송완료","취소"],c.status||"계약")}</select></div>
  </div></div>
  <div class="group"><div class="gh"><b>2. 품목</b><button class="btn sm pri" data-addline="item">+ 품목 추가</button></div><div class="lines" id="itemLines">${(c.items&&c.items.length?c.items:[{}]).map(itemRow).join("")}</div>
    <div class="fgrid">
      <div class="f"><label for="cDisc">할인 · 에누리</label><input class="inp num" id="cDisc" inputmode="numeric" data-money value="${c.discount?won(c.discount):""}" placeholder="0"></div>
      <div class="f"><label for="dFee">배송비 (고객에게 받는 돈)</label><input class="inp num" id="dFee" inputmode="numeric" data-money value="${c.deliveryFee?won(c.deliveryFee):""}" placeholder="0"></div>
      <div class="f w2"><label for="dCost">배송·설치 비용 (기사님께 주는 돈)</label><input class="inp num" id="dCost" inputmode="numeric" data-money value="${c.deliveryCost?won(c.deliveryCost):""}" placeholder="0"></div>
    </div><div class="sumbox" id="cSum"></div></div>
  ${(()=>{const pays=(c.payments||[]).slice();const slot={};SLOTS.forEach(k=>{const i=pays.findIndex(p=>p.kind===k);if(i>=0){slot[k]=pays[i];pays.splice(i,1)}});
   return`<div class="group" id="payGroup"><div class="gh"><b>3. 결제</b><span class="hint">받은 돈은 <b>받음</b>에 체크</span></div>
    <div class="totline"><span>총금액</span><b id="totBig">0원</b></div>
    <div class="slots" id="paySlots">${SLOTS.map(k=>slotRow(k,slot[k],c)).join("")}</div>
    <div class="plancheck" id="planCheck"></div>
    <div class="gh"><span></span><button class="btn sm" data-addline="pay">+ 기타 입금 추가</button></div>
    <div class="lines" id="payLines">${pays.map(payRow).join("")}</div></div>`})()}
  <div class="group"><div class="gh"><b>4. 배송 · 설치</b></div><div class="fgrid">
    <div class="f"><label for="dDate">배송일</label><input class="inp" type="date" id="dDate" value="${esc(c.deliveryDate||"")}"></div>
    <div class="f"><label for="dTime">시간</label><input class="inp" id="dTime" value="${esc(c.deliveryTime||"")}" placeholder="예) 오전, 14:00"></div>
    <div class="f"><label for="dStatus">배송 상태</label><select class="inp" id="dStatus">${opts(["예정","완료","보류"],c.deliveryStatus||"예정")}</select></div>
    <div class="f"><label for="dInst">배송기사 · 설치팀</label><input class="inp" id="dInst" list="instList" value="${esc(c.installer||"")}"></div>
    <div class="f w2"><label for="dAddr">배송지 (다를 때만)</label><input class="inp" id="dAddr" value="${esc(c.deliveryAddress||"")}" placeholder="비우면 고객 주소 사용"></div>
    <div class="f w2"><label for="dMemo">배송 메모</label><input class="inp" id="dMemo" value="${esc(c.deliveryMemo||"")}" placeholder="엘리베이터 유무, 층수, 기존 가구 수거 등"></div>
  </div><datalist id="instList">${[...new Set(S.contracts.map(x=>x.installer).filter(Boolean))].map(v=>`<option value="${esc(v)}">`).join("")}${S.vendors.filter(v=>/배송|설치/.test(v.kind||"")).map(v=>`<option value="${esc(v.name)}">`).join("")}</datalist></div>
  <div class="group"><div class="gh"><b>5. 계약서 사진 · 메모</b></div>${attHTML()}<div class="f"><label for="cMemo">메모</label><textarea class="inp" id="cMemo">${esc(c.memo||"")}</textarea></div></div>`;
  openSheet(id?`계약 ${c.no||""} 수정`:"새 계약",body,{
    onSave:async()=>{
      const name=fv("cName"),phone=fv("cPhone").replace(/[^\d]/g,"");
      if(!name&&!phone){toast("고객명이나 연락처를 입력해 주세요");$("#cName").focus();return false}
      const items=readLines("#itemLines .line").filter(i=>i.name||i.price);
      // 고객 연결
      let cust=(phone&&S.customers.find(x=>String(x.phone||"").replace(/\D/g,"")===phone))||(c.customerId&&S.customers.find(x=>x.id===c.customerId&&(!phone||String(x.phone||"").replace(/\D/g,"")===phone)))||null;
      if(!cust&&!phone&&name)cust=S.customers.find(x=>x.name===name&&!x.phone)||null;
      cust=cust?{...cust}:{};
      cust.name=name||cust.name;cust.phone=phone||cust.phone||"";if(fv("cAddr"))cust.address=fv("cAddr");
      if(c.sample&&!cust.id)cust.sample=true;
      const savedCust=await save("customers",cust);
      const date=fv("cDate")||today();
      const o={...c,date,store:fv("cStore"),status:fv("cStatus"),staff:fv("cStaff"),customerId:savedCust.id,customerName:savedCust.name,customerPhone:savedCust.phone,
        items,discount:num(fv("cDisc")),deliveryFee:num(fv("dFee")),deliveryCost:num(fv("dCost")),payments:[...readSlots(),...readLines("#payLines .line").filter(p=>p.amount)],
        deliveryDate:fv("dDate"),deliveryTime:fv("dTime"),deliveryStatus:fv("dStatus"),installer:fv("dInst"),deliveryAddress:fv("dAddr"),deliveryMemo:fv("dMemo"),
        attachments:draftAtt,memo:fv("cMemo")};
      if(o.deliveryStatus==="완료"&&o.status==="계약")o.status="배송완료";
      if(!o.no)o.no=nextContractNo(date);
      await save("contracts",o);toast(id?"계약을 고쳤습니다":`계약 ${o.no}을(를) 등록했습니다`);
    },
    onDelete:id?async()=>{const b=clean(S.contracts.find(x=>x.id===id));await removeDoc("contracts",id);toastUndo("계약을 삭제했습니다",async()=>{await save("contracts",b);toast("계약을 되살렸습니다")})}:null,
    extraFoot:id&&S.canWrite?`<button class="btn" data-dup="${esc(id)}">복사해서 새 계약</button>`:""
  });
  updateContractSum();
}
function updateContractSum(){const box=$("#cSum");if(!box)return;const c={items:readLines("#itemLines .line"),discount:num(fv("cDisc")),deliveryFee:num(fv("dFee")),deliveryCost:num(fv("dCost")),payments:[...readSlots(),...readLines("#payLines .line")]};const k=calc(c);
  const sv=k2=>{const r=$('[data-slot="잔금"] [data-s=amount]');return r};const balIn=sv();
  const pv=kind=>{const r=$('[data-slot="'+kind+'"] [data-s=amount]');return r?num(r.value):0};
  if(balIn&&balIn.dataset.auto==="1"){const others=[...readSlots().filter(x=>x.kind!=="잔금"),...readLines("#payLines .line")].reduce((a2,x)=>a2+num(x.amount),0);const v=Math.max(0,k.total-others);balIn.value=v?won(v):"";c.payments=[...readSlots(),...readLines("#payLines .line")];Object.assign(k,calc(c))}
  const planned=c.payments.filter(x=>x.planned).reduce((a,x)=>a+num(x.amount),0);const plan=c.payments.reduce((a,x)=>a+num(x.amount),0);
  $$("#paySlots .slot").forEach(s=>{const ck=s.querySelector("[data-s=rcv]");s.classList.toggle("got",!!(ck&&ck.checked&&num(s.querySelector("[data-s=amount]").value)))});
  const tb=$("#totBig");if(tb)tb.textContent=won(k.total)+"원";
  const pc=$("#planCheck");if(pc){const diff=k.total-plan;pc.innerHTML=!k.total?"":diff===0?`<span style="color:var(--good)">✓ 결제 계획이 총금액과 맞습니다 · 받은 돈 ${won(k.paid)}원 · 받을 돈 ${won(k.balance)}원</span>`:diff>0?`<span style="color:var(--warn)">결제 계획이 총금액보다 ${won(diff)}원 적습니다</span> <button class="btn sm" data-autobal="1">잔금으로 맞추기</button>`:`<span style="color:var(--bad)">결제 계획이 총금액보다 ${won(-diff)}원 많습니다</span>`}
  const bar=$("#cBar");if(bar){const one=kind=>{const r=$('[data-slot="'+kind+'"]');if(!r)return{a:0,st:""};const a=num(r.querySelector("[data-s=amount]").value);const got=r.querySelector("[data-s=rcv]").checked;return{a,st:a?(got?"받음":"예정"):""}};const d=one("계약금"),mi=one("중도금"),ba=one("잔금");
    bar.innerHTML=`<div class="tot"><span>총금액</span><b>${won(k.total)}</b></div><div><span>계약금</span><b>${won(d.a)}</b><small>${d.st}</small></div><div><span>중도금</span><b>${won(mi.a)}</b><small>${mi.st}</small></div><div><span>잔금</span><b>${won(ba.a)}</b><small>${ba.st}</small></div><div class="due"><span>못 받은 돈</span><b>${won(Math.max(0,k.balance))}</b><small>${planned?"예정 포함":""}</small></div>`}
  const SD=stockData();
  $$("#itemLines .line").forEach(r=>{const g=k2=>{const e=r.querySelector("[data-k="+k2+"]");return e?num(e.value):0};const q=g("qty"),p=g("price"),co=g("cost");const el=r.querySelector("[data-linesum]");if(el)el.innerHTML=p?`금액 <b>${won(q*p)}원</b>${co?` · 원가 ${won(q*co)}원 · 마진 <b style="color:${rateColor((p-co)/p*100,true)}">${won(q*(p-co))}원 (${pct((p-co)/p*100)})</b>`:` · <span style="color:var(--warn)">원가 미입력</span>`}`:"";const nm=r.querySelector("[data-k=name]"),br=r.querySelector("[data-k=brand]");const sr=nm&&nm.value.trim()&&SD.get(pkey(br&&br.value,nm.value));if(el&&sr)el.innerHTML+=` · 재고 <b style="color:${sr.stock>0?"var(--good)":"var(--bad)"}">${won(sr.stock)}개</b>`});
  const has=k.icost>0;const rate=has&&k.total?k.margin/k.total*100:0;
  box.innerHTML=`<div><span>제품가 합계</span><b>${won(k.sub)}원</b></div><div><span>제품원가</span><b>${has?won(k.icost)+"원":"미입력"}</b></div><div><span>배송비 (기사)</span><b>${won(k.dcost)}원</b></div><div><span>총마진</span><b style="color:${has?rateColor(rate,true):"inherit"}">${has?won(k.margin)+"원 · "+pct(rate):"-"}</b></div>`}

/* ---- 빠른 수금 ---- */
function openPay(id){const c=S.contracts.find(x=>x.id===id);if(!c)return;const k=calc(c),cu=custOf(c)||{};
  openSheet(`${cu.name||c.customerName||""} 수금`,`<div class="sumbox"><div><span>계약 금액</span><b>${won(k.total)}원</b></div><div><span>입금 합계</span><b>${won(k.paid)}원</b></div><div class="bal"><span>남은 잔금</span><b>${won(k.balance)}원</b></div></div>
   <div class="fgrid"><div class="f w2"><label for="pAmt">받은 금액</label><input class="inp num" id="pAmt" inputmode="numeric" data-money value="${won(Math.max(0,k.balance))}"></div>
   <div class="f"><label for="pDate">날짜</label><input class="inp" type="date" id="pDate" value="${today()}"></div>
   <div class="f"><label for="pKind">구분</label><select class="inp" id="pKind">${opts(["잔금","중도금","계약금","기타"],"잔금")}</select></div>
   <div class="f w2"><label for="pMethod">방법</label><select class="inp" id="pMethod">${opts(S.settings.methods,S.settings.methods[0])}</select></div>
   <div class="f w2"><label for="pMemo">메모</label><input class="inp" id="pMemo" placeholder="입금자명 등"></div></div>`,
  {saveLabel:"수금 기록",onSave:async()=>{const a=num(fv("pAmt"));if(!a){toast("금액을 입력해 주세요");return false}
    const o=clean(c);o.payments=o.payments||[];const kind=fv("pKind");const pl=o.payments.find(x=>x.planned&&x.kind===kind);
    if(pl){Object.assign(pl,{planned:false,date:fv("pDate")||today(),method:fv("pMethod"),amount:a,memo:fv("pMemo")})}else o.payments.push({date:fv("pDate")||today(),kind,method:fv("pMethod"),amount:a,memo:fv("pMemo")});await save("contracts",o);toast(`${won(a)}원 수금을 기록했습니다`)}});
}

/* ---- 매입/경비 ---- */
function openLedger(id,preset={}){
  const l=id?clean(S.ledger.find(x=>x.id===id)||{}):{date:today(),type:"매입",store:S.settings.stores[0],...preset};
  draftAtt=(l.attachments||[]).slice();draftPay=(l.payLog||[]).map(x=>({...x}));const st=S.settings;
  const isum=(l.items||[]).reduce((s,i)=>s+num(i.qty)*num(i.cost),0),auto=!l.amount||l.amount===isum;
  const body=`<div class="group"><div class="gh"><b>거래명세서 사진</b><span class="hint">영수증도 여기에</span></div>${attHTML()}</div>
  <div class="group"><div class="fgrid">
   <div class="f"><label for="lType">구분</label><select class="inp" id="lType">${opts(["매입","경비","기타매출"],l.type)}</select></div>
   <div class="f"><label for="lDate">날짜</label><input class="inp" type="date" id="lDate" value="${esc(l.date||"")}"></div>
   <div class="f"><label for="lStore">매장</label><select class="inp" id="lStore">${opts(st.stores,l.store,"공통")}</select></div>
   <div class="f"><label for="lBrand">브랜드</label><select class="inp" id="lBrand">${opts(st.brands,l.brand,"해당 없음")}</select></div>
   <div class="f w2"><label for="lVendor">거래처</label><select class="inp" id="lVendor"><option value="">선택 안 함</option>${S.vendors.map(v=>`<option value="${esc(v.id)}" ${v.id===l.vendorId?"selected":""}>${esc(v.name)}</option>`).join("")}</select></div>
   <div class="f w2"><label for="lCat">항목</label><input class="inp" id="lCat" list="ekList" value="${esc(l.category||"")}" placeholder="예) 상품매입, 운반비, 임대료"></div>
   <div class="f w4"><label for="lTitle">내용</label><input class="inp" id="lTitle" value="${esc(l.title||"")}" placeholder="비워 두면 입고 품목으로 자동 작성"></div>
  </div></div>
  <div class="group" id="inGroup" ${(l.type||"매입")==="매입"?"":"hidden"}><div class="gh"><b>입고 품목</b><button class="btn sm pri" data-addline="in">+ 품목 추가</button></div>
   <div class="lines" id="inLines">${(l.items&&l.items.length?l.items:[{brand:l.brand||undefined}]).map(inRow).join("")}</div>
   <div class="row" style="gap:8px;flex-wrap:wrap"><label for="lVat" style="font-size:14px">부가세</label><select class="inp" id="lVat" style="width:auto">${opts(["포함","별도"],l.vat||"포함")}</select><span class="hint">명세서 단가에 부가세가 빠져 있으면 <b>별도</b> (+10%)</span></div>
   <div class="hint" id="inSum" style="font-size:14px"></div>
   <div class="hint"><b>매장 진열</b>은 재고에 더해지고, <b>고객 집 직배송</b>은 그 고객 계약으로 바로 나가고, <b>재고 외</b>는 재고에 넣지 않습니다. 품목명을 고르면 가격표의 본사 출고가와 진행 중 DC가 채워집니다.</div></div>
  <div class="group"><div class="fgrid">
   <div class="f w2"><label for="lAmt">금액 (부가세 포함)</label><input class="inp num" id="lAmt" inputmode="numeric" data-money data-auto="${auto?1:0}" value="${l.amount?won(l.amount):""}"></div>
   <div class="f w2"><label for="lPaid">지급(입금)한 금액</label><input class="inp num" id="lPaid" inputmode="numeric" data-money value="${l.paid?won(l.paid):""}"></div>
   <div class="f"><label for="lMethod">결제 방법</label><select class="inp" id="lMethod">${opts(st.methods,l.method,"-")}</select></div>
   <div class="f"><label for="lDueDate">지급 예정일</label><input class="inp" type="date" id="lDueDate" value="${esc(l.dueDate||"")}"></div>
   <div class="f w2"><label for="lTax">세금계산서 · 영수증</label><select class="inp" id="lTax">${opts(["발행","미발행","카드영수증","간이영수증","해당없음"],l.tax,"선택")}</select></div>
  </div><datalist id="ekList">${["상품매입",...st.expenseKinds].map(v=>`<option value="${esc(v)}">`).join("")}</datalist>
  <div class="row"><button class="btn sm" id="paidAll">전액 지급으로</button><span class="hint" id="lDueTxt"></span></div>${plogHTML()}</div>
  <div class="f"><label for="lMemo">메모</label><textarea class="inp" id="lMemo">${esc(l.memo||"")}</textarea></div>`;
  openSheet(id?"매입매출 수정":"매입 · 경비 등록",body,{
    onSave:async()=>{const amt=num(fv("lAmt"));if(!amt){toast("금액을 입력해 주세요");$("#lAmt").focus();return false}
      const items=fv("lType")==="매입"?readLines("#inLines .line").filter(i=>i.name).map(i=>({brand:i.brand,name:i.name,spec:i.spec||"",qty:num(i.qty)||1,list:num(i.list),dcRate:parseFloat(String(i.dcRate||"").replace(/[^\d.]/g,""))||0,dcAmt:num(i.dcAmt),cost:num(i.cost),dest:i.dest==="고객"||i.dest==="기타"?i.dest:"매장",contractId:i.dest==="고객"?(i.contractId||""):""})):(l.items||[]);
      let title=fv("lTitle");if(!title&&items.length)title=items.map(i=>i.name+(i.qty>1?" ×"+i.qty:"")).join(", ")+" 입고";
      await save("ledger",{...l,items,type:fv("lType"),date:fv("lDate")||today(),store:fv("lStore"),brand:fv("lBrand"),vendorId:fv("lVendor"),category:fv("lCat"),title,amount:amt,paid:num(fv("lPaid")),payLog:draftPay,vat:fv("lVat")||l.vat||"",method:fv("lMethod"),dueDate:fv("lDueDate"),tax:fv("lTax"),attachments:draftAtt,memo:fv("lMemo")});
      toast(id?"수정했습니다":"등록했습니다")},
    onDelete:id?async()=>{const b=clean(S.ledger.find(x=>x.id===id));await removeDoc("ledger",id);toastUndo("삭제했습니다",async()=>{await save("ledger",b);toast("되살렸습니다")})}:null});
  updLedgerItems();updLedgerDue();
}
function inRow(i={}){const st=S.settings;const calcd=num(i.list)?Math.round(num(i.list)*(1-num(i.dcRate)/100)-num(i.dcAmt)):0;const auto=!num(i.cost)||num(i.cost)===calcd;return`<div class="line item">
  <div class="f inm"><label><b>제품명</b> (계약서와 같은 이름으로 · 처음이면 새로 적기)</label><input class="inp" data-k="name" list="prodList" value="${esc(i.name||"")}" placeholder="예) 삼익 호텔침대 퀸 SS-1200"></div>
  <div class="f ib"><label>브랜드</label><select class="inp" data-k="brand">${opts(st.brands.includes(i.brand)||!i.brand?st.brands:[...st.brands,i.brand],i.brand||st.brands[0])}<option ${i.brand==="기타"?"selected":""}>기타</option></select></div>
  <div class="f iq"><label>수량</label><input class="inp num" data-k="qty" inputmode="numeric" value="${esc(i.qty==null?1:i.qty)}"></div>
  <div class="f isp6"><label>규격 · 색상 · 모델번호</label><input class="inp" data-k="spec" value="${esc(i.spec||"")}" placeholder="예) 퀸 / 월넛"></div>
  <div class="f i2"><label>본사 출고가</label><input class="inp num" data-k="list" inputmode="numeric" data-money value="${i.list?won(i.list):""}" placeholder="0"></div>
  <div class="f i2"><label>본사 DC %</label><input class="inp num" data-k="dcRate" inputmode="decimal" value="${i.dcRate?esc(i.dcRate):""}" placeholder="0"></div>
  <div class="f i2"><label>DC 금액 (1개)</label><input class="inp num" data-k="dcAmt" inputmode="numeric" data-money value="${i.dcAmt?won(i.dcAmt):""}" placeholder="0"></div>
  <div class="f ip"><label>단가 (DC 후 1개 공급가)</label><input class="inp num" data-k="cost" inputmode="numeric" data-auto="${auto?1:0}" value="${i.cost?won(i.cost):""}" data-money placeholder="0"></div>
  <div class="linesum" data-linesum style="grid-column:span 2"></div>
  <button class="x" data-rmline aria-label="품목 삭제" title="품목 삭제">×</button>
  <div class="f idest"><label>들어간 곳</label><select class="inp" data-k="dest"><option value="매장" ${i.dest!=="고객"&&i.dest!=="기타"?"selected":""}>매장 진열 · 보관</option><option value="고객" ${i.dest==="고객"?"selected":""}>고객 집 직배송</option><option value="기타" ${i.dest==="기타"?"selected":""}>재고 외 (비품 · 샘플 · 부자재)</option></select></div>
  <div class="f icust" ${i.dest==="고객"?"":"hidden"}><label>어느 고객 (계약)</label><select class="inp" data-k="contractId">${contractOpts(i.contractId)}</select></div></div>`}
function fillFromPrice(row){const br=row.querySelector("[data-k=brand]").value,nm=row.querySelector("[data-k=name]").value.trim();if(!nm)return;
  const L=row.querySelector("[data-k=list]");if(num(L.value))return;const k=pkey(br,nm);const p=((S.settings.prices||{})[br]||[]).find(x=>pkey(br,x.name)===k);if(!p||!num(p.cost))return;
  L.value=won(p.cost);const d=dcFor(br,k,fv("lDate")||today());const r=d.reduce((a,x)=>a+num(x.rate),0),am=d.reduce((a,x)=>a+num(x.amt),0);
  if(r)row.querySelector("[data-k=dcRate]").value=r;if(am)row.querySelector("[data-k=dcAmt]").value=won(am);
  const sp=row.querySelector("[data-k=spec]");if(sp&&!sp.value&&p.model)sp.value=p.model}
function contractOpts(sel){const cs=S.contracts.filter(c=>!isCancel(c)&&(c.deliveryStatus!=="완료"||c.id===sel)).sort((a,b)=>(b.date||"").localeCompare(a.date||""));
  return`<option value="">고객 선택</option>`+cs.map(c=>`<option value="${esc(c.id)}" ${c.id===sel?"selected":""}>${esc((cName(c.id)||"이름 없음")+" · "+itemsSummary(c).slice(0,16))}</option>`).join("")}
let draftPay=[];
function plogHTML(){return draftPay.length?`<div id="plog" class="plog"><b>지급 기록</b>${draftPay.map((x,i)=>`<div class="pl"><span class="num">${esc(x.date||"")}</span><span>${esc([x.method,x.memo].filter(Boolean).join(" · "))}</span><span class="grow"></span><b class="num">${won(x.amount)}원</b>${S.canWrite?`<button class="x" data-rmpay="${i}" aria-label="지급 기록 삭제">×</button>`:""}</div>`).join("")}</div>`:`<div id="plog"></div>`}
function updLedgerItems(){const box=$("#inLines");if(!box)return;let sup=0,dcs=0;
  $$("#inLines .line").forEach(r=>{const g=k=>r.querySelector("[data-k="+k+"]");const q=num(g("qty").value),L=num(g("list").value),dr=parseFloat(String(g("dcRate").value).replace(/[^\d.]/g,""))||0,da=num(g("dcAmt").value);const c=g("cost");
    if(c.dataset.auto!=="0"&&L){c.value=won(Math.max(0,Math.round(L*(1-dr/100)-da)))}
    const u=num(c.value);sup+=q*u;if(L&&u<L)dcs+=q*(L-u);
    const el=r.querySelector("[data-linesum]");if(el)el.innerHTML=u?`공급가 <b>${won(q*u)}원</b>${L&&u<L?`<br><small style="color:var(--good)">DC ${won(q*(L-u))}원</small>`:""}`:""});
  const vat=fv("lVat")==="별도",tax=vat?Math.round(sup*.1):0,tot=sup+tax;
  const a=$("#lAmt");if(a&&a.dataset.auto!=="0"&&sup){a.value=won(tot);updLedgerDue()}
  const t=$("#inSum");if(t)t.innerHTML=sup?`공급가액 <b>${won(sup)}원</b>${vat?` · 세액 ${won(tax)}원`:" (부가세 포함)"} · 합계 <b>${won(tot)}원</b>${dcs?` · 본사 DC <b style="color:var(--good)">${won(dcs)}원</b>`:""}`:""}
function updLedgerDue(){const t=$("#lDueTxt");if(!t)return;const d=num(fv("lAmt"))-num(fv("lPaid"));t.textContent=d>0?`미지급 ${won(d)}원`:d<0?`초과 지급 ${won(-d)}원`:"정산 완료"}

/* ---- 거래처 ---- */
function openVendor(id){
  const v=id?clean(S.vendors.find(x=>x.id===id)||{}):{kind:S.settings.vendorKinds[0]};draftAtt=(v.attachments||[]).slice();const st=S.settings;
  const hist=id?S.ledger.filter(l=>l.vendorId===id).sort((a,b)=>(b.date||"").localeCompare(a.date||"")):[];
  const VS=id?vendStat(id):{buy:0,paid:0,due:0,inc:0,rdue:0,qIn:0,qDir:0},EV=id?vendEvents(id):[];
  const stm=[];hist.forEach(l=>(l.attachments||[]).forEach(a=>stm.push({a,l})));
  const next=EV.filter(e=>e.kind==="출고 예정");
  const top=id?`<div class="vtabs"><button data-vtab="a" aria-pressed="true">거래 현황</button><button data-vtab="b" aria-pressed="false">거래처 정보 · 서류</button></div>
  <div id="vtA" class="sec" style="gap:12px">
  <div class="sumbox"><div><span>매입 합계</span><b>${won(VS.buy)}원</b></div><div><span>출금 (지급한 돈)</span><b>${won(VS.paid)}원</b></div><div class="bal"><span>잔금 (줄 돈)</span><b>${won(Math.max(0,VS.due))}원</b></div><div><span>입금 · 미수금</span><b style="color:var(--good)">${won(VS.inc)}원</b>${VS.rdue?`<small style="color:var(--bad)">미수 ${won(VS.rdue)}원</small>`:""}</div></div>
  <div class="sumbox"><div><span>입고 합계</span><b>${won(VS.qIn+VS.qDir)}개</b></div><div><span>매장 진열</span><b>${won(VS.qIn)}개</b></div><div><span>고객 집 직배송</span><b>${won(VS.qDir)}개</b></div><div><span>출고 예정</span><b>${next.length}건</b></div></div>
  ${S.canWrite?`<div class="vbtns"><button class="btn pri" data-stmtnew="${esc(id)}">+ 입고 (명세서 사진)</button><button class="btn" data-vpay="${esc(id)}" ${VS.due>0?"":"disabled"}>지급(출금) 기록</button><button class="btn" data-vin="${esc(id)}">입금 · 미수 기록</button></div>`:""}
  <div class="group"><div class="gh"><b>날짜별 거래</b><span class="hint">눌러서 수정 · 삭제</span></div>
   <div class="filters evfilters"><button class="chip" data-evf="" aria-pressed="true">전체</button><button class="chip" data-evf="입고" aria-pressed="false">입고</button><button class="chip" data-evf="출고" aria-pressed="false">출고</button><button class="chip" data-evf="지급" aria-pressed="false">지급</button><button class="chip" data-evf="입금" aria-pressed="false">입금</button></div>
   <div id="evBox" class="evlist">${EV.length?EV.slice().reverse().map(evHTML).join(""):`<div class="hint">아직 거래가 없습니다. <b>+ 입고</b>를 눌러 거래명세서를 올리세요.</div>`}</div>
  </div>
  ${stm.length?`<div class="group"><div class="gh"><b>거래명세서 사진</b><span class="hint">사진을 누르면 크게 봅니다</span></div><div class="stmts">${stm.map(({a,l})=>{const u=safeUrl(a.url);const img=/^image\//.test(a.type||"");return`<div class="stmt">${u?`<a href="${esc(u)}" target="_blank" rel="noopener">`:"<div>"}${img&&u?`<img src="${esc(u)}" alt="${esc(a.name)}">`:`<div class="doc">${esc((a.name||"").split(".").pop().toUpperCase().slice(0,4)||"파일")}</div>`}${u?"</a>":"</div>"}<button class="cap" data-open="ledger" data-id="${esc(l.id)}" style="background:none;border:0;text-align:left;cursor:pointer"><span>${esc(l.date||"")}</span><b>${won(l.amount)}원</b>${ledCalc(l).due>0?`<span style="color:var(--bad)">미지급 ${won(ledCalc(l).due)}</span>`:`<span style="color:var(--good)">지급 완료</span>`}</button></div>`}).join("")}</div></div>`:""}
  </div>`:"";
  const body=`${top}<div id="vtB" class="sec" style="gap:12px" ${id?"hidden":""}><div class="group"><div class="gh"><b>거래처 정보</b></div><div class="fgrid">
   <div class="f w2"><label for="vName">거래처명</label><input class="inp" id="vName" value="${esc(v.name||"")}"></div>
   <div class="f"><label for="vKind">종류</label><select class="inp" id="vKind">${opts(st.vendorKinds,v.kind)}</select></div>
   <div class="f"><label for="vBrand">관련 브랜드</label><select class="inp" id="vBrand">${opts(st.brands,v.brand,"해당 없음")}</select></div>
   <div class="f"><label for="vMgr">담당자</label><input class="inp" id="vMgr" value="${esc(v.manager||"")}"></div>
   <div class="f"><label for="vPhone">연락처</label><input class="inp num" id="vPhone" inputmode="tel" value="${esc(fmtPhone(v.phone||""))}"></div>
   <div class="f w2"><label for="vBiz">사업자등록번호</label><input class="inp num" id="vBiz" value="${esc(v.bizNo||"")}"></div>
   <div class="f w2"><label for="vBank">결제 계좌</label><input class="inp" id="vBank" value="${esc(v.bank||"")}" placeholder="은행 · 계좌번호 · 예금주"></div>
   <div class="f w2"><label for="vAddr">주소</label><input class="inp" id="vAddr" value="${esc(v.address||"")}"></div>
   <div class="f w4"><label for="vTerms">거래 조건</label><input class="inp" id="vTerms" value="${esc(v.terms||"")}" placeholder="예) 월말 마감 익월 10일 지급, 공급률 60%"></div>
  </div></div>
  <div class="group"><div class="gh"><b>거래처 서류</b><span class="hint">사업자등록증, 통장사본, 단가표</span></div>${attHTML()}</div>
  <div class="f"><label for="vMemo">메모</label><textarea class="inp" id="vMemo">${esc(v.memo||"")}</textarea></div></div>
  `;
  openSheet(id?v.name||"거래처":"거래처 추가",body,{
    onSave:async()=>{if(!fv("vName")){toast("거래처명을 입력해 주세요");$("#vName").focus();return false}
      await save("vendors",{...v,name:fv("vName"),kind:fv("vKind"),brand:fv("vBrand"),manager:fv("vMgr"),phone:fv("vPhone").replace(/[^\d]/g,""),bizNo:fv("vBiz"),bank:fv("vBank"),address:fv("vAddr"),terms:fv("vTerms"),attachments:draftAtt,memo:fv("vMemo")});toast("저장했습니다")},
    onDelete:id?async()=>{const b=clean(S.vendors.find(x=>x.id===id));await removeDoc("vendors",id);toastUndo("거래처를 삭제했습니다",async()=>{await save("vendors",b);toast("되살렸습니다")})}:null});
}

function openVendorPay(id){const v=S.vendors.find(x=>x.id===id);if(!v)return;const s=vendStat(id);
  const open=S.ledger.filter(l=>l.vendorId===id&&l.type!=="기타매출"&&ledCalc(l).due>0).sort((a,b)=>(a.date||"").localeCompare(b.date||""));
  openSheet(`${v.name} 지급(출금)`,`<div class="sumbox"><div><span>매입 합계</span><b>${won(s.buy)}원</b></div><div><span>출금 (지급)</span><b>${won(s.paid)}원</b></div><div class="bal"><span>잔금</span><b>${won(Math.max(0,s.due))}원</b></div></div>
   <div class="fgrid"><div class="f w2"><label for="vpAmt">보낸 금액</label><input class="inp num" id="vpAmt" inputmode="numeric" data-money value="${won(Math.max(0,s.due))}"></div>
   <div class="f"><label for="vpDate">날짜</label><input class="inp" type="date" id="vpDate" value="${today()}"></div>
   <div class="f"><label for="vpMethod">방법</label><select class="inp" id="vpMethod">${opts(S.settings.methods,"계좌이체")}</select></div>
   <div class="f w4"><label for="vpMemo">메모</label><input class="inp" id="vpMemo" placeholder="예) 11월분 결제"></div></div>
   <div class="hint">오래된 미지급 건부터 차례로 갚은 것으로 기록됩니다.</div>
   ${open.length?`<div class="tablewrap"><table class="hist"><thead><tr><th>날짜</th><th>내용</th><th class="r">미지급</th></tr></thead><tbody>${open.map(l=>`<tr><td class="num">${esc(l.date||"")}</td><td>${esc(l.title||l.category||"")}</td><td class="r num">${won(ledCalc(l).due)}</td></tr>`).join("")}</tbody></table></div>`:""}`,
  {saveLabel:"지급 기록",onSave:async()=>{let a=num(fv("vpAmt"));if(!a){toast("금액을 입력해 주세요");return false}
    const due=open.reduce((x,l)=>x+ledCalc(l).due,0);if(a>due){toast(`잔금(${won(due)}원)보다 많습니다`);return false}
    const total=a;for(const l0 of open){if(a<=0)break;const l=clean(l0);const x=Math.min(a,ledCalc(l).due);l.paid=num(l.paid)+x;l.payLog=[...(l.payLog||[]),{date:fv("vpDate")||today(),amount:x,method:fv("vpMethod"),memo:fv("vpMemo")}];if(!l.method)l.method=fv("vpMethod");await save("ledger",l);a-=x}
    toast(`${won(total)}원 지급을 기록했습니다`)}});
}
function openVendorIn(id){const v=S.vendors.find(x=>x.id===id);if(!v)return;
  openSheet(`${v.name} 입금 · 미수`,`<div class="hint">반품 환불, 장려금, 업체에 판 물건값처럼 이 업체에게서 <b>받을 돈</b>을 적습니다.</div>
   <div class="fgrid"><div class="f w2"><label for="viAmt">금액</label><input class="inp num" id="viAmt" inputmode="numeric" data-money></div>
   <div class="f w2"><label for="viPaid">그중 받은 돈</label><input class="inp num" id="viPaid" inputmode="numeric" data-money placeholder="다 받았으면 비워 두세요"></div>
   <div class="f"><label for="viDate">날짜</label><input class="inp" type="date" id="viDate" value="${today()}"></div>
   <div class="f"><label for="viMethod">방법</label><select class="inp" id="viMethod">${opts(S.settings.methods,"계좌이체")}</select></div>
   <div class="f w4"><label for="viTitle">내용</label><input class="inp" id="viTitle" placeholder="예) 소파 반품 환불"></div></div>
   <label class="row" style="gap:8px"><input type="checkbox" id="viNot"> 아직 못 받음 (미수금으로 기록)</label>`,
  {saveLabel:"기록",onSave:async()=>{const a=num(fv("viAmt"));if(!a){toast("금액을 입력해 주세요");return false}
    const pd=$("#viNot").checked?0:(fv("viPaid")?Math.min(a,num(fv("viPaid"))):a);
    await save("ledger",{type:"기타매출",vendorId:id,date:fv("viDate")||today(),store:"",category:"거래처 입금",title:fv("viTitle")||"거래처 입금",amount:a,paid:pd,method:fv("viMethod")});
    toast(pd<a?`미수금 ${won(a-pd)}원을 기록했습니다`:`${won(a)}원 입금을 기록했습니다`)}});
}

/* ---- 고객 ---- */
let draftLogs=[],logCustId=null;
const LOG_TYPES=["상담","전화","방문","문자","A/S","배송 후 확인","기타"];
function logsHTML(){const L=draftLogs.map((l,i)=>({l,i})).sort((x,y)=>(y.l.date||"").localeCompare(x.l.date||""));
  return L.length?L.map(({l,i})=>`<div class="logrow"><span class="num" style="color:var(--muted)">${esc(l.date||"")}</span><span class="pill ${l.type==="A/S"?"warn":"info"}">${esc(l.type)}</span><span class="tx">${esc(l.text||"")}</span>${l.type==="A/S"?`<button class="pill ${l.asStatus==="완료"?"good":"bad"}" style="border:0" data-ascycle="${i}" title="눌러서 상태 변경">${esc(l.asStatus||"접수")}</button>`:"<span></span>"}${S.canWrite?`<button class="x" data-rmlog="${i}" aria-label="기록 삭제">×</button>`:""}</div>`).join(""):`<div class="hint">아직 기록이 없습니다. 상담 내용, 통화, 방문, A/S를 남겨 두면 다음 상담 때 바로 볼 수 있습니다.</div>`}
async function persistLogs(){const box=$("#logList");if(box)box.innerHTML=logsHTML();if(!logCustId)return;const cur=S.customers.find(x=>x.id===logCustId);if(!cur)return;await save("customers",{...clean(cur),logs:clean(draftLogs)});toast("기록을 저장했습니다")}
function openCustomer(id,preset={}){
  const cu=id?clean(S.customers.find(x=>x.id===id)||{}):{...preset};
  const st=id?custStats(cu):{cs:[],tot:0,bal:0,mar:0,first:"",last:"",logs:[],asOpen:0,grade:"가망"};
  const cs=st.cs.slice().sort((a,b)=>(b.date||"").localeCompare(a.date||""));
  draftLogs=(cu.logs||[]).slice();logCustId=id||null;draftAtt=(cu.attachments||[]).slice();
  const body=`
  ${id?`<div class="sumbox"><div><span>등급</span><b>${gradePill(st.grade)}</b></div><div><span>총구매액</span><b>${won(st.tot)}원</b></div><div><span>계약</span><b>${st.cs.length}건</b></div><div class="bal"><span>남은 잔금</span><b>${won(st.bal)}원</b></div><div><span>총마진</span><b>${won(st.mar)}원</b></div><div><span>첫 구매</span><b>${esc(st.first||"-")}</b></div><div><span>최근 구매</span><b>${esc(st.last||"-")}</b></div><div><span>A/S 진행</span><b>${st.asOpen}건</b></div></div>
   <div class="row">${cu.phone?`<button class="btn sm" data-copy="${esc(cu.phone)}">${esc(fmtPhone(cu.phone))} 복사</button>`:""}${S.canWrite?`<button class="btn sm pri" data-newcontract="${esc(id)}">+ 이 고객 새 계약</button><button class="btn sm" data-jumplog="1">+ 상담·A/S 기록</button>`:""}</div>`:`<div class="hint">상담만 하고 간 손님도 등록해 두세요. <b>다음 연락일</b>을 넣으면 홈 화면과 고객 화면에 "연락할 고객"으로 뜹니다.</div>`}
  <div class="group"><div class="gh"><b>기본 정보</b>${!id?gradePill("가망"):""}</div><div class="fgrid">
   <div class="f"><label for="uName">이름</label><input class="inp" id="uName" value="${esc(cu.name||"")}"></div>
   <div class="f"><label for="uPhone">연락처</label><input class="inp num" id="uPhone" inputmode="tel" value="${esc(fmtPhone(cu.phone||""))}"></div>
   <div class="f w2"><label for="uAddr">주소</label><input class="inp" id="uAddr" value="${esc(cu.address||"")}"></div>
   <div class="f"><label for="uPhone2">추가 연락처</label><input class="inp num" id="uPhone2" value="${esc(cu.phone2||"")}" placeholder="배우자 등"></div>
   <div class="f"><label for="uSrc">방문 경로</label><input class="inp" id="uSrc" list="srcList" value="${esc(cu.source||"")}" placeholder="지인 소개"></div>
   <div class="f w2"><label for="uInterest">관심 품목 · 예산</label><input class="inp" id="uInterest" value="${esc(cu.interest||"")}" placeholder="예) 패밀리 침대, 200만 원대"></div>
   <div class="f"><label for="uNext">다음 연락일</label><input class="inp" type="date" id="uNext" value="${esc(cu.nextContact||"")}"></div>
   <div class="f"><label for="uTags">태그 (쉼표로 구분)</label><input class="inp" id="uTags" value="${esc(cu.tags||"")}" placeholder="신혼, 이사, 재구매"></div>
   <div class="f w2"><label class="row" style="gap:6px;margin-top:22px"><input type="checkbox" id="uVip" ${cu.vip?"checked":""}> VIP로 직접 지정</label></div>
   <div class="f w4"><label for="uMemo">메모</label><textarea class="inp" id="uMemo" placeholder="취향, 집 구조, 가족 구성 등">${esc(cu.memo||"")}</textarea></div>
  </div><datalist id="srcList">${["지나가다 방문","지인 소개","재방문","블로그","인스타그램","당근","전단지","현수막"].map(v=>`<option value="${v}">`).join("")}</datalist></div>
  <div class="group" id="logGroup"><div class="gh"><b>상담 · 연락 · A/S 기록</b><span class="hint">${id?"추가하면 바로 저장됩니다":"고객을 저장할 때 함께 저장됩니다"}</span></div>
   ${S.canWrite?`<div class="fgrid">
     <div class="f"><label for="lgDate">날짜</label><input class="inp" type="date" id="lgDate" value="${today()}"></div>
     <div class="f"><label for="lgType">종류</label><select class="inp" id="lgType">${opts(LOG_TYPES,"상담")}</select></div>
     <div class="f w2"><label for="lgText">내용</label><input class="inp" id="lgText" placeholder="예) 매트리스 견적 요청, 주말 재방문 예정"></div>
     <div class="f w2"><label for="lgAs">A/S 상태 (A/S일 때)</label><select class="inp" id="lgAs">${opts(["접수","처리중","완료"],"접수")}</select></div>
     <div class="f w2"><label>&nbsp;</label><button class="btn pri" data-addlog="1">기록 추가</button></div>
   </div>`:""}
   <div class="loglist" id="logList">${logsHTML()}</div></div>
  ${id?`<div class="group"><div class="gh"><b>구매 내역 ${cs.length}건</b></div>${cs.length?`<div class="list">${cs.map(contractCard).join("")}</div>`:`<div class="hint">계약이 없습니다.</div>`}</div>`:""}
  <div class="group"><div class="gh"><b>고객 서류 · 사진</b><span class="hint">집 사진, 도면, 신분 확인 서류 등</span></div>${attHTML()}</div>`;
  openSheet(id?(cu.name||"고객")+" 고객 카드":"고객 추가",body,{
    onSave:async()=>{if(!fv("uName")&&!fv("uPhone")){toast("이름이나 연락처를 입력해 주세요");return false}
      const ph=fv("uPhone").replace(/[^\d]/g,"");
      if(!id&&ph){const dup=S.customers.find(x=>String(x.phone||"").replace(/\D/g,"")===ph);if(dup){toast(`이미 등록된 번호입니다: ${dup.name||""}`);return false}}
      const cur=id?clean(S.customers.find(x=>x.id===id)||cu):cu;
      await save("customers",{...cur,name:fv("uName"),phone:ph,address:fv("uAddr"),source:fv("uSrc"),phone2:fv("uPhone2"),interest:fv("uInterest"),nextContact:fv("uNext"),tags:fv("uTags"),vip:$("#uVip").checked,memo:fv("uMemo"),logs:clean(draftLogs),attachments:draftAtt});toast("저장했습니다")},
    onDelete:id?async()=>{if(cs.length){toast("계약이 있는 고객은 계약을 먼저 지워야 합니다");return false}const b=clean(S.customers.find(x=>x.id===id));await removeDoc("customers",id);toastUndo("고객을 삭제했습니다",async()=>{await save("customers",b);toast("되살렸습니다")})}:null});
}

/* ================= 계정 · 같이 쓰기 ================= */
// 사장님과 직원이 계정 하나를 같이 쓴다. 비밀번호 규칙은 lib/account.ts, 실제 처리는 lib/ledger-bridge.ts(account)에 있다.
function acctPanel(){const ol='style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:4px"';
  return`<div class="panel sec" style="gap:10px">
    <h2>계정 · 같이 쓰기</h2>
    <p class="hint" style="margin:0">지금 로그인한 계정: <b>${esc(S.acctEmail||"-")}</b><br>사장님과 직원이 이 계정 하나를 같이 씁니다. 한 기기에서 적으면 다른 기기에도 바로 보입니다.</p>
    <div class="group"><div class="gh"><b>직원 휴대폰에서 쓰는 방법</b></div><ol ${ol}>
      <li>휴대폰 브라우저(Safari·Chrome)로 <b class="num">${esc(location.host)}</b>를 엽니다.</li>
      <li>같은 <b>비밀번호</b>로 로그인합니다.</li>
      <li>공유 버튼 → <b>홈 화면에 추가</b>로 아이콘을 만들어 둡니다.</li></ol></div>
    <div class="group"><div class="gh"><b>직원이 그만두면</b></div><ol ${ol}>
      <li><b>비밀번호 바꾸기</b>로 새 비밀번호를 정합니다.</li>
      <li><b>모든 기기 로그아웃</b>을 누릅니다. 이 기기도 같이 로그아웃됩니다.</li>
      <li>계속 쓸 기기에서만 새 비밀번호로 다시 로그인합니다. 다른 기기는 늦어도 10분 안에 장부가 닫히고 로그인 화면이 뜹니다.</li></ol>
      <div class="row"><button class="btn pri" id="pwChange">비밀번호 바꾸기</button><button class="btn danger" id="logoutAll">모든 기기 로그아웃</button><button class="btn" id="logoutMe">이 기기만 로그아웃</button></div></div>
  </div>`}
function openPwChange(){openSheet("비밀번호 바꾸기",`<p class="hint" style="margin:0">새 비밀번호는 8자 이상, 숫자만 쓰지 말고 글자를 섞어 주세요. 바꾼 뒤에는 이 기기는 그대로 쓰고, 다른 기기는 <b>모든 기기 로그아웃</b>을 눌러야 막힙니다.</p>
  <div class="f"><label for="pw1">새 비밀번호</label><input class="inp" type="password" id="pw1" autocomplete="new-password"></div>
  <div class="f"><label for="pw2">새 비밀번호 한 번 더</label><input class="inp" type="password" id="pw2" autocomplete="new-password"></div>
  <div class="banner" id="pwMsg" hidden></div>`,{saveLabel:"바꾸기",onSave:async()=>{const m=$("#pwMsg");
    const err=await acct.changePassword($("#pw1").value,$("#pw2").value);
    if(err){m.hidden=false;m.textContent=err;return false}
    toast("비밀번호를 바꿨습니다. 직원이 그만둔 경우 '모든 기기 로그아웃'도 눌러 주세요")}})}
async function logoutAll(t){
  if(!t.classList.contains("armed")){t.classList.add("armed");t.dataset.orig=t.textContent;t.textContent="한 번 더 누르면 모든 기기 로그아웃";clearTimeout(logoutAll.tm);logoutAll.tm=setTimeout(()=>{t.classList.remove("armed");t.textContent=t.dataset.orig},4000);return}
  t.disabled=true;toast("모든 기기에서 로그아웃합니다…");await acct.signOut(true)}

/* ================= 홈 맨 위: 오늘 할 일 → 받을 돈 → 줄 돈 ================= */
// 숫자 계산 규칙은 lib/home-summary.ts (window.ledgerTools)에 있다. 합계는 항상 아래 목록을 더한 값이다.
function homeTop(){const T=window.ledgerTools;if(!T)return"";const t=today(),balOf=c=>calc(c).balance;
  const td=T.todayTasks(S.contracts,t,balOf),rv=T.receivables(S.contracts,balOf),pv=T.payables(S.ledger);
  const fl=S.customers.map(cu=>({cu,st:custStats(cu)})).filter(x=>(x.cu.nextContact&&x.cu.nextContact<=t)||x.st.asOpen).sort((a,b)=>(a.cu.nextContact||"9").localeCompare(b.cu.nextContact||"9"));
  const cnt=(n,u)=>`<span class="pill ${n?"info":""}">${n}${u||"건"}</span>`;
  // 한 줄짜리 목록 (누르면 계약·고객 창이 열림)
  const row=(open,id,left,right)=>`<button class="card hrow" data-open="${open}" data-id="${esc(id)}"><div class="t">${left}<span class="grow"></span>${right}</div></button>`;
  const cLeft=c=>{const cu=custOf(c)||{};return`${storePill(c.store)}<b>${esc(cu.name||c.customerName||"이름 없음")}</b><span class="m">${esc(itemsSummary(c).slice(0,14))}</span>`};
  const money=a=>`<span class="amt num" style="color:var(--bad)">${won(a)}원</span>`;
  // 6줄까지 보여 주고, 더 있으면 "전체 N건 보기"로 펼친다 (합계는 항상 펼친 목록 전체의 합)
  const HM=S.hmore||(S.hmore={});
  const cut=(k,arr)=>HM[k]?arr:arr.slice(0,6);
  const more=(k,n,u)=>n>6?`<button class="btn sm" data-hmore="${k}">${HM[k]?"접기":`전체 ${n}${u||"건"} 보기`}</button>`:"";
  return`<div class="sec"><div class="panel sec" style="gap:8px">
    <div class="sech"><h2>오늘 할 일</h2><small class="num">${esc(fmtD(t))}</small></div>
    <div class="mh">오늘 배송 ${cnt(td.deliveries.length)}${td.late.length?`<span class="pill bad">지난 날짜 ${td.late.length}건</span>`:""}</div>
    ${td.deliveries.length||td.late.length?`<div class="list">${cut("dl",[...td.deliveries,...td.late]).map(c=>row("contract",c.id,cLeft(c),delPill(c))).join("")}</div>${more("dl",td.deliveries.length+td.late.length)}`:`<div class="hint">오늘 배송이 없습니다.</div>`}
    <div class="mh">오늘 받을 잔금 ${cnt(td.collect.length)}<b class="num" style="margin-left:auto;color:var(--bad)">${won(td.collectTotal)}원</b></div>
    ${td.collect.length?`<div class="list">${cut("col",td.collect).map(x=>row("contract",x.contract.id,cLeft(x.contract),money(x.amount))).join("")}</div>${more("col",td.collect.length)}`:`<div class="hint">오늘 받기로 한 잔금이 없습니다. (오늘 배송하는 계약과 오늘 받기로 한 예정 입금 기준)</div>`}
    <div class="mh">오늘 연락할 고객 ${cnt(fl.length,"명")}</div>
    ${fl.length?`<div class="list">${cut("call",fl).map(x=>row("customer",x.cu.id,`<b>${esc(x.cu.name||"이름 없음")}</b><span class="m num">${esc(fmtPhone(x.cu.phone))}</span>`,x.st.asOpen?`<span class="pill warn">A/S ${x.st.asOpen}</span>`:`<span class="pill info">연락 ${esc(fmtD(x.cu.nextContact))}</span>`)).join("")}</div>${more("call",fl.length,"명")}`:`<div class="hint">오늘 연락할 고객이 없습니다. 고객 카드에 <b>다음 연락일</b>을 넣어 두면 여기에 뜹니다.</div>`}
  </div></div>
  <div class="sec"><div class="two">
    <div class="panel sec" style="gap:10px">
      <div class="sech"><h2><button class="hlink"${dr({k:"contracts",bal:1})}>받을 돈</button></h2><b class="amt num" style="font-size:20px;color:${rv.total?"var(--bad)":"var(--muted)"}">${won(rv.total)}원</b></div>
      <div class="hint" style="margin-top:-8px">잔금이 남은 계약 ${rv.list.length}건 · 많이 남은 순서</div>
      ${rv.list.length?`<div class="list">${cut("rv",rv.list).map(x=>row("contract",x.contract.id,cLeft(x.contract),money(x.amount))).join("")}</div>${more("rv",rv.list.length)}`:`<div class="empty">받을 잔금이 없습니다.</div>`}
    </div>
    <div class="panel sec" style="gap:10px">
      <div class="sech"><h2><button class="hlink"${dr({k:"ledger",types:["매입","경비"],due:1})}>줄 돈</button></h2><b class="amt num" style="font-size:20px;color:${pv.total?"var(--bad)":"var(--muted)"}">${won(pv.total)}원</b></div>
      <div class="hint" style="margin-top:-8px">본사·거래처에 아직 안 낸 매입·경비 ${pv.groups.reduce((a,g)=>a+g.count,0)}건 · 거래처별</div>
      ${pv.groups.length?`<div class="list">${cut("pv",pv.groups).map(g=>`<button class="card hrow"${dr(g.vendorId?{k:"ledger",types:["매입","경비"],due:1,vendorId:g.vendorId}:{k:"ledger",types:["매입","경비"],due:1})}><div class="t"><b>${esc(vendorName(g.vendorId)||"거래처 미지정")}</b><span class="m">미지급 ${g.count}건</span><span class="grow"></span>${money(g.amount)}</div></button>`).join("")}</div>${more("pv",pv.groups.length,"곳")}`:`<div class="empty">줄 돈이 없습니다.</div>`}
    </div>
  </div></div>`}

/* ================= 빠른 입력 (홈 맨 위 버튼) ================= */
// 고를 계약 목록 규칙은 lib/quick.ts (window.ledgerTools.quickContracts)에 있다.
const Q={mode:""};
const QIC={pay:'<circle cx="12" cy="12" r="8.5"/><path d="M7.5 9l1.8 6 2.7-5.5 2.7 5.5 1.8-6M6.5 12h11"/>',stock:'<path d="M3 7.5l9-4 9 4-9 4z"/><path d="M3 7.5v9l9 4 9-4v-9M12 11.5v9"/>'};
function quickBar(){if(!S.canWrite)return"";
  const B=[["contract","새 계약",IC.contracts],["pay","입금 받기",QIC.pay],["deliv","배송 완료",IC.delivery],["ledger","매입·경비",IC.ledger],["stock","입고·출고",QIC.stock]];
  return`<div class="qbar" role="group" aria-label="빠른 입력">${B.map(([k,l,ic])=>`<button class="qbtn" data-quick="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${ic}</svg><span>${l}</span></button>`).join("")}</div>`}
function quickListHTML(mode,q){const T=window.ledgerTools;const rows=T?T.quickContracts(S.contracts,{mode,query:q,customers:S.customers,balanceOf:c=>calc(c).balance}):[];
  if(!rows.length)return`<div class="empty">${String(q||"").replace(/\s/g,"").length>=2?"찾는 계약이 없습니다":mode==="pay"?"받을 잔금이 남은 계약이 없습니다":"배송할 계약이 없습니다"}</div>`;
  return rows.map(c=>{const cu=custOf(c)||{},k=calc(c);
    const head=`${storePill(c.store)}<b>${esc(cu.name||c.customerName||"이름 없음")}</b><span class="m num">${esc(fmtPhone(cu.phone||c.customerPhone||""))}</span>`;
    const sub=`<span class="m">${esc(itemsSummary(c).slice(0,24))}</span>`;
    if(mode==="pay")return`<button type="button" class="card" data-qpay="${esc(c.id)}"><div class="t">${head}</div><div class="b">${sub}<span class="amt" style="color:var(--bad)">잔금 ${won(k.balance)}원</span></div></button>`;
    return`<div class="card"><div class="t">${head}<span class="grow"></span>${delPill(c)}</div><div class="b">${sub}<button type="button" class="btn sm pri" data-qdeliv="${esc(c.id)}">배송 완료</button></div></div>`}).join("")}
function openQuickPick(mode){Q.mode=mode;
  openSheet(mode==="pay"?"입금 받기 · 계약 고르기":"배송 완료 · 계약 고르기",`<input class="inp" type="search" id="qSearch" placeholder="고객 이름 · 전화번호 · 지역 2글자" autocomplete="off" enterkeyhint="search"><div class="list" id="qList">${quickListHTML(mode,"")}</div>`);
  const s=$("#qSearch");if(s)s.focus()}
async function quickDelivered(id){const c=S.contracts.find(x=>x.id===id);if(!c)return;const o=clean(c);o.deliveryStatus="완료";if(!o.deliveryDate)o.deliveryDate=today();if(o.status==="계약")o.status="배송완료";
  await save("contracts",o);const b=calc(o).balance;toast(b>0?`배송완료 처리했습니다. 잔금 ${won(b)}원이 남아 있습니다`:"배송완료 처리했습니다");
  const l=$("#qList");if(l)l.innerHTML=quickListHTML("delivery",fv("qSearch"))}
function quickAct(k){
  if(k==="contract")return openContract();
  if(k==="pay")return openQuickPick("pay");
  if(k==="deliv")return openQuickPick("delivery");
  if(k==="ledger")return openLedger();
  if(k==="stock")return openSheet("입고 · 출고",`<div class="morelist"><button type="button" data-quick="in"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${QIC.stock}</svg>입고<br><small class="hint">본사·거래처에서 들어온 상품</small></button><button type="button" data-quick="out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${IC.delivery}</svg>출고<br><small class="hint">계약 없이 매장 재고 빼기</small></button></div>`);
  if(k==="in"){closeSheet(true);return openLedger(null,{type:"매입",category:"상품매입"})}
  if(k==="out"){closeSheet(true);return openStockOut(S.settings.brands[0],"")}
}

/* ================= 자동 채우기 ================= */
// 찾기·가격 규칙은 lib/autofill.ts (window.ledgerTools)에 있다.
function showCustSug(q){const box=$("#custSug");if(!box)return;const T=window.ledgerTools;const list=T?T.findCustomers(S.customers,q):[];
  if(!list.length){box.hidden=true;box.innerHTML="";return}
  box.hidden=false;box.innerHTML=`<h4>기존 고객 (누르면 채워집니다)</h4>`+list.map(x=>`<button type="button" class="card" data-pickcust="${esc(x.id)}" style="padding:8px 12px"><div class="t"><b>${esc(x.name||"이름 없음")}</b><span class="m num">${esc(fmtPhone(x.phone))}</span>${x.address?`<span class="m">${esc(x.address)}</span>`:""}</div></button>`).join("")}
function pickCust(id){const m=S.customers.find(x=>x.id===id);if(!m)return;
  $("#cName").value=m.name||"";$("#cPhone").value=fmtPhone(m.phone);if(m.address)$("#cAddr").value=m.address;
  const box=$("#custSug");if(box){box.hidden=true;box.innerHTML=""}if(sheetCtx)sheetCtx.dirty=true;toast(`${m.name||"고객"}님 정보를 채웠습니다`)}
function fillItemPrice(row){const T=window.ledgerTools;if(!T||!row)return;const g=k=>row.querySelector("[data-k="+k+"]");
  const nm=g("name").value.trim();if(!nm)return;const pr=g("price"),co=g("cost");if(num(pr.value)&&num(co.value))return;
  const r=T.lastItemPrice(S.contracts,S.settings.prices,g("brand").value,nm);if(!r)return;
  const br=g("brand");if(r.brand&&br.value!==r.brand&&[...br.options].some(o=>o.value===r.brand))br.value=r.brand;
  const got=[];if(!num(pr.value)&&r.price){pr.value=won(r.price);got.push("판매가 "+won(r.price))}if(!num(co.value)&&r.cost){co.value=won(r.cost);got.push("원가 "+won(r.cost))}
  if(got.length){updateContractSum();if(sheetCtx)sheetCtx.dirty=true;toast(`지난번 값으로 채웠습니다: ${got.join(" · ")}`)}}

/* ================= 휴대폰 연락처 가져오기 ================= */
// 연락처 파일 읽기·이름 칸 나누기 규칙은 lib/contacts-import.ts (window.ledgerTools)에 있다.
const VCF={rows:[]};
async function readVcfFile(file){
  const T=window.ledgerTools;if(!T){toast("연락처 가져오기를 준비하지 못했습니다. 새로고침해 주세요");return}
  let text="";try{text=await file.text()}catch(e){toast("파일을 읽지 못했습니다");return}
  const cards=T.parseVcf(text);
  if(!cards.length){toast("연락처 파일(.vcf)이 아닙니다");return}
  VCF.rows=T.buildImportRows(cards,{customers:S.customers,contracts:S.contracts});
  VCF.rows.forEach(r=>{if(r.photoFixContractId)r.pick=true}); // 사진이 빠진 계약은 처음부터 체크
  openSheet("휴대폰 연락처 가져오기",vcfBody(),{onSave:importVcf,saveLabel:"가져오기"});updVcfSum();
}
function vcfBody(){
  const rows=VCF.rows,ok=rows.filter(r=>r.parsed).length,old=rows.filter(r=>r.already).length;
  return`<div class="hint">연락처 ${rows.length}개 중 형식이 맞는 연락처 <b>${ok}개</b>를 찾았습니다${old?` (그중 ${old}개는 이미 가져온 연락처)`:""}. <b>가져오기</b>와 <b>완납</b> 체크를 확인해 주세요. 완납을 풀면 총금액이 "받을 잔금"으로 잡힙니다.</div>
  <div class="f" style="max-width:240px"><label for="vcfStore">어느 매장 계약으로 넣을까요?</label><select class="inp" id="vcfStore">${S.settings.stores.map(s=>`<option>${esc(s)}</option>`).join("")}</select></div>
  <div class="tablewrap"><table class="mini"><thead><tr><th>가져오기</th><th>완납</th><th>연락처 이름</th><th>계약월</th><th>지역</th><th class="r">총금액</th><th>전화</th><th>사진</th></tr></thead><tbody>
  ${rows.map((r,i)=>{const can=!!r.parsed&&!r.already,fix=!!r.photoFixContractId;const p=r.parsed;return`<tr class="${r.pick?"picked":""}"${can||fix?"":' style="opacity:.55"'}><td><input type="checkbox" data-vpick="${i}" aria-label="가져오기" ${r.pick?"checked":""} ${can||fix?"":"disabled"}></td>
   <td><input type="checkbox" data-vpaid="${i}" aria-label="완납" ${r.paid?"checked":""} ${can?"":"disabled"}></td>
   <td style="white-space:normal;min-width:150px">${esc(r.rawName||"(이름 없음)")}${fix?' <span class="pill warn">사진만 다시 올리기</span>':r.already?' <span class="pill">이미 있음</span>':!p?' <span class="pill tag">형식 다름</span>':""}</td>
   <td class="num">${p?`${p.year}.${p.month}`:""}</td><td>${p?esc(p.region):""}</td><td class="r num">${p?won(p.total):""}</td><td class="num">${esc(fmtPhone(r.phone))}</td><td>${r.photo?"있음":"-"}</td>
   </tr>`}).join("")}
  </tbody></table></div><div class="totline"><span id="vcfSum"></span></div>`;
}
function updVcfSum(){const el=$("#vcfSum");if(!el)return;const p=VCF.rows.filter(r=>r.pick&&r.parsed&&!r.already),fx=VCF.rows.filter(r=>r.pick&&r.photoFixContractId);
  const unpaid=p.filter(r=>!r.paid);el.innerHTML=`가져올 연락처 <b>${p.length}</b>개 · 사진 ${p.filter(r=>r.photo).length}장 · 잔금 남음 ${unpaid.length}건 (${won(unpaid.reduce((a,r)=>a+r.parsed.total,0))}원)${fx.length?` · 사진만 다시 올리기 ${fx.length}건`:""}`}
async function importVcf(){
  const T=window.ledgerTools,store=fv("vcfStore")||S.settings.stores[0];
  const rows=VCF.rows.filter(r=>r.pick&&r.parsed&&!r.already),fixes=VCF.rows.filter(r=>r.pick&&r.photoFixContractId);
  if(!rows.length&&!fixes.length){toast("가져올 연락처를 골라 주세요");return false}
  let n=0,ph=0,fail=0,phFail=0,fixed=0;
  // 계약서 사진 올리기 (한 번 실패하면 한 번 더 해 본다)
  const upPhoto=async r=>{for(let t=0;t<2;t++){try{const u=await assets.upload(T.base64ToBlob(r.photo.base64,r.photo.type),{type:r.photo.type});return{id:u.id,url:u.url,name:"계약서 사진."+(r.photo.type.split("/")[1]||"jpg"),type:u.contentType,size:u.sizeBytes}}catch(e){}}return null};
  // 이미 가져왔지만 사진이 빠진 계약: 사진만 붙인다
  for(const r of fixes){const c=S.contracts.find(x=>x.id===r.photoFixContractId);if(!c||!assets){phFail++;continue}
    const a=await upPhoto(r);if(!a){phFail++;continue}
    try{const o=clean(c);o.attachments=[...(o.attachments||[]),a];o.memo=String(o.memo||"").replace(" (계약서 사진을 못 올림)","");await save("contracts",o);r.photoFixContractId=undefined;fixed++}catch(e){phFail++}}
  for(const r of rows){
    try{
      toast(`가져오는 중… ${n+fail+1} / ${rows.length}`);
      const p=r.parsed,date=`${p.year}-${String(p.month).padStart(2,"0")}-01`;
      // 같은 전화번호 고객이 있으면 그 고객에 붙이고, 없으면 새로 만든다
      const found=r.phone&&S.customers.find(x=>String(x.phone||"").replace(/\D/g,"")===r.phone);
      const cust=found?clean(found):{name:T.customerNameFor(r),phone:fmtPhone(r.phone),address:p.region,source:"휴대폰 연락처",memo:"연락처 이름: "+r.rawName};
      if(!cust.address)cust.address=p.region;
      const saved=await save("customers",cust);
      const atts=[];let photoLost=false;
      if(r.photo&&assets){const a=await upPhoto(r);if(a){atts.push(a);ph++}else{phFail++;photoLost=true}}
      // 연락처에 있는 계약은 모두 배송이 끝난 계약 (25.12 잔금 남은 계약 포함, 2026-12-19 사장님 확인)
      const o={date,store,status:"배송완료",deliveryStatus:"완료",
        customerId:saved.id,customerName:saved.name,customerPhone:saved.phone,
        items:[{brand:"기타",name:"연락처에서 가져온 계약",qty:1,price:p.total,cost:0}],discount:0,deliveryFee:0,deliveryCost:0,
        payments:r.paid?[{kind:"잔금",amount:p.total,date,method:"",planned:false,memo:"연락처에서 가져올 때 완납 처리"}]:[],
        deliveryAddress:p.region,attachments:atts,memo:"휴대폰 연락처에서 가져옴: "+r.rawName+(photoLost?" (계약서 사진을 못 올림)":""),importKey:r.key};
      o.no=nextContractNo(date);
      try{await save("contracts",o)}
      catch(e){
        // 계약을 못 넣었으면, 이번에 새로 만든 고객도 지운다 (계약 없는 고객만 남지 않게)
        if(!found){try{await removeDoc("customers",saved.id)}catch(e2){}}
        throw e;
      }
      r.already=true;if(photoLost)r.photoFixContractId=o.id;n++;
    }catch(e){fail++}
  }
  toast(`${n}건을 가져왔습니다${ph?` (사진 ${ph}장)`:""}${fixed?` · 사진 ${fixed}장 다시 올림`:""}${fail?` · ${fail}건 실패`:""}${phFail?` · 사진 ${phFail}장 못 올림 — 같은 파일을 다시 올리면 사진만 다시 올릴 수 있습니다`:""}`);
}

/* ================= 내보내기/백업 ================= */
function csv(rows){return"﻿"+rows.map(r=>r.map(v=>{const s=String(v==null?"":v);return/[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s}).join(",")).join("\r\n")}
async function saveFile(filename,text,type){if(!downloads){toast("파일 저장을 쓸 수 없습니다");return}try{await downloads.save({filename,data:new Blob([text],{type})});toast("파일을 저장했습니다")}catch(e){toast(e&&e.code==="dismissed"||e&&e.code==="declined"?"저장을 취소했습니다":"저장하지 못했습니다")}}
function exportCsv(kind){const d=today();let rows;
  if(kind==="contracts"){rows=[["계약번호","계약일","매장","상태","고객명","연락처","주소","품목","브랜드","계약금액","할인","입금합계","잔금","배송일","배송시간","배송상태","배송기사","담당","메모"]];
    S.contracts.slice().sort((a,b)=>(a.date||"").localeCompare(b.date||"")).forEach(c=>{const k=calc(c),cu=custOf(c)||{};rows.push([c.no,c.date,c.store,c.status,cu.name||c.customerName,fmtPhone(cu.phone||c.customerPhone),c.deliveryAddress||cu.address,(c.items||[]).map(i=>`${i.name} x${i.qty} @${i.price}`).join(" / "),[...new Set((c.items||[]).map(i=>i.brand))].join("/"),k.total,num(c.discount),k.paid,k.balance,c.deliveryDate,c.deliveryTime,c.deliveryStatus,c.installer,c.staff,c.memo])})}
  else if(kind==="ledger"){rows=[["날짜","구분","매장","브랜드","거래처","항목","내용","금액","지급/입금","잔액","결제방법","증빙","메모"]];
    S.contracts.filter(c=>!isCancel(c)).forEach(c=>{const k=calc(c),cu=custOf(c)||{};rows.push([c.date,"계약매출",c.store,"","",c.no,`${cu.name||""} ${itemsSummary(c)}`,k.total,k.paid,k.balance,"","",""])});
    S.ledger.forEach(l=>{const k=ledCalc(l);rows.push([l.date,l.type,l.store,l.brand,vendorName(l.vendorId),l.category,l.title,k.amount,k.paid,k.due,l.method,l.tax,l.memo])});
    rows=[rows[0],...rows.slice(1).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]}
  else if(kind==="customers"){rows=[["이름","등급","연락처","추가연락처","주소","방문경로","관심품목","태그","다음연락일","계약수","총구매액","잔금","총마진","첫구매","최근구매","A/S진행","최근기록","메모"]];S.customers.forEach(cu=>{const st=custStats(cu);const lg=st.logs[0];rows.push([cu.name,st.grade,fmtPhone(cu.phone),cu.phone2,cu.address,cu.source,cu.interest,cu.tags,cu.nextContact,st.cs.length,st.tot,st.bal,st.mar,st.first,st.last,st.asOpen,lg?`${lg.date} ${lg.type} ${lg.text}`:"",cu.memo])})}
  else{rows=[["거래처명","종류","브랜드","담당자","연락처","사업자번호","계좌","주소","거래조건","거래합계","미지급","메모"]];S.vendors.forEach(v=>{const h=S.ledger.filter(l=>l.vendorId===v.id);rows.push([v.name,v.kind,v.brand,v.manager,fmtPhone(v.phone),v.bizNo,v.bank,v.address,v.terms,h.reduce((s,l)=>s+num(l.amount),0),h.reduce((s,l)=>s+Math.max(0,ledCalc(l).due),0),v.memo])})}
  const nm={contracts:"계약목록",ledger:"매입매출장부",customers:"고객목록",vendors:"거래처목록"}[kind];
  saveFile(`${S.settings.shop}_${nm}_${d}.csv`,csv(rows),"text/csv");
}
async function restore(file){try{const data=JSON.parse(await file.text());if(!data||data.app!=="furniture-ledger")throw 0;let n=0;
  for(const c of COLS){for(const o of (data[c]||[])){if(o&&o.id){await save(c,o);n++}}}
  if(data.settings)await saveSettings(data.settings);toast(`${n}건을 복원했습니다`)}catch(e){toast("이 앱의 백업 파일이 아닙니다")}}

/* ================= 이벤트 ================= */
document.addEventListener("click",async e=>{
  const t=e.target.closest("[data-drill],button,a,label,tr[data-open],tr[data-stock],tr[data-pkey],tr[data-rmonth],tr[data-mgm],tr[data-setday],[data-day],[data-go]");if(!t)return;
  if(t.dataset.drill){let spec;try{spec=JSON.parse(t.dataset.drill)}catch(err){return}const st=curStack();closeSheet(true);openDrill(spec,st);return}
  if(t.dataset.act==="back"){requestClose(false);return}
  if(t.dataset.pickcust){pickCust(t.dataset.pickcust);return}
  if(t.dataset.quick){quickAct(t.dataset.quick);return}
  if(t.dataset.hmore){const H=S.hmore||(S.hmore={});H[t.dataset.hmore]=!H[t.dataset.hmore];render();return}
  if(t.id==="pwChange"&&acct){openPwChange();return}
  if(t.id==="logoutAll"&&acct){logoutAll(t);return}
  if(t.id==="logoutMe"&&acct){t.disabled=true;await acct.signOut(false);return}
  if(t.dataset.qpay){const id=t.dataset.qpay;closeSheet(true);openPay(id);return}
  if(t.dataset.qdeliv){t.disabled=true;await quickDelivered(t.dataset.qdeliv);return}
  if(t.dataset.act==="closeall"){requestClose(true);return}
  if(t.dataset.act==="keep"){const f=$("#sheetRoot footer");if(f&&f.dataset.orig!=null){f.innerHTML=f.dataset.orig;delete f.dataset.orig;delete f.dataset.confirm}return}
  if(t.dataset.act==="discard"){closeSheet(t.dataset.all?true:undefined);return}
  if(t.id==="undoBtn"){const fn=toast.undo;toast.undo=null;$("#toastRoot").innerHTML="";if(fn)await fn();return}
  if(t.dataset.pick){const id=t.dataset.pick;SEL.ids.has(id)?SEL.ids.delete(id):SEL.ids.add(id);render();return}
  if(t.dataset.selmode){const c=t.dataset.selmode;if(SEL.on&&SEL.col===c){SEL.on=false}else{SEL.on=true;SEL.col=c}SEL.ids.clear();render();if(SEL.on)toast("항목을 눌러 선택한 뒤 아래 일괄 수정을 누르세요");return}
  if(t.dataset.selall){const all=VIS.ids.length&&VIS.ids.every(id=>SEL.ids.has(id));VIS.ids.forEach(id=>all?SEL.ids.delete(id):SEL.ids.add(id));render();return}
  if(t.dataset.bulk){SEL.col==="ledger"?openBulkLedger():openBulkContracts();return}
  if(t.dataset.grid){const st=curStack();if(sheetCtx)closeSheet(true);openGrid(t.dataset.grid==="nocost"?{m:F.mg.m,store:F.mg.store,noCost:1}:{m:F.month,store:F.store,brand:F.brand});setStack(st);return}
  if(t.id==="gNoCost"){GRID.spec.noCost=!GRID.spec.noCost;refreshGrid();return}
  if(t.id==="btnMobile"||t.id==="btnMobile2"){if(sheetCtx)closeSheet(true);openMobile();return}
  if(t.id==="copyLink"){try{await navigator.clipboard.writeText(APP_URL);toast("링크를 복사했습니다")}catch(err){const r=document.createRange();const n=$("#sbody .num");if(n){r.selectNodeContents(n);const s=getSelection();s.removeAllRanges();s.addRange(r)}toast("링크를 길게 눌러 복사하세요")}return}
  // 새로고침: 홈 화면 아이콘·바탕화면 앱처럼 브라우저 버튼이 안 보일 때도 최신 장부를 다시 불러온다. 입력 중인 창이 있으면 먼저 묻는다.
  if(t.id==="btnReload"){if(sheetCtx&&!confirm("입력 중인 내용이 저장되지 않을 수 있습니다. 새로고침할까요?"))return;location.reload();return}
  if(t.id==="btnSearch"){if(sheetCtx)closeSheet(true);openSearch();return}
  if(t.dataset.dup){const c=S.contracts.find(x=>x.id===t.dataset.dup);if(!c)return;closeSheet(true);const o=clean(c);openContract(null,{customerId:o.customerId,customerName:o.customerName,customerPhone:o.customerPhone,store:o.store,staff:o.staff,items:o.items,discount:o.discount});sheetCtx.dirty=true;toast("내용을 복사했습니다. 고친 뒤 저장하세요");return}
  if(t.dataset.rmonth){F.rmonth=t.dataset.rmonth;render();return}
  if(t.dataset.mgm){F.mg.m=t.dataset.mgm;render();return}
  if(t.dataset.mgby){F.mg.by=t.dataset.mgby;render();return}
  if(t.id==="installApp"&&desktopCap){desktopCap.install.request().then(async()=>{try{S.inst=await desktopCap.install.state()}catch(err){}render()}).catch(err=>toast("설치하지 못했습니다"+(err&&err.message?": "+err.message:"")));return}
  if(t.dataset.more){openMore();return}
  if(t.dataset.autobal){const b=$('[data-slot="잔금"] [data-s=amount]');if(b){b.dataset.auto="1";updateContractSum();if(sheetCtx)sheetCtx.dirty=true}return}
  if(t.dataset.jumppay){const g=$("#payGroup");if(g)g.scrollIntoView({behavior:"smooth",block:"start"});return}
  if(t.dataset.cf){F.cf=t.dataset.cf;if(route!=="customers")go("customers");else render();return}
  if(t.dataset.addlog){const tx=fv("lgText");if(!tx){toast("내용을 입력해 주세요");$("#lgText").focus();return}const ty=fv("lgType");draftLogs.push({id:uid(),date:fv("lgDate")||today(),type:ty,text:tx,asStatus:ty==="A/S"?fv("lgAs"):""});$("#lgText").value="";await persistLogs();return}
  if(t.dataset.rmlog!=null){draftLogs.splice(+t.dataset.rmlog,1);await persistLogs();return}
  if(t.dataset.ascycle!=null){const l=draftLogs[+t.dataset.ascycle];if(l){const seq=["접수","처리중","완료"];l.asStatus=seq[(seq.indexOf(l.asStatus||"접수")+1)%3]}await persistLogs();return}
  if(t.dataset.jumplog){const g=$("#logGroup");if(g){g.scrollIntoView({behavior:"smooth",block:"start"});const i=$("#lgText");i&&setTimeout(()=>i.focus(),300)}return}
  if(t.dataset.cview){F.cview=t.dataset.cview;try{localStorage.setItem("fl_cview",F.cview)}catch(err){}render();return}
  if(t.dataset.go&&sheetCtx&&t.closest(".morelist")){closeSheet(true)}
  if(t.dataset.dayshift!=null){const n=+t.dataset.dayshift;F.day=n===0?today():addDays(F.day,n);render();return}
  if(t.dataset.setday){F.day=t.dataset.setday;render();window.scrollTo(0,0);return}
  if(t.dataset.jump){const el=$("#"+t.dataset.jump);if(el)el.scrollIntoView({behavior:"smooth",block:"start"});return}
  if(t.id==="copyDay"){const txt=dayText(F.day,F.dstore);try{await navigator.clipboard.writeText(txt);toast("판매일보를 복사했습니다. 카톡에 붙여 넣으세요")}catch(err){openSheet("판매일보 텍스트",`<textarea class="inp" style="min-height:240px" readonly>${esc(txt)}</textarea><div class="hint">길게 눌러 전체 선택 후 복사하세요.</div>`,{})}return}
  if(t.dataset.newday){openContract(null,{date:F.day,store:F.dstore||S.settings.stores[0]});return}
  if(t.dataset.newout){openLedger(null,{date:F.day,type:"경비",store:F.dstore||""});return}
  if(t.id==="btnMobile3"){closeSheet(true);openMobile();return}
  if(t.dataset.go){if(t.dataset.rm){F.rmonth=t.dataset.rm;F.mg.m=t.dataset.rm}go(t.dataset.go);return}
  if(t.dataset.allmonths){F.month="";render();return}
  if(t.dataset.balfilter){F.onlyBal=true;F.month="";}
  if(t.dataset.copy!=null){e.stopPropagation();const v=fmtPhone(t.dataset.copy);try{await navigator.clipboard.writeText(v);toast("복사했습니다: "+v)}catch(err){toast(v)}return}
  if(t.dataset.open){const id=t.dataset.id;const st=curStack();if(sheetCtx)closeSheet(true);({contract:openContract,ledger:openLedger,vendor:openVendor,customer:openCustomer})[t.dataset.open](id);setStack(st);return}
  if(t.dataset.act==="close"){requestClose(false);return}
  if(t.dataset.act==="save"&&sheetCtx){t.disabled=true;const inConfirm=!!t.closest(".confirmbar");try{const r=await sheetCtx.onSave();if(r!==false)closeSheet();else{t.disabled=false;if(inConfirm&&sheetCtx&&sheetCtx.grid&&!sheetCtx.dirty)closeSheet()}}catch(err){t.disabled=false}return}
  if(t.dataset.act==="del"&&sheetCtx){if(!t.classList.contains("armed")){t.classList.add("armed");t.textContent="한 번 더 누르면 삭제";setTimeout(()=>{if(t.isConnected){t.classList.remove("armed");t.textContent="삭제"}},3500);return}
    const r=await sheetCtx.onDelete();if(r!==false)closeSheet();return}
  if(t.dataset.act==="pay"){openPay(t.dataset.id);return}
  if(t.dataset.act==="delivered"){const c=S.contracts.find(x=>x.id===t.dataset.id);if(!c)return;const o=clean(c);o.deliveryStatus="완료";if(!o.deliveryDate)o.deliveryDate=today();if(o.status==="계약")o.status="배송완료";await save("contracts",o);const b=calc(o).balance;toast(b>0?`배송완료 처리했습니다. 잔금 ${won(b)}원이 남아 있습니다`:"배송완료 처리했습니다");return}
  if(t.dataset.addline==="in"){const box=$("#inLines");box.insertAdjacentHTML("beforeend",inRow({brand:(readLines("#inLines .line").pop()||{}).brand}));const ins=$$(".line",box).pop().querySelector("[data-k=name]");ins&&ins.focus();updLedgerItems();return}
  if(t.dataset.stock){openStock(t.dataset.stock);return}
  if(t.dataset.hb){F.hb=t.dataset.hb;render();return}
  if(t.dataset.ht){F.ht=t.dataset.ht;render();return}
  if(t.dataset.hqin||t.dataset.hqetc){const b=t.dataset.hqin||t.dataset.hqetc,v=hqVendor(b);const etc=!!t.dataset.hqetc;const st=curStack();if(sheetCtx)closeSheet(true);
    openLedger(null,{type:"매입",category:etc?"비품 · 부자재":"상품매입",vendorId:v?v.id:"",brand:b,items:[{brand:b,dest:etc?"기타":"매장"}]});setStack(st);if(!etc){const fi=$("#attIn");if(fi)try{fi.click()}catch(err){}}return}
  if(t.dataset.sout){const st=curStack();if(sheetCtx)closeSheet(true);openStockOut(t.dataset.sout,t.dataset.key||"");setStack(st);return}
  if(t.dataset.rmxout){const key=t.dataset.key;await saveSettings({stockOuts:(S.settings.stockOuts||[]).filter(x=>x.id!==t.dataset.rmxout)});toast("출고 기록을 지웠습니다");if(key&&sheetCtx){const st=curStack();closeSheet(true);openStock(key);setStack(st)}return}
  if(t.dataset.hqcfg){openHqCfg(t.dataset.hqcfg);return}
  if(t.dataset.pricenew){openPrice(t.dataset.pricenew);return}
  if(t.dataset.price!=null&&t.dataset.pkey){openPrice(F.hb,t.dataset.price,t.dataset.pkey);return}
  if(t.dataset.dcnew){openDc(t.dataset.dcnew);return}
  if(t.dataset.dc){openDc(F.hb,t.dataset.dc);return}
  if(t.dataset.sstore!=null){F.sstore=t.dataset.sstore;render();return}
  if(t.dataset.smove){const key=t.dataset.smove;const r=stockData().get(key);if(!r)return;const from=fv("mvFrom"),to=fv("mvTo"),q=parseInt(String(fv("mvQty")).replace(/[^\d]/g,""),10)||0;
    if(from===to){toast("보낸 매장과 받은 매장을 다르게 고르세요");return}if(q<=0){toast("수량을 입력해 주세요");return}
    await saveSettings({stockMoves:[...(S.settings.stockMoves||[]),{id:uid(),date:fv("mvDate")||today(),key,brand:r.brand,name:r.name,from,to,qty:q}]});
    toast(`${from} → ${to} ${q}개 이동을 기록했습니다`);const st=curStack();closeSheet(true);openStock(key);setStack(st);return}
  if(t.dataset.rmmove){const key=t.dataset.key;await saveSettings({stockMoves:(S.settings.stockMoves||[]).filter(x=>x.id!==t.dataset.rmmove)});toast("이동 기록을 지웠습니다");const st=curStack();closeSheet(true);openStock(key);setStack(st);return}
  if(t.id==="fSonly"){F.sonly=!F.sonly;render();return}
  if(t.dataset.addline){const box=$(t.dataset.addline==="item"?"#itemLines":"#payLines");box.insertAdjacentHTML("beforeend",t.dataset.addline==="item"?itemRow({brand:(readLines("#itemLines .line").pop()||{}).brand}):payRow({kind:$$("#payLines .line").length?"잔금":"계약금"}));const ins=$$(".line",box).pop().querySelector(t.dataset.addline==="item"?"[data-k=name]":"[data-k=amount]");ins&&ins.focus();updateContractSum();return}
  if(t.hasAttribute("data-rmline")){const inL=t.closest("#inLines");t.closest(".line").remove();if(inL)updLedgerItems();else updateContractSum();return}
  if(t.dataset.rmatt!=null){e.preventDefault();draftAtt.splice(+t.dataset.rmatt,1);$("#atts").outerHTML=attHTML();return}
  if(t.dataset.stmtnew){const st=curStack();closeSheet(true);openLedger(null,{vendorId:t.dataset.stmtnew,type:"매입",category:"상품매입"});setStack(st);const fi=$("#attIn");if(fi)try{fi.click()}catch(err){}return}
  if(t.dataset.vtab){const A=t.dataset.vtab==="a";const x=$("#vtA"),y=$("#vtB");if(x)x.hidden=!A;if(y)y.hidden=A;$$("[data-vtab]").forEach(b=>b.setAttribute("aria-pressed",b===t));return}
  if(t.dataset.evf!=null){const f=t.dataset.evf;$$("#evBox .ev").forEach(e=>e.hidden=!!f&&e.dataset.g!==f);$$("[data-evf]").forEach(b=>b.setAttribute("aria-pressed",b===t));return}
  if(t.dataset.rmpay!=null){e.preventDefault();const x=draftPay.splice(+t.dataset.rmpay,1)[0];if(x){const pd=$("#lPaid");pd.value=won(Math.max(0,num(pd.value)-num(x.amount)));updLedgerDue()}$("#plog").outerHTML=plogHTML();if(sheetCtx)sheetCtx.dirty=true;return}
  if(t.dataset.vpay){const st=curStack();if(sheetCtx)closeSheet(true);openVendorPay(t.dataset.vpay);setStack(st);return}
  if(t.dataset.vin){const st=curStack();closeSheet(true);openVendorIn(t.dataset.vin);setStack(st);return}
  if(t.id==="fVdue"){F.vdue=!F.vdue;render();return}
  if(t.id==="fMall"){F.mall=!F.mall;render();return}
  if(t.dataset.newledger){const st=curStack();closeSheet(true);openLedger(null,{vendorId:t.dataset.newledger});setStack(st);return}
  if(t.dataset.newcontract){const st=curStack();closeSheet(true);openContract(null,{customerId:t.dataset.newcontract});setStack(st);return}
  if(t.id==="paidAll"){$("#lPaid").value=$("#lAmt").value;updLedgerDue();return}
  if(t.dataset.cal!=null){const d=+t.dataset.cal;if(d===0){F.calMonth=today().slice(0,7);F.calDay=today()}else{const[y,m]=F.calMonth.split("-").map(Number);const x=new Date(y,m-1+d,1);F.calMonth=x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0")}render();return}
  if(t.dataset.day!=null){F.calDay=F.calDay===t.dataset.day?"":t.dataset.day;render();return}
  if(t.dataset.dview){F.dview=t.dataset.dview;F.calDay="";render();return}
  if(t.id==="fBal"){F.onlyBal=!F.onlyBal;render();return}
  if(t.id==="fDue"){F.onlyDue=!F.onlyDue;render();return}
  if(t.dataset.exp){exportCsv(t.dataset.exp);return}
  if(t.dataset.rexp){exportReport(t.dataset.rexp);return}
  if(t.dataset.rtab){F.rtab=t.dataset.rtab;render();return}
  if(t.id==="backup"){const data={app:"furniture-ledger",version:1,exportedAt:new Date().toISOString(),settings:S.settings};COLS.forEach(c=>data[c]=S[c]);saveFile(`${S.settings.shop}_전체백업_${today()}.json`,JSON.stringify(data),"application/json");return}
  if(t.id==="saveSetup"){const L=id=>fv(id).split(/\n/).map(s=>s.trim()).filter(Boolean);const stores=L("sStores"),brands=L("sBrands");if(!stores.length||!brands.length){toast("매장과 브랜드를 하나 이상 입력해 주세요");return}
    await saveSettings({shop:fv("sShop")||"통합대장",stores,brands,methods:L("sMethods").length?L("sMethods"):DEFAULT_SETTINGS.methods,vendorKinds:L("sVK").length?L("sVK"):DEFAULT_SETTINGS.vendorKinds,expenseKinds:L("sEK").length?L("sEK"):DEFAULT_SETTINGS.expenseKinds});toast("설정을 저장했습니다");return}
  if(t.id==="clearSamples"){if(!t.classList.contains("armed")){t.classList.add("armed");t.textContent="한 번 더 누르면 예시 데이터를 지웁니다";return}
    for(const c of COLS){for(const o of S[c].filter(x=>x.sample))await removeDoc(c,o.id)}toast("예시 데이터를 지웠습니다");return}
  if(t.id==="fab"){({hq:()=>{const v=hqVendor(F.hb||S.settings.brands[0]);openLedger(null,{type:"매입",category:"상품매입",vendorId:v?v.id:"",brand:F.hb||S.settings.brands[0]})},stock:()=>openLedger(null,{type:"매입",category:"상품매입"}),money:()=>openContract(),home:()=>openContract(),contracts:()=>openContract(),delivery:()=>openContract(),ledger:()=>openLedger(),vendors:()=>openVendor(),customers:()=>openCustomer()})[route]?.();return}
  if(t.id==="btnSetup"){go("setup");return}
  if(t.dataset.balfilter){go("contracts");e.preventDefault();return}
});
document.addEventListener("input",e=>{const t=e.target;
  if(t.hasAttribute("data-money")){const p=t.selectionStart,len=t.value.length;const n=num(t.value);t.value=t.value.replace(/[^\d]/g,"")?won(n):"";try{const np=Math.max(0,p+(t.value.length-len));t.setSelectionRange(np,np)}catch(err){}}
  if(t.dataset&&t.dataset.s==="amount"&&t.closest('[data-slot="잔금"]'))t.dataset.auto="0";
  if(t.dataset&&t.dataset.s==="rcv"&&t.checked){const d=t.closest(".slot").querySelector("[data-s=date]");if(d&&!d.value)d.value=today()}
  if(t.closest("#itemLines,#payLines,#paySlots")||t.id==="cDisc"||t.id==="dFee"||t.id==="dCost")updateContractSum();
  if(t.id==="lAmt"){t.dataset.auto="0"}
  if(t.id==="xoN")stockOutInfo();
  if(t.closest&&t.closest("#inLines")){if(t.dataset.k==="cost")t.dataset.auto="0";if(t.dataset.k==="list"||t.dataset.k==="dcRate"||t.dataset.k==="dcAmt"){const c=t.closest(".line").querySelector("[data-k=cost]");if(c)c.dataset.auto="1"}if(t.dataset.k==="name")fillFromPrice(t.closest(".line"));updLedgerItems()}
  if(t.id==="lAmt"||t.id==="lPaid")updLedgerDue();
  if(t.id==="gsq"){$("#gsr").innerHTML=searchHTML(t.value);return}
  if(t.dataset.g){const key=t.dataset.g;const[cid,ix,k]=key.split("|");const c=S.contracts.find(x=>x.id===cid);const it=c&&c.items&&c.items[+ix]||{};
    const val=(k==="name"||k==="brand")?t.value:num(t.value);const orig=(k==="name"||k==="brand")?(it[k]||""):num(it[k]);
    if(String(val)===String(orig))delete GRID.edits[key];else GRID.edits[key]=val;
    const rk=cid+"|"+ix;const tr=t.closest("tr");if(tr)tr.classList.toggle("changed",["brand","name","qty","price","cost"].some(f=>GRID.edits[rk+"|"+f]!=null));
    const p=num(gv(c,ix,"price",it.price)),co=num(gv(c,ix,"cost",it.cost));const rc=tr&&tr.querySelector("[data-rate]");if(rc){const r=p?(p-co)/p*100:0;rc.textContent=co>0&&p?pct(r):"-";rc.style.color=rateColor(r,co>0)}
    if(sheetCtx)sheetCtx.dirty=Object.keys(GRID.edits).length>0;return}
  if(sheetCtx&&t.closest("#sbody")&&!/^(gM|gStore|gBrand)$/.test(t.id))sheetCtx.dirty=true;
  if(t.id==="fQ"){F.q=t.value;render()}if(t.id==="fVq"){F.vq=t.value;render()}if(t.id==="fMq"){F.mq=t.value;render()}if(t.id==="fSq"){F.sq=t.value;render()}if(t.id==="fCq"){F.cq=t.value;render()}
  if(t.id==="qSearch"){const l=$("#qList");if(l)l.innerHTML=quickListHTML(Q.mode,t.value)}
  if(t.id==="cName"||(t.id==="cPhone"&&t.value.replace(/\D/g,"").length<10))showCustSug(t.value);
});
document.addEventListener("change",e=>{const t=e.target;
  if(t.dataset&&t.dataset.k==="name"&&t.closest("#itemLines"))fillItemPrice(t.closest(".line"));
  if(t.id==="lVat")updLedgerItems();
  if(t.id==="xoB")stockOutInfo();
  if(t.dataset&&t.dataset.k==="dest"){const c=t.closest(".line").querySelector(".icust");if(c)c.hidden=t.value!=="고객"}
  if(t.id==="gM"){GRID.spec.m=t.value;refreshGrid();return}if(t.id==="gStore"){GRID.spec.store=t.value;refreshGrid();return}if(t.id==="gBrand"){GRID.spec.brand=t.value;refreshGrid();return}
  if(t.dataset&&t.dataset.g&&t.tagName==="SELECT")return;
  if(t.id==="fDay"&&t.value){F.day=t.value;render();return}if(t.id==="fDStore"){F.dstore=t.value;render();return}
  if(t.id==="fCsort"){F.csort=t.value;render();return}
  if(t.id==="fMgMonth"){F.mg.m=t.value;render()}if(t.id==="fMgStore"){F.mg.store=t.value;render()}
  if(t.id==="fRMonth"){F.rmonth=t.value;render()}if(t.id==="fRStore"){F.rstore=t.value;render()}if(t.id==="fRBrand"){F.rbrand=t.value;render()}
  if(t.id==="fMonth"){F.month=t.value;render()}if(t.id==="fStore"){F.store=t.value;render()}if(t.id==="fBrand"){F.brand=t.value;render()}if(t.id==="fStatus"){F.status=t.value;render()}if(t.id==="fLtype"){F.ltype=t.value;render()}if(t.id==="fLvendor"){F.lvendor=t.value;render()}if(t.id==="fMm"){F.mm=t.value;render()}if(t.id==="fSm"){F.sm=t.value;render()}if(t.id==="fHy"){F.hy=t.value;render()}if(t.id==="fSbrand"){F.sbrand=t.value;render()}if(t.id==="lType"){const g=$("#inGroup");if(g)g.hidden=t.value!=="매입"}
  if(t.id==="attIn"&&t.files.length){addFiles(Array.from(t.files));}
  if(t.id==="restore"&&t.files[0])restore(t.files[0]);
  if(t.id==="vcfIn"&&t.files[0]){readVcfFile(t.files[0]);t.value="";return}
  if(t.dataset.vpick!=null){const r=VCF.rows[+t.dataset.vpick];if(r){r.pick=t.checked;const tr=t.closest("tr");if(tr)tr.classList.toggle("picked",t.checked)}updVcfSum();return}
  if(t.dataset.vpaid!=null){const r=VCF.rows[+t.dataset.vpaid];if(r)r.paid=t.checked;updVcfSum();return}
  if(t.id==="cPhone"){const d=t.value.replace(/\D/g,"");const m=S.customers.find(x=>String(x.phone||"").replace(/\D/g,"")===d);t.value=fmtPhone(t.value);if(m){if(!fv("cName"))$("#cName").value=m.name||"";if(!fv("cAddr"))$("#cAddr").value=m.address||"";toast(`기존 고객 ${m.name||""}님과 연결됩니다`)}}
});
document.addEventListener("keydown",e=>{
  const mod=e.metaKey||e.ctrlKey,typing=/^(INPUT|TEXTAREA|SELECT)$/.test((e.target&&e.target.tagName)||"");
  if(e.key==="Escape"&&sheetCtx){requestClose(false);return}
  if(mod&&(e.key==="s"||e.key==="S")&&sheetCtx&&sheetCtx.onSave){e.preventDefault();const b=$("#sheetRoot [data-act=save]");b&&!b.disabled&&b.click();return}
  if((mod&&(e.key==="k"||e.key==="K"))||(e.key==="/"&&!typing&&!sheetCtx)){e.preventDefault();if(sheetCtx)closeSheet(true);openSearch();return}
  if(e.key==="Enter"&&e.target.dataset&&e.target.dataset.g){e.preventDefault();const[cid,ix,k]=e.target.dataset.g.split("|");const all=$$("#sbody [data-g$='|"+k+"']");const i=all.indexOf(e.target);if(all[i+1]){all[i+1].focus();all[i+1].select&&all[i+1].select()}return}
  if((e.key==="Enter"||e.key===" ")&&e.target.matches&&e.target.matches("[data-drill]:not(button),tr[data-open],tr[data-stock],tr[data-pkey],tr[data-rmonth],tr[data-setday],tr[data-mgm]")){e.preventDefault();e.target.click()}});
document.addEventListener("click",e=>{if(e.target.id==="scrim")requestClose(false)});

readRoute();initStore();
})();
