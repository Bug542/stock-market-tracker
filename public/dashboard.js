"use strict";
(() => {
  const $=id=>document.getElementById(id);
  const defaults=["NVDA","GME","TSLA","AAPL"];
  const valid=s=>typeof s==="string" && /^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/.test(s);
  function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
  function write(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{}}
  const stored=read("market-pro-watchlist",defaults);
  let symbols=Array.isArray(stored)?[...new Set(stored.filter(valid))].slice(0,12):defaults.slice();
  const cache=new Map();
  let revision=0, marketRevision=0;
  const overview=[["^GSPC","S&P 500"],["^IXIC","NASDAQ"],["^DJI","DOW JONES"]];
  const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
  const price=q=>Number.isFinite(q?.price)?new Intl.NumberFormat("en-US",{maximumFractionDigits:2,minimumFractionDigits:2}).format(q.price):"—";
  const change=q=>Number.isFinite(q?.changePercent)?(q.changePercent>0?"+":"")+q.changePercent.toFixed(2)+"%":"—";
  const tone=q=>q?.changePercent>0?"positive":q?.changePercent<0?"negative":"neutral";
  function select(symbol){$("stockInput").value=symbol;$("stockSearchForm").requestSubmit();$("charts").scrollIntoView({block:"start",behavior:"smooth"});}
  async function json(url){const r=await fetch(url,{headers:{Accept:"application/json"}});if(!r.ok)throw Error("Data unavailable");return r.json();}
  async function quote(symbol){const q=await json("/api/quote?symbol="+encodeURIComponent(symbol));cache.set(symbol,q);return q;}
  function spark(values,q){
    const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
    svg.setAttribute("viewBox","0 0 140 36");svg.setAttribute("aria-hidden","true");svg.classList.add("sparkline");
    const good=values.filter(Number.isFinite);
    if(good.length<2)return svg;
    const lo=Math.min(...good),hi=Math.max(...good),span=hi-lo||1;
    const line=document.createElementNS(ns,"polyline");
    line.setAttribute("points",good.map((v,i)=>(2+i*136/(good.length-1))+","+(hi===lo?18:32-(v-lo)*28/span)).join(" "));
    line.setAttribute("fill","none");line.setAttribute("stroke",q?.changePercent<0?"#fb7185":"#34d399");line.setAttribute("stroke-width","1.8");line.setAttribute("stroke-linejoin","round");svg.append(line);return svg;
  }
  async function loadOverview(){
    const id=++marketRevision, root=$("marketCards");root.replaceChildren();root.setAttribute("aria-busy","true");
    const cards=overview.map(([symbol,name])=>{
      const b=node("button","market-card");b.type="button";b.addEventListener("click",()=>select(symbol));
      const label=node("span","eyebrow",name),value=node("strong","market-value","—"),delta=node("span","market-change","Loading…");
      b.append(label,value,delta);root.append(b);return {symbol,b,value,delta};
    });
    for(const item of cards){
      if(id!==marketRevision)return;
      try{const q=await quote(item.symbol);if(id!==marketRevision)return;item.value.textContent=price(q);item.delta.textContent=change(q);item.delta.className="market-change "+tone(q);
        try{const h=await json("/api/history?symbol="+encodeURIComponent(item.symbol)+"&range=1d&interval=5m");if(id!==marketRevision)return;item.b.append(spark(h.prices.map(p=>p.close),q));}catch{}
      }catch{if(id===marketRevision)item.delta.textContent="Unavailable";}
    }
    if(id===marketRevision)root.setAttribute("aria-busy","false");
  }
  function syncStar(){
    const symbol=$("stockSymbol").textContent.trim(),b=$("saveSymbol"),saved=symbols.includes(symbol);
    b.disabled=!valid(symbol)||symbol==="---";b.textContent=saved?"★":"☆";b.setAttribute("aria-pressed",String(saved));b.setAttribute("aria-label",saved?"Remove selected stock from watchlist":"Add selected stock to watchlist");b.title=b.getAttribute("aria-label");
    $("symbolMark").textContent=b.disabled?"—":symbol.replace(/[^A-Z0-9]/g,"").slice(0,2)||"•";
  }
  function renderRows(){
    const root=$("watchlistRows");root.replaceChildren();
    if(!symbols.length)root.append(node("p","watchlist-note","No saved symbols. Add one above."));
    for(const symbol of symbols){
      const q=cache.get(symbol),row=node("div","watch-row"),open=node("button","watch-open");open.type="button";open.addEventListener("click",()=>select(symbol));
      const mark=node("span","watch-mark",symbol.replace(/[^A-Z0-9]/g,"").slice(0,2)||"•");
      const identity=node("span","watch-identity");identity.append(node("strong","",symbol),node("small","",q?.name||""));
      const metrics=node("span","watch-metrics");metrics.append(node("strong","",q?price(q)+" "+q.currency:"—"),node("small",tone(q),q?change(q):"—"));
      open.append(mark,identity,metrics);
      const remove=node("button","remove-watch","×");remove.type="button";remove.setAttribute("aria-label","Remove "+symbol);remove.addEventListener("click",()=>save(symbols.filter(s=>s!==symbol)));
      row.append(open,remove);root.append(row);
    }
    syncStar();
  }
  async function loadWatchlist(){
    const id=++revision;renderRows();$("watchlistStatus").textContent=symbols.length?"Updating quotes…":"";
    let failed=0;
    for(const symbol of [...symbols]){
      if(id!==revision)return;
      try{await quote(symbol);}catch{cache.delete(symbol);failed++;}
      if(id===revision)renderRows();
    }
    if(id===revision)$("watchlistStatus").textContent=failed?failed+" quote(s) unavailable. Refresh to retry.":"";
  }
  function save(next){symbols=next;write("market-pro-watchlist",symbols);loadWatchlist();}
  function add(symbol){
    if(!valid(symbol)){ $("watchlistStatus").textContent="Enter a valid ticker symbol.";return false;}
    if(symbols.includes(symbol)){ $("watchlistStatus").textContent="Already on your watchlist.";return false;}
    if(symbols.length>=12){ $("watchlistStatus").textContent="Watchlist limit: 12 symbols.";return false;}
    save([...symbols,symbol]);return true;
  }
  $("watchlistForm").addEventListener("submit",e=>{e.preventDefault();if(add($("watchlistInput").value.trim().toUpperCase()))$("watchlistInput").value="";});
  $("saveSymbol").addEventListener("click",()=>{const s=$("stockSymbol").textContent.trim();if(symbols.includes(s))save(symbols.filter(x=>x!==s));else add(s);});
  new MutationObserver(syncStar).observe($("stockSymbol"),{childList:true,characterData:true,subtree:true});
  document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();$("stockInput").focus();$("stockInput").select();}});
  $("collapseWatchlist").addEventListener("click",()=>{const b=$("collapseWatchlist"),body=$("watchlistBody");body.hidden=!body.hidden;b.textContent=body.hidden?"+":"−";b.setAttribute("aria-expanded",String(!body.hidden));b.setAttribute("aria-label",body.hidden?"Expand watchlist":"Collapse watchlist");b.title=b.getAttribute("aria-label");});
  const full=$("fullscreenChart"),chart=$("charts");
  function fullState(){const on=document.fullscreenElement===chart||chart.classList.contains("expanded-chart");full.setAttribute("aria-label",on?"Exit expanded chart":"Expand chart");full.title=full.getAttribute("aria-label");full.textContent=on?"×":"⛶";}
  full.addEventListener("click",async()=>{if(document.fullscreenElement===chart){await document.exitFullscreen();return;}if(chart.classList.contains("expanded-chart")){chart.classList.remove("expanded-chart");fullState();return;}try{if(!chart.requestFullscreen)throw Error();await chart.requestFullscreen();}catch{chart.classList.add("expanded-chart");fullState();}});
  document.addEventListener("fullscreenchange",fullState);document.addEventListener("keydown",e=>{if(e.key==="Escape"&&chart.classList.contains("expanded-chart")){chart.classList.remove("expanded-chart");fullState();}});
  const dialog=$("settingsDialog"),settings=read("market-pro-settings",{});
  function applySettings(){const o=$("showOverview").checked,w=$("showWatchlist").checked;$("overview").hidden=!o;$("watchlist").hidden=!w;$("workspace").classList.toggle("no-watchlist",!w);write("market-pro-settings",{overview:o,watchlist:w});}
  $("showOverview").checked=settings?.overview!==false;$("showWatchlist").checked=settings?.watchlist!==false;
  $("showOverview").addEventListener("change",applySettings);$("showWatchlist").addEventListener("change",applySettings);
  $("settingsButton").addEventListener("click",()=>dialog.showModal());$("closeSettings").addEventListener("click",()=>dialog.close());
  $("refreshDashboard").addEventListener("click",()=>{loadOverview();loadWatchlist();});
  applySettings();renderRows();loadOverview();loadWatchlist();
})();
