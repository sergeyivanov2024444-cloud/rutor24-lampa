const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const source = readFileSync('site/live.js','utf8');

test('adds current channels, keeps native rows and plays the chosen live stream', async () => {
  const now = Date.now(), events = {}, registry = [], played = [];
  const guide = {channels:[{name:'Канал',stream:'https://example.org/live.m3u8',logo:'https://example.org/logo.png',programmes:[{title:'Передача',start:now-1000,end:now+60000}]}]};
  const L = {ContentRows:{add:r=>registry.push(r)}, Api:{main:(p,ok)=>ok([{title:'Штатный ряд'}])},
    Activity:{}, Player:{play:x=>played.push(x)}, Listener:{follow:(name,fn)=>events[name]=fn}};
  const context = vm.createContext({window:{Lampa:L}, document:{createElement:()=>({}),head:{appendChild(){}}},
    Date, Promise, fetch:async()=>({ok:true,json:async()=>guide}), setInterval, clearInterval});
  vm.runInContext(source,context);
  const rows = await new Promise(resolve=>L.Api.main({component:'main'},resolve,()=>{}));
  assert.deepEqual(Array.from(rows,r=>r.title),['Штатный ряд','Сейчас в эфире']);
  assert.equal(rows[1].results[0].title,'Передача');
  let custom, hooks;
  events.activity({type:'init',object:{component:'main',activity:{component:{use:x=>custom=x}}}});
  custom.onInstance({use:x=>hooks=x},rows[1]);
  let actions;
  hooks.onInstance({use:x=>actions=x},rows[1].results[0]);
  actions.onlyEnter();
  assert.equal(played[0].url,guide.channels[0].stream);
  assert.equal(played[0].iptv,true);
});
