"use strict";

function calculateIndicators(prices, {interval="1d", timeZone="UTC"}={}) {
  const valid=Number.isFinite;
  let formatter;
  try { formatter=new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}); }
  catch { formatter=new Intl.DateTimeFormat("en-CA",{timeZone:"UTC",year:"numeric",month:"2-digit",day:"2-digit"}); }
  function ema(values, period) {
    let seed=[], previous=null;
    return values.map(value=>{
      if(!valid(value)){ seed=[]; previous=null; return null; }
      if(previous===null){
        seed.push(value);
        if(seed.length<period)return null;
        previous=seed.reduce((a,b)=>a+b,0)/period;
      } else previous += (value-previous)*2/(period+1);
      return previous;
    });
  }
  const closes=prices.map(p=>p.close);
  const fast=ema(closes,12), slow=ema(closes,26);
  const macd=closes.map((_,i)=>valid(fast[i])&&valid(slow[i])?fast[i]-slow[i]:null);
  const signal=ema(macd,9);
  let gain=0,loss=0,session=null,weighted=0,volume=0;
  return prices.map((p,i)=>{
    let rsi=null, vwap=null;
    if(i>0){
      const delta=p.close-prices[i-1].close, up=Math.max(delta,0), down=Math.max(-delta,0);
      if(i<=14){ gain+=up/14; loss+=down/14; }
      else {gain=(gain*13+up)/14;loss=(loss*13+down)/14;}
      if(i>=14)rsi=loss===0?(gain===0?50:100):100-100/(1+gain/loss);
    }
    if(interval!=="1d"){
      const d=formatter.format(new Date(p.date));
      if(d!==session){session=d;weighted=0;volume=0;}
      if([p.high,p.low,p.close,p.volume].every(valid)&&p.volume>=0){
        weighted+=(p.high+p.low+p.close)/3*p.volume;volume+=p.volume;
        if(volume>0)vwap=weighted/volume;
      }
    }
    return {date:p.date,rsi,macd:macd[i],signal:signal[i],histogram:valid(signal[i])?macd[i]-signal[i]:null,vwap};
  });
}

module.exports = { calculateIndicators };
