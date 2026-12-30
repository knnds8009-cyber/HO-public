;(globalThis.HoloCardStart||(fn=>fn()))(()=>{
// Deck data is keyed by the exact printing, with card-number limits across printings.
;((host)=>{
  'use strict'
  const cards=host.CATALOG.cards
  const byFile=new Map(), byToken=new Map(),oldFiles=new Map(),oldTokens=new Map()
  const limits=[1,50,20], names=['主推','主牌','能量']
  const zone=c=>c.type==='主推卡'?0:c.type==='能量卡'?2:1
  const free=c=>c.skills.some(a=>a.key==='extra'&&a.ja.includes('デッキに何枚でも入れられる'))
  const cap=c=>zone(c)===1&&!free(c)?4:limits[zone(c)]
  // A shared art group may contain both base-set and reprinted editions.
  const isOriginal=(card,p)=>p.set===card.id.split('-')[0]
  // Official Japanese card-list labels for translated or abbreviated entries.
  // Keep the original catalog values for search and the internal codes for saves.
  const setTitles=new Map([
    ['hYS01','スタートエールセット'],
    ['hBP08','ブースターパック バウンサーバウンド'],
    ['hBP10','ブースターパック グローリー・エコー'],
    ['hSD17','ライブスタートデッキ 星街すいせい'],
    ['hSD18','ライブスタートデッキ 森カリオペ'],
    ['hSD19','ライブスタートデッキ 大空スバル'],
    ['hBD24','誕生日記念特典カード'],
    ['PC_Set','【イベント物販／hololive production OFFICIAL SHOP限定商品】オフィシャルホロカコレクション-PCセット-'],
    ['hCS01','【hololive production OFFICIAL SHOP限定】hololive OFFICIAL CARD GAME 1st Anniversary Celebration Set'],
    ['Twin_Wafer','hololive OFFICIAL CARD GAME ツインウエハース'],
    ['hSS01','クリスマススペシャルセット2026'],
    ['hSD2025summer','【イベント物販限定商品】スタートデッキセット-2025 ホロナツパラダイスver.']
  ])
  // The catalog and collection use the same categories, including the two
  // cross-product groupings for cheer cards and birthday cards.
  const filters={
    types:['主推卡','成員卡','支援卡','能量卡'],
    colors:['紅','白','藍','綠','黃','紫',['無','無色']],
    sets:host.CATALOG.series.map(([code,title])=>{
      const label=setTitles.get(code)||title
      return [code,label.startsWith(code)?label:code+'　'+label]
    }),
    matchesPrint(card,print,{set,rarity}){
      return (!rarity||print.rarity===rarity)&&(!set||print.set===set||
        (set==='energy'&&card.type==='能量卡')||(set==='hBD24'&&card.id.startsWith('hBD24-')))
    }
  }
  function reprintLabel(card,print){
    if(isOriginal(card,print)||!card.prints.some(p=>isOriginal(card,p)))return ''
    return print.set+' 再錄'
  }
  // Each product is counted once even when it contains multiple rarities or artworks.
  const productKind=set=>/^h(?:EB|BP)\d+$/.test(set)?'補充包':set.startsWith('hSD')?'起始牌組':'特典與其他'
  const productKinds=['補充包','起始牌組','特典與其他']
  function reprintSets(card,prints=card.prints){
    const sets=new Set(prints.filter(p=>reprintLabel(card,p)).map(p=>p.set))
    return [...sets].sort((a,b)=>productKinds.indexOf(productKind(a))-productKinds.indexOf(productKind(b))||a.localeCompare(b))
  }
  const order=['Debut','1st','1st Buzz','2nd','Spot','工作人員','道具','事件','工具','吉祥物','粉絲']
  // Printed product labels can be corrected without changing existing HT1 codes.
  const keyOf=(c,p)=>c.id+'_'+(p.sourceVersion||p.version)+'@'+(p.sourceSet||p.set)
  const utf8=new TextEncoder()
  // These hashes are stable labels and a typo check, not authentication.
  const checksum=bytes=>{
    let h=2166136261
    for(const b of bytes)h=Math.imul(h^b,16777619)
    return h>>>0
  }
  for(const card of cards){
    for(const print of card.prints){
      const key=keyOf(card,print),token=checksum(utf8.encode(key))
      const record={card,print,key,token,zone:zone(card)}
      if(byToken.has(token))throw Error('收錄代碼重複 '+key)
      byFile.set(print.file,record)
      byToken.set(token,record)
    }
  }
  // Resolve retired file paths and HT1 tokens without adding them to the catalog.
  function previous(file,key,print,notice=''){
    const token=checksum(utf8.encode(key))
    if(byToken.has(token)||oldTokens.has(token)||byFile.has(file)||oldFiles.has(file))throw Error('舊版代碼重複 '+key)
    oldFiles.set(file,{file:print.file,notice})
    oldTokens.set(token,file)
  }
  for(const card of cards)for(const p of card.prints){
    for(const a of p.aliases||[])previous(a.file,keyOf(card,a),p)
  }
  // Old drafts included ten parallel cards and one white cheer exclusive to that release.
  for(const [no,rarity] of Object.entries({'016':'S','018':'S','019':'S','020':'SR','029':'S','030':'S','031':'SR','094':'S','095':'SR','114':'S'})){
    const id='hBP01-'+no,stem=id+'_'+rarity
    const p=cards.find(c=>c.id===id)?.prints.find(p=>p.set==='hBP01'&&['C','U','R'].includes(p.rarity))
    if(p)previous('cards/hBP01_EN/'+stem+'.png',stem+'@hBP01_EN',p,id+' → 日版 '+p.rarity)
  }
  const white=byFile.get('cards/energy/hY01-001_C.webp')
  if(white)previous('cards/energy/hY01-008_P.png','hY01-008_P@energy',white.print,'hY01-008 → hY01-001 白色聲援')
  const resolveFile=file=>byFile.has(file)?file:oldFiles.get(file)?.file??null
  // Keep retired paths until validation so older HT1/HB1 records can migrate together.
  const resolveToken=token=>byToken.get(token)?.print.file??oldTokens.get(token)??null
  function compare(a,b){
    const x=byFile.get(a.file),y=byFile.get(b.file)
    return x.zone-y.zone||order.indexOf(x.card.level||x.card.subtype)-order.indexOf(y.card.level||y.card.subtype)
      ||x.card.id.localeCompare(y.card.id)||x.key.localeCompare(y.key)
  }
  function validate(deck){
    if(!Array.isArray(deck?.items)||deck.items.length>71)throw Error('牌組清單格式或張數不正確。')
    const quantities=new Map(),totals=[0,0,0],changes=[]
    for(const item of deck.items){
      const prior=oldFiles.get(item?.file),file=prior?.file||item?.file
      if(prior?.notice)changes.push(prior.notice)
      const rec=byFile.get(file)
      if(!rec)throw Error('牌組包含尚未收錄的卡片。')
      if(!Number.isSafeInteger(item.qty)||item.qty<1)throw Error('牌組張數不正確。')
      totals[rec.zone]+=item.qty
      if(totals[rec.zone]>limits[rec.zone])throw Error(names[rec.zone]+'超過 '+limits[rec.zone]+' 張。')
      quantities.set(file,(quantities.get(file)||0)+item.qty)
    }
    const items=Array.from(quantities,([file,qty])=>({file,qty})).sort(compare)
    const result={name:String(deck.name||'').trim().slice(0,60),items}
    if(changes.length)result.changes=changes
    return result
  }
  function stats(deck){
    const totals=[0,0,0],copies=new Map(),issues=[]
    let debut=0
    for(const {file,qty} of deck.items){
      const {card,zone}=byFile.get(file)
      totals[zone]+=qty
      if(card.level==='Debut')debut+=qty
      copies.set(card,(copies.get(card)||0)+qty)
    }
    for(const [c,n] of copies)if(n>cap(c))issues.push(c.id+' 共 '+n+' 張，超過 '+cap(c)+' 張。')
    if(totals[1]&&!debut)issues.push('主牌需要至少 1 張 Debut 才能起手。')
    return {totals,copies,issues,debut}
  }
  function stockByKey(owned,exact){
    const stock=new Map()
    for(const [path,qty] of owned){
      const file=resolveFile(path)
      if(!file||!Number.isSafeInteger(qty)||qty<1)continue
      const key=exact?file:byFile.get(file).card.id
      stock.set(key,(stock.get(key)||0)+qty)
    }
    return stock
  }
  // Group demand first so a single owned copy cannot cover two requested prints.
  function deckNeeds(deck,exact){
    const groups=new Map()
    for(const item of deck.items){
      const file=resolveFile(item.file),{card,print,zone}=byFile.get(file),key=exact?file:card.id
      // The cheer deck is built and collected normally, but never reserves stock.
      if(zone===2)continue
      if(!groups.has(key))groups.set(key,{file,card,print,zone,need:0,have:0,missing:0})
      groups.get(key).need+=item.qty
    }
    return groups
  }
  function compareStock(groups,stock){
    let total=0,missing=0
    for(const [key,row] of groups){
      row.have=stock.get(key)||0
      row.missing=Math.max(0,row.need-row.have)
      missing+=row.missing
      total+=row.need
    }
    return {rows:Array.from(groups.values()),missing,total}
  }
  // The caller excludes the deck being edited. Keep full demand for the
  // breakdown, but never transfer another deck's deficit to the current one.
  function availableStock(owned,others=[],exact=false){
    const result=new Map()
    const entry=count=>({owned:count,allocated:0,available:count,sources:[]})
    for(const [key,count] of stockByKey(owned,exact))result.set(key,entry(count))
    for(const deck of others){
      for(const [key,{need}] of deckNeeds(deck,exact)){
        if(!result.has(key))result.set(key,entry(0))
        const row=result.get(key)
        row.allocated+=need
        row.available=Math.max(0,row.owned-row.allocated)
        row.sources.push({name:deck.name,need})
      }
    }
    return result
  }
  function shortage(deck,owned,exact=false,others=[]){
    const groups=deckNeeds(deck,exact)
    if(!others.length)return compareStock(groups,stockByKey(owned,exact))
    const balances=availableStock(owned,others,exact),stock=new Map()
    for(const [key,row] of groups){
      const balance=balances.get(key)
      row.owned=balance?.owned??0
      row.allocated=balance?.allocated??0
      row.reservedBy=balance?.sources??[]
      stock.set(key,balance?.available??0)
    }
    return compareStock(groups,stock)
  }
  // Allocate physical copies once, in caller-provided priority order. Within a
  // deck match all requested printings before substituting by card number.
  function allocateStock(owned,decks){
    const baseline=distribute(owned,decks)
    if(!decks.some(deck=>deck.stockPrints?.length))return baseline
    // A printing preference must never change the number of copies a deck gets.
    // Cap each reservation at its actual share, including after a collection edit.
    const available=stockByKey(owned,true)
    const reserved=decks.map((deck,i)=>{
      if(!deck.stockPrints?.length)return
      const remaining=new Map(baseline[i].rows.map(r=>[r.card.id,r.assigned])),locked=new Map()
      for(const item of deck.stockPrints){
        const file=resolveFile(item.file),id=byFile.get(file)?.card.id
        const n=Math.min(remaining.get(id)||0,available.get(file)||0,item.qty)
        if(!Number.isSafeInteger(n)||n<=0)continue
        remaining.set(id,remaining.get(id)-n)
        available.set(file,available.get(file)-n)
        locked.set(file,(locked.get(file)||0)+n)
      }
      return locked
    })
    return distribute(owned,decks,available,reserved)
  }
  function distribute(owned,decks,left=stockByKey(owned,true),reserved=[]){
    const totals=stockByKey(owned,false),byId=new Map()
    const pending=[]
    const after=(need,n)=>Number.isSafeInteger(n)&&n>0?Math.max(0,need-n):need
    const plans=decks.map((deck,index)=>{
      const locked=reserved[index]
      const requests=new Map(),used=new Map(),byFile=new Map(),rows=[]
      let total=0
      for(const item of deckNeeds(deck,true).values()){
        const id=item.card.id
        if(!requests.has(id))requests.set(id,[])
        requests.get(id).push(item)
      }
      for(const [id,prints] of requests){
        const {card,file,print,zone}=prints[0]
        const need=prints.reduce((n,item)=>n+item.need,0)
        const target=after(need,deck.missing?.[id])
        const first=Math.min(target,after(need,deck.stockDeferred?.[id]))
        const row={card,file,print,zone,need,owned:totals.get(id)||0,assigned:0,missing:need}
        for(const p of prints)byFile.set(p.file,p.need)
        function fillFrom(stock,limit){
          function take(path,wanted){
            const available=stock.get(path)||0,n=Math.min(wanted,available,limit-row.assigned)
            if(n){
              stock.set(path,available-n)
              used.set(path,(used.get(path)||0)+n)
              row.assigned+=n
            }
            return n
          }
          for(const p of prints){
            if(row.assigned===limit)break
            const gap=byFile.get(p.file)
            byFile.set(p.file,gap-take(p.file,gap))
          }
          const matched=row.assigned
          for(const p of card.prints){
            if(row.assigned===limit)break
            take(p.file,limit-row.assigned)
          }
          // Attribute substitutions to still-unmatched rows in display order.
          let extra=row.assigned-matched
          for(const p of prints){
            if(!extra)break
            const gap=byFile.get(p.file),n=Math.min(extra,gap)
            byFile.set(p.file,gap-n)
            extra-=n
          }
        }
        function fill(limit){
          if(locked?.size)fillFrom(locked,limit)
          fillFrom(left,limit)
          row.missing=need-row.assigned
        }
        fill(first)
        if(first<target)pending.push(()=>fill(target))
        rows.push(row)
        total+=need
        if(!byId.has(id))byId.set(id,[])
        byId.get(id).push({name:deck.name,row})
      }
      return {name:deck.name,total,rows,byFile,used}
    })
    // Deferred copies can only use stock left after every deck's first pass.
    for(const fill of pending)fill()
    // Report actual assignments, including those made after this deck.
    for(const entries of byId.values()){
      const holders=entries.filter(e=>e.row.assigned)
      const assigned=holders.reduce((n,e)=>n+e.row.assigned,0)
      for(const {row} of entries){
        row.allocated=assigned-row.assigned
        row.have=row.owned-row.allocated
        row.idle=row.have-row.assigned
        row.reservedBy=holders.filter(e=>e.row!==row).map(e=>({name:e.name,need:e.row.assigned}))
      }
    }
    return plans.map(({name,total,rows,byFile,used})=>{
      const items=Array.from(used,([file,qty])=>({file,qty}))
      const missing=rows.reduce((n,row)=>n+row.missing,0)
      return {total,missing,rows,byFile,used:{name,items}}
    })
  }
  // The library supplies decks in allocation order. Leave older allocations
  // intact where possible, and never use another featured deck as a donor.
  function priorityOptions(decks,results,targetIndex){
    if(!decks[targetIndex]?.featured)return []
    const options=[]
    for(const row of results[targetIndex].rows){
      if(!row.missing)continue
      const idle=Math.min(row.idle,row.missing),moves=new Map()
      let left=row.missing-idle
      for(let i=decks.length-1;i>=0&&left;i--){
        if(decks[i].featured)continue
        const source=results[i].rows.find(r=>r.card.id===row.card.id)
        if(!source?.assigned)continue
        const n=Math.min(source.assigned,left)
        moves.set(i,n)
        left-=n
      }
      if(left<row.missing)options.push({row,qty:row.missing-left,idle,moves})
    }
    return options
  }
  // Move assigned copies between decks using one aligned allocation snapshot.
  // The caller controls deck order, storage and confirmation.
  function transferStock(decks,results,targetIndex,id,moves){
    if(!Array.isArray(decks)||!Array.isArray(results)||decks.length!==results.length||
      !Number.isInteger(targetIndex)||!decks[targetIndex]||typeof id!=='string')
      throw Error('找不到要調入的牌組或卡號。')
    if(!moves?.size||typeof moves.entries!=='function'||typeof moves.get!=='function')
      throw Error('請選擇要調出卡片的牌組。')
    const stale='牌組或分配已變更，請重新確認。'
    const rows=decks.map((deck,i)=>{
      const result=results[i]
      // A draft may receive its name when the transfer is confirmed.
      if(!Array.isArray(deck?.items)||!Array.isArray(result?.rows)||
        (i!==targetIndex&&result.used?.name!==deck.name))
        throw Error(stale)
      const row=result.rows.find(r=>r.card.id===id)
      const need=deck.items.reduce((n,item)=>byFile.get(resolveFile(item.file))?.card.id===id?n+item.qty:n,0)
      if((row?.need??0)!==need)throw Error(stale)
      return row
    })
    const target=rows[targetIndex]
    if(!target)throw Error('目前牌組沒有這個卡號。')
    let total=target.idle
    for(const row of rows){
      if(!row)continue
      if(row.owned!==target.owned||row.have-row.assigned!==target.idle||
        !Number.isSafeInteger(row.assigned)||row.assigned<0||row.assigned>row.need)throw Error(stale)
      total+=row.assigned
    }
    if(total!==target.owned)throw Error(stale)
    let wanted=target.have
    for(const [i,n] of moves.entries()){
      if(!Number.isInteger(i)||i===targetIndex||!rows[i])throw Error('調出牌組不正確。')
      if(decks[targetIndex].featured&&decks[i].featured)throw Error('主推牌組之間不可互相調度。')
      if(!Number.isSafeInteger(n)||n<=0||n>rows[i].assigned)
        throw Error('調出張數必須是正整數，且不能超過該副已分配的張數。')
      wanted+=n
    }
    if(wanted>target.need)throw Error('優先使用閒置卡片後，調入張數超過本副需求。')
    function setCount(next,key,n){
      const values={...next[key]}
      if(n>0)values[id]=n
      else delete values[id]
      if(Object.keys(values).length)next[key]=values
      else delete next[key]
    }
    // Reserve everyone's resulting allocation in pass one. This also prevents
    // an unrelated deck with an unmet need from taking the transferred copies.
    return decks.map((deck,i)=>{
      const row=rows[i],next={...deck}
      if(!row)return next
      const assigned=i===targetIndex?wanted:row.assigned-(moves.get(i)||0)
      const gap=row.need-assigned
      if(i===targetIndex&&Object.hasOwn(deck.missing||{},id))
        setCount(next,'missing',Math.min(gap,deck.missing[id]))
      setCount(next,'stockDeferred',gap)
      return next
    })
  }
  function allShortage(decks,owned,exact=false,separate=false){
    const stock=stockByKey(owned,exact),groups=new Map()
    let completed=0
    for(const deck of decks){
      const needs=deckNeeds(deck,exact)
      let complete=needs.size>0
      for(const [key,item] of needs){
        if(!groups.has(key))groups.set(key,{...item,need:0,sources:[]})
        const row=groups.get(key),need=item.need
        // Assess each deck alone, even when all decks must be built simultaneously.
        const missing=Math.max(0,need-(stock.get(key)||0))
        if(missing)complete=false
        row.sources.push({name:deck.name,need,missing})
        row.need=separate?row.need+need:Math.max(row.need,need)
      }
      if(complete)completed++
    }
    return {...compareStock(groups,stock),completed}
  }
  // HT1 contains the deck name and 5 bytes per printing. It has no network dependency.
  function encode(deck){
    const {name,items}=validate(deck),label=utf8.encode(name)
    const bytes=new Uint8Array(1+label.length+5*items.length+4),view=new DataView(bytes.buffer)
    bytes[0]=label.length
    bytes.set(label,1)
    let pos=1+label.length
    for(const {file,qty} of items){
      view.setUint32(pos,byFile.get(file).token)
      bytes[pos+4]=qty
      pos+=5
    }
    view.setUint32(pos,checksum(bytes.subarray(0,pos)))
    return 'HT1.'+btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
  }
  function decode(code){
    const error=()=>Error('分享碼不完整或已被修改，請重新複製整段 HT1 代碼。')
    const raw=code.replace(/\s/g,'')
    if(!/^HT1\.[\w-]{7,850}$/.test(raw))throw error()
    let bytes
    try{bytes=Uint8Array.from(atob(raw.slice(4).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))}catch{throw error()}
    const view=new DataView(bytes.buffer),end=bytes.length-4,start=bytes[0]+1
    if(start>end||(end-start)%5||view.getUint32(end)!==checksum(bytes.subarray(0,end)))throw error()
    const name=new TextDecoder().decode(bytes.subarray(1,start)),items=[]
    for(let i=start;i<end;i+=5){
      const file=resolveToken(view.getUint32(i))
      if(!file)throw Error('代碼中有此版圖鑑尚未收錄的卡片。')
      items.push({file,qty:bytes[i+4]})
    }
    return validate({name,items})
  }
  host.DeckCore={byFile,resolveFile,resolveToken,checksum,availableStock,allocateStock,priorityOptions,transferStock,shortage,allShortage,validate,stats,encode,decode,zone,cap,limits,names,reprintLabel,isOriginal,reprintSets,productKind,filters}
})(globalThis)

})
