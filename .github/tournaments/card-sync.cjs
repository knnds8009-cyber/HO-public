'use strict'
// Public inputs only. The two sites and the tournament checker consume the same append-only batches.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const {allCards}=require('./card-list.cjs')
const {readTw,readTranslations,cardText}=require('./card-text.cjs')
const {load}=require('./card-store.cjs')
const baseURL='https://hololive-official-cardgame.com'
const product=code=>new Map([['hWF01','Twin_Wafer'],['hCO01','2025Live_Set'],['hPC01','PC_Set']]).get(code)||code
function compare(cat,list){
  const used=new Set(),numbers=new Map(),found=new Set(),changes=[]
  for(const c of cat.cards)for(const p of c.prints){
    numbers.set(p.n,c.id);used.add(p.n+':'+p.set)
  }
  for(const row of list.cards){
    if(numbers.has(row.n))assert.equal(numbers.get(row.n),row.id,'官方編號與既有卡號不符')
    const missing=[]
    for(const code of row.sets){
      const set=product(code),key=row.n+':'+set
      assert.ok(!found.has(key));found.add(key)
      if(!used.has(key))missing.push(set)
    }
    if(missing.length)changes.push({...row,sets:missing})
  }
  // A withdrawn product does not remove a previously published card.
  assert.ok(found.size>=used.size*.95,'官網資料不完整')
  return {changes,unlisted:[...used].filter(k=>!found.has(k)).length}
}
async function get(url,max,request=fetch){
  const r=await request(baseURL+url,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(25000)})
  assert.equal(r.status,200)
  assert.ok(Number(r.headers.get('content-length'))<=max)
  const b=Buffer.from(await r.arrayBuffer())
  assert.ok(b.length>0&&b.length<=max)
  return b
}
async function artwork(input,recognizer){
  const sharp=require('sharp')
  const pic=()=>sharp(input,{limitInputPixels:8000000})
  const meta=await pic().metadata()
  assert.ok(meta.format==='png'&&meta.width>=230&&meta.height/meta.width>1.3&&meta.height/meta.width<1.5)
  const image=(await pic().resize({width:238}).webp({quality:78}).toBuffer()).toString('base64')
  const {W,H,reference}=recognizer
  const data=await pic().resize(W,H,{fit:'fill'}).ensureAlpha().raw().toBuffer()
  const {desc,rgb}=reference({data,width:W,height:H})
  const features=Buffer.concat([Buffer.from(desc.buffer,desc.byteOffset,desc.byteLength),Buffer.from(rgb)]).toString('base64')
  return {image,features}
}
function metadata(row,html){
  const {n,img,id}=row
  assert.ok(Number.isSafeInteger(n)&&n>0&&/^[\w-]+\/[\w-]+\.png$/.test(img))
  assert.ok(html.includes('src="/wp-content/images/cardlist/'+img+'"')&&
    html.includes('<span>'+id+'</span>'),'官方頁面與清單不符')
  const rarity=html.match(/<dt>\s*レアリティ\s*<\/dt>\s*<dd>\s*([A-Za-z0-9]{1,10})\s*<\/dd>/)?.[1]
  assert.ok(rarity,'未知稀有度')
  const stem=img.split('/')[1].slice(0,-4)
  const version=stem.startsWith(id+'_')?stem.slice(id.length+1):rarity
  return {rarity,version}
}
async function prepare(cat,list,{request=fetch,wait=pause,recognizer,tw,now=Date.now()}={}){
  const {changes,unlisted}=compare(cat,list)
  const cards=new Map(cat.cards.map(c=>[c.id,c]))
  const sets=new Map(list.products.map(p=>[product(p.code),p.name]))
  const known=new Set(cat.series.map(p=>p[0]))
  const pending=cat.cards.filter(c=>c.state==='繁中待校訂')
  const candidates=new Map(list.cards.map(r=>[r.n,r]))
  const refs=changes.some(r=>!cards.has(r.id))||pending.length?
    await readTranslations({cards:cat.cards,fetch:request,tw}):null
  const report={products:list.products.length,official:list.cards.length,unlisted,tw:tw?.size??0,
    onlyTw:tw?[...tw.keys()].filter(k=>!cards.has(k)&&!changes.some(c=>c.id===k)).length:null,
    added:0,promos:0,newIDs:0,translated:0,skipped:[]}
  const batch={updated:new Date(now).toISOString(),sets:[],newCards:[],prints:[],translations:[]}
  async function detail(row){
    await wait(550)
    return (await get('/cardlist/?id='+row.n,1024*1024,request)).toString('utf8')
  }
  for(const c of pending){
    const row=candidates.get(c.n)
    if(!row||row.id!==c.id)continue
    const newer=await cardText(row,{html:await detail(row),translations:refs})
    if(newer&&newer.state!=='繁中待校訂')batch.translations.push(newer)
  }
  for(const row of changes){
    const {id,n,img}=row
    const html=await detail(row)
    let meta
    try{meta=metadata(row,html)}catch{report.skipped.push(n);continue}
    const old=cards.get(id)
    const c=old||await cardText(row,{html,translations:refs})
    if(!c){report.skipped.push(n);continue}
    await wait(550)
    const artData=await artwork(await get('/wp-content/images/cardlist/'+img,6000000,request),recognizer)
    if(!old)batch.newCards.push(c)
    const prints=[...(c.prints||[])]
    const art=prints.find(p=>p.n===n)?.art??Math.max(0,...prints.map(p=>p.art||0))+1
    for(const set of row.sets){
      if(!known.has(set)){
        assert.ok(sets.has(set));batch.sets.push([set,sets.get(set)]);known.add(set)
      }
      const version=prints.some(p=>p.set===set&&p.version===meta.version)?meta.version+'_'+n:meta.version
      const rowPrint={id,set,n,art,rarity:meta.rarity,version}
      batch.prints.push({...rowPrint,...artData});prints.push(rowPrint)
    }
    cards.set(id,{...c,prints})
  }
  report.added=batch.prints.length
  report.promos=batch.prints.filter(p=>p.rarity==='P').length
  report.newIDs=batch.newCards.length
  report.translated=batch.translations.length
  report.pending=pending.length-report.translated+batch.newCards.filter(c=>c.state==='繁中待校訂').length
  // Keep each raw download under 10 MB. The first appearance of a card always
  // travels with its metadata and a printing, even on a large booster release.
  const batches=[]
  let part,weight=0
  const unseen=new Map(batch.newCards.map(c=>[c.id,c])),newSets=new Map(batch.sets)
  for(const p of batch.prints){
    if(!part||weight+JSON.stringify(p).length>7000000){
      part={updated:new Date(now+batches.length).toISOString(),sets:[],newCards:[],prints:[],translations:[]}
      batches.push(part);weight=0
    }
    if(unseen.has(p.id)){part.newCards.push(unseen.get(p.id));unseen.delete(p.id)}
    if(newSets.has(p.set)){part.sets.push([p.set,newSets.get(p.set)]);newSets.delete(p.set)}
    part.prints.push(p);weight+=JSON.stringify(p).length
  }
  if(batch.translations.length)batches.push({...batch,updated:new Date(now+batches.length).toISOString(),newCards:[],prints:[],sets:[]})
  return {batches,report}
}
async function syncCards(folder,root=process.cwd()){
  globalThis.window=globalThis
  require(path.resolve(root,'catalog.js'))
  const store=load(root,folder,globalThis.CATALOG)
  let tw
  try{tw=await readTw({fetch})}catch{console.warn('::warning::繁中來源暫時無法核對，保留舊譯文。')}
  const list=await allCards()
  const {report,batches}=await prepare(store.catalog,list,{recognizer:require(path.resolve(root,'recognizer.js')),tw})
  store.append(batches)
  return report
}
if(require.main===module)syncCards(process.argv[2]).then(r=>{
  const summary='繁中站 '+r.tw+' 個卡號，日本官網 '+r.products+' 項商品、'+r.official+' 個官方編號。新增 '+r.newIDs+' 個卡號、'+r.added+' 筆印刷，含 '+r.promos+' 筆 P 版。補譯 '+r.translated+' 筆，待校訂 '+r.pending+' 筆，未通過核對 '+r.skipped.length+' 筆。'
  console.log(summary)
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary+'\n')
  if(!r.tw||r.skipped.length||r.onlyTw||r.unlisted){
    console.warn('::warning::卡表有待核對項目，保留已收錄版本。',JSON.stringify({skipped:r.skipped,unlisted:r.unlisted,onlyTw:r.onlyTw}))
    if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'incomplete=true\n')
  }
}).catch(e=>{
  console.error('::error::無法完成卡表核對，未發布變更。',e.name,e.code||'',e.stack?.split('\n').find(s=>s.includes('card-')&&s.includes('.cjs:'))?.trim()||'')
  process.exitCode=1
})
module.exports={compare,metadata,artwork,prepare,syncCards}
