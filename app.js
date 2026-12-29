const API='https://openrouter.ai/api/v1/audio/speech',MODEL='fish-audio/s3-pro:free';
const $=id=>document.getElementById(id);
const store={get(k,d){try{return localStorage.getItem(k)??d}catch{return d}},set(k,v){try{localStorage.setItem(k,v)}catch{}},del(k){try{localStorage.removeItem(k)}catch{}}};
const BUILT_IN=[['','Auto (model picks)',''],
['933563129e564b19a115bedd57b7406a','Aria','Female'],['b545c585f631496c914815291da4e893','Nova','Female'],['c2623f0c075b4492ac367989aee1576f','Paula','Female'],['5567200c7d8341738f0892bbacd3be3c','Claire','Female'],['5161d41404314212af1254556477c17d','Yuki','Female'],['bebd3797a58b4b3d9934bf86776b7d2b','Poppy','Female'],
['536d3a5e000945adb7038665781a4aca','Ethan','Male'],['c5f56a6cc2ec4fa8920cb4c5889a3fb7','Atlas','Male'],['802e3bc2b27e49c2995d23ef70e6ac89','Max','Male'],['bf322df2096a46f18c579d0baa36f41d','Adrian','Male'],['35199d5438854f5d9157c500479ab684','Mateo','Male']].map(([id,name,type])=>({id,name,type}));
let key=store.get('orKey',''),added=JSON.parse(store.get('added','[]')),selected=store.get('fishVoice',''),favs=new Set(JSON.parse(store.get('fishFavs','[]')));
const say=t=>$('msg').textContent=t;
const voices=()=>[...BUILT_IN,...added];

function el(tag,props={},...kids){const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e}

function draw(){
  const q=$('search').value.toLowerCase(),k=$('kind').value;
  const list=voices().filter(v=>(!k||v.type===k)&&v.name.toLowerCase().includes(q)).sort((a,b)=>favs.has(b.id)-favs.has(a.id));
  $('voices').replaceChildren(...list.map(v=>{
    const buttons=el('div',{className:'row'},el('button',{type:'button',textContent:favs.has(v.id)?'★':'☆',ariaLabel:'Favourite '+v.name,onclick:e=>{e.stopPropagation();favs.has(v.id)?favs.delete(v.id):favs.add(v.id);store.set('fishFavs',JSON.stringify([...favs]));draw()}}));
    if(v.type==='Added')buttons.append(el('button',{type:'button',textContent:'Remove',onclick:e=>{e.stopPropagation();added=added.filter(a=>a.id!==v.id);store.set('added',JSON.stringify(added));if(selected===v.id)selected='';draw()}}));
    const pick=()=>{selected=v.id;store.set('fishVoice',v.id);draw()};
    const c=el('div',{className:'voice',role:'radio',tabIndex:0,onclick:pick,onkeydown:e=>{if(e.target===c&&(e.key==='Enter'||e.key===' ')){e.preventDefault();pick()}}},
      el('b',{textContent:v.name}),el('span',{className:'mute',textContent:v.type}),buttons);
    c.setAttribute('aria-checked',v.id===selected);return c;
  }));
  if(!list.length)$('voices').textContent='No voices match.';
}

function counter(){$('count').textContent=`${$('text').value.length.toLocaleString()} characters`}

// History lives in IndexedDB; if the browser blocks it, clips stay in memory.
let db=null,memory=[];
const openDB=new Promise(res=>{try{const r=indexedDB.open('speakbox',1);r.onupgradeneeded=()=>r.result.createObjectStore('clips',{keyPath:'id'});r.onsuccess=()=>res(db=r.result);r.onerror=()=>res(null)}catch{res(null)}});
const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const table=m=>db.transaction('clips',m).objectStore('clips');
const allClips=async()=>db?(await req(table('readonly').getAll())).reverse():memory;
async function addClip(c){
  memory.unshift(c);
  try{if(db){await req(table('readwrite').put(c));for(const old of (await allClips()).slice(30))await req(table('readwrite').delete(old.id))}}
  catch{db=null}
}
async function removeClip(id){memory=memory.filter(c=>c.id!==id);if(db)await req(table('readwrite').delete(id));history_()}

let urls=[];
async function history_(){
  const clips=await allClips();
  urls.forEach(URL.revokeObjectURL);urls=[];
  $('history').replaceChildren(...clips.map(c=>{
    const url=URL.createObjectURL(c.blob);urls.push(url);
    const file=new File([c.blob],c.file,{type:'audio/mpeg'});
    const row=el('div',{className:'row'},el('a',{className:'btn',href:url,download:c.file,textContent:'Download'}));
    if(navigator.canShare?.({files:[file]}))row.append(el('button',{textContent:'Save or share',onclick:()=>navigator.share({files:[file]}).catch(()=>{})}));
    row.append(el('button',{textContent:'Delete',onclick:()=>removeClip(c.id)}));
    return el('div',{className:'card item'},el('b',{textContent:c.voice}),el('p',{className:'mute',textContent:c.text.slice(0,140)}),el('audio',{controls:true,src:url}),row);
  }));
  if(!clips.length)$('history').textContent='Nothing yet.';
}

$('go').onclick=async()=>{
  const text=$('text').value.trim(),voice=voices().find(v=>v.id===selected)||BUILT_IN[0];
  if(!key){$('settings').hidden=false;return say('Add your API key first.')}
  if(!text)return say('Type some text first.');
  $('go').disabled=true;say('Generating…');
  const body={model:MODEL,input:text,response_format:'mp3'};
  if(voice.id)body.voice=voice.id;
  try{
    let r;
    try{r=await fetch(API,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)})}
    catch{throw new Error('Could not reach OpenRouter. Check your internet connection.')}
    if(!r.ok){
      let d='';try{d=(await r.json()).error?.message||''}catch{}
      if(r.status===401)throw new Error('OpenRouter rejected the key. Check it in Settings.');
      if(r.status===429)throw new Error('Free limit reached. Wait a minute, or try tomorrow. '+d);
      throw new Error(d||`OpenRouter returned error ${r.status}.`);
    }
    const blob=new Blob([await r.arrayBuffer()],{type:'audio/mpeg'}),id=Date.now();
    const slug=(voice.name+' '+text.slice(0,30)).replace(/[^\p{L}\p{N} ]+/gu,'').trim().replace(/\s+/g,'-');
    await addClip({id,blob,text,voice:voice.name,file:`${slug}-${id}.mp3`});
    await history_();say('Done. Your audio is below.');
    $('history').firstElementChild?.scrollIntoView({behavior:'smooth',block:'nearest'});
  }catch(e){say(e.message)}
  finally{$('go').disabled=false}
};
$('addVoice').onclick=()=>{
  const id=$('vid').value.match(/[0-9a-f]{32}/i)?.[0].toLowerCase(),name=$('vname').value.trim();
  if(!id||!name)return say('Enter a name and a Fish Audio voice link or ID.');
  if(!voices().some(v=>v.id===id)){added.push({id,name,type:'Added'});store.set('added',JSON.stringify(added))}
  selected=id;store.set('fishVoice',id);$('vid').value=$('vname').value='';say(name+' is selected.');draw();
};
$('openSettings').onclick=()=>$('settings').hidden=!$('settings').hidden;
$('saveKey').onclick=()=>{const v=$('key').value.trim();if(!v)return say('Paste a key first.');key=v;store.set('orKey',v);$('key').value='';$('settings').hidden=true;say('Key saved.')};
$('clearKey').onclick=()=>{key='';store.del('orKey');say('Key removed.')};
$('search').oninput=$('kind').oninput=draw;
$('text').oninput=counter;
$('settings').hidden=!!key;
counter();draw();openDB.then(history_);
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
