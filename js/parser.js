/* Turns a spoken or typed command into an entry. No DOM, no storage. */
(function (root) {
'use strict';
const UNITS={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
const SCALES={hundred:100,thousand:1000,k:1000,lakh:100000,lakhs:100000,lac:100000,crore:10000000,crores:10000000};
const FILLER=/^(add|added|log|enter|put|give|to|for|from|of|in|on|a|an|the|rupees?|rs|amount|please|and|has|had|is|by)$/i;
const bare=w=>w.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g,'');
/* reads every number phrase in a word list; returns [{from,to,value}] */
function numbers(words){
  const found=[];let i=0;
  while(i<words.length){
    let j=i,total=0,group=0,seen=false,last='';
    while(j<words.length){
      const w=bare(words[j]);
      if(/^\d+(\.\d+)?k?$/.test(w)){if(last==='digit'||last==='unit')break;const k=w.endsWith('k');group+=parseFloat(w)*(k?1000:1);last='digit';seen=true}
      else if(w in UNITS){if(last==='digit'||(last==='unit'&&!(group%100>=20&&group%10===0&&UNITS[w]<10)))break;group+=UNITS[w];last='unit';seen=true}
      else if(w in SCALES&&seen){const m=SCALES[w];if(m===100)group*=100;else{total+=(group||1)*m;group=0}last='scale'}
      else if(w==='and'&&last==='scale'&&j+1<words.length&&(bare(words[j+1]) in UNITS||/^\d/.test(bare(words[j+1])))){}
      else break;
      j++;
    }
    if(seen){found.push({from:i,to:j,value:total+group});i=j}else i++;
  }
  return found;
}
/* "Ravi plus 500 for cement" -> {name,sign,paise,note} */
function parse(text,names,current){
  const clean=text.replace(/(\d),(?=\d)/g,'$1').replace(/₹|\brs\.?(?=\s*\d)/gi,' ')
    .replace(/(^|\s)\+\s*/g,'$1 plus ').replace(/(^|\s)[-−]\s*(?=\d)/g,'$1 minus ').replace(/[,!?]|\.(?!\d)/g,' ');
  /* "old balance", "previous balance" or "earlier plus" mean money from before today */
  const OLD=/\b(old|earlier|previous|opening)\s+(balance|amount)\b|\b(old|earlier|previous|opening)\b(?=\s+(plus|minus)\b)/i;
  let words=clean.replace(OLD,' ').split(/\s+/).filter(Boolean);
  const out={name:'',sign:0,paise:0,note:'',matches:[],opening:OLD.test(clean)};
  /* 1. a name already in the list, longest first */
  const lower=words.map(bare);
  for(const n of [...names].sort((a,b)=>b.length-a.length)){
    const parts=n.toLowerCase().split(/\s+/).map(bare);
    const at=lower.findIndex((_,i)=>parts.every((p,k)=>lower[i+k]===p));
    if(at>=0){out.name=n;words.splice(at,parts.length);break}
  }
  /* 2. plus or minus */
  const s=words.findIndex(w=>/^(plus|minus)$/i.test(bare(w)));
  if(s>=0){out.sign=bare(words[s])==='plus'?1:-1;words.splice(s,1)}
  /* 3. amount: the number right after plus/minus, else the first one */
  const nums=numbers(words),num=nums.find(x=>s>=0&&x.from>=s)||nums[0];
  let before=words,after=[];
  if(num){out.paise=Math.round(num.value*100);before=words.slice(0,num.from);after=words.slice(num.to)}
  const trim=list=>{let a=0,b=list.length;while(a<b&&FILLER.test(bare(list[a])))a++;while(b>a&&FILLER.test(bare(list[b-1])))b--;return list.slice(a,b)};
  /* 4. whatever is left: the name (if not matched), then the note */
  before=trim(before);after=after.filter((w,i)=>!(i===0&&/^rupees?$/i.test(bare(w))));
  /* On a person's screen, "plus 500 for sand" is a note for them, not a new person. */
  if(!out.name&&current&&!before.length)out.name=current;
  if(!out.name){
    if(!before.length&&after.length){
      const a=trim(after),cut=a.findIndex((w,i)=>i>0&&bare(w)==='for');
      before=cut>0?a.slice(0,cut):a;after=cut>0?a.slice(cut):[];
    }
    const said=before.join(' ');before=[];
    out.name=said.replace(/\b[a-z]/g,c=>c.toUpperCase());
    if(said){
      const q=said.toLowerCase();
      out.matches=names.filter(n=>n.toLowerCase().startsWith(q+' '));
      if(out.matches.length===1)out.name=out.matches[0];
    }
  }
  out.note=trim([...before,...after]).join(' ').slice(0,80);
  return out;
}

/*
 * Money collected from someone: "Ravi paid 300 UPI and 200 cash".
 * Returns null when the words are not about a collection. amount holds a figure with no method said.
 */
const PAY = /^(upi|gpay|phonepe|paytm|cash)$/, TRIGGER = /^(collected|received|paid)$/, LINK = /^(by|in|via|through|as|rupees?|rs)$/;
function parseCollection(text, names, current) {
  const words = text.replace(/(\d),(?=\d)/g, '$1').replace(/₹/g, ' ')
    .replace(/\bu\.?\s?p\.?\s?i\b\.?/gi, ' upi ').replace(/\b(google|g)\s?pay\b/gi, ' gpay ').replace(/\bphone\s?pe\b/gi, ' phonepe ')
    .replace(/[,!?]|\.(?!\d)/g, ' ').split(/\s+/).filter(Boolean);
  const low = words.map(bare);
  /* "minus" is money given out, and a sentence starting "paid" is us paying them. */
  if (low.includes('minus') || low[0] === 'paid' || !low.some(w => PAY.test(w) || TRIGGER.test(w))) return null;
  const nums = numbers(words);
  /* Is the method said before its figure ("cash 200") or after it ("200 cash")? */
  const firstPay = low.findIndex(w => PAY.test(w));
  const before = firstPay >= 0 && nums.length > 0 && firstPay < nums[0].from;
  const out = { upi: 0, cash: 0, amount: 0 };
  for (const n of nums) {
    let i = before ? n.from - 1 : n.to;
    while (i >= 0 && i < low.length && LINK.test(low[i])) i += before ? -1 : 1;
    const paise = Math.round(n.value * 100);
    if (PAY.test(low[i] || '')) out[low[i] === 'cash' ? 'cash' : 'upi'] += paise; else out.amount += paise;
  }
  /* The name and note are whatever is left once the money words are gone. */
  const extra = new Set();
  nums.slice(1).forEach(n => { for (let i = n.from; i < n.to; i++) extra.add(i); });
  const rest = words.filter((w, i) => !extra.has(i) && !PAY.test(low[i]) && !TRIGGER.test(low[i]) && !/^(by|via|through|plus)$/.test(low[i]));
  const said = parse(rest.join(' '), names, current);
  return Object.assign(out, { name: said.name, matches: said.matches, note: said.note });
}

if (typeof module === 'object' && module.exports) module.exports = { parse, parseCollection };
else root.PriceLog = Object.assign(root.PriceLog || {}, { parse, parseCollection });
})(typeof window === 'undefined' ? this : window);
