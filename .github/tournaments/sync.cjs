'use strict'
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const {convertEvent}=require('./navi-event.cjs')
const {createHash}=require('node:crypto')
const stamp=(ms,hours)=>new Date(ms+hours*3600000).toISOString().slice(0,10)
const knownCode=c=>typeof c==='string'&&/^[A-Z0-9]{4,8}$/.test(c)
const count=data=>({events:data.events.length,entries:data.events.reduce((sum,e)=>sum+e.entries.length,0),codes:Object.keys(data.decks).length})

function catalog(dir=process.cwd(),folder){
  globalThis.window=globalThis
  require(path.join(dir,'catalog.js'))
  if(folder&&fs.existsSync(path.join(folder,'cards/index.json'))){
    globalThis.CATALOG=require('./card-store.cjs').load(dir,folder,globalThis.CATALOG).catalog
  }
  for(const file of ['deck-core.js','decklog.js'])require(path.join(dir,file))
  return {core:globalThis.DeckCore,log:globalThis.HoloDeckLog}
}

// Match by the official printing number, card, zone AND quantity. Never accept
// the manual importer’s optional fallback to another print of the same card.
function verifiedDeck(data,code,{core,log}=catalog()){
  assert.ok(knownCode(code)&&data?.code===code&&data.region==='jp')
  const {deck,notes}=log.convert(data,{region:'jp',code})
  const stats=core.stats(deck)
  assert.deepEqual(stats.totals,[1,50,20])
  assert.ok(!deck.changes?.length&&!notes.length&&!stats.issues.length)
  assert.equal(data.cards.length,deck.items.length)
  assert.equal(data.cards[0].zone,0)
  const items=data.cards.map(row=>{
    const match=deck.items.filter(i=>{
      const {card,print,zone}=core.byFile.get(i.file)
      return card.id.toUpperCase()===row.number.toUpperCase()&&String(print.n)===String(row.official)&&
        zone===row.zone&&i.qty===Number(row.qty)
    })
    assert.equal(match.length,1,'官方印刷或張數有差異')
    return match[0]
  })
  assert.equal(new Set(items.map(i=>i.file)).size,items.length)
  return {title:data.title,items}
}

function sameDeck(current,packed,files){
  const key=({file,qty})=>file+'='+qty
  const old=[]
  for(let i=1;i<packed.length;i+=2)old.push(key({file:files[packed[i]],qty:packed[i+1]}))
  assert.deepEqual(old.sort(),current.items.map(key).sort(),'已收錄牌碼內容有變動')
}

function appendDeck(data,indices,code,current){
  const packed=[current.title]
  for(const {file,qty} of current.items){
    if(!indices.has(file))indices.set(file,data.files.push(file)-1)
    packed.push(indices.get(file),qty)
  }
  data.decks[code]=packed
}

// Keep all published placings. Only fill an exact, unambiguous blank, never
// match a player by nickname alone or change previously published results.
function additions(previous,next){
  if(!previous)return next.entries.filter(row=>row[2])
  const fixes=[]
  assert.equal(previous.date,next.date)
  for(const target of previous.entries){
    if(target[2]||!target[1])continue
    const key=identity(target),matches=next.entries.filter(row=>identity(row)===key)
    if(matches.length===1&&matches[0][2]&&previous.entries.filter(row=>identity(row)===key).length===1)
      fixes.push(matches[0])
  }
  return fixes
}

function identity([rank,name,,team,group]){
  return JSON.stringify([rank,name,team,group])
}

async function refresh(original,{list,detail,lookup,now=Date.now(),parseEvent=convertEvent,checkDeck=verifiedDeck}){
  const data=structuredClone(original)
  const byId=new Map(data.events.map(e=>[e.id,e]))
  const indices=new Map(data.files.map((f,i)=>[f,i]))
  const before=count(data),seen=new Set(),cache=new Map(),skipped=[]
  const since=data.events.at(-1).date
  const eventsAdded=[],filled=[]
  for await(const summary of list(since)){
    const id=summary.event_id
    assert.ok(Number.isSafeInteger(id)&&id>0,'異常賽事編號')
    if(seen.has(id))continue
    seen.add(id)
    const previous=byId.get(id)
    if(previous&&previous.entries.every(row=>row[2]))continue
    let phase='名次',code
    try{
      const e=parseEvent(summary,await detail(id))
      assert.equal(e.id,id)
      assert.ok(e.date>=since&&e.date<=stamp(now,9))
      const changes=additions(previous,e)
      if(!changes.length)continue
      const ready=new Map()
      for(const c of new Set(changes.map(row=>row[2]))){
        code=c
        phase='牌碼'
        assert.ok(knownCode(c))
        if(!cache.has(c)){
          const result=await lookup(c)
          phase='印刷與張數'
          cache.set(c,checkDeck(result,c))
        }
        const current=cache.get(c)
        if(Object.hasOwn(data.decks,c))sameDeck(current,data.decks[c],data.files)
        else ready.set(c,current)
      }
      // Commit one whole event only after every public code in it passed.
      for(const [c,current] of ready)appendDeck(data,indices,c,current)
      if(previous){
        const updates=new Map(changes.map(row=>[identity(row),row[2]]))
        for(const row of previous.entries){
          const match=updates.get(identity(row))
          if(!row[2]&&match){row[2]=match;filled.push(id)}
        }
      }else{
        data.events.push(e)
        eventsAdded.push(id)
      }
    }catch(err){
      if(err.stopBatch)throw err
      skipped.push({id,phase,...(knownCode(code)?{code}:{})})
    }
  }
  if(!seen.size)throw Error('官方清單為空，保留既有快照')
  const changed=!!(eventsAdded.length||filled.length)
  if(changed){
    data.events.sort((a,b)=>b.date.localeCompare(a.date))
    data.months=Array.from(new Set(data.events.map(e=>e.date.slice(0,7))))
    data.updated=new Date(now).toISOString()
  }
  const totals=count(data)
  const delta={events:totals.events-before.events,entries:totals.entries-before.entries+filled.length,codes:totals.codes-before.codes}
  const notice={today:stamp(now,8),latest:data.events[0].date,...delta}
  return {data,notice,report:{changed,checked:seen.size,eventsAdded,filled:filled.length,skipped,delta,totals,latest:notice.latest}}
}

// Return only the public Japanese HoloTCG rows. Never forward upstream metadata.
function publicDeck(data,code){
  assert.ok(knownCode(code)&&typeof data?.deck_id==='string'&&data.deck_id.toUpperCase()===code)
  assert.ok(String(data.status)==='1'&&!data.is_draft&&!data.is_private&&String(data.game_title_id)==='9')
  const cards=[]
  for(const [zone,key] of ['p_list','list','sub_list'].entries()){
    const rows=data[key]
    assert.ok(Array.isArray(rows)&&rows.length>0&&rows.length<=[1,50,20][zone])
    for(const r of rows)cards.push({zone,number:r.card_number,qty:r.num,image:r.img,rarity:r.rare,official:r.manage_id})
  }
  return {code,region:'jp',cards,title:String(data.title||'').slice(0,100)}
}

function providers({transport=fetch,wait=pause,reader}={}){
  const headers={'Origin':'https://www.bushi-navi.com','Referer':'https://www.bushi-navi.com/','Accept':'application/json','X-Accept-Version':'v1'}
  const request=async action=>{
    for(let n=0;n<3;n++){
      await wait(n===0?320:n*1500)
      let response
      try{response=await action()}catch{
        if(n<2)continue
        throw Object.assign(Error('官方來源連線失敗'),{stopBatch:true})
      }
      if(response.ok)return response.json()
      if(response.status>=500&&n<2)continue
      throw Object.assign(Error('官方來源回應 '+response.status),{stopBatch:response.status>=500||[401,403,429].includes(response.status)})
    }
  }
  const source=async suffix=>{
    const res=await request(()=>transport('https://api-user.bushi-navi.com/api/user/event/result/'+suffix,
      {headers,signal:AbortSignal.timeout(20000),redirect:'error'}))
    return res.success
  }
  return {
    async *list(since){
      let previous
      for(let offset=0;offset<50000;offset+=50){
        const {events}=await source('list?game_title_id%5B%5D=10&limit=50&offset='+offset)
        assert.ok(Array.isArray(events)&&events.length<=50,'官方清單格式錯誤')
        if(!events.length)return
        if(events[0].event_id===previous)throw Error('官方分頁沒有前進')
        previous=events[0].event_id
        for(const e of events){
          if(stamp(Date.parse(e.start_datetime),9)<since)return
          yield e
        }
        if(events.length<50)return
      }
      throw Error('請核對官方清單的分頁上限')
    },
    detail:id=>source('detail/'+id),
    async lookup(code){
      assert.ok(knownCode(code))
      if(reader)return request(()=>reader(code))
      const base='https://decklog.bushiroad.com'
      const data=await request(()=>transport(base+'/system/app/api/view/'+code,{
        method:'POST',body:'',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{Origin:base,Referer:base+'/view/'+code,Accept:'application/json'}
      }))
      return publicDeck(data,code)
    }
  }
}

// The data branch is always read as JSON. Before contacting either source,
// require it to include the shipped snapshot, with every existing index intact.
function checkSnapshot(data,base,core){
  assert.ok(new Date(data.updated).toISOString()===data.updated&&data.updated>=base.updated,'賽事時間早於內建版')
  assert.deepEqual(data.files.slice(0,base.files.length),base.files,'舊卡圖索引已異動')
  assert.equal(new Set(data.files).size,data.files.length)
  assert.ok(data.files.every(file=>core.byFile.has(file)))
  for(const [code,packed] of Object.entries(base.decks))assert.deepEqual(data.decks[code],packed,'舊牌碼已異動')
  const byId=new Map(),codes=new Set()
  let last='9999-12-31'
  for(const e of data.events){
    assert.ok(Number.isSafeInteger(e.id)&&e.id>0&&!byId.has(e.id))
    assert.ok(new Date(e.date).toISOString().slice(0,10)===e.date&&e.date<=last)
    assert.ok([1,3].includes(e.teamSize)&&e.entries.length>0&&e.entries.length<=e.players*e.teamSize)
    last=e.date
    byId.set(e.id,e)
    for(const [rank,name,code] of e.entries){
      assert.ok(Number.isSafeInteger(rank)&&rank>0&&typeof name==='string')
      if(code==='')continue
      assert.ok(knownCode(code))
      codes.add(code)
    }
  }
  assert.deepEqual(data.months,[...new Set(data.events.map(e=>e.date.slice(0,7)))])
  for(const {entries,...meta} of base.events){
    const current=byId.get(meta.id)
    assert.ok(current&&current.entries.length===entries.length,'已收錄賽事或名次遺失')
    assert.deepEqual({...current,entries}, {...meta,entries},'已收錄賽事已異動')
    for(const [i,row] of entries.entries()){
      const next=current.entries[i]
      assert.ok(identity(row)===identity(next)&&(!row[2]||row[2]===next[2]),'既有名次或牌碼已異動')
    }
  }
  assert.deepEqual(codes,new Set(Object.keys(data.decks)),'牌碼與名次不一致')
  for(const packed of Object.values(data.decks)){
    assert.ok(typeof packed[0]==='string'&&packed.length%2===1&&packed.length<=143)
    const items=[]
    for(let i=1;i<packed.length;i+=2){
      assert.ok(Number.isInteger(packed[i])&&Number.isInteger(packed[i+1])&&packed[i+1]>0)
      items.push({file:data.files[packed[i]],qty:packed[i+1]})
    }
    assert.equal(core.byFile.get(items[0]?.file)?.zone,0)
    const deck=core.validate({items}),stats=core.stats(deck)
    assert.ok(!deck.changes?.length&&items.length===deck.items.length&&!stats.issues.length)
    assert.deepEqual(stats.totals,[1,50,20])
  }
}

const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

// Keep the two existing feed files compatible with older apps. The optional
// archive contains only public counts, never a copy of the underlying results.
function writeHistory(folder,meta,next){
  const file=path.join(folder,'history.json')
  const stat=fs.lstatSync(file,{throwIfNoEntry:false})
  if(stat&&!stat.isFile())return
  let older=[]
  if(stat&&stat.size<=256*1024){
    try{
      const history=JSON.parse(fs.readFileSync(file,'utf8'))
      if(history?.format===1&&history.updated===meta.updated&&Array.isArray(history.notices))
        older=history.notices
    }catch{} // Rebuild from the two manifests if the archive is unreadable.
  }
  const first=stamp(Date.parse(next.updated)-29*86400000,8)
  const rows=new Map()
  function add(updated,notice){
    if(!notice||rows.has(updated)||typeof updated!=='string'||updated.length!==24)return
    const {today,latest,events,entries,codes}=notice
    const ms=Date.parse(updated)
    if(!Number.isFinite(ms)||new Date(ms).toISOString()!==updated||today!==stamp(ms,8)||today<first)return
    if(typeof latest!=='string'||!/^\d{4}-\d\d-\d\d$/.test(latest)||!Number.isFinite(Date.parse(latest))||
        stamp(Date.parse(latest),0)!==latest||latest>stamp(ms,9))return
    if(![events,entries,codes].every(n=>Number.isSafeInteger(n)&&n>=0)||!entries||events>entries||codes>entries)return
    rows.set(updated,{updated,today,latest,events,entries,codes})
  }
  add(next.updated,next.notice)
  add(meta.updated,meta.notice)
  for(const row of older)if(typeof row?.updated==='string'&&row.updated<meta.updated)add(row.updated,row)
  const notices=[...rows.values()].sort((a,b)=>b.updated.localeCompare(a.updated))
  const json=JSON.stringify({format:1,updated:next.updated,notices})+'\n'
  const temp=path.join(folder,'.history-'+process.pid+'.tmp')
  fs.writeFileSync(temp,json,{flag:'wx'})
  fs.renameSync(temp,file)
}

async function sync(folder,{root=process.cwd(),sources=providers()}={}){
  assert.ok(typeof folder==='string'&&path.isAbsolute(folder),'請指定資料分支絕對路徑')
  const events=path.join(folder,'events.json'),latest=path.join(folder,'latest.json')
  assert.ok([events,latest].every(file=>fs.lstatSync(file).isFile()))
  const raw=fs.readFileSync(events),manifest=fs.readFileSync(latest)
  const meta=JSON.parse(manifest)
  assert.ok(meta.format===1&&meta.sha256===digest(raw),'賽事檔案版本或雜湊不一致')
  const data=JSON.parse(raw)
  assert.equal(meta.updated,data.updated,'賽事與公告日期不一致')

  const context=catalog(root,folder)
  require(path.join(root,'events-data.js'))
  checkSnapshot(data,globalThis.HOLO_EVENTS_DATA,context.core)
  const result=await refresh(data,{...sources,checkDeck:(deck,code)=>verifiedDeck(deck,code,context)})
  if(!result.report.changed)return result.report

  assert.ok(result.data.updated>data.updated,'賽事版本時間必須遞增')
  checkSnapshot(result.data,data,context.core)
  const json=JSON.stringify(result.data)+'\n'
  const next={format:1,updated:result.data.updated,notice:result.notice,sha256:digest(json)}
  assert.ok(fs.readFileSync(events).equals(raw)&&fs.readFileSync(latest).equals(manifest),'資料已由其他操作更改')
  // Stage a single revision only after verification, even on a partial run.
  fs.writeFileSync(events,json)
  fs.writeFileSync(latest,JSON.stringify(next)+'\n')
  try{writeHistory(folder,meta,next)}catch{
    console.warn('::warning::無法儲存公告歷史，繼續發布已核對的賽事。')
  }
  return result.report
}

// A successful check with no changes leaves latest.json untouched. Use the
// public workflow history, never the feed timestamp, to decide on retries.
async function previousCheck(event,{now=Date.now(),transport=fetch,warn=console.warn}={}){
  if(event!=='schedule'&&event!=='cloudflare')return null
  // A delayed evening retry after midnight still belongs to yesterday's check.
  const today=Date.parse(stamp(now,8)+'T09:00:00+08:00')
  const start=now<today?today-86400000:today
  const url='https://api.github.com/repos/knnds8009-cyber/HO-public/actions/workflows/tournaments.yml/runs'
  try{
    const response=await transport(url+'?branch=main&status=success&per_page=20&exclude_pull_requests=true',
      {redirect:'error',signal:AbortSignal.timeout(10000)})
    if(!response.ok)throw Error()
    const {workflow_runs:runs}=await response.json()
    const prior=runs.find(r=>(r.event==='schedule'||(r.event==='workflow_dispatch'&&
      r.display_title==='Daily tournament decks (Cloudflare)'))&&r.head_branch==='main'&&r.conclusion==='success'&&
      Number.isSafeInteger(r.id)&&Date.parse(r.created_at)>=start&&Date.parse(r.created_at)<=now)
    return prior?.id??null
  }catch{
    warn('::warning::無法確認今天的自動執行紀錄，繼續核對賽事。')
    return null
  }
}

function writeSummary(text,env){
  if(env.GITHUB_STEP_SUMMARY)fs.appendFileSync(env.GITHUB_STEP_SUMMARY,text+'\n\n')
}

function reportCheck({checked,skipped,delta,changed},env){
  writeSummary(`核對 ${checked} 場，待重試 ${skipped.length} 場。新增 ${delta.events} 場、${delta.entries} 筆入賞、${delta.codes} 組牌碼。`,env)
  // Allow the publish step to keep verified events, then fail the job so a
  // partially verified batch cannot suppress the next automatic attempt.
  if(changed&&skipped.length&&env.GITHUB_OUTPUT)fs.appendFileSync(env.GITHUB_OUTPUT,'incomplete=true\n')
}

async function main(){
  const time=new Date(Date.now()+8*3600000).toISOString().slice(0,19).replace('T',' ')
  const source=process.env.GITHUB_EVENT_NAME==='workflow_dispatch'&&process.env.TOURNAMENT_CLOCK==='cloudflare'
    ?'cloudflare':process.env.GITHUB_EVENT_NAME
  const trigger=source==='schedule'?'GitHub 自動排程 '+process.env.TOURNAMENT_CRON:
    source==='cloudflare'?'Cloudflare 自動補跑':'手動執行'
  writeSummary(`${trigger} · 台灣時間 ${time} 開始核對`,process.env)
  const prior=await previousCheck(source)
  if(prior){
    const message='本輪已有成功的自動檢查（run '+prior+'），略過重複查詢。'
    console.log(message)
    writeSummary(message,process.env)
    return
  }
  const report=await sync(process.argv[2])
  reportCheck(report,process.env)
  // A code in an unverified result is not necessarily public on Deck Log.
  console.log(JSON.stringify({...report,skipped:report.skipped.map(({id,phase})=>({id,phase}))}))
  if(report.skipped.length){
    console.warn('::warning::有 '+report.skipped.length+' 場賽事未能核對，下次執行會重試。')
    if(!report.changed)process.exitCode=2
  }
}

if(require.main===module)main().catch(()=>{
  // Do not print response bodies, player names or file contents to a public log.
  console.error('::error::賽事檢查失敗。請核對資料分支、內建快照與官方來源。')
  process.exitCode=1
})
module.exports={catalog,refresh,providers,verifiedDeck,checkSnapshot,sync,previousCheck,reportCheck}
