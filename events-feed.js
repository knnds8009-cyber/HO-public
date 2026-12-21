// The two public sites use the same read-only JSON feed. A missing network,
// cache or compatible catalog leaves the bundled tournament data usable.
;(() => {
  'use strict'
  const root='https://raw.githubusercontent.com/knnds8009-cyber/HO-public/codex/daily-events/'
  const snapshot=root+'events.json',cacheName='holo-public-events-v1'
  const hour=3600000,limit=12*1024*1024
  const check=ok=>{if(!ok)throw Error('賽事快照未通過核對')}
  const count=n=>Number.isSafeInteger(n)&&n>=0
  const label=s=>typeof s==='string'&&s.length<=512
  const day=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&new Date(s).toISOString().slice(0,10)===s
  const fields=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
    Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
  const equal=(a,b)=>Array.isArray(a)&&a.length===b.length&&b.every((v,i)=>a[i]===v)
  const decode=bytes=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))

  function newer(meta,prior){
    check(fields(meta,['format','updated','notice','sha256'])&&meta.format===1)
    const {updated,sha256,notice}=meta
    check(typeof updated==='string'&&updated.length===24&&new Date(updated).toISOString()===updated)
    if(updated<=prior.updated)return false
    check(typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256))
    check(fields(notice,['today','latest','events','entries','codes']))
    const {today,latest,events,entries,codes}=notice
    check(today===new Date(Date.parse(updated)+8*hour).toISOString().slice(0,10))
    check(day(latest)&&latest<=new Date(Date.parse(updated)+9*hour).toISOString().slice(0,10))
    check(count(events)&&count(entries)&&count(codes)&&entries>0&&events<=entries&&codes<=entries)
    return true
  }

  // The old file indices and packed decks must keep their original meanings.
  function checkDecks(data,prior){
    const core=window.DeckCore,{files,decks}=data
    check(Array.isArray(files)&&files.length<=core.byFile.size&&prior.files.every((f,i)=>files[i]===f))
    check(new Set(files).size===files.length&&files.every(f=>core.byFile.has(f)))
    check(decks&&typeof decks==='object'&&!Array.isArray(decks))
    for(const code of Object.keys(prior.decks))check(equal(decks[code],prior.decks[code]))
    for(const code of Object.keys(decks)){
      if(Object.hasOwn(prior.decks,code))continue
      const pack=decks[code]
      check(/^[A-Z0-9]{4,8}$/.test(code)&&Array.isArray(pack)&&label(pack[0]))
      check(pack.length>=7&&pack.length<=143&&pack.length%2===1&&core.byFile.get(files[pack[1]])?.zone===0)
      const items=[],seen=new Set()
      for(let i=1;i<pack.length;i+=2){
        const index=pack[i],qty=pack[i+1]
        check(count(index)&&index<files.length&&!seen.has(index)&&count(qty)&&qty>=1&&qty<=50)
        seen.add(index)
        items.push({file:files[index],qty})
      }
      const {totals,issues}=core.stats({items})
      check(!issues.length&&equal(totals,[1,50,20]))
    }
  }

  function checkEvents(data,prior,notice){
    const old=new Map(prior.events.map(e=>[e.id,e])),ids=new Set(),months=new Set(),codes=new Set()
    const keys=['id','date','title','series','organizer','pref','players','teamSize','tier']
    let last=notice.latest,added=0
    check(Array.isArray(data.events)&&data.events[0]?.date===last)
    for(const e of data.events){
      check(fields(e,[...keys,'entries'])&&count(e.id)&&e.id>0&&!ids.has(e.id))
      ids.add(e.id)
      check(day(e.date)&&e.date<=last)
      last=e.date
      months.add(last.slice(0,7))
      const previous=old.get(e.id)
      if(previous){
        check(keys.every(k=>e[k]===previous[k])&&e.entries.length===previous.entries.length)
        old.delete(e.id)
      }
      check(label(e.title)&&label(e.series)&&label(e.organizer)&&['S','A','B','C','U'].includes(e.tier))
      check(count(e.pref)&&e.pref>=1&&e.pref<=47&&count(e.players)&&[1,3].includes(e.teamSize))
      check(Array.isArray(e.entries)&&e.entries.length>0&&e.entries.length<=e.players*e.teamSize)
      let publicDeck=false
      for(const [i,row] of e.entries.entries()){
        check(Array.isArray(row)&&row.length>=3&&row.length<=5)
        const [rank,name,code,team='',group='']=row
        check(count(rank)&&rank>=1&&rank<=e.players&&label(name)&&label(team)&&label(group))
        check(typeof code==='string'&&(!code||Object.hasOwn(data.decks,code)))
        if(code){codes.add(code);publicDeck=true}
        const before=previous?.entries[i]
        // Existing placings, including ties, may only gain a missing code.
        if(before){
          check(before.length===row.length&&before.every((v,j)=>v===row[j]||(j===2&&!v)))
          if(!before[2]&&code)added++
        }else added++
      }
      check(publicDeck)
    }
    check(!old.size&&equal(data.months,[...months])&&codes.size===Object.keys(data.decks).length)
    // A device may have skipped several daily runs. The bulletin describes
    // only the final run, so its counts cannot exceed the cumulative changes.
    check(notice.events<=ids.size-prior.events.length&&notice.entries<=added&&
      notice.codes<=codes.size-Object.keys(prior.decks).length)
  }

  async function verify(bytes,meta,prior){
    const hash=await crypto.subtle.digest('SHA-256',bytes)
    check(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')===meta.sha256)
    const data=decode(bytes)
    check(fields(data,['updated','months','files','events','decks'])&&data.updated===meta.updated)
    checkDecks(data,prior)
    checkEvents(data,prior,meta.notice)
    return data
  }

  async function read(url,max){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000)
    try{
      const res=await fetch(url,{signal:controller.signal,credentials:'omit',mode:'cors',
        referrerPolicy:'no-referrer',cache:'no-store',redirect:'error'})
      check(res.ok&&Number(res.headers.get('Content-Length'))<=max)
      const bytes=await res.arrayBuffer()
      check(bytes.byteLength<=max)
      return bytes
    }finally{clearTimeout(timer)}
  }

  function start(baseline,apply){
    if(!(location.origin==='https://holotcg-sleep.pages.dev'||
      (location.origin==='https://knnds8009-cyber.github.io'&&location.pathname.startsWith('/HO-public/'))))return
    let current=baseline,busy=false,retryAt=0,store
    async function accept(bytes,meta){
      const data=await verify(bytes,meta,current)
      apply(data,meta.notice)
      current=data
    }
    async function checkFeed(){
      if(busy||document.hidden||Date.now()<retryAt)return
      busy=true
      try{
        const meta=decode(await read(root+'latest.json',4096))
        if(newer(meta,current)){
          const bytes=await read(snapshot,limit)
          await accept(bytes,meta)
          // Commit bytes and their manifest together. A partial CDN update,
          // failed verification or quota error must not evict the last copy.
          if(store){
            const cached=await store.match(snapshot)
            if(!cached||cached.headers.get('x-updated')<meta.updated)
              await store.put(snapshot,new Response(bytes,{headers:{'x-meta':JSON.stringify(meta),'x-updated':meta.updated}}))
          }
        }
        retryAt=Date.now()+hour
      }catch{retryAt=Date.now()+60000}
      finally{busy=false}
    }
    async function boot(){
      try{
        store=await caches.open(cacheName)
        const cached=await store.match(snapshot)
        if(cached){
          const meta=JSON.parse(cached.headers.get('x-meta'))
          if(newer(meta,current))await accept(await cached.arrayBuffer(),meta)
        }
      }catch{} // Private browsing, cache eviction or an incompatible old copy.
      document.addEventListener('visibilitychange',checkFeed)
      window.addEventListener('pageshow',checkFeed)
      window.addEventListener('online',checkFeed)
      setInterval(checkFeed,hour)
      return checkFeed()
    }
    return boot()
  }
  window.HoloEventFeed={start}
})()
