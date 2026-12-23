// The two public sites use the same read-only JSON feed. A missing network,
// cache or compatible catalog leaves the bundled tournament data usable.
;(() => {
  'use strict'
  const root='https://raw.githubusercontent.com/knnds8009-cyber/HO-public/codex/daily-events/'
  const snapshot=root+'events.json',cacheName='holo-public-events-v1'
  const archive=root+'history.json',archiveLimit=256*1024
  const minute=60000,hour=60*minute,dayMs=24*hour,limit=12*1024*1024
  // Taiwan 09:00 is 01:00 UTC, independent of the device's time zone.
  const roundStart=ms=>Math.floor((ms-hour)/dayMs)*dayMs+hour
  function interval(ms,updated){
    const start=roundStart(ms),elapsed=ms-start
    if(Date.parse(updated)>=start||elapsed>=hour)return hour
    // The job starts at nine but verification and publication take time.
    if(elapsed<5*minute)return 5000
    return elapsed<30*minute?15000:30000
  }
  const check=ok=>{if(!ok)throw Error('賽事快照未通過核對')}
  const count=n=>Number.isSafeInteger(n)&&n>=0
  const label=s=>typeof s==='string'&&s.length<=512
  const day=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&new Date(s).toISOString().slice(0,10)===s
  const fields=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
    Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
  const equal=(a,b)=>Array.isArray(a)&&a.length===b.length&&b.every((v,i)=>a[i]===v)
  const decode=bytes=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))

  const noticeKeys=['today','latest','events','entries','codes']
  const timestamp=s=>typeof s==='string'&&s.length===24&&new Date(s).toISOString()===s
  function checkNotice(updated,notice){
    const {today,latest,events,entries,codes}=notice
    check(today===new Date(Date.parse(updated)+8*hour).toISOString().slice(0,10))
    check(day(latest)&&latest<=new Date(Date.parse(updated)+9*hour).toISOString().slice(0,10))
    check(count(events)&&count(entries)&&count(codes)&&entries>0&&events<=entries&&codes<=entries)
  }

  function newer(meta,prior){
    check(fields(meta,['format','updated','notice','sha256'])&&meta.format===1)
    const {updated,sha256,notice}=meta
    check(timestamp(updated))
    if(updated<=prior.updated)return false
    check(typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256))
    check(fields(notice,noticeKeys))
    checkNotice(updated,notice)
    return true
  }

  function checkHistory(bytes,meta){
    check(bytes.byteLength<=archiveLimit)
    const history=decode(bytes)
    check(fields(history,['format','updated','notices'])&&history.format===1&&history.updated===meta.updated)
    const {notices}=history
    check(Array.isArray(notices)&&notices.length>0)
    const first=new Date(Date.parse(meta.notice.today)-29*24*hour).toISOString().slice(0,10)
    for(const [i,row] of notices.entries()){
      check(fields(row,['updated',...noticeKeys])&&timestamp(row.updated))
      checkNotice(row.updated,row)
      check(row.today>=first)
      if(i)check(row.updated<notices[i-1].updated&&row.latest<=notices[i-1].latest)
      else check(row.updated===meta.updated&&noticeKeys.every(k=>row[k]===meta.notice[k]))
    }
    return notices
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

  function start(baseline,apply,receiveHistory){
    if(!(location.origin==='https://holotcg-sleep.pages.dev'||
      (location.origin==='https://knnds8009-cyber.github.io'&&location.pathname.startsWith('/HO-public/'))))return
    let current=baseline,busy=false,retryAt=0,store,timer,failures=0
    let pendingHistory,historyRetryAt=0
    async function accept(bytes,meta){
      const data=await verify(bytes,meta,current)
      check(apply(data,meta.notice)!==false)
      current=data
      if(typeof receiveHistory==='function'&&meta.updated>(window.HoloTournamentNotices?.[0]?.updated||'')){
        pendingHistory=meta
        historyRetryAt=0
      }
    }
    // A missing or stale archive never invalidates the verified snapshot.
    // Retain its manifest for a retry even if latest.json has not changed.
    async function history(fromCache,suffix=''){
      if(!pendingHistory||Date.now()<historyRetryAt)return
      try{
        const cached=fromCache&&await store.match(archive)
        if(fromCache&&!cached)return
        const bytes=cached?await cached.arrayBuffer():await read(archive+suffix,archiveLimit)
        const meta=pendingHistory
        receiveHistory(checkHistory(bytes,meta))
        pendingHistory=null
        if(!fromCache&&store){
          const old=await store.match(archive)
          if((old?.headers.get('x-updated')||'')<=meta.updated)
            await store.put(archive,new Response(bytes,{headers:{'x-updated':meta.updated}}))
        }
      }catch{if(!fromCache)historyRetryAt=Date.now()+60000}
    }
    const paused=()=>document.hidden||window.navigator?.onLine===false
    function schedule(){
      clearTimeout(timer)
      if(!paused())timer=setTimeout(checkFeed,Math.max(0,retryAt-Date.now()))
    }
    async function checkFeed(){
      clearTimeout(timer)
      if(busy||paused())return
      busy=true
      const started=Date.now(),pace=interval(started,current.updated)
      // A shared public time slot avoids the previous CDN response. Keep
      // the three allowlisted paths and the unversioned offline cache keys.
      const suffix=pace<hour?'?slot='+Math.floor(started/pace)*pace:''
      const boundary=roundStart(started)+dayMs
      try{
        if(started<retryAt)return
        const meta=decode(await read(root+'latest.json'+suffix,4096))
        if(newer(meta,current)){
          const bytes=await read(snapshot+suffix,limit)
          await accept(bytes,meta)
          // Commit bytes and their manifest together. A partial CDN update,
          // failed verification or quota error must not evict the last copy.
          if(store){
            const cached=await store.match(snapshot)
            if(!cached||cached.headers.get('x-updated')<meta.updated)
              await store.put(snapshot,new Response(bytes,{headers:{'x-meta':JSON.stringify(meta),'x-updated':meta.updated}}))
          }
        }
        failures=0
        const now=Date.now()
        // Cap even a slow 08:59 request at the boundary it started before.
        retryAt=Math.min(boundary,now+interval(now,current.updated))
      }catch{
        failures++
        const delay=pace<hour?Math.min(minute,5000*2**Math.min(failures,4)):minute
        retryAt=Math.min(boundary,Date.now()+delay)
      }finally{
        if(!paused())await history(false,suffix)
        busy=false
        schedule()
      }
    }
    async function boot(){
      try{
        store=await caches.open(cacheName)
        const cached=await store.match(snapshot)
        if(cached){
          const meta=JSON.parse(cached.headers.get('x-meta'))
          if(newer(meta,current)){
            await accept(await cached.arrayBuffer(),meta)
            await history(true)
          }
        }
      }catch{} // Private browsing, cache eviction or an incompatible old copy.
      document.addEventListener('visibilitychange',checkFeed)
      window.addEventListener('pageshow',checkFeed)
      window.addEventListener('offline',()=>clearTimeout(timer))
      window.addEventListener('online',()=>{
        if(failures)retryAt=0
        return checkFeed()
      })
      return checkFeed()
    }
    return boot()
  }
  window.HoloEventFeed={start}
})()
