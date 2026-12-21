// Wishes track the copies still wanted for each printing.
;(()=>{
  'use strict'
  const $=id=>document.getElementById(id),D=window.DeckCore,notify=window.HoloDeck.toast
  const key='holotcg-tw.wishes.v1',button=$('wishPrint'),rows=$('wishRows')
  const el=(tag,cls,text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n}
  const editor=$('wishEditor'),variant=$('wishVariant'),number=$('wishNumber'),limit=Number(number.max)
  let wishes=new Map(),loadedRaw,failed=false,selected=null,editing,before,adjusting=false,scanning=false,showFile
  const qty=file=>wishes.get(file)||0
  const encode=map=>JSON.stringify(Array.from(map,([file,qty])=>({file,qty})))

  function load(){
    try{
      const raw=localStorage.getItem(key)
      const items=raw===null?[]:window.BackupData.normalizeWishes(JSON.parse(raw))
      wishes=new Map(items.map(item=>[item.file,item.qty]))
      loadedRaw=raw
      failed=false
    }catch{failed=true}
  }
  function detail(file){
    selected=file
    button.hidden=!file
    if(!file)return
    const n=qty(file)
    button.classList.toggle('wished',n>0)
    button.title=n?'增加此版本的許願張數':'將此版本加入我的願望'
    $('wishLabel').textContent=n?'已許願 '+n+' 張':'許願'
  }
  // Prepare the exact printing's change, but leave both writes to BackupStore.
  function forCollection(file,added=0){
    load()
    if(failed)return null
    const count=qty(file),deduct=Math.min(count,added)
    if(!deduct)return {count,deduct}
    const next=new Map(wishes)
    if(count===deduct)next.delete(file)
    else next.set(file,count-deduct)
    return {count,deduct,expected:loadedRaw,text:encode(next)}
  }
  function edition(target,card,print){
    const flag=D.reprintLabel(card,print)
    target.replaceChildren(el('b',flag?'printFlag':'',flag||print.set),el('span','rare '+print.rarity,print.rarity))
    const extra=[print.version!==print.rarity?print.version:'',print.award].filter(Boolean).join(' · ')
    if(extra)target.append(el('small','',extra))
  }
  function updateNumber(){
    const value=number.valueAsNumber,total=adjusting?value:before+value
    const valid=number.validity.valid&&Number.isSafeInteger(value)&&value>=0&&total<=limit
    $('wishMinus').disabled=!valid||value===0
    const blank=number.value===''&&!number.validity.badInput
    $('wishPlus').disabled=blank?(!adjusting&&before===limit):!valid||total===limit
    $('wishSave').disabled=!valid||total===before
    $('wishSave').textContent=adjusting&&before?(total===0?'移除願望':'儲存張數'):'確認許願'
    const hint=$('wishHint')
    if(!adjusting&&before===limit)hint.textContent='此版本已達許願上限 99,999 張。'
    else if(!valid)hint.textContent='請輸入 0 到 '+Number(number.max).toLocaleString('zh-TW')+' 的整數。'
    else if(scanning){
      const held=window.HoloCollection.held(editing)
      hint.replaceChildren()
      if(window.HoloCollection.showHeld(editing))
        hint.append(el('span','',held==null?'無法讀取收藏':'持有 '+held+' 張'))
      hint.append(el('span','scanWishing','願望 '+before+' → '+total+' 張'))
    }
    else if(adjusting)hint.textContent=before?'目前許願 '+before+' 張，改成 0 張可移除。':'請輸入想要的總張數。'
    else if(value===0)hint.textContent='已許願 '+before+' 張，請輸入本次新增張數。'
    else hint.textContent='已許願 '+before+' 張，本次新增 '+value+' 張，合計 '+total+' 張。'
    return total
  }
  function chooseVariant(){
    const file=variant.value
    editing=file
    before=qty(file)
    const {card,print}=D.byFile.get(file)
    $('wishTitle').textContent=scanning?'加入願望':adjusting?'調整願望':before?'再許願':'許願'
    $('wishImage').src=file
    $('wishImage').alt=card.id+' '+print.set+' '+print.version
    $('wishName').textContent=card.title
    $('wishCode').textContent=card.id
    edition($('wishEdition'),card,print)
    number.max=adjusting?limit:limit-before
    number.value=adjusting?before:0
    updateNumber()
  }
  function edit(file,adjust=false,scan=false){
    load()
    if(failed){notify('無法讀取願望，原資料已保留。');return}
    // Only the explicit 調整 action edits an absolute total in this form.
    adjusting=adjust
    scanning=scan
    editor.dataset.mode=scanning?'scan':adjusting?'adjust':'add'
    $('wishNumberLabel').textContent=scanning?'本次許願張數':adjusting?'許願總張數':'本次新增張數'
    $('wishMinus').setAttribute('aria-label',adjusting?'許願減一張':'本次少許願一張')
    $('wishPlus').setAttribute('aria-label',adjusting?'許願加一張':'本次多許願一張')
    const {card}=D.byFile.get(file)
    variant.replaceChildren(...card.prints.map(p=>{
      const set=D.reprintLabel(card,p)||p.set
      if(scanning)return new Option([set,p.version,p.award].filter(Boolean).join(' · '),p.file)
      const label=[p.rarity,set,p.version!==p.rarity?p.version:'',p.award].filter(Boolean).join(' · ')
      const n=qty(p.file)
      return new Option(label+(n?'　已許願 '+n+' 張':''),p.file)
    }))
    variant.value=file
    chooseVariant()
    editor.showModal()
    editor.scrollTop=0
  }
  function submit(event){
    event.preventDefault()
    const n=updateNumber()
    if(!editor.open||$('wishSave').disabled||editing!==variant.value)return
    const previous=loadedRaw
    load()
    if(failed||previous!==loadedRaw){stopEditing();return}
    const next=new Map(wishes)
    if(n)next.set(editing,n)
    else next.delete(editing)
    const text=encode(next)
    try{
      const storage=window.BackupStore||localStorage
      storage.setItem(key,text)
    }catch{notify('無法儲存願望，請檢查瀏覽器的儲存空間。');return}
    wishes=next
    loadedRaw=text
    editor.close()
    refresh(scanning?editing:undefined)
    const {print}=D.byFile.get(editing)
    notify(print.set+' '+print.version+' '+(n?'已許願 '+n+' 張':'已從「我的願望」移除'))
  }
  function row({file,n,card,print}){
    const box=el('div','ownedRow'),view=el('button','ownedView'),img=el('img','')
    img.loading='lazy';img.alt='';img.src=file
    const info=el('span','ownedInfo'),set=el('span','ownedSet')
    edition(set,card,print)
    info.append(el('b','',card.title),el('small','',card.id),set)
    view.append(img,info)
    view.setAttribute('aria-haspopup','dialog')
    view.onclick=()=>showFile(file)
    const adjust=el('button','ownedAdjust','調整')
    adjust.setAttribute('aria-label','調整願望 '+[card.title,card.id,print.set,print.version,print.award].filter(Boolean).join(' ')+' '+n+' 張')
    adjust.setAttribute('aria-haspopup','dialog')
    adjust.onclick=()=>edit(file,true)
    box.append(view,el('span','wishQty',n+' 張'),adjust)
    return box
  }
  function render(){
    const total=Array.from(wishes.values()).reduce((sum,n)=>sum+n,0)
    $('wishCount').textContent=failed?'':wishes.size+' 種 · '+total+' 張'
    if(failed||!wishes.size){
      rows.replaceChildren(el('p','ownedEmpty',failed?'無法讀取願望，原資料已保留。':'還沒有願望。拍卡或找卡後，選好版本，按「許願」輸入張數。'))
      return
    }
    const items=Array.from(wishes,([file,n])=>{
      const {card,print}=D.byFile.get(file)
      return {file,n,card,print}
    }).reverse()
    const grouping=$('wishGroup').value
    if(!grouping||grouping==='none'){
      rows.replaceChildren(...items.map(row))
      return
    }
    const groups=window.HoloCollection.cardGroups(items,grouping,true)
    rows.replaceChildren(...groups.flatMap(([label,group])=>{
      const heading=el('h3','wishGroupHeading')
      heading.append(el('span','',label),el('span','',group.reduce((sum,item)=>sum+item.n,0)+' 張'))
      return [heading,...group.map(row)]
    }))
  }
  function refresh(scanFile){
    detail(selected)
    window.HoloCollection?.refreshScan?.(scanFile)
    if(!$('wishes').hidden&&!$('mine').hidden)render()
  }
  function stopEditing(){
    editor.close()
    refresh()
    notify(failed?'無法讀取願望，原資料已保留。':'願望已在別處變更，請重新確認張數。')
  }
  function reloadStorage(){
    const previous=loadedRaw
    load()
    if(editor.open&&(failed||previous!==loadedRaw))stopEditing()
    else refresh()
  }
  function init(openFile){
    showFile=openFile
    load()
    button.onclick=()=>{if(selected)edit(selected)}
    variant.onchange=chooseVariant
    $('wishForm').onsubmit=submit
    $('wishMinus').onclick=()=>{number.stepDown();updateNumber()}
    function restoreEmpty(){
      if(number.value===''&&!number.validity.badInput){
        number.value=adjusting?before:0
        updateNumber()
      }
    }
    $('wishPlus').onclick=()=>{restoreEmpty();number.stepUp();updateNumber()}
    number.onblur=restoreEmpty
    number.onfocus=()=>number.select()
    number.oninput=updateNumber
    $('wishFind').onclick=()=>$('ownedFind').click()
    window.addEventListener('storage',e=>{if(!e.key||e.key===key)reloadStorage()})
    window.addEventListener('pageshow',e=>{if(e.persisted)reloadStorage()})
  }
  window.HoloWishes={init,detail,open:reloadStorage,reloadStorage,forCollection,
    count:file=>failed?null:qty(file),scan:file=>edit(file,false,true)}
})()
