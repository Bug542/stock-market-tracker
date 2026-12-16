"use strict";

const searchForm = document.getElementById("stockSearchForm");
const stockInput = document.getElementById("stockInput");
const searchButton = document.getElementById("searchButton");
const searchStatus = document.getElementById("searchStatus");
const searchError = document.getElementById("searchError");
const stockCard = document.getElementById("stockCard");
const stockSymbol = document.getElementById("stockSymbol");
const stockName = document.getElementById("stockName");
const stockPrice = document.getElementById("stockPrice");
const stockChange = document.getElementById("stockChange");
const stockVolume = document.getElementById("stockVolume");
const stockExchange = document.getElementById("stockExchange");
const stockMetadata = document.getElementById("stockMetadata");
const stockSource = document.getElementById("stockSource");
const stockAsOf = document.getElementById("stockAsOf");
const tickerPattern = /^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/;

let requestId = 0;
let activeController = null;
let chartController = null;
let chartRequestId = 0;
let chartSymbol = "";
let chartRange = "1mo";
const intervalSelect = document.getElementById("chartInterval");
const readout = document.getElementById("chartReadout");
const tech = new Set();
const intervalOptions = {"1d":["1m","5m","15m","60m"],"5d":["5m","15m","60m","1d"],"1mo":["5m","15m","60m","1d"],"3mo":["60m","1d"]};
const defaultIntervals = {"1d":"5m","5d":"15m","1mo":"1d","3mo":"1d"};
function syncIntervals() {
  for (const option of intervalSelect.options) option.disabled = !intervalOptions[chartRange].includes(option.value);
  if (!intervalOptions[chartRange].includes(intervalSelect.value)) intervalSelect.value = defaultIntervals[chartRange];
}
syncIntervals();
let chartType = "line";
let chartData = null;
let showSma = false;
let showLevels = true;

const priceChart = document.getElementById("priceChart");
const chartStatus = document.getElementById("chartStatus");
const rangeButtons = document.querySelectorAll(".range-button");
const typeButtons = document.querySelectorAll(".chart-type-button");
const chartFootnote = document.getElementById("chartFootnote");
const smaToggle = document.getElementById("smaToggle");
const levelsToggle = document.getElementById("levelsToggle");
const supportLevel = document.getElementById("supportLevel");
const resistanceLevel = document.getElementById("resistanceLevel");

function clearLevels() {
  supportLevel.textContent = "---";
  resistanceLevel.textContent = "---";
}

function renderChart(prices, symbol, currency, movingAverage = []) {
  const interval = chartData?.interval || ({ "1d": "5m", "5d": "15m" }[chartRange] || "1d");
  const intraday = interval !== "1d";
  const barLabel = ({"1m":"1-minute","5m":"5-minute","15m":"15-minute","60m":"hourly","1d":"daily"})[interval] || interval;
  const axisFormatter = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric",
    ...(intraday ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}) });
  const levels = calculateLevels(prices);
  supportLevel.textContent = formatMoney(levels.support, currency);
  resistanceLevel.textContent = formatMoney(levels.resistance, currency);
  const visibleLevels = showLevels ? Object.values(levels).filter(Number.isFinite) : [];
  const candles = chartType === "candles";
  const points = candles ? prices.filter(p => [p.open, p.high, p.low, p.close].every(Number.isFinite) &&
    p.low >= 0 && p.high >= Math.max(p.open, p.close) && p.low <= Math.min(p.open, p.close)) : prices;
  if (points.length < (candles ? 1 : 2)) {
    priceChart.replaceChildren();
    chartStatus.textContent = candles
      ? "No complete open/high/low/close prices are available. Try Line view."
      : "Not enough data to draw the price chart.";
    return;
  }
  const width = 800, height = 320, padX = 62, padY = 32;
  const dataByDate = new Map((chartData?.indicators || []).map(p => [p.date,p]));
  const vwap = points.map(p=>dataByDate.get(p.date)?.vwap ?? null);
  const rsi = points.map(p=>dataByDate.get(p.date)?.rsi ?? null);
  const macd = points.map(p=>dataByDate.get(p.date)?.macd ?? null);
  const signal = points.map(p=>dataByDate.get(p.date)?.signal ?? null);
  const histogram = points.map(p=>dataByDate.get(p.date)?.histogram ?? null);
  const volumeTop=320, volumeBottom=405;
  const rsiTop=425, rsiBottom=515;
  const macdTop=tech.has("rsi")?535:425, macdBottom=macdTop+105;
  const panelBottom=tech.has("macd")?macdBottom:tech.has("rsi")?rsiBottom:volumeBottom;
  const totalHeight=panelBottom+26;
  const averagesByDate = new Map(
    movingAverage.filter(point => point && typeof point.date === "string" &&
      Number.isFinite(point.average) && point.average >= 0)
      .map(point => [point.date, point.average])
  );
  const smaValues = points.map(point => averagesByDate.get(point.date) ?? null);
  const visibleAverages = showSma ? smaValues.filter(Number.isFinite) : [];
  const values = (candles ? points.flatMap(p => [p.low, p.high]) : points.map(p => p.close))
    .concat(visibleAverages, visibleLevels, tech.has("vwap") ? vwap.filter(Number.isFinite) : []);
  const low = Math.min(...values), high = Math.max(...values);
  const span = Math.max(high - low, high * 0.01, 0.01);
  const min = Math.max(0, low - span * 0.12), max = high + span * 0.12;
  const x = i => padX + ((i + 0.5) / points.length) * (width - 2 * padX);
  const y = value => padY + (1 - (value - min) / (max - min)) * (height - 2 * padY);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 800 " + totalHeight);
  svg.setAttribute("tabindex","0");
  svg.setAttribute("aria-describedby","chartReadout");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", symbol + (" " + barLabel + (candles ? " candlestick chart" : " closing price chart")) +
    " from " + points[0].date + " to " + points.at(-1).date);
  function element(tag, attributes, label, parent = svg) {
    const node = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    if (label !== undefined) node.textContent = label;
    parent.appendChild(node);
    return node;
  }
  for (let i = 0; i <= 4; i++) {
    const value = min + (max - min) * (i / 4);
    const yy = y(value);
    element("line", { x1: padX, x2: width-padX, y1: yy, y2: yy, stroke: "#334155", "stroke-width": 1 });
    element("text", { x: padX-8, y: yy+4, "text-anchor": "end", fill: "#cbd5e1", "font-size": 12 }, value.toFixed(2));
  }
  if (candles) {
    const candleWidth = Math.max(0.8, Math.min(18, ((width - 2 * padX) / points.length) * 0.65));
    points.forEach((p, i) => {
      const center = x(i);
      const color = p.close >= p.open ? "#4ade80" : "#f87171";
      const group = element("g", {});
      element("title", {}, p.date + " | Open: " + p.open.toFixed(2) +
        " | High: " + p.high.toFixed(2) + " | Low: " + p.low.toFixed(2) +
        " | Close: " + p.close.toFixed(2) + " " + currency, group);
      element("line", { x1: center, x2: center, y1: y(p.high), y2: y(p.low),
        stroke: color, "stroke-width": Math.min(1.5, candleWidth) }, undefined, group);
      element("rect", { x: center - candleWidth / 2, y: Math.min(y(p.open), y(p.close)),
        width: candleWidth, height: Math.max(1, Math.abs(y(p.open) - y(p.close))),
        fill: color, rx: 1 }, undefined, group);
    });
  } else {
    const defs = element("defs", {});
    const gradient = element("linearGradient", { id: "priceFill", x1: "0", y1: "0", x2: "0", y2: "1" }, undefined, defs);
    element("stop", { offset: "0%", "stop-color": "#38bdf8", "stop-opacity": ".24" }, undefined, gradient);
    element("stop", { offset: "100%", "stop-color": "#38bdf8", "stop-opacity": "0" }, undefined, gradient);
    const area = points.map((p, i) => x(i).toFixed(1) + "," + y(p.close).toFixed(1)).join(" ");
    element("polygon", { points: x(0) + "," + (height-padY) + " " + area + " " + x(points.length-1) + "," + (height-padY), fill: "url(#priceFill)" });
    element("polyline", {
      points: points.map((p, i) => x(i).toFixed(1) + "," + y(p.close).toFixed(1)).join(" "),
      fill: "none", stroke: "#38bdf8", "stroke-width": 3, "stroke-linejoin": "round",
      "stroke-linecap": "round"
    });
  }
  if (showSma && visibleAverages.length) {
    // Keep gaps from missing averages disconnected, rather than drawing through them.
    let segment = [];
    function drawSegment() {
      if (segment.length >= 2) {
        element("polyline", {
          points: segment.map(({ index, value }) => x(index).toFixed(1) + "," + y(value).toFixed(1)).join(" "),
          fill: "none", stroke: "#fbbf24", "stroke-width": 3,
          "stroke-linecap": "round", "stroke-linejoin": "round"
        });
      } else if (segment.length === 1) {
        element("circle", {
          cx: x(segment[0].index), cy: y(segment[0].value), r: 3, fill: "#fbbf24"
        });
      }
      segment = [];
    }
    smaValues.forEach((value, index) => {
      if (Number.isFinite(value)) segment.push({ index, value });
      else drawSegment();
    });
    drawSegment();
  }
  if (showLevels) {
    for (const [name, value, color] of [
      ["Support", levels.support, "#4ade80"],
      ["Resistance", levels.resistance, "#f87171"]
    ]) {
      if (!Number.isFinite(value)) continue;
      const yy = y(value);
      element("line", { x1: padX, x2: width-padX, y1: yy, y2: yy,
        stroke: color, "stroke-width": 2, "stroke-dasharray": "7 5" });
      element("text", { x: width-padX-4, y: yy-5, "text-anchor": "end",
        fill: color, "font-size": 12 }, name + " " + value.toFixed(2));
    }
  }
  function trace(series, scale, color, splitSession=false) {
    let segment=[];
    function flush() {
      if(segment.length>1) element("polyline",{points:segment.join(" "),fill:"none",stroke:color,"stroke-width":1.7,"stroke-linejoin":"round"});
      else if(segment.length===1) {const [cx,cy]=segment[0].split(",");element("circle",{cx,cy,r:2,fill:color});}
      segment=[];
    }
    let previousSession;
    let fmt;
    if(splitSession) {
      try {fmt=new Intl.DateTimeFormat("en-CA",{timeZone:chartData?.timeZone||"UTC",dateStyle:"short"});}
      catch {fmt=new Intl.DateTimeFormat("en-CA",{timeZone:"UTC",dateStyle:"short"});}
    }
    series.forEach((v,i)=>{
      if(fmt){const session=fmt.format(new Date(points[i].date));if(session!==previousSession)flush();previousSession=session;}
      if(Number.isFinite(v)) segment.push(x(i)+","+scale(v)); else flush();
    });
    flush();
  }
  if(tech.has("vwap")) trace(vwap,y,"#c084fc",true);
  function panel(label,top,bottom) {
    element("line",{x1:padX,x2:width-padX,y1:top,y2:top,stroke:"#334155"});
    element("text",{x:padX,y:top+14,fill:"#9aacc3","font-size":12},label);
    element("line",{x1:padX,x2:width-padX,y1:bottom,y2:bottom,stroke:"#334155"});
  }
  const maxVol=Math.max(1,...points.map(p=>Number.isFinite(p.volume)?p.volume:0));
  const volumeAvailable=points.some(p=>Number.isFinite(p.volume));
  panel(volumeAvailable?"VOLUME":"VOLUME · unavailable",volumeTop,volumeBottom);
  const bw=Math.max(.6,Math.min(16,(width-2*padX)/points.length*.65));
  points.forEach((p,i)=>{
    if(!Number.isFinite(p.volume))return;
    const h=p.volume/maxVol*(volumeBottom-volumeTop-20);
    const color=Number.isFinite(p.open)?(p.close>=p.open?"#4ade80":"#f87171"):"#64748b";
    element("rect",{x:x(i)-bw/2,y:volumeBottom-h,width:bw,height:h,fill:color,opacity:.65});
  });
  if(tech.has("rsi")){
    panel(rsi.some(Number.isFinite)?"RSI (14)":"RSI (14) · insufficient history",rsiTop,rsiBottom);
    const ry=v=>rsiBottom-((rsiBottom-rsiTop-20)*v/100);
    for(const threshold of [30,70]){
      element("line",{x1:padX,x2:width-padX,y1:ry(threshold),y2:ry(threshold),stroke:"#64748b","stroke-dasharray":"4 4"});
      element("text",{x:padX-8,y:ry(threshold)+4,"text-anchor":"end",fill:"#9aacc3","font-size":11},threshold);
    }
    trace(rsi,ry,"#a78bfa");
  }
  if(tech.has("macd")){
    panel(macd.some(Number.isFinite)?"MACD (12,26,9) · blue MACD / gold signal":"MACD · insufficient history",macdTop,macdBottom);
    const bound=Math.max(.000001,...[...macd,...signal,...histogram].filter(Number.isFinite).map(Math.abs));
    const middle=(macdTop+20+macdBottom)/2;
    const my=v=>middle-v/bound*(macdBottom-macdTop-20)/2;
    element("line",{x1:padX,x2:width-padX,y1:middle,y2:middle,stroke:"#64748b"});
    histogram.forEach((v,i)=>{if(Number.isFinite(v))element("rect",{x:x(i)-bw/2,y:Math.min(middle,my(v)),width:bw,height:Math.abs(my(v)-middle),fill:v>=0?"#4ade80":"#f87171",opacity:.55});});
    trace(macd,my,"#38bdf8");trace(signal,my,"#fbbf24");
  }
  [...new Set([0, Math.floor((points.length-1)/2), points.length-1])].forEach(i => {
    element("text", { x: i === 0 ? padX : i === points.length-1 ? width-padX : x(i), y: totalHeight-7, "text-anchor": i === 0 ? "start" : i === points.length-1 ? "end" : "middle", fill: "#cbd5e1", "font-size": 12 }, axisFormatter.format(new Date(points[i].date)));
  });
  const cross=element("g",{"visibility":"hidden","pointer-events":"none"});
  const vertical=element("line",{y1:padY,y2:panelBottom,stroke:"#b7c7dc","stroke-dasharray":"4 4"},undefined,cross);
  const horizontal=element("line",{x1:padX,x2:width-padX,stroke:"#b7c7dc","stroke-dasharray":"4 4"},undefined,cross);
  const marker=element("circle",{r:3.5,fill:"#e2e8f0",stroke:"#0a1321"},undefined,cross);
  let selected=points.length-1;
  function inspect(i, pointerY) {
    selected=Math.max(0,Math.min(points.length-1,i));
    const p=points[selected], xx=x(selected), yy=y(p.close);
    cross.setAttribute("visibility","visible");
    vertical.setAttribute("x1",xx);vertical.setAttribute("x2",xx);
    const lineY=Number.isFinite(pointerY)?Math.max(padY,Math.min(height-padY,pointerY)):yy;
    horizontal.setAttribute("y1",lineY);horizontal.setAttribute("y2",lineY);
    marker.setAttribute("cx",xx);marker.setAttribute("cy",yy);
    const d=dataByDate.get(p.date)||{};
    const money=v=>Number.isFinite(v)?formatMoney(v,currency):"—";
    const num=v=>Number.isFinite(v)?v.toFixed(2):"—";
    readout.textContent=axisFormatter.format(new Date(p.date))+(intraday?" UTC":"")+" | O "+money(p.open)+" H "+money(p.high)+" L "+money(p.low)+" C "+money(p.close)+" | Vol "+(Number.isFinite(p.volume)?p.volume.toLocaleString():"—")+
      (tech.has("rsi")?" | RSI "+num(d.rsi):"")+(tech.has("macd")?" | MACD "+num(d.macd)+" / "+num(d.signal):"")+(tech.has("vwap")?" | VWAP "+money(d.vwap):"");
  }
  svg.addEventListener("pointermove",event=>{
    const matrix=svg.getScreenCTM();if(!matrix)return;
    const pt=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    if(pt.x<padX||pt.x>width-padX||pt.y<padY||pt.y>panelBottom){cross.setAttribute("visibility","hidden");return;}
    inspect(Math.floor((pt.x-padX)/(width-2*padX)*points.length),pt.y);
  });
  svg.addEventListener("pointerleave",()=>cross.setAttribute("visibility","hidden"));
  svg.addEventListener("focus",()=>inspect(selected));
  svg.addEventListener("blur",()=>cross.setAttribute("visibility","hidden"));
  svg.addEventListener("keydown",event=>{
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
    event.preventDefault();inspect(event.key==="Home"?0:event.key==="End"?points.length-1:selected+(event.key==="ArrowLeft"?-1:1));
  });
  priceChart.replaceChildren(svg);
  readout.textContent="Hover over the chart or use arrow keys when focused to inspect bars.";
  chartStatus.textContent = symbol + ": " + points.length +
    (" " + barLabel + (candles ? " candlesticks (" : " closing prices (")) + currency + ").";
  const baseFootnote = candles
    ? "Green = close at or above open; red = close below open. Hover over a candle for OHLC data. Prices may be delayed."
    : barLabel + " closing prices; market data may be delayed.";
  chartFootnote.textContent = showSma
    ? baseFootnote + (visibleAverages.length
      ? " Gold line = five-bar simple moving average (SMA)."
      : " Five price bars are needed before an SMA can be displayed.")
    : baseFootnote;
  if (tech.has("vwap")) chartFootnote.textContent += intraday ? " Purple = session VWAP estimate using bar typical price and volume; missing data may affect it." : " VWAP requires intraday bars.";
  if (intraday) chartFootnote.textContent += " Intraday timestamps are UTC; non-trading gaps are compressed.";
  if (showLevels) chartFootnote.textContent += " Dashed green/red lines = estimated support/resistance; unavailable swings are omitted.";
}

async function loadChart(symbol) {
  if (chartController) chartController.abort();
  const currentId = ++chartRequestId;
  chartSymbol = symbol;
  chartController = new AbortController();
  chartData = null;
  readout.textContent = "Waiting for chart data.";
  clearLevels();
  priceChart.replaceChildren();
  chartFootnote.textContent = "Market data may be delayed.";
  chartStatus.textContent = "Loading " + chartRange + " price history for " + symbol + "...";
  try {
    const response = await fetch("/api/history?symbol=" + encodeURIComponent(symbol) + "&range=" + chartRange + "&interval=" + encodeURIComponent(intervalSelect.value), {
      signal: chartController.signal, headers: { Accept: "application/json" }
    });
    const result = await response.json();
    if (currentId !== chartRequestId) return;
    if (!response.ok) throw new Error(result.error || "Unable to load chart data.");
    chartData = result;
    renderChart(result.prices, result.symbol, result.currency, result.movingAverage);
  } catch (error) {
    if (currentId !== chartRequestId || error.name === "AbortError") return;
    chartStatus.textContent = error.message || "Unable to load historical chart data.";
  }
}

typeButtons.forEach(button => button.addEventListener("click", () => {
  chartType = button.dataset.chartType;
  typeButtons.forEach(item => {
    const active = item === button;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", String(active));
  });
  if (chartData) renderChart(chartData.prices, chartData.symbol, chartData.currency, chartData.movingAverage);
}));

smaToggle.addEventListener("click", () => {
  showSma = !showSma;
  smaToggle.classList.toggle("active", showSma);
  smaToggle.setAttribute("aria-pressed", String(showSma));
  smaToggle.textContent = showSma ? "Hide 5-bar average" : "Show 5-bar average";
  if (chartData) renderChart(chartData.prices, chartData.symbol, chartData.currency, chartData.movingAverage);
});

levelsToggle.addEventListener("click", () => {
  showLevels = !showLevels;
  levelsToggle.classList.toggle("active", showLevels);
  levelsToggle.setAttribute("aria-pressed", String(showLevels));
  levelsToggle.textContent = showLevels ? "Hide support/resistance" : "Show support/resistance";
  if (chartData) renderChart(chartData.prices, chartData.symbol, chartData.currency, chartData.movingAverage);
});

intervalSelect.addEventListener("change",()=>{if(chartSymbol)loadChart(chartSymbol);});
document.querySelectorAll(".tech-toggle").forEach(button=>button.addEventListener("click",()=>{
  const key=button.dataset.indicator;
  if(tech.has(key))tech.delete(key);else tech.add(key);
  button.classList.toggle("active",tech.has(key));
  button.setAttribute("aria-pressed",String(tech.has(key)));
  if(chartData)renderChart(chartData.prices,chartData.symbol,chartData.currency,chartData.movingAverage);
}));
rangeButtons.forEach(button => button.addEventListener("click", () => {
  chartRange = button.dataset.range;
  intervalSelect.value=defaultIntervals[chartRange];
  syncIntervals();
  rangeButtons.forEach(item => {
    const active = item === button;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", String(active));
  });
  if (chartSymbol) loadChart(chartSymbol);
}));

function clearError() {
  searchError.textContent = "";
  searchError.hidden = true;
  stockInput.removeAttribute("aria-invalid");
}

function showError(message, invalidInput = false) {
  searchError.textContent = message;
  searchError.hidden = false;
  if (invalidInput) stockInput.setAttribute("aria-invalid", "true");
}

function setLoading(loading) {
  searchButton.disabled = loading;
  searchButton.textContent = loading ? "Searching…" : "Search";
  stockCard.setAttribute("aria-busy", String(loading));
}

function clearQuote() {
  stockSymbol.textContent = "---";
  stockName.textContent = "";
  stockPrice.textContent = "---";
  stockChange.textContent = "---";
  stockChange.className = "";
  stockVolume.textContent = "---";
  stockExchange.textContent = "";
  stockExchange.hidden = true;
  stockSource.textContent = "";
  stockAsOf.textContent = "";
  stockAsOf.removeAttribute("datetime");
  stockMetadata.hidden = true;
}

function formatMoney(value, currency, signed = false) {
  if (!Number.isFinite(value)) return "Not available";
  const numberOptions = { maximumFractionDigits: 2 };
  if (signed) numberOptions.signDisplay = "exceptZero";
  // Mixed-case units such as GBp are distinct from ISO currencies such as GBP.
  if (typeof currency !== "string" || currency !== currency.toUpperCase() || currency === "GBX") {
    return `${new Intl.NumberFormat(undefined, numberOptions).format(value)} ${currency || ""}`.trim();
  }
  const options = { style: "currency", currency };
  if (signed) options.signDisplay = "exceptZero";
  try {
    return new Intl.NumberFormat(undefined, options).format(value);
  } catch {
    return `${new Intl.NumberFormat(undefined, numberOptions).format(value)} ${currency}`;
  }
}

function displayQuote(quote) {
  stockSymbol.textContent = quote.symbol;
  stockName.textContent = quote.name || "Company name not available";
  stockPrice.textContent = formatMoney(quote.price, quote.currency);

  const changeParts = [];
  if (Number.isFinite(quote.change)) {
    changeParts.push(formatMoney(quote.change, quote.currency, true));
  }
  if (Number.isFinite(quote.changePercent)) {
    const percent = new Intl.NumberFormat(undefined, {
      style: "percent",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      signDisplay: "exceptZero",
    }).format(quote.changePercent / 100);
    changeParts.push(changeParts.length ? `(${percent})` : percent);
  }
  stockChange.textContent = changeParts.join(" ") || "Not available";
  const direction = Number.isFinite(quote.change) ? quote.change : quote.changePercent;
  stockChange.className = direction > 0 ? "positive" : direction < 0 ? "negative" : "";
  stockVolume.textContent = Number.isFinite(quote.volume)
    ? new Intl.NumberFormat().format(quote.volume)
    : "Not available";
  stockExchange.textContent = `Exchange: ${quote.exchange || "Not available"}`;
  stockExchange.hidden = false;
  stockSource.textContent = `Source: ${quote.source}`;

  const quoteTime = quote.asOf ? new Date(quote.asOf) : null;
  if (quoteTime && Number.isFinite(quoteTime.getTime())) {
    stockAsOf.dateTime = quoteTime.toISOString();
    stockAsOf.textContent = `As of ${new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "long",
    }).format(quoteTime)}`;
  } else {
    stockAsOf.textContent = "Quote time not available";
  }
  stockMetadata.hidden = false;
}


const newsContainer = document.getElementById("newsContainer");
let newsController;
let newsRequestId = 0;

function resetNews(message) {
  if (newsController) newsController.abort();
  ++newsRequestId;
  newsContainer.textContent = message;
  newsContainer.setAttribute("aria-busy", "false");
}

async function loadNews(symbol) {
  resetNews("Loading news for " + symbol + "…");
  const id = newsRequestId;
  newsController = new AbortController();
  newsContainer.setAttribute("aria-busy", "true");
  try {
    const response = await fetch("/api/news?symbol=" + encodeURIComponent(symbol), {
      signal: newsController.signal, headers: { Accept: "application/json" }
    });
    const result = await response.json();
    if (id !== newsRequestId) return;
    if (!response.ok) throw new Error(result.error || "Unable to load news.");
    newsContainer.replaceChildren();
    const heading = document.createElement("p");
    heading.textContent = symbol + " headlines • Source: " + result.source;
    newsContainer.append(heading);
    const list = document.createElement("ul");
    list.className = "news-list";
    for (const article of result.articles) {
      let url;
      try { url = new URL(article.url); } catch { continue; }
      if (url.protocol !== "https:") continue;
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = url.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = article.title;
      const meta = document.createElement("p");
      const date = article.publishedAt ? new Date(article.publishedAt) : null;
      meta.textContent = article.publisher + (date && Number.isFinite(date.getTime())
        ? " • " + date.toLocaleDateString() : " • Date unavailable");
      item.append(link, meta);
      list.append(item);
    }
    if (!list.children.length) {
      const empty = document.createElement("p");
      empty.textContent = "No recent headlines found for " + symbol + ".";
      newsContainer.append(empty);
    } else newsContainer.append(list);
  } catch (error) {
    if (id === newsRequestId && error.name !== "AbortError") {
      newsContainer.textContent = error.message || "Unable to load market news.";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = "Retry news";
      retry.addEventListener("click", () => loadNews(symbol));
      newsContainer.append(" ", retry);
    }
  } finally {
    if (id === newsRequestId) newsContainer.setAttribute("aria-busy", "false");
  }
}

stockInput.addEventListener("input", clearError);

searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const symbol = stockInput.value.trim().toUpperCase();
  stockInput.value = symbol;

  const currentRequestId = ++requestId;
  if (activeController) activeController.abort();
  activeController = null;
  clearError();
  searchStatus.textContent = "";
  setLoading(false);

  if (!tickerPattern.test(symbol)) {
    showError("Enter a ticker symbol of up to 20 characters, such as AAPL or BRK-B. Use letters, numbers, or . ^ = -.", true);
    stockInput.focus();
    return;
  }

  clearQuote();
  resetNews("Waiting for a successful stock lookup.");
  if (chartController) chartController.abort();
  ++chartRequestId;
  chartSymbol = "";
  chartData = null;
  clearLevels();
  priceChart.replaceChildren();
  chartStatus.textContent = "Waiting for a successful stock lookup.";
  const controller = new AbortController();
  activeController = controller;
  setLoading(true);
  searchStatus.textContent = `Looking up ${symbol}…`;

  try {
    const response = await fetch(`/api/quote?symbol=${encodeURIComponent(symbol)}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    const quote = await response.json();
    if (currentRequestId !== requestId) return;
    if (!response.ok) {
      const fallbacks = {
        400: "Enter a valid ticker symbol and try again.",
        404: `No quote found for ${symbol}. Check the ticker symbol and try again.`,
        502: "The market data provider is unavailable. Try again shortly.",
        504: "The market data provider took too long to respond. Try again.",
      };
      showError(typeof quote.error === "string" && quote.error
        ? quote.error
        : fallbacks[response.status] || "Unable to load the quote. Try again.", response.status === 400);
      searchStatus.textContent = "";
      return;
    }
    displayQuote(quote);
    loadChart(quote.symbol);
    loadNews(quote.symbol);
    searchStatus.textContent = `Quote loaded for ${quote.symbol}.`;
  } catch (error) {
    if (currentRequestId !== requestId) return;
    searchStatus.textContent = "";
    if (error.name !== "AbortError") {
      showError("Unable to load the quote. Check your connection and try again.");
    }
  } finally {
    if (currentRequestId === requestId) {
      activeController = null;
      setLoading(false);
    }
  }
});
