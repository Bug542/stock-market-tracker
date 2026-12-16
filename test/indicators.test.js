const test=require("node:test");
const assert=require("node:assert/strict");
const {calculateIndicators}=require("../indicators");
const {fetchHistory}=require("../quote");

test("RSI and MACD use standard warmup periods and VWAP weights volume",()=>{
  const prices=Array.from({length:40},(_,i)=>({date:new Date(Date.UTC(2026,11,15,14,i)).toISOString(),close:100+i,high:101+i,low:99+i,volume:100}));
  const out=calculateIndicators(prices,{interval:"1m"});
  assert.equal(out[13].rsi,null);
  assert.equal(out[14].rsi,100);
  assert.equal(out[24].macd,null);
  assert.equal(out[25].macd,7);
  assert.equal(out[32].signal,null);
  assert.equal(out[33].signal,7);
  assert.equal(out[39].vwap,119.5);
  assert.equal(calculateIndicators(prices)[39].vwap,null);
});
test("VWAP resets on exchange-local trading date and skips absent volume",()=>{
  const prices=[
    {date:"2026-12-14T15:00:00Z",high:12,low:8,close:10,volume:100},
    {date:"2026-12-14T16:00:00Z",high:22,low:18,close:20,volume:300},
    {date:"2026-12-15T15:00:00Z",high:32,low:28,close:30,volume:50},
    {date:"2026-12-15T16:00:00Z",high:42,low:38,close:40}
  ];
  assert.deepEqual(calculateIndicators(prices,{interval:"60m",timeZone:"America/New_York"}).map(p=>p.vwap),[10,17.5,30,null]);
});
test("one minute and hourly intervals retain volume; invalid combinations reject",async()=>{
  for(const interval of ["1m","60m"]){
    const result=await fetchHistory("GME",{range:"1d",interval,fetchImpl:async url=>{
      assert.equal(url.searchParams.get("interval"),interval);
      return {ok:true,json:async()=>({chart:{result:[{meta:{currency:"USD"},timestamp:[1728000000,1728003600],indicators:{quote:[{open:[10,11],high:[12,13],low:[9,10],close:[11,12],volume:[100,200]}]}}]}})};
    }});
    assert.deepEqual(result.prices.map(p=>p.volume),[100,200]);
  }
  await assert.rejects(fetchHistory("GME",{range:"3mo",interval:"1m"}),e=>e.status===400);
});
