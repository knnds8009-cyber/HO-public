// Guest data stays in localStorage, including an optional wish list, name and avatar.
// Losing access to IndexedDB history must not block ordinary saves.
;((host)=>{
  'use strict'
  const B=host.BackupData,H=host.BackupHistory,scope='guest'
  const keys={draft:'holotcg-tw.draft.v1',library:'holotcg-tw.library.v1',
    collection:'holotcg-tw.collection.v1',wishes:'holotcg-tw.wishes.v1',
    userName:'holotcg-tw.username.v1',avatar:'holotcg-tw.avatar.v1'}
  const fields=Object.keys(keys)
  let warning='',started=false,restoring=false,timer=null,urgent=false,queue=Promise.resolve()
  const changed='本機資料已在別處變更，請重新確認後再還原。'
  const unavailable='無法儲存自動備份，請匯出完整備份並檢查瀏覽器權限。'

  function records(){
    try{return Object.fromEntries(fields.map(f=>[f,host.localStorage.getItem(keys[f])]))}
    catch{throw Error('無法讀取本機資料，請檢查瀏覽器儲存權限。')}
  }
  function parse(raw){
    try{return JSON.parse(raw)}
    catch{throw Error('本機存檔格式有誤，無法製作完整備份。')}
  }
  function decode(raw){
    const data=B.empty()
    for(const f of fields)if(f!=='avatar'&&raw[f]!==null)data[f]=parse(raw[f])
    const normalized=B.normalize(data)
    if(raw.avatar!==null){
      try{
        const record=JSON.parse(raw.avatar)
        if(record?.name===(normalized.userName||'')&&record.image)
          normalized.avatar=B.avatar(record.image)
      }catch{} // A damaged optional image must not block the rest of the library.
    }
    return normalized
  }
  // Even a change to an unreadable or mismatched image invalidates a live preview.
  const previewImages=new WeakMap()
  function read(){
    const raw=records(),data=decode(raw)
    previewImages.set(data,raw.avatar)
    return data
  }
  function report(error){
    warning=error?.name==='Error'&&error.message||unavailable
  }
  // Serialize immutable snapshots. A failed automatic write should not prevent a
  // later retry. Only the mandatory pre-restore checkpoint propagates failures.
  function save(data,reason='自動備份',force=false){
    const raw=JSON.stringify(data)
    const result=queue.then(()=>H.save(scope,raw,reason,force))
    queue=result.then(()=>{warning=''},report)
    return result
  }
  function capture(profile=false){
    clearTimeout(timer)
    timer=null;urgent=false
    try{
      const data=read()
      if(B.hasData(data))save(profile?withProfile(data):data)
    }catch(error){report(error)}
  }
  function schedule(soon){
    // A saved deck and its draft title are written in the same event.
    if(urgent)return
    clearTimeout(timer)
    urgent=soon
    timer=setTimeout(capture,soon?0:800)
  }
  async function flush(){
    let pending
    do{
      if(timer!==null)capture()
      pending=queue
      await pending
    }while(timer!==null||pending!==queue)
  }
  function init(){
    if(started)return
    started=true
    host.addEventListener?.('pagehide',flush)
    host.document?.addEventListener('visibilitychange',()=>{if(host.document.hidden)flush()})
    capture()
  }
  async function list(){
    await flush()
    try{
      const rows=await H.list(scope)
      return rows.map(({id,raw,reason,created})=>({id,raw,reason,created}))
    }catch(error){report(error);return []}
  }
  const lostMarks=(before,after,key='missing')=>before[key]&&Object.entries(before[key]).some(([id,qty])=>after[key]?.[id]!==qty)
  function losesData(field,before,after){
    if(field==='library'){
      const next=new Map(after.map(d=>[d.name,d]))
      return before.some(d=>{
        const updated=next.get(d.name)
        return !updated||JSON.stringify(updated.items)!==JSON.stringify(d.items)||lostMarks(d,updated)||
          lostMarks(d,updated,'stockDeferred')||(d.stockSince!==undefined&&updated.stockSince!==d.stockSince)
      })
    }
    if(field==='draft'&&((before.name&&!after.name&&!after.items.length)||lostMarks(before,after)))return true
    const items=record=>field==='wishes'?(record||[]):record.items
    const next=new Map(items(after).map(i=>[i.file,i.qty]))
    return items(before).some(i=>(next.get(i.file)||0)<i.qty)
  }
  function setItem(key,raw){
    const f=fields.find(field=>keys[field]===key)
    if(!f||f==='avatar'||typeof raw!=='string')throw Error('無法辨識本機存檔。')
    if(f==='userName'){setUserName(parse(raw));return}
    const prior=host.localStorage.getItem(key)
    if(prior===raw)return
    // For high-frequency title edits, validate just the changing record.
    const only=value=>B.normalize({...B.empty(),[f]:parse(value)})
    const before=prior===null?B.empty():only(prior),after=only(raw)
    const loss=losesData(f,before[f],after[f])
    let previous=null
    if(loss||!B.hasData(before)){
      try{previous=read()}catch(error){report(error)}
    }
    host.localStorage.setItem(key,raw)
    if(loss&&previous)save(previous,'變更前')
    if(previous&&!B.hasData(previous)&&f!=='library'&&!urgent)capture()
    else schedule(f==='library'||loss)
  }
  // Only the chosen saved deck and its linked draft may consume new copies.
  // An older draft may have no editSource, just like an unchanged restored one.
  function linkedDraft(draft,source){
    if(draft.editSource)return draft.editSource.name===source.name&&draft.editSource.updated===source.updated
    const marks=Object.entries(source.missing||{})
    return draft.name===source.name&&JSON.stringify(draft.items)===JSON.stringify(source.items)&&
      marks.length===Object.keys(draft.missing||{}).length&&marks.every(([id,n])=>draft.missing?.[id]===n)
  }
  function applyShortagePlan(before,next,plan,validation,previous){
    const invalid='收錄時的牌組分配不符，請重新確認缺卡張數。'
    const {cardId,target,assigned=0}=plan
    if(['library','draft'].some(f=>before[f]!==plan.before?.[f]))
      throw Error('牌組或草稿已在別處變更，請重新確認收錄。')
    let source,sourceIndex
    if(target){
      const D=host.DeckCore
      if(!previous||!Number.isSafeInteger(assigned)||assigned<=0)throw Error(invalid)
      const decks=previous.library.slice().sort((a,b)=>(a.stockSince??a.updated)-(b.stockSince??b.updated))
      const index=decks.findIndex(d=>d.name===target.name&&d.updated===target.updated)
      if(index<0)throw Error(invalid)
      sourceIndex=previous.library.indexOf(decks[index])
      const owned=new Map(previous.collection.items.map(({file,qty})=>[file,qty]))
      const gap=D.allocateStock(owned,decks)[index].rows.find(r=>r.card.id===cardId)?.missing
      const count=items=>items.reduce((n,item)=>n+(D.byFile.get(D.resolveFile(item.file))?.card.id===cardId?item.qty:0),0)
      const added=count(validation.collection.items)-count(previous.collection.items)
      if(!gap||gap!==target.missing||!Number.isSafeInteger(added)||assigned>Math.min(gap,added))throw Error(invalid)
    }else if(assigned!==0)throw Error(invalid)
    const withoutMarks=({missing,...deck})=>deck
    for(const f of ['library','draft']){
      if(before[f]===plan[f]&&!(target&&f==='library'))continue
      if(before[f]===null||typeof plan[f]!=='string')throw Error(invalid)
      const prior=parse(before[f]),after=parse(plan[f])
      const decks=value=>f==='draft'?[value]:value
      const old=decks(prior),updated=decks(after)
      if(!Array.isArray(old)||!Array.isArray(updated)||old.length!==updated.length)throw Error(invalid)
      if(target&&f==='library'){
        source=old[sourceIndex]
        if(updated[sourceIndex]?.missing?.[cardId]!==target.missing-assigned)throw Error(invalid)
      }
      updated.forEach((deck,i)=>{
        if(!deck||!old[i]||JSON.stringify(withoutMarks(deck))!==JSON.stringify(withoutMarks(old[i])))
          throw Error(invalid)
        const marks=deck.missing,prior=old[i].missing
        if(JSON.stringify(marks)===JSON.stringify(prior))return
        if(!marks||typeof marks!=='object'||Array.isArray(marks)||
          Object.keys(prior||{}).some(id=>!Object.hasOwn(marks,id)))throw Error(invalid)
        const valid=B.normalizeMissing(deck.items,marks)
        const receives=source&&(f==='draft'?linkedDraft(old[i],source):old[i]===source)
        for(const [id,n] of Object.entries(marks)){
          if(n===prior?.[id])continue
          if(n!==valid[id]||(cardId!==undefined&&id!==cardId))throw Error(invalid)
          const reduction=(prior?.[id]??0)-n
          if((n===0||reduction>0)&&(!receives||reduction>assigned))throw Error(invalid)
        }
      })
      validation[f]=after
      next[f]=plan[f]
    }
  }
  // One checkpoint before collecting, never a snapshot of a half-applied change.
  function setCollectionAndWishes(expected,collection,wish,plan){
    if(restoring)throw Error('正在還原，請稍候再收錄。')
    const before=records(),deduct=wish&&wish.deduct!==0
    if(before.collection!==expected||(deduct&&before.wishes!==wish.expected))
      throw Error('收藏或願望已在別處變更，請重新確認張數。')
    const next={...before,collection},validation={...B.empty(),collection:parse(collection)}
    if(deduct){
      next.wishes=wish.text
      validation.wishes=parse(wish.text)
    }
    let previous
    try{previous=decode(before)}catch(error){report(error)}
    if(plan)applyShortagePlan(before,next,plan,validation,previous)
    B.normalize(validation)
    replace(before,next,'儲存中斷，請重新檢查收藏、願望與牌組。')
    if(previous)save(previous,'變更前')
    schedule(true)
  }
  // Moving allocated copies changes multiple saved decks and the open draft.
  // Collection counts are read-only, but a different count invalidates the plan.
  function setDeckAllocation(expected,library,draft){
    if(restoring)throw Error('正在還原，請稍候再調整牌組分配。')
    const before=records(),stale='牌組、草稿或收藏已在別處變更，請重新確認分配。'
    if(['library','draft','collection'].some(f=>before[f]!==expected?.[f]))throw Error(stale)
    // A direct transfer between saved decks can leave an absent draft untouched.
    if(typeof library!=='string'||(typeof draft!=='string'&&!(draft===null&&before.draft===null)))throw Error('無法辨識牌組分配資料。')
    const next={...before,library,draft}
    const previous=decode(before),allocated=decode(next)
    if(before.library===library&&before.draft===draft)return
    const interrupted='儲存中斷，請重新檢查牌組與草稿。'
    try{replace(before,next,interrupted)}
    catch(error){
      if(error.message===changed)throw Error(stale)
      if(error.message===interrupted)throw error
      throw Error('無法儲存牌組分配，原資料已保留。請檢查裝置空間與瀏覽器儲存權限。')
    }
    // Queue both immutable snapshots now, before the next edit can occur.
    clearTimeout(timer)
    timer=null;urgent=false
    if(B.hasData(previous))save(previous,'變更前')
    save(allocated)
  }
  // An explicit empty avatar allows a checkpoint to undo the first photo import.
  const withProfile=data=>data.avatar?data:{...data,avatar:''}
  function profileRecords(name,image){
    return {userName:name?JSON.stringify(name):null,avatar:image?JSON.stringify({name,image}):null}
  }
  function editProfile(name,image,keepImage){
    const before=records(),current=decode(before)
    if(keepImage)image=current.avatar||''
    const next={...before,...profileRecords(name,image)}
    if(next.userName===before.userName&&next.avatar===before.avatar)return name
    replace(before,next,'儲存中斷，請重新檢查名稱與頭貼。')
    const photoChanged=(current.avatar||'')!==image
    if((current.userName||current.avatar||photoChanged)&&B.hasData(current))
      save(photoChanged?withProfile(current):current,'變更前')
    capture(photoChanged)
    return name
  }
  const setProfile=(name,image)=>editProfile(B.userName(name),B.avatar(image),false)
  const setUserName=value=>editProfile(B.userName(value),'',true)

  // Apply shrinkage first to free space. Reversing the completed operations
  // restores the exact original bytes, including originally absent keys.
  function replace(before,next,interrupted=''){
    const size=(record,f)=>record[f]===null?0:keys[f].length+record[f].length
    const delta=f=>size(next,f)-size(before,f)
    const order=fields.filter(f=>next[f]!==before[f]).sort((a,b)=>delta(a)-delta(b))
    const done=[],storage=host.localStorage
    const write=(f,value)=>value===null?storage.removeItem(keys[f]):storage.setItem(keys[f],value)
    try{
      for(const f of order){
        if(storage.getItem(keys[f])!==before[f])throw Error(changed)
        write(f,next[f])
        done.push(f)
      }
      if(fields.some(f=>storage.getItem(keys[f])!==next[f]))throw Error(changed)
    }catch(error){
      let failed=false
      for(const f of done.reverse()){
        try{
          if(storage.getItem(keys[f])!==next[f]){failed=true;continue}
          write(f,before[f])
        }catch{failed=true}
      }
      if(failed)throw Error(interrupted||'還原中斷，請檢查本機資料和「還原前」備份。')
      if(interrupted||error.message===changed)throw error
      throw Error('還原失敗，原資料已保留。請檢查裝置空間和瀏覽器儲存權限。')
    }
  }
  async function restore(data,expected){
    if(restoring)throw Error('正在還原，請稍候。')
    restoring=true
    try{
      const next=B.normalize(data),preview=JSON.stringify(B.normalize(expected))
      await flush()
      const before=records(),current=decode(before)
      if(JSON.stringify(current)!==preview||previewImages.has(expected)&&previewImages.get(expected)!==before.avatar)
        throw Error(changed)
      const profile=Object.hasOwn(next,'avatar')
      const target={...before}
      for(const f of ['draft','library','collection'])target[f]=JSON.stringify(next[f])
      if(next.wishes)target.wishes=JSON.stringify(next.wishes)
      if(profile)Object.assign(target,profileRecords(next.userName||'',next.avatar))
      else if(next.userName){
        target.userName=JSON.stringify(next.userName)
        // A legacy name change must never adopt a different owner's image.
        if(next.userName!==current.userName)target.avatar=null
      }
      if(B.hasData(current)){
        // Undoing the first wish import must also remove the imported list.
        const checkpoint=next.wishes&&!current.wishes?{...current,wishes:[]}:current
        try{await save(profile?withProfile(checkpoint):checkpoint,'還原前',true)}
        catch{throw Error('無法先備份目前資料，已停止還原。請檢查裝置空間和瀏覽器權限。')}
      }
      const latest=records()
      if(fields.some(f=>latest[f]!==before[f]))throw Error(changed)
      replace(before,target)
      // The live restore has succeeded. A history error now belongs in the
      // warning, not a failure that would leave the UI showing stale data.
      const restored=decode(target)
      save(profile?withProfile(restored):restored,'已還原',true)
      await queue
    }finally{restoring=false}
  }
  host.BackupStore={read,setItem,setCollectionAndWishes,setDeckAllocation,setUserName,setProfile,init,list,restore,flush,get warning(){return warning}}
})(globalThis)
