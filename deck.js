;(()=>{
  'use strict'
  const D=window.DeckCore,$=id=>document.getElementById(id)
  const el=(tag,cls='',txt='')=>{const t=document.createElement(tag);t.className=cls;t.textContent=txt;return t}
  function button(txt,fn,cls=''){
    const b=el('button',cls,txt);b.type='button';b.onclick=fn;return b
  }
  const empty=()=>({name:'',items:[]})
  const currentKey='holotcg-tw.draft.v1',libraryKey='holotcg-tw.library.v1'
  let draft=empty(),history=[],showCard,showSavedCard,toastTimer,storageWarning=false
  // An existing draft alone does not put someone browsing the catalog into edit mode.
  let catalogMode='browse',page='builder',scanOrigin=null
  const tasks={
    edit:{tab:'myDecks',back:'我的牌組',label:'組牌'},
    collection:{tab:'myCollection',back:'我的收藏',label:'手動收錄'},
    wish:{tab:'myWishes',back:'我的願望',label:'找卡許願'},
    scan:{back:'拍卡',label:'輸入卡號'}
  }
  function detailMode(){
    if($('scanner').open)return 'browse'
    if(!$('builder').hidden)return catalogMode
    if(!$('mine').hidden&&!$('collection').hidden&&!$('ownedTools').hidden)return 'collection'
    return 'browse'
  }
  const raw=key=>{try{return localStorage.getItem(key)}catch{return undefined}}
  const libraryTabKey='holotcg-tw.libraryTab.v1'
  // Saving, copying or importing can reveal a deck without changing the user's choice.
  let preferredFeatured=raw(libraryTabKey)==='featured',featuredView=preferredFeatured
  let draftRaw,libraryRaw,draftSupply,lastReceipt
  // The editing reference belongs to the local draft only. Saved decks and shares
  // still use DeckCore's plain name and items.
  const sourceOf=({name,updated})=>({name,updated})
  const matchesSource=(deck,source)=>source&&deck.name===source.name&&deck.updated===source.updated
  function deckWithMarks(entry){
    const value=D.validate(entry)
    if(entry.missing){
      const marked=window.BackupData.normalizeMissing(value.items,entry.missing)
      if(Object.keys(marked).length)value.missing=marked
    }
    return value
  }
  function localDraft(entry){
    const value=deckWithMarks(entry),source=entry.editSource
    if(typeof source?.name==='string'&&source.name&&Number.isSafeInteger(source.updated))
      value.editSource=sourceOf(source)
    return value
  }
  function readDraft(text,saved){
    const entry=text==null?empty():JSON.parse(text),value=localDraft(entry)
    if(typeof entry.name==='string'&&entry.name.length<=60)value.name=entry.name
    // Earlier versions did not track edits. Only offer an update when both
    // name and every printing/quantity match, and still confirm before saving.
    if(!value.editSource&&value.name&&value.items.length){
      const match=library(saved).find(d=>d?.name===value.name)
      // A scan appends a card number to the saved marks. Reading the draft
      // normalizes them to card order, so key order cannot identify an edit.
      const marks=Object.entries(match?.missing||{})
      if(match&&JSON.stringify(match.items)===JSON.stringify(entry.items)&&
        marks.length===Object.keys(value.missing||{}).length&&
        marks.every(([id,n])=>value.missing?.[id]===n))value.editSource=sourceOf(match)
    }
    return value
  }
  function toast(message){
    const box=$('deckToast');clearTimeout(toastTimer)
    box.textContent=message
    if(box.showPopover){if(!box.matches(':popover-open'))box.showPopover()}else box.classList.add('visible')
    toastTimer=setTimeout(()=>{box.hidePopover?.();box.classList.remove('visible')},3300)
  }
  function write(key,value){
    try{
      const text=JSON.stringify(value),storage=window.BackupStore||localStorage
      storage.setItem(key,text)
      if(key===currentKey)draftRaw=text
      else libraryRaw=text
      return true
    }
    catch{if(!storageWarning||key===libraryKey)toast('此瀏覽器無法儲存，請複製分享碼備份。');storageWarning=true;return false}
  }
  const snapshot=()=>D.validate(draft)
  const qty=file=>draft.items.find(x=>x.file===file)?.qty||0
  function update(next,remember=true){
    if(syncExternal(currentKey))return false
    const clean=localDraft(next)
    if(remember){history.push(localDraft(draft));if(history.length>80)history.shift()}
    draft=clean
    $('deckName').value=draft.name
    write(currentKey,draft)
    refresh()
    window.HoloCollection.refreshDraft?.()
    return true
  }
  function change(file,delta){
    const {card,print,zone}=D.byFile.get(file),state=D.stats(draft)
    let next=localDraft(draft),n=qty(file)
    if(delta>0){
      if(zone===0&&state.totals[0]){
        if(n){toast('這張主推卡已在牌組中。');return}
        next.items=next.items.filter(i=>D.byFile.get(i.file).zone!==0)
      }else{
        if(state.totals[zone]>=D.limits[zone]){toast(D.names[zone]+'已滿 '+D.limits[zone]+' 張。');return}
        if((state.copies.get(card)||0)>=D.cap(card)){toast(card.id+' 的所有版本合計最多 '+D.cap(card)+' 張。');return}
      }
    }else if(!n)return
    const item=next.items.find(x=>x.file===file)
    if(item)item.qty+=delta
    else if(delta>0)next.items.push({file,qty:delta})
    next.items=next.items.filter(x=>x.qty>0)
    if(!update(next))return
    if(zone===0&&delta>0&&state.totals[0])toast('主推已換成 '+card.title+' · '+print.rarity+'，可按復原。')
  }
  function controls(file,place){
    const c=el('div','dkQty dk-'+place)
    c.dataset.file=file
    const {card,print}=D.byFile.get(file)
    const title=card.title+' '+(D.reprintLabel(card,print)||print.set)+' '+print.version
    const minus=button('−',()=>change(file,-1),'dkMinus')
    const plus=button('＋',()=>change(file,1),'dkPlus')
    minus.setAttribute('aria-label','減少一張 '+title)
    plus.setAttribute('aria-label','加入牌組 '+title)
    plus.title='加入 '+title
    const number=el('span','dkNumber')
    c.append(minus,number,plus)
    if(place==='detail'){
      number.setAttribute('aria-live','polite')
      c.append(el('div','dkEditTarget'))
    }
    paint(c)
    return c
  }
  function paint(c){
    const file=c.dataset.file,n=qty(file),[minus,number,plus,target]=c.children
    if(c.classList.contains('dk-tile'))c.hidden=catalogMode!=='edit'
    const rec=D.byFile.get(file)
    const editing=!!target&&(catalogMode==='edit'||!!(draft.editSource||draft.items.length||draft.name||$('deckDrawer').open))
    const replace=!n&&rec.zone===0&&draft.items.some(x=>D.byFile.get(x.file).zone===0)
    minus.hidden=number.hidden=!(n||editing)
    minus.disabled=!n
    number.textContent=n+' 張'
    c.classList.toggle('hasQty',!!n||editing)
    plus.textContent=replace?'換主推':n||editing?'＋':'＋ 加入牌組'
    plus.disabled=!!n&&rec.zone===0
    if(target){
      target.hidden=!editing
      if(!editing)return
      const title=draft.name||draft.editSource?.name||'未命名牌組'
      target.replaceChildren(el('small','','編輯牌組'),el('b','',title))
      target.title=title
      number.setAttribute('aria-label','牌組內此版本 '+n+' 張')
      plus.classList.toggle('dkSwap',replace)
    }
  }
  function summary(totals){
    return totals.map((n,i)=>D.names[i]+' '+n+'/'+D.limits[i]).join('　')
  }
  // Preserve dormant cheer marks from older saves when editing unrelated cards.
  function legacyCheerMarks(deck,marks){
    if(!marks)return {}
    const cheer=deck.items.filter(({file})=>D.byFile.get(D.resolveFile(file))?.zone===2)
    return window.BackupData.normalizeMissing(cheer,marks,1)
  }
  // A newly requested copy must wait behind cards already in other decks.
  // Deferral is only a priority, not a permanent manual "missing" mark.
  function protectStock(deck,previous,prior,baseline){
    const requested=new Map(),reserved=new Map(),deferred=legacyCheerMarks(deck,previous.stockDeferred)
    for(const supply of baseline){
      if(supply===prior)continue
      for(const r of supply.rows)if(r.assigned)reserved.set(r.card.id,r.idle)
    }
    for(const {file,qty} of deck.items){
      const id=D.byFile.get(file).card.id
      requested.set(id,(requested.get(id)||0)+qty)
    }
    for(const [id,n] of requested){
      if(!reserved.has(id))continue
      const before=prior.rows.find(r=>r.card.id===id)
      const free=reserved.get(id)+(before?.assigned||0)
      const priority=before?before.need-Math.max(previous.missing?.[id]||0,previous.stockDeferred?.[id]||0):0
      const extra=n-Math.max(free,priority)
      if(extra>0)deferred[id]=extra
    }
    return Object.keys(deferred).length?deferred:undefined
  }
  // A draft replaces only its own source. A new deck goes after all saved decks.
  // Keep a protected printing across renames and unrelated edits. Explicit
  // changes to the requested printings of that card supersede the preference.
  function carryPrints(source,entry){
    if(source?.featured)entry.featured=true
    if(!source?.stockPrints?.length)return
    const counts=deck=>new Map(D.validate(deck).items.map(p=>[p.file,p.qty]))
    const old=counts(source),next=counts(entry)
    const keep=source.stockPrints.filter(({file})=>D.byFile.get(D.resolveFile(file))?.card.prints
      .every(p=>old.get(p.file)===next.get(p.file)))
    if(keep.length)entry.stockPrints=keep
  }
  function stockPlan(withDraft=false,preview=draft){
    const allocate=window.HoloCollection.allocateStock
    if(!allocate)return null
    const all=library(),saved=all.slice()
    let decks
    try{
      saved.sort((a,b)=>(a.stockSince??a.updated)-(b.stockSince??b.updated))
      decks=saved.map(d=>({...deckWithMarks(d),stockDeferred:d.stockDeferred,stockPrints:d.stockPrints}))
    }catch{return null}
    const baseline=allocate(decks)
    if(!baseline)return null
    const byName=new Map(saved.map((d,i)=>[d.name,baseline[i]]))
    if(!withDraft)return {results:baseline,byName,all,saved}
    // Copies that have become available since the last save are now in use.
    decks.forEach((d,i)=>{
      if(!d.stockDeferred)return
      d.stockDeferred=remainingDeferred(d,baseline[i])
    })
    let index=saved.findIndex(d=>matchesSource(d,preview.editSource)),stockDeferred
    if(index===-1)index=decks.length
    else stockDeferred=protectStock(preview,decks[index],baseline[index],baseline)
    decks[index]={...preview,stockDeferred}
    carryPrints(saved[index],decks[index])
    const results=allocate(decks)
    return {results,current:results[index],byName,stockDeferred,all,saved,index}
  }
  function remainingDeferred(deck,supply){
    const left=legacyCheerMarks(deck,deck.stockDeferred)
    for(const {card,missing} of supply.rows){
      const n=Math.min(missing,deck.stockDeferred[card.id]||0)
      if(n>0)left[card.id]=n
    }
    return Object.keys(left).length?left:undefined
  }
  const scanGap=(supply,id)=>supply.rows.find(row=>row.card.id===id)?.missing||0
  // Freeze each pre-scan shortage, including the draft's independent preview.
  // Otherwise the next allocation pass would silently spend the new copies.
  function prepareScan(id){
    const before={library:libraryRaw,draft:draftRaw}
    const plan={before,...before,cardId:id}
    if(libraryRaw===undefined||draftRaw===undefined||raw(libraryKey)!==libraryRaw||raw(currentKey)!==draftRaw)
      throw Error('無法確認最新牌組或草稿，請重新確認收錄。')
    let saved,entry,persisted
    try{
      saved=libraryRaw===null?[]:JSON.parse(libraryRaw)
      entry=draftRaw===null?empty():JSON.parse(draftRaw)
      if(!Array.isArray(saved))throw Error()
      persisted=readDraft(draftRaw,libraryRaw)
    }catch{throw Error('無法讀取牌組或草稿，已保留原資料。')}
    if(persisted.name!==draft.name||JSON.stringify(persisted.items)!==JSON.stringify(draft.items)||
      JSON.stringify(persisted.missing)!==JSON.stringify(draft.missing))
      throw Error('目前草稿尚未成功儲存，請先儲存草稿再收錄。')
    if(!saved.length&&!draft.items.length)return plan
    // byName is the original saved allocation, before the draft replaces its source.
    const allocation=stockPlan(true)
    if(!allocation||allocation.byName.size!==saved.length)
      throw Error('無法確認牌組分配，已保留原資料。')
    function retain(deck,supply){
      const gap=scanGap(supply,id)
      if(!gap||gap===deck.missing?.[id])return false
      if(deck.missing!=null&&(typeof deck.missing!=='object'||Array.isArray(deck.missing)))
        throw Error('缺卡紀錄格式不符，已保留原資料。')
      deck.missing={...deck.missing,[id]:gap}
      return true
    }
    let changed=false
    for(const deck of saved)if(retain(deck,allocation.byName.get(deck.name)))changed=true
    if(changed)plan.library=JSON.stringify(saved)
    if(retain(entry,allocation.current))plan.draft=JSON.stringify(entry)
    return plan
  }
  // BackupStore has committed both records along with the collection and wishes.
  // Keep the editor's existing link, title and undo history in memory.
  function applyScan(plan,added){
    if(plan.draft!==draftRaw)
      draft.missing=window.BackupData.normalizeMissing(draft.items,JSON.parse(plan.draft).missing)
    libraryRaw=plan.library
    draftRaw=plan.draft
    lastReceipt={id:plan.cardId,added,library:libraryRaw,collection:window.HoloCollection.stockRevision?.()}
  }
  function deckDiff(deck,exact,isDraft){
    const plan=stockPlan(isDraft)
    if(!plan)return null
    const result=isDraft?plan.current:plan.byName.get(deck.name)
    if(!result||!exact)return result
    const others=plan.results.filter(r=>r!==result).map(r=>r.used)
    return window.HoloCollection.checkExact(deckWithMarks(deck),others)
  }
  const stockLabel=(missing,row)=>(missing?'缺 '+missing+' 張':'已齊')+' · 閒置 '+row.idle+' 張'
  function moveStock(decks,results,index,id,moves){
    const next=D.transferStock(decks,results,index,id,moves)
    if(!decks[index].featured)return next
    // A transfer by number may otherwise swap the printings used by a second
    // featured deck even though its assigned quantity stays the same.
    const sameCard=item=>D.byFile.get(D.resolveFile(item.file))?.card.id===id
    const protectedPrints=results.map((s,i)=>i!==index&&decks[i].featured?s.used.items.filter(sameCard):[])
    if(!protectedPrints.some(items=>items.length))return next
    const kept=()=>{
      const after=window.HoloCollection.allocateStock(next)
      return after&&protectedPrints.every((items,i)=>items.every(({file,qty})=>
        after[i].used.items.some(p=>p.file===file&&p.qty===qty)))
    }
    if(!kept()){
      protectedPrints.forEach((items,i)=>{
        if(items.length)next[i].stockPrints=[...(next[i].stockPrints||[]).filter(p=>!sameCard(p)),...items]
      })
      if(!kept())throw Error('無法保留其他主推牌組的卡面，未變更分配。')
    }
    return next
  }
  // A transfer commits the entire allocation in a single operation. Regular
  // draft saves would reapply the old priorities and undo the requested move.
  function commitTransfer(plan,id,moves,name,expected){
    const {all,saved,index,results,stockDeferred}=plan
    const original=saved[index]
    if(draft.editSource&&!original)throw Error('原牌組已變更，請重新編輯。')
    name=name.trim()
    if(!name)throw Error('請先輸入本副牌組名稱。')
    if(all.some(d=>d!==original&&d.name===name))throw Error('已有同名存檔，請更換本副名稱。')
    const entry={...deckWithMarks(draft),name,updated:Date.now()}
    if(original)entry.stockSince=original.stockSince??original.updated
    carryPrints(original,entry)
    if(stockDeferred)entry.stockDeferred=stockDeferred
    const decks=saved.slice()
    decks[index]=entry
    const adjusted=moveStock(decks,results,index,id,moves)
    const target=adjusted[index],next=localDraft({...target,editSource:sourceOf(target)})
    // The allocator works in priority order, the library keeps its display order.
    const mapped=new Map(saved.map((d,i)=>[d,adjusted[i]]))
    const updated=all.map(d=>mapped.get(d))
    if(!original)updated.unshift(target)
    const nextLibrary=JSON.stringify(updated),nextDraft=JSON.stringify(next)
    window.BackupStore.setDeckAllocation(expected,nextLibrary,nextDraft)
    libraryRaw=nextLibrary;draftRaw=nextDraft
    draft=next;history=[]
    $('deckName').value=draft.name
    $('deckManage').close()
    refresh()
    if(!$('mine').hidden){
      showLibrary()
      if($('mineDecks').hidden)minePage('myTransfers',name)
    }
    toast('已調度並儲存「'+name+'」')
  }
  // Transfers work directly on a saved deck. Keep the order, names
  // and editing references intact, even if a different draft is open.
  function commitSavedStock(plan,id,moves,preview,expected){
    const {saved,results,index}=plan
    let updated
    if(moves.size){
      updated=moveStock(saved,results,index,id,moves)
    }else{
      const proposed=stockPlan(true,preview)
      if(!proposed||proposed.index!==index)throw Error('牌組已變更，請重新選擇。')
      updated=saved.map((deck,i)=>{
        if(i!==index)return deck.stockDeferred?{...deck,stockDeferred:remainingDeferred(deck,results[i])}:deck
        return {...deck,missing:preview.missing,stockDeferred:proposed.stockDeferred}
      })
    }
    persistSavedStock(plan,updated,[id],expected)
  }
  function persistSavedStock(plan,updated,ids,expected,notice){
    const {saved,index,all}=plan,original=saved[index]
    const mapped=new Map(saved.map((deck,i)=>[deck,updated[i]]))
    const nextLibrary=JSON.stringify(all.map(deck=>mapped.get(deck)))
    let nextDraft=draftRaw
    // Keep independent draft changes, even when several marks are applied together.
    if(matchesSource(original,draft.editSource)&&draftRaw){
      const next=JSON.parse(draftRaw),missing={...next.missing}
      let changed=false
      for(const id of ids){
        const mark=updated[index].missing?.[id],old=original.missing?.[id]
        if(mark===old||draft.missing?.[id]!==old)continue
        if(mark===undefined)delete missing[id]
        else missing[id]=mark
        changed=true
      }
      if(changed){
        next.missing=window.BackupData.normalizeMissing(draft.items,missing)
        nextDraft=JSON.stringify(next)
      }
    }
    window.BackupStore.setDeckAllocation(expected,nextLibrary,nextDraft)
    if(nextDraft!==draftRaw)draft.missing=JSON.parse(nextDraft).missing
    libraryRaw=nextLibrary;draftRaw=nextDraft
    $('deckManage').close()
    refresh()
    showLibrary()
    window.HoloCollection.refreshGaps?.()
    toast(notice||'已儲存「'+original.name+'」的卡片分配')
  }
  function idleOptions(supply){
    return (supply?.rows||[]).filter(row=>row.missing>0&&row.idle>0)
      .map(row=>({row,qty:Math.min(row.missing,row.idle)}))
  }
  const fillCount=options=>options.reduce((n,item)=>n+item.qty,0)
  function fillIdleStock(plan,picks){
    const {saved,results,index}=plan,deck=saved[index]
    const updated=saved.slice(),missing={...deck.missing},stockDeferred={...deck.stockDeferred}
    const ids=new Set()
    for(const {row,qty} of picks){
      const id=row.card.id
      ids.add(id)
      missing[id]=row.missing-qty
      // Give existing allocations first choice of printing.
      stockDeferred[id]=Math.max(stockDeferred[id]||0,row.missing)
    }
    updated[index]={...deck,missing,stockDeferred}
    function keepsCopies(){
      const after=window.HoloCollection.allocateStock(updated)
      return after&&after[index].missing===results[index].missing-fillCount(picks)&&
        results.every((old,i)=>{
          const used=new Map(after[i].used.items.map(({file,qty})=>[file,qty]))
          return old.used.items.every(({file,qty})=>(used.get(file)||0)>=qty)
        })
    }
    if(!keepsCopies()){
      // An earlier deck could otherwise take a printing another deck obtained
      // in the deferred pass. Protect just those already fulfilled requests.
      results.forEach((supply,i)=>{
        if(i===index||!saved[i].stockDeferred)return
        let deferred
        for(const {card,missing} of supply.rows){
          if(!ids.has(card.id)||!(saved[i].stockDeferred[card.id]>missing))continue
          deferred??={...saved[i].stockDeferred}
          if(missing)deferred[card.id]=missing
          else delete deferred[card.id]
        }
        if(deferred)updated[i]={...saved[i],stockDeferred:Object.keys(deferred).length?deferred:undefined}
      })
      if(!keepsCopies())throw Error('無法保留已分配的版本，請改用卡片調度。')
    }
    return {updated,ids}
  }
  function fillPriorityStock(plan,picks){
    const {saved,index,results}=plan
    if(!saved[index]?.featured)throw Error('請重新選擇主推牌組。')
    // One snapshot for all card numbers. Never save a partially completed batch.
    const idle=picks.filter(p=>!p.moves.size)
    let updated=idle.length?fillIdleStock(plan,idle).updated:saved
    const ids=new Set()
    for(const {row,moves} of picks){
      const id=row.card.id
      ids.add(id)
      if(moves.size)updated=moveStock(updated,results,index,id,moves)
    }
    const after=window.HoloCollection.allocateStock(updated)
    for(const {row,qty,moves} of picks){
      results.forEach((supply,i)=>{
        const id=row.card.id
        const prior=supply.rows.find(r=>r.card.id===id)
        if(!prior)return
        const expected=prior.assigned+(i===index?qty:-(moves.get(i)||0))
        const next=after?.[i].rows.find(r=>r.card.id===id)
        if(next?.assigned!==expected)throw Error('分配結果與預覽不同，請重新確認。')
      })
    }
    return {updated,ids}
  }
  function previewFill(source,priority=false){
    if(syncExternal(libraryKey))return
    const plan=stockPlan()
    const index=plan?.saved.findIndex(d=>matchesSource(d,source))
    const supply=plan?.results[index]
    const options=priority&&supply?D.priorityOptions(plan.saved,plan.results,index):idleOptions(supply)
    if(!options.length){showLibrary();toast(priority?'目前沒有可調入的卡片。':'目前沒有可補入這副牌組的閒置卡。');return}
    plan.index=index
    const expected={library:libraryRaw,draft:draftRaw,collection:window.HoloCollection.stockRevision?.()}
    const body=manage(priority?'優先調度預覽':'自動補缺預覽'),head=el('div','dkStockHead dkFillHead')
    const art=new Image(),info=el('div'),summary=el('div','dkFillSummary')
    art.src=D.resolveFile(source.items[0].file);art.alt=''
    info.append(el('b','',source.name),summary)
    head.append(art,info)
    const title=el('div','dkFillTitle'),total=el('small')
    title.append(el('b','',priority?'調入明細':'使用閒置卡'),total)
    body.append(head,title)
    const idleOnly=priority&&options.some(o=>o.idle)&&options.some(o=>o.moves.size)?el('input','dkFillCheck'):null
    if(idleOnly){
      const toggle=el('label','dkIdleOnly')
      idleOnly.type='checkbox';idleOnly.onchange=update
      toggle.append(el('span','','只用閒置卡'),idleOnly)
      body.append(toggle)
    }
    for(const option of options){
      const {row,qty}=option,{id,title}=row.card
      const item=el('label','dkFillItem'),pic=new Image(),details=el('span'),check=el('input','dkFillCheck')
      pic.src=row.file;pic.alt='';pic.loading='lazy'
      const recent=lastReceipt?.id===id&&lastReceipt.library===expected.library&&
        lastReceipt.collection===expected.collection&&lastReceipt.added>=qty
      const amount=el('strong','','補 '+qty+' 張')
      details.append(el('b','',title),el('small','',priority?id:id+' · '+(recent?'本次收錄':'閒置 '+row.idle+' 張')))
      if(priority){
        if(option.idle)details.append(el('small','','閒置卡 × '+option.idle))
        const sources=el('span','dkFillSources')
        for(const [i,n] of option.moves)sources.append(el('small','',plan.saved[i].name+' × '+n))
        details.append(sources)
        option.sources=sources
        option.amount=amount
        option.item=item
      }
      details.append(amount)
      check.type='checkbox';check.value=id;check.checked=true;check.onchange=update
      option.check=check
      item.append(pic,details,check)
      body.append(item)
    }
    const note=el('p','dkFillNote'),error=el('div','dkFillError'),actions=el('div','dkFillActions')
    error.setAttribute('role','alert')
    summary.setAttribute('aria-live','polite')
    const confirm=button('',apply,'dkMain dkFillConfirm')
    actions.append(button('取消',()=>$('deckManage').close(),'dkFillCancel'),confirm)
    body.append(note,error,actions)
    const selected=()=>options.filter(item=>item.check.checked&&(!idleOnly?.checked||item.idle))
      .map(item=>idleOnly?.checked?{...item,qty:item.idle,moves:new Map()}:item)
    function update(){
      const picks=selected(),n=fillCount(picks)
      summary.textContent='缺 '+supply.missing+' 張 → 缺 '+(supply.missing-n)+' 張'
      total.textContent=picks.length+' 種 · '+n+' 張'
      confirm.disabled=!n
      confirm.textContent='確認補入 '+n+' 張'
      if(priority){
        for(const o of options){
          o.sources.hidden=!!idleOnly?.checked
          o.item.hidden=!!idleOnly?.checked&&!o.idle
          o.amount.textContent='補 '+(idleOnly?.checked?o.idle:o.qty)+' 張'
        }
        const idle=picks.reduce((sum,o)=>sum+o.idle,0),donors=new Map()
        for(const {moves} of picks)for(const [i,count] of moves)donors.set(i,(donors.get(i)||0)+count)
        note.className='dkFillNote dkPriorityNote'
        note.replaceChildren(el('b','','使用閒置 '+idle+' 張 · 從已儲存調入 '+(n-idle)+' 張'))
        for(const [i,count] of donors){
          const missing=plan.results[i].missing
          note.append(el('span','',plan.saved[i].name+' · 缺 '+missing+' → '+(missing+count)+' 張'))
        }
        confirm.textContent='確認調入 '+n+' 張'
        return
      }
      const held=new Map()
      for(const {row} of picks)for(const {name,need} of row.reservedBy)
        held.set(name,(held.get(name)||0)+need)
      const [owner]=held.keys()
      note.textContent=held.size===1?'「'+owner+'」保留原有的 '+held.get(owner)+' 張':'其他牌組的分配不變'
    }
    function apply(){
      if(!$('deckManage').open||syncExternal(libraryKey))return
      const picks=selected()
      if(!picks.length)return
      if(libraryRaw!==expected.library||draftRaw!==expected.draft||window.HoloCollection.stockRevision?.()!==expected.collection){
        $('deckManage').close();showLibrary();toast('收藏或牌組已變更，請重新確認補缺。');return
      }
      try{
        const {updated,ids}=priority?fillPriorityStock(plan,picks):fillIdleStock(plan,picks)
        persistSavedStock(plan,updated,ids,expected,'「'+source.name+'」已'+(priority?'調入 ':'補入 ')+fillCount(picks)+' 張')
      }catch(e){error.textContent=e.message}
    }
    update()
  }
  function stockPicker(file){
    const {card}=D.byFile.get(file),plan=stockPlan()
    if(!plan)return
    const options=[]
    for(const deck of plan.all){
      const row=plan.byName.get(deck.name)?.rows.find(r=>r.card.id===card.id)
      if(row)options.push({deck,row})
    }
    if(!options.length)return
    const idle='閒置 '+options[0].row.idle+' 張'
    function open(){
      if(syncExternal())return
      if(options.length===1){adjustStock(file,options[0].deck);return}
      const body=manage('選擇要調度的牌組'),list=el('div','savedActions')
      for(const {deck,row} of options){
        const choice=button('',()=>adjustStock(file,deck),'dkStockChoice')
        choice.append(el('b','',deck.name),el('span','','已分配 '+row.assigned+' 張 · '+(row.missing?'缺 '+row.missing+' 張':'已齊')))
        list.append(choice)
      }
      body.append(el('p','dkNote',card.title+' · '+card.id+' · '+idle),list)
    }
    return {idle,open}
  }
  function collectionStock(file){
    const picker=stockPicker(file)
    if(!picker)return
    const link=button('牌組調度',picker.open,'dkCollectionStock')
    link.setAttribute('aria-haspopup','dialog')
    link.append(el('span','',picker.idle+'　›'))
    return link
  }
  function adjustStock(file,savedDeck=null){
    if(syncExternal())return
    const {card}=D.byFile.get(file),id=card.id
    const plan=stockPlan(!savedDeck)
    if(savedDeck&&plan){
      plan.index=plan.saved.findIndex(d=>matchesSource(d,savedDeck))
      plan.current=plan.results[plan.index]
    }
    const row=plan?.current?.rows.find(r=>r.card.id===id)
    if(!row){toast('無法比對收藏，請重新確認。');return}
    const active=savedDeck?{...deckWithMarks(plan.saved[plan.index]),editSource:sourceOf(savedDeck)}:draft
    const find=preview=>stockPlan(true,preview)?.current.rows.find(r=>r.card.id===id)
    const expected={library:libraryRaw,draft:draftRaw,collection:window.HoloCollection.stockRevision?.()}
    const body=manage('卡片調度'),form=el('form','dkStockForm')
    const heading=el('div','dkStockHead'),art=new Image(),info=el('div')
    art.src=file;art.alt=''
    info.append(el('b','',card.title),el('small','',id+' · 各版本合計'))
    heading.append(art,info)
    const destination=el('div','dkDestination'),assigned=el('b')
    destination.append(el('strong','',active.name||'未命名牌組'),assigned)
    const totals=el('div','dkStockTotals')
    for(const [label,n] of [['總持有',row.owned],['其他原分配',row.allocated],['本副需要',row.need]]){
      const box=el('div')
      box.append(el('small','',label),el('b','',n+' 張'))
      totals.append(box)
    }
    const sources=el('div','dkStockSources'),donors=[]
    const featured=plan.saved[plan.index]?.featured
    const protectedQty=featured?plan.results.reduce((n,supply,i)=>{
      if(i===plan.index||!plan.saved[i]?.featured)return n
      return n+(supply.rows.find(r=>r.card.id===id)?.assigned||0)
    },0):0
    const minimum=Math.max(0,row.need-row.owned+protectedQty),withoutMove=Math.max(0,row.need-row.have)
    const capacity=withoutMove-minimum
    const moved=()=>donors.reduce((n,d)=>n+d.qty,0)
    // Keep the source index even if the draft has been renamed or its title
    // matches a different saved deck. Never select a donor by display name.
    plan.results.forEach((result,index)=>{
      if(index===plan.index||featured&&plan.saved[index]?.featured)return
      const from=result.rows.find(r=>r.card.id===id)
      if(!from?.assigned)return
      const name=plan.saved[index].name,line=el('div','dkDonor')
      const title=el('span','dkDonorName',name),summary=el('small','dkDonorSummary')
      const controls=el('div','dkDonorControls'),count=el('b','dkDonorCount')
      const remove=button('−',()=>shift(-1),'dkMoveMinus'),add=button('＋',()=>shift(1),'dkMovePlus')
      remove.setAttribute('aria-label','從「'+name+'」少調入一張')
      add.setAttribute('aria-label','從「'+name+'」多調入一張')
      const donor={index,name,from,qty:0,count,remove,add,summary,line}
      function shift(delta){
        const pending=withoutMove-input.valueAsNumber-moved()
        donor.qty+=delta
        if(!(delta>0&&pending>0&&input.valueAsNumber>=minimum))input.value=withoutMove-moved()
        preview()
      }
      controls.append(remove,count,add)
      line.append(title,summary)
      if(capacity)line.append(controls)
      donors.push(donor)
      sources.append(line)
    })
    const label=el('label','','本副缺卡張數'),stepper=el('div','dkStockStepper'),input=el('input','dkStockInput')
    input.id=label.htmlFor='dkStockNumber'
    input.type='number';input.inputMode='numeric';input.required=true
    input.min=minimum;input.max=row.need;input.step=1;input.value=row.missing
    const minus=button('−',()=>{input.stepDown();preview()})
    const plus=button('＋',()=>{input.stepUp();preview()})
    minus.setAttribute('aria-label','少缺一張');plus.setAttribute('aria-label','多缺一張')
    stepper.append(minus,input,plus)
    const hint=el('div','dkStockPreview'),save=el('button','dkMain','套用到牌組')
    const note=el('p','dkNote'),limit=el('small','dkStockMin')
    const name=el('input','dkTransferName')
    name.placeholder='輸入本副牌組名稱';name.maxLength=60;name.value=active.name
    name.setAttribute('aria-label','調度後的牌組名稱')
    const error=el('div','dkTransferError')
    error.setAttribute('role','alert')
    hint.setAttribute('role','status')
    save.type='submit'
    const auto=button('恢復自動分配',()=>apply(null),'dkLink')
    const nextDraft=n=>{
      const next=localDraft(active)
      if(n===null){if(next.missing)delete next.missing[id]}
      else next.missing={...next.missing,[id]:n}
      return next
    }
    function preview(){
      error.textContent=''
      const n=input.valueAsNumber,valid=Number.isInteger(n)&&n>=minimum&&n<=row.need
      assigned.textContent=(valid?row.need-n:'–')+' / '+row.need+' 張'
      destination.classList.toggle('complete',valid&&n===0)
      minus.disabled=!valid||n===minimum;plus.disabled=!valid||n===row.need
      const required=valid?Math.max(0,withoutMove-n):0
      // A single source is unambiguous. With multiple donors keep explicit
      // selections and require the player to choose every additional copy.
      if(donors.length===1)donors[0].qty=required
      let remaining=required
      for(const d of donors){
        d.qty=Math.min(d.qty,remaining)
        remaining-=d.qty
        d.line.dataset.selected=String(d.qty>0)
        d.summary.textContent='分配 '+d.from.assigned+(d.qty?' → '+(d.from.assigned-d.qty):'')+' 張 · 缺 '+(d.from.missing+d.qty)+' 張'
        d.count.textContent='調入 '+d.qty
        d.remove.disabled=!d.qty
      }
      const total=moved()
      for(const d of donors)d.add.disabled=total>=capacity||d.qty>=d.from.assigned
      save.disabled=!valid||remaining>0
      name.hidden=!required||!!active.editSource
      save.textContent=required||savedDeck?'調度並儲存':'套用到牌組'
      note.textContent=savedDeck?'調低缺卡數會先用閒置卡，調高可釋出卡片。確認後直接更新分配，牌表與收藏總數不變。':
        required?'確認後會同時儲存本副目前的編輯與調度。其他牌組的牌表和收藏總數不變。':
        (row.idle&&row.missing?'調低缺卡數可使用閒置卡片，或按「恢復自動分配」。':'調高缺卡數可釋出卡片給其他牌組。')+
        '儲存牌組後才會更新存檔，收藏總數不變。'
      limit.textContent=capacity?(row.idle?'先用閒置 '+row.idle+' 張，':'')+'最多可調入 '+capacity+' 張，至少缺 '+minimum+' 張。':'本副最多可用 '+row.have+' 張，至少缺 '+minimum+' 張。'
      if(protectedQty)limit.textContent+='其他主推牌組保留 '+protectedQty+' 張。'
      limit.hidden=!capacity&&!minimum
      if(!valid){hint.textContent='可設定 '+minimum+' 至 '+row.need+' 張。';return}
      if(remaining){hint.textContent='請在來源牌組按「＋」，還需選擇 '+remaining+' 張。';return}
      if(required){
        hint.textContent='本副分配 '+(row.need-n)+' 張 · 缺 '+n+' 張 · 閒置 0 張'
      }else{
        const next=find(nextDraft(n))
        hint.textContent=next?'本副分配 '+next.assigned+' 張 · 閒置 '+next.idle+' 張':'無法比對收藏'
      }
    }
    function apply(n){
      if(!$('deckManage').open||syncExternal())return
      const current=savedDeck?stockPlan()?.byName.get(active.name)?.rows.find(r=>r.card.id===id):find(draft)
      if(JSON.stringify(current)!==JSON.stringify(row)){
        $('deckManage').close();toast('收藏或分配已變更，請重新確認。');return
      }
      if(savedDeck){
        const selected=donors.filter(d=>n!==null&&d.qty)
        const details=selected.map(d=>'從「'+d.name+'」調入 '+d.qty+' 張，該副將缺 '+(d.from.missing+d.qty)+' 張。')
        const next=nextDraft(n),result=selected.length?row.need-n:find(next)?.assigned
        if(result===undefined){error.textContent='無法比對收藏，請重新確認。';return}
        const question=[card.title+' · '+id,...details,
          '「'+active.name+'」分配 '+row.assigned+' → '+result+' 張，缺 '+(row.need-result)+' 張。',
          n===null?'確定恢復自動分配並儲存？':'確定調度並儲存？'].join('\n')
        if(!window.confirm(question)||!$('deckManage').open||syncExternal())return
        try{commitSavedStock(plan,id,new Map(selected.map(d=>[d.index,d.qty])),next,expected)}
        catch(e){error.textContent=e.message||'調度失敗，請重新確認。'}
        return
      }
      if(n!==null&&n<withoutMove){
        const target=(name.hidden?draft.name:name.value).trim()
        if(!target){error.textContent='請先輸入本副牌組名稱。';return}
        if(plan.saved.some((d,i)=>i!==plan.index&&d.name===target)){
          error.textContent='已有同名存檔，請先更換本副名稱。';return
        }
        const selected=donors.filter(d=>d.qty)
        const details=selected.map(d=>'從「'+d.name+'」調入 '+d.qty+' 張，該副剩 '+(d.from.assigned-d.qty)+' 張，缺 '+(d.from.missing+d.qty)+' 張。')
        const rename=draft.editSource&&draft.editSource.name!==target?'原牌組「'+draft.editSource.name+'」將一併改名。':''
        const message=[card.title+' · '+id,...details,'「'+target+'」分配 '+(row.need-n)+' 張，缺 '+n+' 張。',
          rename+'確定調度並儲存本副目前的編輯？'].join('\n')
        if(!window.confirm(message))return
        if(!$('deckManage').open||syncExternal())return
        const moves=new Map(selected.map(d=>[d.index,d.qty]))
        try{commitTransfer(plan,id,moves,target,expected)}
        catch(e){error.textContent=e.message||'調度失敗，請重新確認。'}
      }else if(update(nextDraft(n)))$('deckManage').close()
    }
    input.onfocus=()=>input.select()
    input.oninput=preview
    form.onsubmit=e=>{e.preventDefault();preview();if(!save.disabled)apply(input.valueAsNumber)}
    form.append(heading,destination,totals)
    if(capacity)form.append(el('b','dkDonorLabel','從其他牌組調入'+(donors.length>1?'（共 '+donors.length+' 副，可複選）':'')))
    form.append(sources,label,stepper,hint,limit,name,error,save,auto,note)
    body.append(form)
    preview()
  }
  function setupDeckLayout(){
    const key='holotcg-tw.deckLayout.v1',list=$('deckList')
    const modes=[['list',$('deckListMode')],['grid',$('deckGridMode')]]
    function select(value){
      list.dataset.layout=value
      for(const [layout,button] of modes)button.setAttribute('aria-pressed',String(value===layout))
    }
    // Use the same breakpoint as the mobile deck drawer. Never override an
    // explicit layout choice when reopening a saved deck or rotating the phone.
    const drawer=window.matchMedia('(max-width:1079px)')
    let preferred=raw(key)
    const applyLayout=()=>select(preferred==='grid'||preferred==='list'?preferred:drawer.matches?'grid':'list')
    applyLayout()
    drawer.addEventListener?.('change',applyLayout)
    for(const [layout,button] of modes)button.onclick=()=>{
      preferred=layout
      if(list.dataset.layout!==layout){
        select(layout)
        list.scrollTop=0
      }
      try{localStorage.setItem(key,layout)}catch{} // Layout still works when preferences cannot be saved.
    }
  }
  function paintMini(totals){
    const mini=$('deckMini')
    const cover=draft.items.find(i=>D.byFile.get(i.file).zone===0)||draft.items[0]
    const art=new Image()
    art.src=cover?.file||'mark.svg';art.alt=''
    const content=el('span','dkMiniBody'),counts=el('span','dkMiniCounts')
    const name=draft.name.trim()||draft.editSource?.name||'未命名牌組'
    for(const [i,n] of totals.entries()){
      const part=el('span',n===D.limits[i]?'done':'',D.names[i]+' '+n+'/'+D.limits[i])
      part.style.setProperty('--filled',(100*n/D.limits[i])+'%')
      counts.append(part)
    }
    content.append(el('b','',name),counts)
    mini.setAttribute('aria-label','檢視牌組「'+name+'」，'+summary(totals))
    mini.replaceChildren(art,content,el('span','mineChevron','›'))
  }
  function refresh(){
    const editing=catalogMode==='edit'
    $('builder').dataset.catalog=catalogMode
    $('deckDock').hidden=$('deckMini').hidden=!editing
    $('catalogBar').hidden=catalogMode==='browse'
    const task=tasks[catalogMode]
    if(task){
      $('catalogReturn').textContent=task.back
      $('browseCards').setAttribute('aria-label','返回'+task.back)
      $('catalogTask').textContent=task.label
    }
    draftSupply=stockPlan(true)?.current
    $('deckShort').textContent=!draft.items.length||draftSupply?.total===0?'':!draftSupply?'無法比對':draftSupply.missing?'缺 '+draftSupply.missing+' 張':'已集齊'
    if(!$('mine').hidden&&!$('mineDecks').hidden)draftSummary()
    const state=D.stats(draft),{totals}=state
    const full=totals.every((n,i)=>n===D.limits[i])&&!state.issues.length
    const list=$('deckList'),scroll=list.scrollTop
    if(editing)paintMini(totals)
    $('deckTotals').replaceChildren(...totals.map((n,i)=>{
      const item=el('div',n===D.limits[i]?'done':'')
      item.append(el('span','',D.names[i]),el('b','',n+' / '+D.limits[i]))
      const bar=el('div','meter'),fill=el('i')
      fill.style.width=(100*n/D.limits[i])+'%';bar.append(fill);item.append(bar)
      return item
    }))
    list.replaceChildren()
    const ts=['主推卡','主牌組','能量牌組']
    if(!draft.items.length){
      const guide=el('div','dkStart')
      guide.append(el('div','dkSymbol','＋'),el('b','','開始組牌'),el('p','','在卡圖下方按「加入牌組」，或點開卡片選擇收錄版本。'),button('從大賽牌組開始',()=>go('tournament'),'dkLink'))
      list.append(guide)
    }else for(let zone=0;zone<3;zone++){
      const section=el('section','dkSection'),h=el('div','dkSectionHead')
      section.dataset.zone=['oshi','main','energy'][zone]
      h.append(el('b','',ts[zone]),el('span','',zone===1?'Debut '+state.debut+' 張':totals[zone]+' 張'))
      section.append(h)
      for(const {file} of draft.items){
        const r=D.byFile.get(file)
        if(r.zone!==zone)continue
        const row=el('div','dkRow'),view=button('',()=>showCard(file),'dkRowLink')
        const pic=new Image();pic.src=file;pic.alt=''
        const info=el('span')
        info.append(el('strong','',r.card.title),el('small','',r.card.id+' · '+r.print.version))
        const flag=D.reprintLabel(r.card,r.print)
        if(flag)info.append(el('small','reprintText',flag))
        view.title=r.card.title+' · '+(flag||r.print.set)+' · '+r.print.version
        view.append(pic,info)
        row.append(view,controls(file,'row'))
        const amount=qty(file)
        if(zone===2||D.cap(r.card)>4){
          const fill=button('補滿',()=>change(file,D.limits[zone]-totals[zone]),'dkFill')
          fill.title='將剩餘張數補入此版本'
          fill.disabled=totals[zone]>=D.limits[zone]
          row.append(fill)
        }
        const remove=button('×',()=>change(file,-amount),'dkRemove')
        remove.setAttribute('aria-label','移除全部 '+view.title);remove.title='移除此版本'
        row.append(remove)
        const stock=draftSupply?.rows.find(s=>s.card.id===r.card.id)
        if(stock){
          const gap=draftSupply.byFile.get(file)
          const label=stockLabel(gap,stock)
          const mark=button('調度\n'+label,()=>adjustStock(file),'dkStockButton'+(gap?' short':''))
          mark.setAttribute('aria-label',view.title+'，'+label+'，調度同卡號卡片')
          mark.setAttribute('aria-haspopup','dialog')
          mark.title='調度卡片與調整缺卡張數'
          row.append(mark)
        }
        section.append(row)
      }
      if(!totals[zone])section.append(el('p','dkMissing','尚未選擇'+ts[zone]))
      list.append(section)
    }
    list.scrollTop=scroll
    $('deckStatus').textContent=storageWarning?'無法自動儲存':state.issues[0]||(full?'基本張數符合 · 草稿已儲存':draft.items.length?'草稿已自動儲存':'主推 1 · 主牌 50 · 能量 20')
    $('deckStatus').title=state.issues.join(' ')||'僅檢查基本張數及 Debut，不含賽事禁限表。'
    $('undoDeck').disabled=!history.length
    $('wipeDeck').disabled=!draft.items.length&&!draft.name
    document.querySelectorAll('.dkQty:not(.dk-row)').forEach(paint)
  }
  function closeDrawer(){if($('deckDrawer').open)$('deckDrawer').close()}
  const keyboardDesktop=()=>window.matchMedia('(min-width:761px) and (hover:hover) and (pointer:fine)').matches
  function followKeyboard(){
    const view=window.visualViewport
    if(!view)return
    let panel=null,frame=0
    function clear(){
      if(!panel)return
      panel.classList.remove('dkKeyboard')
      panel.style.removeProperty('--dk-visible-top')
      panel.style.removeProperty('--dk-visible-height')
      panel=null
    }
    function resize(){
      frame=0
      const field=document.activeElement
      const target=field?.closest('dialog[open]')
      // Leave manual pinch zoom alone. On some phones the layout viewport
      // already shrinks with the keyboard and normal dialog centering suffices.
      if(!target||Math.abs(view.scale-1)>.03||document.documentElement.clientHeight-view.height<90){
        clear();return
      }
      if(target!==panel){
        clear()
        if(!field.matches('input:not([type=range]):not([type=file]),textarea,select'))return
        panel=target
      }
      panel.classList.add('dkKeyboard')
      panel.style.setProperty('--dk-visible-top',Math.max(0,view.offsetTop+8)+'px')
      panel.style.setProperty('--dk-visible-height',Math.max(1,view.height-16)+'px')
      if(!field.matches('input,select,textarea'))return
      const box=field.getBoundingClientRect(),bounds=panel.getBoundingClientRect()
      const bar=panel.querySelector('.detailBar,.hh-bar')
      const top=bounds.top+(bar?.offsetHeight||0)+6
      if(box.bottom>bounds.bottom-6)panel.scrollTop+=box.bottom-bounds.bottom+6
      else if(box.top<top)panel.scrollTop-=top-box.top
    }
    const update=()=>{if(!frame)frame=requestAnimationFrame(resize)}
    view.addEventListener('resize',update)
    view.addEventListener('scroll',update)
    document.addEventListener('focusin',update)
    document.addEventListener('close',update,true)
  }
  function manage(title){
    const modal=$('deckManage'),body=$('manageBody')
    $('manageTitle').textContent=title;body.replaceChildren()
    if(!modal.open)modal.showModal()
    modal.scrollTop=0
    return body
  }
  function prepareDeck(value){
    let next
    try{next=D.validate(value)}catch(e){toast(e.message);return false}
    const changes=next.changes||value.changes
    if(changes?.length&&!window.confirm('這份舊牌組有圖鑑不再收錄的版本。是否改用下列日版卡片？\n'+changes.join('\n')))return false
    if(!next.items.length){toast('沒有可讀取的卡片。');return false}
    return next
  }
  function editSaved(value){
    const next=prepareDeck(value)
    if(!next)return false
    if((draft.items.length||draft.name)&&!window.confirm('用「'+(next.name||'匯入的牌組')+'」取代目前草稿？可用「復原」返回。'))return false
    closeDrawer()
    if($('deckManage').open)$('deckManage').close()
    next.editSource=sourceOf(value)
    if(value.missing)next.missing=value.missing
    if(!update(next))return false
    go('builder','edit')
    $('deckList').scrollTop=0
    if($('deckMini').getClientRects().length)$('deckMini').click()
    toast('已載入 '+(next.name||'牌組')+' · '+summary(D.stats(next).totals))
    return true
  }
  function library(text=libraryRaw){
    try{
      const saved=JSON.parse(text)
      return Array.isArray(saved)?saved:[]
    }catch{return []}
  }
  function prepareLibrary(decks){
    if(decks.some(d=>d.stockDeferred)){
      const current=stockPlan()?.byName
      const before=library()
      for(const d of decks){
        const supply=current?.get(d.name)
        if(supply&&d.stockDeferred&&before.some(b=>matchesSource(b,d))){
          d.stockDeferred=remainingDeferred(d,supply)
        }
      }
    }
    return decks
  }
  function writeLibrary(decks,expected){
    if(syncExternal(libraryKey)||libraryRaw!==expected)return false
    return write(libraryKey,prepareLibrary(decks))
  }
  function storeDeck(name,separate=false){
    name=name.trim()
    if(!name){toast('請輸入牌組名稱。');return false}
    if(!draft.items.length){toast('先加入一張卡，再儲存牌組。');return false}
    const all=library(),original=libraryRaw
    const source=separate?null:draft.editSource
    const target=all.find(d=>d.name===name)
    const overwrite=source?all.find(d=>matchesSource(d,source)):target
    if(source&&!overwrite){
      toast('原存檔已變更或刪除。請重新編輯，或到「我的牌組」另存新牌組。');return false
    }
    if(target&&(separate||target!==overwrite)){
      toast('已有同名牌組，請換一個名稱。');return false
    }
    if(overwrite){
      const question=overwrite.name===name?'已經有「'+name+'」。要更新這份存檔嗎？':
        '要將「'+overwrite.name+'」改名為「'+name+'」並更新牌組嗎？'
      if(!window.confirm(question+'\n更新成功後，目前牌組會回到「開始組牌」。'))return false
    }
    const entry={...deckWithMarks(draft),name,updated:Date.now()}
    if(overwrite){
      entry.stockSince=overwrite.stockSince??overwrite.updated
      carryPrints(overwrite,entry)
      const plan=stockPlan(true,{...entry,editSource:sourceOf(overwrite)})
      if(plan?.stockDeferred)entry.stockDeferred=plan.stockDeferred
    }
    if(!writeLibrary([entry,...all.filter(d=>d!==overwrite)],original))return false
    featuredView=!!entry.featured
    if(syncExternal(currentKey))return false
    if(overwrite){
      // Keep the editor intact unless both the saved deck and the empty draft persist.
      const blank=empty()
      if(!write(currentKey,blank)){
        toast('已更新「'+name+'」，但無法清空草稿，已保留目前牌組。')
        return true
      }
      draft=blank;history=[]
      $('deckName').value=''
      refresh()
      if($('mine').hidden)go('mine','myDecks',entry)
    }else{
      // An exact new save can be linked on reload without extra stored fields.
      draft=deckWithMarks(entry)
      $('deckName').value=name;write(currentKey,draft)
      draft.editSource=sourceOf(entry)
      refresh()
    }
    toast('已儲存「'+name+'」')
    return true
  }
  // Build the detail sequence in the same order as the visible cards.
  function readTile(sequence,entry,cls){
    const index=sequence.push(entry)-1
    const tile=button('',()=>showSavedCard(sequence,index),cls)
    tile.setAttribute('aria-haspopup','dialog')
    const art=new Image()
    art.alt='';art.loading='lazy';art.src=entry.print.file
    tile.append(art)
    return tile
  }
  function readSaved(deck){
    const supply=stockPlan()?.byName.get(deck.name)
    const modal=$('deckReader'),list=$('readerCards')
    $('readerTitle').textContent=deck.name
    $('readerTotals').textContent=summary(D.stats(deck).totals)+(supply?.total?' · 缺 '+supply.missing+' 張':'')
    list.replaceChildren()
    // Keep detail navigation in display order, including separate prints of one card.
    const entries=deck.items.map(({file,qty})=>({...D.byFile.get(file),qty}))
    const sequence=[]
    for(const type of ['主推卡','成員卡','支援卡','能量卡']){
      const group=entries.filter(item=>item.card.type===type)
      if(!group.length)continue
      const section=el('section'),title=el('h3','',type),grid=el('div','dkReadGrid')
      title.append(el('span','',group.reduce((n,item)=>n+item.qty,0)+' 張'))
      for(const entry of group){
        const {card,print,qty}=entry,tile=readTile(sequence,entry,'dkReadCard')
        const info=el('span','dkReadInfo'),line=el('span','dkReadLine')
        line.append(el('b','',card.title),el('strong','','×'+qty))
        const stats=[card.level||card.subtype,card.limited?'LIMITED':'',card.hp?'HP '+card.hp:'',
          card.life?'LIFE '+card.life:'',card.colors.join('／')].filter(Boolean).join(' · ')
        info.append(line)
        if(stats)info.append(el('span','dkReadStats',stats))
        const meta=el('span','dkReadMeta')
        meta.append(el('span','',card.id),el('span','rare '+print.rarity,print.rarity))
        const reprint=D.reprintLabel(card,print)
        if(reprint)meta.append(el('span','reprintText',reprint))
        info.append(meta)
        const stock=supply?.rows.find(row=>row.card.id===card.id)
        if(stock){
          const gap=supply.byFile.get(print.file)
          info.append(el('span','dkReadStock'+(gap?' short':''),stockLabel(gap,stock)))
        }
        tile.append(info);grid.append(tile)
      }
      section.append(title,grid);list.append(section)
    }
    modal.showModal()
    modal.scrollTop=0
  }
  function promptImport(value){
    const deck=prepareDeck(value)
    if(!deck)return false
    $('deckTools').close()
    saveAs(deck)
    return true
  }
  // A deck QR is always an offline HT1 list. Never forward scanned text to a service.
  function decodeShare(raw){
    return D.decode(raw.startsWith('HT1.~')?window.DeckQR.expand(raw):raw)
  }
  function readShareQR(raw){
    try{
      const data=decodeShare(raw)
      if(!data.name)data.name='掃描牌組'
      promptImport(data)
    }catch(e){toast(e.message||'無法讀取牌組 QR 碼。')}
  }
  // Pin the preview to the original records. Never load an external deck into the editor.
  function importState(){
    return {library:libraryRaw,draft:draftRaw,collection:window.HoloCollection.stockRevision(),
      notice:'另存到「我的牌組」，目前牌組維持原樣。'}
  }
  function saveImported(deck,name,expected){
    name=name.trim()
    if(!name){toast('請輸入牌組名稱。');return false}
    if(syncExternal(libraryKey))return false
    const all=library()
    if(all.some(d=>d.name===name)){toast('已有同名牌組，請換一個名稱。');return false}
    const added={name,items:deck.items,updated:Date.now()}
    const nextLibrary=JSON.stringify(prepareLibrary([added,...all]))
    // The store checks all revisions and writes only changed records. Pass the
    // exact draft bytes (including null) so imports never create or clear a draft.
    try{window.BackupStore.setDeckRecords(expected,nextLibrary,expected.draft)}
    catch(e){toast(e.message);return false}
    libraryRaw=nextLibrary
    go('mine','myDecks',added)
    $('savedList').children[0].scrollIntoView({block:'nearest'})
    toast('已儲存「'+name+'」')
    return true
  }
  function importPreview(deck){
    const preview=el('div','dkImportPreview'),sequence=[]
    const entries=deck.items.map(({file,qty})=>({...D.byFile.get(file),qty}))
    for(const [zone,name] of D.names.entries()){
      const group=entries.filter(entry=>entry.zone===zone)
      if(!group.length)continue
      const section=el('section','dkImportZone')
      section.append(el('h3','',name))
      for(const entry of group){
        const {card,print,qty}=entry,tile=readTile(sequence,entry,'dkImportCard')
        const flag=D.reprintLabel(card,print)
        const edition=flag||print.set
        tile.title=[card.title,card.id,edition,print.version,qty+' 張'].join(' · ')
        tile.setAttribute('aria-label',tile.title)
        if(group.length===1)tile.append(el('b','',card.title))
        const code=el('small','',card.id)
        if(flag)code.append(el('span','printFlag',flag))
        tile.append(code,el('span','rare '+print.rarity,print.version),el('strong','','×'+qty))
        section.append(tile)
      }
      preview.append(section)
    }
    return preview
  }
  function saveAs(imported=null){
    const body=manage(imported?'要儲存這副牌組嗎？':'儲存牌組')
    const form=el('form','dkForm'),input=el('input')
    input.maxLength=60;input.placeholder='輸入牌組名稱';input.value=(imported||draft).name
    input.setAttribute('aria-label','存檔名稱')
    const source=imported?null:draft.editSource
    const expected=imported&&importState()
    form.append(input,el('button','dkMain',imported?'儲存牌組':source?'更新原牌組':'儲存目前牌組'))
    function save(separate){
      const saved=imported?saveImported(imported,input.value,expected):storeDeck(input.value,separate)
      if(!saved)return
      $('deckManage').close()
      if(!imported&&!$('mine').hidden)showLibrary()
    }
    if(imported){
      body.append(el('p','dkNote dkImportTotals',summary(D.stats(imported).totals)),importPreview(imported))
      form.append(button('取消',()=>$('deckManage').close(),'dkLink'))
    }else if(source){
      body.append(el('p','dkNote','正在編輯「'+source.name+'」。更新會一併改名，要保留舊版請另存。'))
      form.append(button('另存新牌組',()=>save(true),'dkLink'))
    }
    form.onsubmit=e=>{e.preventDefault();save(false)}
    body.append(form,el('p','dkNote',imported?expected.notice:'存檔保存在目前瀏覽器。換裝置請到「我的」使用「備份與轉移」。'))
    if(keyboardDesktop())input.focus({preventScroll:true})
  }
  function gapButton(deck,isDraft=false,supply){
    const n=supply?.missing??window.HoloCollection.missing(deck)
    const label=n===null?'無法比對':n===0?'已集齊':'缺 '+n+' 張'
    const gap=button(label,()=>minePage('myGaps',isDraft?null:deck.name),'dkGap')
    gap.hidden=supply?.total===0
    gap.classList.toggle('complete',n===0)
    gap.classList.toggle('unavailable',n===null)
    gap.setAttribute('aria-label',(isDraft?'目前草稿':deck.name)+'，'+label+'，查看缺卡明細')
    gap.title='查看缺卡明細'
    return gap
  }
  function draftSummary(){
    const resume=$('resumeDeck'),pic=new Image(),info=el('span')
    const hasCards=draft.items.length>0
    pic.alt='';pic.src=hasCards?draft.items[0].file:'mark.svg'
    info.append(el('b','',draft.name|| (hasCards?'未命名牌組':'開始組牌')),
      el('small','',summary(D.stats(draft).totals)))
    resume.replaceChildren(pic,info,el('span','mineChevron','›'))
    $('draftGap').replaceChildren(...(hasCards?[gapButton(draft,true,draftSupply)]:[]))
    $('draftTransfer').hidden=!hasCards||draftSupply?.total===0
    $('saveDraft').disabled=!hasCards
    $('openTools').disabled=!hasCards&&!draft.name
    $('draftActions').hidden=!hasCards&&!draft.name
  }
  function savedOptions(d){
    const body=manage('管理牌組'),actions=el('div','savedActions')
    const all=library(),original=libraryRaw
    const entry=all.find(x=>x.name===d.name)
    if(!entry){$('deckManage').close();showLibrary();return}
    actions.append(button('改名',()=>{
      const name=window.prompt('新牌組名稱',entry.name)?.trim().slice(0,60)
      if(!name||name===entry.name)return
      if(all.some(x=>x.name===name)){toast('已有同名牌組。');return}
      const renamed={...entry,name,stockSince:entry.stockSince??entry.updated,updated:Date.now()}
      if(!writeLibrary(all.map(d=>d===entry?renamed:d),original))return
      const retitle=value=>matchesSource(entry,value.editSource)
        ?{...value,name:value.name===entry.name?name:value.name,editSource:sourceOf(renamed)}:value
      history=history.map(retitle)
      const next=retitle(draft)
      if(next!==draft&&!syncExternal(currentKey)&&write(currentKey,next)){
        draft=next;$('deckName').value=draft.name
      }
      $('deckManage').close();showLibrary()
    }),button('分享代碼',()=>share(entry)),button('牌組出圖',()=>window.HoloExport.open(entry,api)),button('刪除',()=>{
      if(window.confirm('確定刪除「'+entry.name+'」的存檔？')&&writeLibrary(all.filter(a=>a!==entry),original)){
        $('deckManage').close();showLibrary()
      }
    },'dkDanger'))
    body.append(el('b','',entry.name),actions)
  }
  function copySaved(index,original){
    if(libraryRaw!==original)return
    const all=library(),source=all[index]
    if(!source)return
    const used=new Set(all.map(d=>d.name.trim()))
    used.add(draft.name.trim())
    const base=source.name.trim().replace(/（副本(?: \d+)?）$/,'')||source.name
    let name
    for(let n=1;;n++){
      const suffix=n===1?'（副本）':'（副本 '+n+'）'
      // Reserve space for the suffix without cutting a UTF-16 surrogate pair.
      name=base.slice(0,60-suffix.length).replace(/[\uD800-\uDBFF]$/,'').trimEnd()+suffix
      if(!used.has(name))break
    }
    const copy={name,items:source.items.map(item=>({...item})),updated:Date.now()}
    all.splice(index+1,0,copy)
    if(!writeLibrary(all,original))return
    featuredView=false
    showLibrary()
    $('savedList').children[all.filter(d=>!d.featured).indexOf(copy)].scrollIntoView({block:'nearest'})
    toast('已複製為「'+name+'」')
  }
  function toggleFeatured(index,original){
    if(syncExternal(libraryKey)||libraryRaw!==original)return
    const all=library(),entry=all[index]
    if(!entry)return
    if(entry.featured)delete entry.featured
    else entry.featured=true
    // A category change must not reassign copies or invalidate an editing reference.
    if(!write(libraryKey,all))return
    showLibrary()
    toast('「'+entry.name+'」已'+(entry.featured?'加入主推牌組':'移回已儲存'))
  }
  function selectLibraryTab(featured){
    preferredFeatured=featured
    featuredView=featured
    try{localStorage.setItem(libraryTabKey,featured?'featured':'saved')}catch{} // Keep the choice in memory.
    showLibrary()
  }
  function showLibrary(){
    const list=$('savedList'),original=libraryRaw
    const saved=stockPlan(),all=saved?.all||library()
    draftSupply=stockPlan(true)?.current
    draftSummary()
    const featuredCount=all.filter(d=>d.featured).length
    $('featuredCount').textContent=featuredCount+' 副'
    $('savedCount').textContent=(all.length-featuredCount)+' 副'
    $('featuredTab').setAttribute('aria-pressed',String(featuredView))
    $('savedTab').setAttribute('aria-pressed',String(!featuredView))
    list.setAttribute('aria-labelledby',featuredView?'featuredTab':'savedTab')
    list.replaceChildren()
    if(featuredView&&!featuredCount)list.append(el('p','ownedEmpty','在「已儲存」點 ☆，將牌組加入主推。'))
    if(!featuredView&&all.length===featuredCount)list.append(el('p','ownedEmpty',all.length?'所有牌組都已加入主推。':'還沒有已儲存的牌組。可以儲存目前牌組，或按「讀取代碼」直接匯入。'))
    for(const [index,d] of all.entries()){
      if(!!d.featured!==featuredView)continue
      const row=el('article','dkSaved'),preview=D.validate(d)
      const pic=new Image();pic.src=preview.items[0].file;pic.alt='';pic.loading='lazy'
      const info=el('div'),heading=el('div','savedTitle')
      const more=button('⋯',()=>savedOptions(d),'savedMore')
      more.setAttribute('aria-label','更多選項 '+d.name)
      more.title='改名、分享或刪除';more.setAttribute('aria-haspopup','dialog')
      const star=button(d.featured?'★':'☆',()=>toggleFeatured(index,original),'dkFeature')
      star.title=d.featured?'移回已儲存':'加入主推牌組'
      star.setAttribute('aria-label',star.title+' · '+d.name)
      star.setAttribute('aria-pressed',String(!!d.featured))
      heading.append(el('b','',d.name),star,more)
      const supply=saved?.byName.get(d.name)
      const stats=el('div','savedStats')
      stats.append(el('small','',summary(D.stats(preview).totals)),gapButton(preview,false,supply))
      info.append(heading,stats)
      row.title='儲存於 '+new Date(d.updated).toLocaleString('zh-TW')
      if(preview.changes)info.append(el('small','',preview.changes.join('、')))
      const tools=el('div','dkMinorActions')
      const view=button('讀取',()=>readSaved(preview),'dkRead')
      view.setAttribute('aria-haspopup','dialog')
      const copy=button('複製',()=>copySaved(index,original),'dkCopy')
      copy.setAttribute('aria-label','複製 '+d.name)
      const transfer=button('調度',()=>minePage('myTransfers',d.name),'dkTransfer')
      transfer.setAttribute('aria-label','調度 '+d.name)
      transfer.hidden=supply?.total===0
      tools.append(view,button('編輯',()=>editSaved(d)),copy,transfer)
      info.append(tools)
      if(d.featured&&supply?.missing){
        const count=fillCount(D.priorityOptions(saved.saved,saved.results,saved.results.indexOf(supply)))
        const priority=button('優先調度 · '+(count?'可補 '+count+' 張':'暫無可調入卡片'),()=>previewFill(d,true),'dkPriority')
        priority.disabled=!count
        priority.setAttribute('aria-haspopup','dialog')
        priority.setAttribute('aria-label',d.name+'，'+priority.textContent)
        info.append(priority)
      }else if(!d.featured){
        const count=fillCount(idleOptions(supply))
        if(count){
          const fill=button('自動補缺 · 可補 '+count+' 張',()=>previewFill(d),'dkAutoFill')
          fill.setAttribute('aria-haspopup','dialog')
          fill.setAttribute('aria-label',d.name+'，'+fill.textContent)
          info.append(fill)
        }
      }
      row.append(pic,info);list.append(row)
    }
  }
  function minePage(tab,selectedName,revealDeck){
    const decks=tab==='myDecks'
    $('mineDecks').hidden=!decks
    $('collection').hidden=decks||tab==='myWishes'
    $('wishes').hidden=tab!=='myWishes'
    for(const b of $('mineTabs').children)b.setAttribute('aria-pressed',String(b.id===tab))
    if(decks){
      featuredView=revealDeck?!!revealDeck.featured:preferredFeatured
      showLibrary()
    }else if(tab==='myCollection')window.HoloCollection.open()
    else if(tab==='myWishes')window.HoloWishes.open()
    else{
      const options=library().map(d=>({label:d.name,deck:deckWithMarks(d),getDiff:exact=>deckDiff(d,exact,false),
        adjustStock:file=>adjustStock(file,d)}))
      // A draft and a saved deck may share the same name but contain different cards.
      let selected=selectedName===null?options.length:options.findIndex(o=>o.label===selectedName)
      if(options.length){
        // A scan can change shortage marks while this tab stays open.
        options.unshift({label:'全部牌組',aggregate:true,get deck(){return library().map(deckWithMarks)},
          allocations:()=>stockPlan()?.byName,
          adjustStock:file=>stockPicker(file)?.open()})
        selected++
      }
      if(draft.items.length)options.push({label:'目前草稿 · '+(draft.name||'未命名牌組'),deck:snapshot(),isDraft:true,
        getDiff:exact=>deckDiff(draft,exact,true),adjustStock:file=>adjustStock(file)})
      window.HoloCollection.open(options,Math.max(0,selected),tab==='myTransfers'?'transfers':'gaps')
    }
    window.scrollTo({top:0})
  }
  function tools(importing){
    const dialog=$('deckTools')
    $('toolHeading').textContent=importing?'讀取代碼':'牌組工具'
    $('toolMenu').hidden=importing
    $('readForm').hidden=!importing
    $('toolDraft').textContent=draft.name||'未命名牌組'
    const emptyDraft=!draft.items.length&&!draft.name
    $('toolDraft').hidden=emptyDraft
    $('wipeDeck').hidden=emptyDraft
    for(const id of ['drawTest','drawOdds','imageDeck','shareDeck'])$(id).hidden=!draft.items.length
    dialog.showModal()
    if(importing&&keyboardDesktop())$('deckCode').focus({preventScroll:true})
  }
  async function copy(field){
    try{await navigator.clipboard.writeText(field.value);toast('已複製分享碼。')}
    catch{
      field.focus({preventScroll:true});field.select()
      try{if(document.execCommand('copy')){toast('已複製分享碼。');return}}catch{}
      toast(keyboardDesktop()?'已選取代碼，請按 Ctrl+C 複製。':'已選取代碼，請長按並選擇「複製」。')}
  }
  function share(value){
    if(!value.items.length){toast('加入卡片後才能分享。');return}
    const data=D.validate(value),body=manage('分享代碼')
    const area=el('textarea','dkCode')
    area.value=D.encode(data);area.readOnly=true;area.setAttribute('aria-label','離線分享碼')
    body.append(el('b','',data.name||'未命名牌組'),el('p','dkNote',summary(D.stats(data).totals)))
    if(window.HoloExport?.qrCanvas){
      const qr=window.HoloExport.qrCanvas(area.value)
      qr.className='hx-shareQR'
      body.append(qr,el('p','dkNote','用「拍卡」掃描牌組 QR 碼，可重複使用，沒有到期日。'))
    }
    body.append(area,button('複製分享碼',()=>copy(area),'dkMain'),
      el('p','dkNote','分享碼只在本機產生，包含牌組名稱、印刷版本與張數。也能到「我的牌組 → 讀取代碼」貼上 HT1 代碼。'))
    if(keyboardDesktop()){area.focus({preventScroll:true});area.select()}
  }
  const log=window.HoloDeckLog
  let active=null
  function syncReader(){
    const raw=$('deckCode').value.trim()
    const backup=raw.startsWith('HB1.')
    const req=backup||raw.length>1200?null:log.parse(raw)
    const online=!log.builtInOnly&&req&&!window.HoloEvents.lookup(req.code)
    const btn=$('readDeck')
    btn.disabled=!!active
    btn.textContent=active?'查詢中…':backup?'讀取備份碼':online?'查詢官方牌表':'讀取代碼'
    btn.title=backup?'在本機預覽完整備份':online?'只將牌碼交由本機查詢官方 Deck Log':'讀取內建牌表或離線分享碼'
    const remote=document.querySelector('#events [data-official]')
    if(remote){
      remote.disabled=!!active
      remote.textContent=active?'查詢官方中…':'查詢並預覽牌組'
    }
  }
  function cancelRead(){
    if(active){active.abort();active=null}
    syncReader()
  }
  async function generate(input,region='jp'){
    if(active)return false
    let controller,timer
    try{
      const request=log.parse(input,region)
      if(!request)throw Error('請輸入完整 HT1 分享碼、日版牌碼或日版 Deck Log 網址。')
      let deck=request.region==='jp'&&window.HoloEvents.lookup(request.code)
      if(!deck){
        active=controller=new AbortController()
        timer=setTimeout(()=>controller.abort(),15000)
        syncReader()
        const result=await log.read(request,controller.signal)
        if(active!==controller||controller.signal.aborted)return false
        deck=result.deck
        if(result.notes.length&&!window.confirm('以下卡片的指定印刷版無法完全配對，是否使用同卡號版本？\n'+result.notes.join('\n')))return false
      }
      const clean=D.validate(deck)
      if(D.stats(clean).totals.some((n,i)=>n!==D.limits[i]))throw Error('公開牌表張數不完整，已保留草稿。')
      return promptImport(clean)
    }catch(e){
      if(controller&&active!==controller)return false
      if(e.deckLogCode&&/^[A-Z0-9]{4,8}$/.test(e.deckLogCode)){
        const body=manage('無法自動匯入 '+e.deckLogCode)
        const link=el('a','','在官方 Deck Log 查看牌表 ↗')
        link.href='https://decklog.bushiroad.com/view/'+e.deckLogCode
        link.target='_blank';link.rel='noopener noreferrer'
        body.append(el('p','dkNote',e.message+' 目前的牌組已保留。'),link,
          el('p','dkNote','你也可以在桌面版輸入牌碼，按「分享代碼」取得 HT1 代碼，再貼回圖鑑。內建的大賽牌組仍可直接讀取。'))
      }else toast(e.message)
      return false
    }finally{
      clearTimeout(timer)
      if(active===controller){active=null;syncReader()}
    }
  }
  async function readCode(input){
    if(active)return
    const raw=input.trim()
    if(!raw){$('deckCode').focus();toast('請先輸入牌組碼、備份碼或 Deck Log 牌碼。');return}
    try{
      if(raw.startsWith('HB1.')){
        window.HoloBackup.readCode(raw)
        $('deckCode').value=''
        return
      }
      if(raw.length>1200)throw Error('代碼過長。完整備份碼應以 HB1. 開頭。')
      const loaded=raw.startsWith('HT1.')?promptImport(decodeShare(raw)):await generate(raw)
      if(loaded)$('deckCode').value=''
    }catch(e){toast(e instanceof SyntaxError?'無法辨識牌組格式。':e.message)}
    finally{syncReader()}
  }
  function showPage(mode,intent){
    page=mode
    catalogMode=mode==='builder'&&Object.hasOwn(tasks,intent)?intent:'browse'
    $('builder').hidden=mode!=='builder'
    $('mine').hidden=mode!=='mine'
    $('events').hidden=mode==='builder'||mode==='mine'
    document.querySelector('.top .search').hidden=mode!=='builder'
    const owner=catalogMode==='scan'?'scan':tasks[catalogMode]?'mine':mode
    $('scanCard').setAttribute('aria-pressed',String(owner==='scan'))
    document.querySelectorAll('[data-page]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.page===owner)))
  }
  function endScanSearch(){
    if(!scanOrigin)return
    const origin=scanOrigin
    scanOrigin=null
    showPage(origin.page,origin.intent)
    window.HoloCatalog?.restoreSearch()
    refresh()
    if(page==='mine'){
      if(!$('mineDecks').hidden)showLibrary()
      else if(!$('wishes').hidden)window.HoloWishes.open()
      else window.HoloCollection.refreshList()
    }
    window.scrollTo({top:origin.top})
  }
  function go(mode,intent='browse',revealDeck){
    if(!['builder','mine','tournament','meta'].includes(mode))return
    if(scanOrigin)endScanSearch()
    if(mode==='builder'&&intent==='scan')scanOrigin={page,intent:catalogMode,top:window.scrollY}
    if($('deckTools').open)$('deckTools').close()
    cancelRead()
    closeDrawer()
    showPage(mode,intent)
    if(mode==='mine')minePage(intent==='myCollection'||intent==='myWishes'?intent:'myDecks',undefined,revealDeck)
    else if(mode==='builder')refresh()
    else window.HoloEvents.render($('events'),mode,api)
    window.scrollTo({top:0})
  }
  const api={generate,cancelRead,toast,showCard:file=>showCard(file),go}
  function init(view,viewSaved){
    showCard=view;showSavedCard=viewSaved
    $('featuredTab').onclick=()=>selectLibraryTab(true)
    $('savedTab').onclick=()=>selectLibraryTab(false)
    followKeyboard()
    setupDeckLayout()
    draftRaw=raw(currentKey)
    libraryRaw=raw(libraryKey)
    try{draft=readDraft(draftRaw,libraryRaw)}catch{toast('先前草稿無法載入，已開啟空白牌組。')}
    if(draft.changes)toast('舊草稿以日版顯示，原存檔保留。'+draft.changes.join('、'))
    $('deckName').value=draft.name
    $('deckName').oninput=e=>{
      if(syncExternal(currentKey))return
      draft.name=e.target.value;write(currentKey,draft)
      if(catalogMode==='edit')paintMini(D.stats(draft).totals)
      $('wipeDeck').disabled=!draft.items.length&&!draft.name
    }
    window.addEventListener('storage',e=>{
      if(!e.key||e.key===libraryTabKey)preferredFeatured=raw(libraryTabKey)==='featured'
      if(!e.key||e.key===currentKey||e.key===libraryKey)syncExternal()
    })
    window.addEventListener('pageshow',e=>{if(e.persisted)syncExternal()})
    $('deckMini').onclick=()=>{
      const drawer=$('deckDrawer')
      $('closeDeck').autofocus=true
      drawer.append($('deckPanel'));drawer.showModal();$('closeDeck').focus({preventScroll:true})
    }
    $('closeDeck').onclick=closeDrawer
    $('deckDrawer').onclose=()=>$('deckDock').append($('deckPanel'))
    for(const modal of [$('deckManage'),$('deckReader'),$('deckDrawer'),$('deckTools')]){
      const close=modal.querySelector('.closeDialog')
      if(close)close.onclick=()=>modal.close()
      modal.onclick=e=>{if(e.target!==modal)return;const r=modal.getBoundingClientRect()
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}
    }
    $('deckReader').onclose=()=>$('readerCards').replaceChildren()
    $('undoDeck').onclick=()=>{if(history.length)update(history.pop(),false)}
    for(const b of $('mineTabs').children)b.onclick=()=>{
      const switching=(b.id==='myGaps'||b.id==='myTransfers')&&!$('collection').hidden
      minePage(b.id,switching?window.HoloCollection.selectedDeck():undefined)
    }
    $('draftTransfer').onclick=()=>minePage('myTransfers',null)
    $('saveDraft').onclick=()=>saveAs()
    $('saveDeck').onclick=()=>draft.name.trim()?storeDeck(draft.name):saveAs()
    $('resumeDeck').onclick=()=>{
      go('builder','edit')
      if(draft.items.length&&$('deckMini').getClientRects().length)$('deckMini').click()
    }
    $('browseCards').onclick=()=>{
      if(catalogMode==='scan'){endScanSearch();window.HoloScanner.open();return}
      go('mine',tasks[catalogMode]?.tab)
    }
    $('importCode').onclick=()=>tools(true)
    window.DeckImageImport?.init({
      importState,
      names:()=>library().map(d=>d.name),
      save(deck,expected){
        const checked=prepareDeck(deck)
        return checked&&saveImported(checked,checked.name,expected)
      }
    })
    $('openTools').onclick=()=>tools(false)
    $('deckTools').onclose=()=>{if(!$('readForm').hidden&&active)cancelRead()}
    $('wipeDeck').onclick=()=>{
      if(!draft.items.length||window.confirm('要清空目前的草稿嗎？存檔會保留，這個動作也可以復原。')){
        $('deckTools').close()
        update(empty())
      }
    }
    $('drawTest').onclick=()=>window.HoloHand.open('test',snapshot(),api)
    $('drawOdds').onclick=()=>window.HoloHand.open('odds',snapshot(),api)
    $('imageDeck').onclick=()=>window.HoloExport.open(snapshot(),api)
    $('shareDeck').onclick=()=>share(snapshot())
    $('readForm').onsubmit=e=>{e.preventDefault();readCode($('deckCode').value)}
    $('deckCode').oninput=cancelRead
    syncReader()
    document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page,tasks[catalogMode]?.tab))
    refresh()
  }
  // Storage notifications can arrive after a click or a return from the back/forward cache.
  // Compare the exact records used by the UI before writing from a stale editor.
  function syncExternal(writing){
    const current=raw(currentKey),library=writing===currentKey?libraryRaw:raw(libraryKey)
    // A blocked read is not a deletion. Keep any unsaved draft in memory.
    if(current===undefined||library===undefined)return false
    if(current===draftRaw&&library===libraryRaw)return false
    try{applyStorage(true,current,library)}
    catch{toast('無法讀取其他分頁的變更，請重新開啟圖鑑。');return true}
    if(writing)toast('資料已在其他分頁變更，請重新確認後再操作。')
    return true
  }
  function applyStorage(external,current,library){
    if(!external||current!==draftRaw){
      draft=readDraft(current,library)
      draftRaw=current
      history=[]
      $('deckName').value=draft.name
      if(!external)$('deckCode').value=''
      cancelRead()
      $('deckTools').close()
    }
    if(!external||library!==libraryRaw){
      libraryRaw=library
      $('deckReader').close()
      $('readerCards').replaceChildren()
    }
    $('deckManage').close()
    $('manageBody').replaceChildren()
    if(!external){
      window.HoloCollection.reloadStorage()
      window.HoloWishes.reloadStorage()
    }
    refresh()
    if(external&&$('mine').hidden)return
    const tab=$('mineTabs').querySelector('[aria-pressed=true]').id
    if(external&&tab!=='myGaps'&&tab!=='myTransfers'){
      if(tab==='myDecks')showLibrary()
      return
    }
    minePage(tab)
    if(tab!=='myDecks')showLibrary()
  }
  function reloadStorage(){
    applyStorage(false,raw(currentKey),raw(libraryKey))
  }
  window.HoloDeck={get storageWarning(){return storageWarning},init,controls,go,toast,showLibrary,reloadStorage,refreshStock:refresh,collectionStock,prepareScan,applyScan,detailMode,endScanSearch,readShareQR}
})()
