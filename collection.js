// Store quantities per Japanese printing. Photos and deck drafts never enter this record.
;(()=>{
  'use strict'
  const $=id=>document.getElementById(id),D=window.DeckCore,notify=window.HoloDeck.toast
  const key='holotcg-tw.collection.v1',format='HoloTCG-collection-v1',limit=99999
  const library=$('collection'),editor=$('ownedEditor'),edition=$('ownedEdition'),number=$('ownedNumber')
  const result=$('scanResult')
  let scanFile,showOriginal=false
  const el=(tag,cls,text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n}
  const qty=file=>owned.get(file)||0
  const total=card=>card.prints.reduce((n,p)=>n+qty(p.file),0)
  // Visibility is per printing. Keep all quantities for editing, export and backups.
  function showHeld(file){
    const {zone,print}=D.byFile.get(file)
    return zone!==2||print.rarity==='SY'
  }
  const showPrintTotal=prints=>prints.every(p=>showHeld(p.file))
  const printable=p=>[p.set,p.version,p.award].filter(Boolean).join(' · ')
  const norm=s=>s.normalize('NFKC').toLowerCase().trim()
  const ranks=new Set(window.CATALOG.rarity.map(norm))
  const sets=new Map(window.CATALOG.series.map(([set],i)=>[norm(set),i]))
  const setIndex=print=>sets.get(norm(print.set))??sets.size
  const byId=new Intl.Collator('en',{numeric:true}),byTitle=new Intl.Collator('zh-Hant-TW',{numeric:true})
  const sort=$('ownedSort'),layout=$('ownedLayout')
  const wishLayout=$('wishLayout'),gapLayout=$('gapLayout'),gapGroup=$('gapGroup')
  const filterFields=[
    ['set','ownedSet','彈數',D.filters.sets],
    ['color','ownedColor','顏色',D.filters.colors],
    ['rarity','ownedRarity','稀有度',window.CATALOG.rarity],
    ['type','ownedType','卡片種類',D.filters.types]
  ]
  let owned=new Map(),failed=false,showFile,detailFile=null,comparison=null,exact=false
  let before=0,wished=0,editMode='add',showCount=60,loadedRaw

  function parse(raw){
    const data=JSON.parse(raw)
    if(data?.format!==format||!Array.isArray(data.items))throw Error('格式不符')
    const map=new Map()
    for(const item of data.items){
      const file=D.resolveFile(item?.file)
      if(!file||!Number.isSafeInteger(item.qty)||item.qty<1)throw Error('卡片或張數有誤')
      const n=(map.get(file)||0)+item.qty
      if(n>limit)throw Error('張數過多')
      map.set(file,n)
    }
    return map
  }
  const encode=map=>JSON.stringify({format,items:Array.from(map,([file,qty])=>({file,qty}))})
  function load(){
    try{
      const raw=localStorage.getItem(key)
      owned=raw===null?new Map():parse(raw)
      loadedRaw=raw
      failed=false
      return true
    }catch{
      failed=true
      return false
    }
  }
  function save(map,expected,wish,receipt){
    let plan
    try{
      if(localStorage.getItem(key)!==expected){
        syncExternal()
        notify('收藏已在別處變更，請重新確認後再操作。')
        return false
      }
      const text=encode(map),storage=window.BackupStore||localStorage
      // Calculate each shortage against the previous collection, before adding the scan.
      if(receipt)plan=window.HoloDeck.prepareScan(receipt.id)
      if(plan||wish?.deduct)storage.setCollectionAndWishes(expected,text,wish,plan)
      else storage.setItem(key,text)
      loadedRaw=text
    }
    catch{
      if(receipt){
        syncExternal()
        window.HoloWishes?.reloadStorage()
        if(editor.open&&editMode==='scan')chooseEdition()
        notify('無法完成收錄。請重新確認牌組、收藏與願望，並檢查儲存空間。')
      }else if(wish?.deduct){
        syncExternal()
        window.HoloWishes.reloadStorage()
        notify('無法完成收錄，請檢查收藏、願望與儲存空間。')
      }else notify('無法儲存收藏，請檢查瀏覽器的儲存空間。')
      return false
    }
    if(plan)window.HoloDeck.applyScan(plan,receipt.added)
    if(wish?.deduct)window.HoloWishes.reloadStorage()
    owned=map;refresh()
    return true
  }
  function refresh(){
    window.HoloDeck.refreshStock?.()
    refreshScan()
    if(!$('mine').hidden){
      if(library.hidden)window.HoloDeck.showLibrary()
      else render()
    }
    if($('detail').open)detail(detailFile,canEditOwned)
    for(const marker of document.querySelectorAll('[data-owned]')){
      const card=D.byFile.get(marker.dataset.owned).card
      paint(marker,card)
    }
  }
  function paint(marker,card){
    const n=showPrintTotal(card.prints)?total(card):0
    marker.hidden=!n
    marker.textContent=n?'同號持有 '+n+' 張':''
    marker.title='同卡號的所有版本合計'
  }
  function badge(card){
    const marker=el('span','ownedBadge')
    marker.dataset.owned=card.prints[0].file
    paint(marker,card)
    return marker
  }
  let canEditOwned=false
  function detail(file,editable=true){
    detailFile=file
    canEditOwned=editable
    const btn=$('collectPrint'),breakdown=$('ownedBreakdown')
    breakdown.hidden=true
    breakdown.replaceChildren()
    $('collectControls').hidden=btn.hidden=!file||!editable
    const held=$('heldCount')
    held.hidden=!file||editable||!showHeld(file)
    held.textContent=''
    if(!file)return
    const n=qty(file),visible=showHeld(file)
    btn.textContent=failed?'無法讀取':visible?'持有 '+n+' 張':n?'調整收藏':'收錄'
    if(!editable){
      if(visible)held.textContent=btn.textContent
      return
    }
    btn.setAttribute('aria-label',btn.textContent+'，點選新增多張或調整總數')
    btn.title='新增多張或調整總數'
    $('collectMore').disabled=failed||n>=limit
    $('collectLess').disabled=failed||!n
    const manual=$('mine').hidden&&window.HoloDeck.detailMode?.()==='collection'
    if(failed||$('scanner').open||(!manual&&(comparison||$('mine').hidden||library.hidden||$('ownedTools').hidden)))return
    const stock=window.HoloDeck.collectionStock?.(file)
    if(stock){breakdown.append(stock);breakdown.hidden=false}
    const {card}=D.byFile.get(file),prints=card.prints.filter(p=>p.file!==file&&qty(p.file))
    if(!prints.length)return
    // Per-print controls live inside the collection detail, not on the overview.
    const list=el('div','ownedPrintList')
    list.append(...prints.map(print=>row({card,print,file:print.file,have:qty(print.file)})))
    const heading=showPrintTotal(card.prints)?'其他版本 · 同卡號共 '+total(card)+' 張':'其他版本'
    breakdown.append(el('strong','ownedBreakdownTitle',heading),list)
    breakdown.hidden=false
  }
  // The form accepts a delta unless the player explicitly switches to a total.
  function proposedTotal(){
    const value=number.valueAsNumber
    if(!number.validity.valid||!Number.isSafeInteger(value)||value<0)return null
    const n=editMode==='adjust'?value:before+value
    return n<=limit?n:null
  }
  // A result stays open behind either editor. Language and fold state belong to
  // the card number, while counts belong to the specific printing.
  function refreshScan(file=scanFile){
    if(!result.open||!scanFile)return
    const {card,print}=D.byFile.get(file)
    if(card.id!==D.byFile.get(scanFile).card.id)return
    scanFile=file
    $('scanPrint').src=file
    $('scanPrint').alt=card.id+' '+printable(print)
    $('scanVersion').className='rare '+print.rarity
    $('scanVersion').textContent=print.version
    const flag=D.reprintLabel(card,print)
    $('scanCode').textContent=[card.id,card.level||card.subtype||card.type,flag||D.isOriginal(card,print)?'':print.set,print.award].filter(Boolean).join(' · ')
    if(flag)$('scanCode').append(el('span','printFlag',flag))
    const wanted=window.HoloWishes?.count?.(file)
    $('scanHeld').textContent=failed?'無法讀取收藏':showHeld(file)?'持有 '+qty(file)+' 張':qty(file)?'已持有':'未持有'
    $('scanWanted').textContent=wanted==null?'無法讀取願望':'已許願 '+wanted+' 張'
    $('scanCollect').disabled=failed
    $('scanWish').disabled=wanted==null
  }
  function foldEffects(folded){
    $('scanEffects').hidden=folded
    $('scanFold').setAttribute('aria-expanded',String(!folded))
    $('scanFoldLabel').textContent=folded?'展開':'收合'
  }
  function showEffects(original){
    if(!result.open)return
    const {card}=D.byFile.get(scanFile)
    showOriginal=original
    $('scanTw').setAttribute('aria-pressed',String(!original))
    $('scanJa').setAttribute('aria-pressed',String(original))
    $('scanName').textContent=original?card.name:card.title
    $('scanSheetZoom').hidden=original
    $('scanOriginal').hidden=!original
    foldEffects(false)
  }
  function renderScanCard(card){
    const sheet=$('scanSheet'),effects=$('scanOriginal')
    const stats=[card.colors.join('／'),card.hp?'HP '+card.hp:'',card.life?'LIFE '+card.life:'',
      card.batonCost!=null?'接棒 '+card.batonCost:'',card.limited?'LIMITED':'']
    $('scanStats').textContent=stats.filter(Boolean).join(' · ')
    // Isolate the sheet's gradient and clip IDs from any open catalogue card.
    sheet.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(window.makeSheet(card))
    const summary=[card.title,card.id,$('scanStats').textContent]
    effects.replaceChildren()
    for(const skill of card.skills){
      const block=el('article','scanSkill'),line=el('div','scanSkillLine')
      line.append(el('strong','scanKind',skill.kind))
      if(skill.cost){
        const cost=Array.from(new Set(skill.cost),color=>{
          const count=skill.cost.filter(c=>c===color).length
          return color+(count>1?' ×'+count:'')
        })
        line.append(el('span','scanCost',cost.join(' · ')))
      }
      if(skill.holoPower!=null)line.append(el('b','scanPower','HOLO 之力 '+String(skill.holoPower).replace('-','−')))
      if(skill.specialAttack)line.append(el('span','scanBonus','對'+skill.specialAttack.color+'特攻 +'+skill.specialAttack.bonus))
      if(skill.damage!=null)line.append(el('b','scanPower','傷害 '+skill.damage))
      block.append(line)
      if(skill.name)block.append(el('div','scanSkillName',skill.name))
      summary.push(...Array.from(line.children,item=>item.textContent),skill.name,skill.text)
      if(skill.ja){
        const description=el('p','',skill.ja)
        description.lang='ja'
        block.append(description)
      }
      effects.append(block)
    }
    if(card.tagsJa?.length)effects.append(el('div','scanTags',card.tagsJa.map(tag=>'#'+tag).join('　')))
    sheet.alt=summary.concat(card.tags).filter(Boolean).join('，')
  }
  function updateNumber(){
    const n=proposedTotal(),adjust=editMode==='adjust',hint=$('ownedDelta')
    $('ownedMinus').disabled=n===null||number.valueAsNumber===0
    const blank=number.value===''&&!number.validity.badInput
    $('ownedPlus').disabled=blank?before===limit:n===null||n===limit
    $('ownedSave').disabled=n===null||n===before
    $('ownedNext').disabled=n===null||n<=before
    $('ownedSave').textContent=adjust&&before?(n===0?'移出收藏':'儲存張數'):'確認收錄'
    if(!adjust&&before===limit)hint.textContent='此版本已達持有上限 99,999 張。'
    else if(n===null)hint.textContent='請輸入 0 到 '+Number(number.max).toLocaleString('zh-TW')+' 的整數。'
    else if(editMode==='scan'){
      const balance=showHeld(edition.value)?'持有 '+before+' → '+n+' 張':'本次新增 '+(n-before)+' 張'
      hint.replaceChildren(el('span','scanHolding',balance),
        el('span','scanWishing','願望 '+wished+' → '+Math.max(0,wished-(n-before))+' 張'))
      return
    }
    else if(!adjust&&n===before)hint.textContent='請按「＋」或輸入本次新增張數。'
    else if(n===before)hint.textContent='持有張數未變更'
    else hint.textContent=(n>before?'新增 ':'減少 ')+Math.abs(n-before)+' 張'+(showHeld(edition.value)?'，儲存後持有 '+n+' 張':'')
    if(wished&&n!==null&&n>=before){
      const deduct=Math.min(wished,n-before)
      hint.textContent+='\n'+(deduct?'願望扣 '+deduct+' 張，剩 '+(wished-deduct)+' 張':'此版本已許願 '+wished+' 張')
    }
  }
  function chooseEdition(){
    const file=edition.value,{card,print}=D.byFile.get(file)
    before=qty(file)
    wished=editMode==='adjust'?0:window.HoloWishes?.forCollection(file)?.count||0
    $('ownedImage').src=file
    $('ownedImage').alt=card.id+' '+print.version
    $('ownedName').textContent=card.title
    const scanning=editMode==='scan',count=total(card)
    $('ownedCode').textContent=scanning?card.id:card.id+' · '+(card.level||card.subtype||card.type)
    const flag=D.reprintLabel(card,print)
    if(flag)$('ownedCode').append(el('span','printFlag',flag))
    $('ownedBefore').hidden=scanning||count===before||!showPrintTotal(card.prints)
    $('ownedBefore').textContent=$('ownedBefore').hidden?'':'同卡號共 '+count+' 張'
    number.max=editMode==='adjust'?limit:limit-before
    number.value=editMode==='adjust'?before:0
    updateNumber()
  }
  function setMode(mode){
    editMode=mode
    const adjust=mode==='adjust',scanning=mode==='scan'
    editor.dataset.mode=mode
    $('ownedTitle').textContent=scanning?'收錄到收藏':adjust?'調整收藏':'收錄到我的收藏'
    $('ownedChangeMode').hidden=scanning
    $('ownedNumberLabel').textContent=adjust?'持有總張數':'本次新增張數'
    $('ownedChangeMode').textContent=adjust?'改為新增':'調整總數'
    $('ownedMinus').setAttribute('aria-label',adjust?'持有減一張':'本次少收錄一張')
    $('ownedPlus').setAttribute('aria-label',adjust?'持有加一張':'本次多收錄一張')
    $('ownedNext').hidden=mode!=='scan'
    chooseEdition()
  }
  function edit(file,mode){
    if(!load()){notify('無法讀取收藏，已保留原資料。請檢查瀏覽器儲存權限。');return}
    const {card}=D.byFile.get(file)
    edition.replaceChildren(...card.prints.map(p=>new Option([D.reprintLabel(card,p)||p.set,p.version,p.award].filter(Boolean).join(' · ')+(mode==='scan'||!showHeld(p.file)?'':'　持有 '+qty(p.file)+' 張'),p.file)))
    edition.value=file
    setMode(mode)
    editor.showModal();editor.scrollTop=0
  }
  function scan(file){
    if(result.open||editor.open||$('wishEditor').open||(!$('scanner').open&&window.HoloDeck.detailMode()!=='scan'))return
    scanFile=file
    load()
    window.HoloWishes?.reloadStorage()
    renderScanCard(D.byFile.get(file).card)
    $('scanInfo').hidden=$('scanStats').hidden=$('scanAgainCard').hidden=false
    result.showModal()
    refreshScan()
    showEffects(false)
    result.scrollTop=0
  }
  function commitQuantity(file,start,n,{scan,adjust,quick=false}){
    if(n===null||n<0||n>limit||n===start)return
    if(!load()){notify('無法讀取收藏，已停止儲存。');return}
    if(qty(file)!==start){
      if(quick)refresh()
      else chooseEdition()
      notify('這張卡的收藏已在別處變更，請重新確認張數。');return
    }
    const expected=loadedRaw
    if(!n&&!window.confirm('確定將此版本移出收藏？'))return
    let wish
    if(!adjust&&n>start&&window.HoloWishes){
      wish=window.HoloWishes.forCollection(file,n-start)
      if(!wish){notify('無法讀取願望，已停止收錄並保留原資料。');return}
      if(!quick&&wish.count!==wished){
        window.HoloWishes.reloadStorage()
        chooseEdition()
        notify('願望已在別處變更，請重新確認張數。')
        return
      }
    }
    const next=new Map(owned)
    // Updating an existing printing in place preserves its original insertion order.
    if(n)next.set(file,n)
    else next.delete(file)
    const {card,print,zone}=D.byFile.get(file)
    const receipt=scan&&zone!==2&&n>start?{id:card.id,added:n-start}:null
    if(!save(next,expected,wish,receipt))return
    const deduction=wish?.deduct?'願望扣 '+wish.deduct+' 張，剩 '+(wish.count-wish.deduct)+' 張。':''
    const status=!n?' 已移出收藏。':showHeld(file)?' 已儲存，共 '+n+' 張。':' 已儲存。'
    notify(card.id+' '+print.version+status+deduction)
    return true
  }
  function stepPrint(delta){
    if(!canEditOwned||!detailFile||!$('detail').open||editor.open||failed)return
    const n=qty(detailFile)
    commitQuantity(detailFile,n,n+delta,{scan:$('scanner').open,adjust:delta<0,quick:true})
  }
  function submit(e){
    e.preventDefault()
    if(!editor.open)return
    const scanning=editMode==='scan'
    if(!commitQuantity(edition.value,before,proposedTotal(),{scan:scanning||$('scanner').open,adjust:editMode==='adjust'}))return
    editor.close()
    if(!scanning)return
    result.close()
    if(e.submitter===$('ownedNext'))window.HoloScanner.again()
    else if(!$('scanner').open)window.HoloDeck.endScanSearch()
  }
  let transferring=false
  function row({file,card,print,have,need,missing,sources,owned:held,allocated,reservedBy,assigned,idle,alternate}){
    const box=el('article','ownedRow'),view=el('button','ownedView'),img=new Image()
    img.src=file;img.alt='';img.loading='lazy'
    const info=el('span','ownedInfo'),counts=el('span','ownedCounts')
    const breakdown=assigned!==undefined||allocated!==undefined
    const comparing=need!==undefined
    const sets=comparing&&(transferring||gapGroup.value!=='none')?D.reprintSets(card):[]
    if(comparing){
      const selectedFlag=(exact||alternate)&&sets.length&&D.reprintLabel(card,print)
      const editionText=selectedFlag?[print.version,print.award].filter(Boolean).join(' · '):printable(print)
      const infoText=[card.id,card.level||card.subtype,exact?editionText:''].filter(Boolean).join(' · ')
      const subtitle=el('small','',infoText)
      subtitle.dataset.code=card.id
      info.append(el('b','',card.title),subtitle)
      if(exact)info.append(el('span','gapEdition',editionText))
      if(sets.length){
        const flags=el('span','reprintSummary')
        if(exact&&!selectedFlag)flags.append(el('span','otherCount','另有'))
        const flag=el('span','gapReprint printFlag',selectedFlag||sets[0]+' 再錄')
        flag.title=sets.join('、')
        flags.append(flag)
        if(!selectedFlag&&sets.length>1)flags.append(el('span','otherCount','+'+(sets.length-1)))
        info.append(flags)
      }
      if(transferring){
        const used=assigned??(need-missing)
        counts.append(el('span','',(comparison.aggregate?'已分配 ':'本副 ')+used+' / '+need),
          el('strong','','閒置 '+(idle??(have-used))+' 張'))
      }else{
        counts.append(el('span','','需 '+need))
        if(!breakdown)counts.append(el('span','','有 '+have))
        counts.append(el('strong',missing?'short':'',missing?'缺 '+missing+' 張':'已足夠'))
      }
    }else{
      box.classList.add('ownedPrint')
      box.dataset.file=file
      const label=el('span','ownedSet')
      const flag=D.reprintLabel(card,print)
      label.append(el('b',flag?'printFlag':'',flag||print.set),el('span','rare '+print.rarity,print.rarity))
      info.append(label)
      const variant=[print.version!==print.rarity?print.version:'',print.award].filter(Boolean).join(' · ')
      if(variant)info.append(el('small','',variant))
      const amount=showHeld(file)?'持有 '+have+' 張':''
      if(amount)counts.append(el('strong','',amount))
      view.setAttribute('aria-label','放大 '+card.id+' '+printable(print)+' 卡圖'+(amount?'，'+amount:''))
    }
    if(counts.children.length)info.append(counts)
    view.append(img,info)
    view.setAttribute('aria-haspopup','dialog')
    view.onclick=comparing?()=>showFile(file):()=>{
      $('bigImage').src=file
      $('bigImage').alt=[card.id,card.title,printable(print)].join(' ')
      $('zoom').showModal()
    }
    box.append(view)
    if(comparing&&transferring){
      box.classList.add('withTransfer')
      const transfer=el('button','gapTransfer','調度')
      transfer.type='button'
      transfer.setAttribute('aria-label','調度 '+card.title+' '+card.id)
      transfer.setAttribute('aria-haspopup','dialog')
      transfer.onclick=()=>comparison.adjustStock(file)
      box.append(transfer)
    }else if(!comparing){
      const registered=qty(file)>0
      const adjust=el('button','ownedAdjust',registered?'調整':'登記')
      adjust.setAttribute('aria-label',adjust.textContent+' '+card.id+' '+printable(print)+' 持有張數')
      adjust.onclick=()=>edit(file,registered?'adjust':'add')
      box.append(adjust)
    }
    if(breakdown){
      box.classList.add('withSources')
      const stock=el('div','gapStock')
      stock.append(el('span','','持有 '+(held??have)),el('span','','其他已分配 '+(allocated??0)))
      if(transferring)stock.append(el('span','','本副需要 '+need))
      else if(assigned===undefined)stock.append(el('span','','本副可用 '+have))
      else stock.append(el('span','','本副分配 '+assigned),el('span','','閒置 '+idle))
      box.append(stock)
    }
    const decks=sources||reservedBy
    if(decks?.length){
      if(!breakdown)box.classList.add('withSources')
      const usage=el('div','gapSources')
      if(reservedBy)usage.append(el('span','','其他牌組'))
      for(const {name,need,assigned} of decks){
        const line=el('span','')
        line.append(el('span','',name),el('b','',assigned===undefined?'×'+need:'已分配 '+assigned+' / '+need))
        usage.append(line)
      }
      box.append(usage)
    }
    if(comparing&&(breakdown||decks?.length)){
      const more=el('button','gapMore','明細')
      more.setAttribute('aria-label',card.title+' '+card.id+(transferring?' 調度明細':' 缺卡明細'))
      more.setAttribute('aria-haspopup','dialog')
      more.onclick=()=>{
        $('gapDetailsTitle').textContent=card.title+' · '+card.id
        const detail=$('gapDetailsBody')
        detail.replaceChildren(el('div','',exact?printable(print):'同卡號通用'),counts.cloneNode(true))
        if(sets.length){
          const flags=el('div','reprintSummary')
          for(const set of sets)flags.append(el('span','printFlag',set+' 再錄'))
          detail.append(flags)
        }
        for(const node of box.querySelectorAll('.gapStock,.gapSources'))detail.append(node.cloneNode(true))
        $('gapDetails').showModal()
        $('gapDetails').scrollTop=0
      }
      box.append(more)
    }
    return box
  }
  // Group after comparison. Wishes and exact matches use the actual printing.
  function cardGroups(rows,grouping,byPrinting){
    const groups=new Map()
    for(const item of rows){
      const {card,print}=item
      let label=card.type
      if(grouping==='set')label=byPrinting?print.set:card.id.split('-')[0]
      if(grouping==='character'&&(card.type==='主推卡'||card.type==='成員卡'))label=card.title
      if(!groups.has(label))groups.set(label,[])
      groups.get(label).push(item)
    }
    const labels=[...groups.keys()]
    if(grouping==='set')labels.sort(byId.compare)
    else if(grouping==='character')labels.sort((a,b)=>
      Number(a==='支援卡')-Number(b==='支援卡')||byTitle.compare(a,b))
    return labels.map(label=>[label,groups.get(label)])
  }
  // A second product is another place to find the same shortage, not a new demand.
  function productsForGap(item){
    const {card}=item,products=new Map()
    for(const print of card.prints){
      if(!products.has(print.set)||print===item.print)products.set(print.set,print)
    }
    const original=card.id.split('-')[0]
    const primary=products.has(original)?original:item.print.set
    return Array.from(products.values(),print=>({
      ...item,print,file:print.file,alternate:print.set!==primary
    }))
  }
  function gapRows(rows){
    if(gapGroup.value==='none')return rows.map(row)
    const crossSet=gapGroup.value==='set'&&!exact&&!transferring
    const visible=crossSet?rows.flatMap(productsForGap):rows
    return cardGroups(visible,gapGroup.value,exact||crossSet).flatMap(([label,items])=>{
      const heading=el('h3','gapGroupHeading')
      heading.append(el('span','',label))
      if(transferring)heading.append(el('span','',items.length+' 個卡號'))
      else{
        let missing=0,alternate=0
        for(const item of items){
          if(item.alternate)alternate+=item.missing
          else missing+=item.missing
        }
        const labels=[]
        if(missing)labels.push('缺 '+missing+' 張')
        if(alternate)labels.push('再錄可補 '+alternate+' 張')
        heading.append(el('span',labels.length?'short':'',labels.join(' · ')||'已足夠'))
      }
      return [heading,...items.map(row)]
    })
  }
  function resetFilters(){
    $('ownedSearch').value=''
    for(const [,id] of filterFields)$(id).value=''
    showCount=60
  }
  function search(){
    showCount=60
    render()
  }
  function setupFilters(){
    for(const [,id,label,options] of filterFields){
      const select=$(id)
      select.replaceChildren(new Option('全部'+label,''),...options.map(o=>
        Array.isArray(o)?new Option(o[1],o[0]):new Option(o,o)))
      select.onchange=search
    }
    $('ownedClear').onclick=()=>{resetFilters();render()}
    $('ownedSearch').oninput=search
  }
  function readFilters(){
    const filters={}
    for(const [key,id,label] of filterFields){
      const select=$(id),value=select.value
      filters[key]=value
      const full=value?select.selectedOptions[0].textContent:label
      $(id+'Label').textContent=key==='set'&&value?value:full
      select.title=full
      select.parentElement?.classList.toggle('active',!!value)
    }
    return filters
  }
  function groups(terms,filters){
    // Group by the first still-held printing in the saved insertion order.
    const order=new Map()
    for(const file of owned.keys()){
      const {card}=D.byFile.get(file)
      order.set(card.id,card)
    }
    const rows=[]
    for(const card of order.values()){
      if(filters.type&&card.type!==filters.type||filters.color&&!card.colors.includes(filters.color))continue
      // Explicit set and rarity filters limit the counted inventory. Text search
      // locates a card within that inventory without splitting its other copies.
      const prints=card.prints.filter(p=>qty(p.file)&&D.filters.matchesPrint(card,p,filters))
      const matches=terms.length?prints.filter(p=>{
        const text=norm([card.title,card.name,card.id,card.type,card.level,card.subtype,printable(p)].join(' '))
        return terms.every(t=>ranks.has(t)?norm(p.rarity)===t:sets.has(t)?norm(p.set)===t:text.includes(t))
      }):prints
      if(!matches.length)continue
      if(sort.value==='set')matches.sort((a,b)=>setIndex(a)-setIndex(b))
      rows.push({card,prints,cover:matches[0],have:prints.reduce((n,p)=>n+qty(p.file),0)})
    }
    if(sort.value==='newest')rows.reverse()
    else if(sort.value!=='oldest')rows.sort((a,b)=>{
      const primary=sort.value==='set'?setIndex(a.cover)-setIndex(b.cover)
        :sort.value==='character'?byTitle.compare(a.card.title,b.card.title)
        :sort.value==='quantity'?b.have-a.have:0
      return primary||byId.compare(a.card.id,b.card.id)
    })
    return {rows,count:order.size}
  }
  function groupRow({card,prints,cover,have}){
    const box=el('article','ownedGroup'),view=el('button','ownedView'),info=el('span','ownedInfo')
    box.dataset.cardId=card.id
    const image=new Image(),summary=el('span','ownedRarities'),counts=new Map()
    image.src=cover.file;image.alt='';image.loading='lazy'
    for(const p of prints)counts.set(p.rarity,(counts.get(p.rarity)||0)+qty(p.file))
    const visible=showPrintTotal(prints)
    const amounts=window.CATALOG.rarity.filter(rank=>counts.has(rank)).map(rank=>visible||rank==='SY'?rank+' × '+counts.get(rank):rank)
    for(const amount of amounts)summary.append(el('span','ownedRank',amount))
    const bySet=sort.value==='set',label=bySet?cover.set:card.level||card.subtype||card.type
    const code=el('small','ownedCode',card.id)
    code.append(el('span',bySet?'ownedSeries':'ownedLevel',label))
    const title=el('b','',card.title)
    info.append(title,code)
    const caption=visible?'共 '+have+' 張':''
    if(visible){
      const quantity=el('strong',have>9999?'ownedTotal longCount':'ownedTotal',caption)
      quantity.dataset.short=have+'張'
      info.append(quantity)
    }
    info.append(summary)
    const repeats=D.reprintSets(card,prints)
    if(repeats.length){
      const flag=el('span','printFlag',repeats[0]+' 再錄'+(repeats.length>1?' +'+(repeats.length-1):''))
      info.append(flag)
    }
    view.title=[card.title,card.id,label,caption,...amounts].filter(Boolean).join(' · ')
    view.setAttribute('aria-label',view.title)
    view.type='button'
    view.setAttribute('aria-haspopup','dialog')
    view.onclick=()=>showFile(cover.file)
    view.append(image,info)
    box.append(view)
    return box
  }
  // Only the rarity breakdown can collapse. The card number has its own
  // position on each thumbnail and never competes with the quantities.
  function fitCaptions(){
    const rows=$('ownedRows')
    if(!rows.clientWidth)return
    for(const ranks of rows.querySelectorAll('.ownedRarities[data-more]')){
      delete ranks.dataset.more
      for(const rank of ranks.children)rank.hidden=false
    }
    if(rows.dataset.layout==='list')return
    const measurements=Array.from(rows.querySelectorAll('.ownedGroup .ownedRarities'),ranks=>{
      const width=ranks.clientWidth
      let visible=ranks.children.length
      if(width&&ranks.scrollWidth>width){
        let used=0
        visible=0
        for(const rank of ranks.children){
          used+=rank.getBoundingClientRect().width+4
          if(used+20>width)break
          visible++
        }
      }
      return {ranks,visible}
    })
    for(const {ranks,visible} of measurements){
      if(visible<ranks.children.length){
        for(let i=visible;i<ranks.children.length;i++)ranks.children[i].hidden=true
        ranks.dataset.more='+'+(ranks.children.length-visible)
      }
    }
  }
  function applyLayout(){
    const rows=$('ownedRows')
    rows.dataset.layout=failed||comparison||$('ownedTools').hidden||library.hidden||$('mine').hidden?'list':layout.value
    applyGrid(rows,comparison?.deck&&!failed?gapLayout.value:'list')
    if(window.requestAnimationFrame)window.requestAnimationFrame(fitCaptions)
  }
  function applyGrid(rows,size){
    if(size==='list')delete rows.dataset.grid
    else rows.dataset.grid=size
  }
  function preference(select,values,update){
    const preferenceKey='holotcg-tw.'+select.id+'.v1'
    let saved
    try{saved=localStorage.getItem(preferenceKey)}catch{}
    select.value=values.includes(saved)?saved:values[0]
    select.onchange=()=>{
      if(!values.includes(select.value))select.value=values[0]
      try{localStorage.setItem(preferenceKey,select.value)}catch{}
      update()
    }
  }
  let onlyMissing=true
  function render(){
    const container=$('ownedRows'),stats=$('ownedStats')
    const deck=comparison?.deck
    applyLayout()
    let rows,empty
    $('ownedClear').hidden=true
    $('gapTools').hidden=failed||!deck||transferring
    if(failed){
      stats.textContent='無法讀取收藏'
      container.replaceChildren(el('p','ownedEmpty','請檢查瀏覽器是否允許儲存資料。'))
      return
    }
    if(!deck&&$('ownedTools').hidden){
      stats.textContent=transferring?'還沒有可調度的牌組':'還沒有可比對的牌組'
      const start=el('button','ownedMore','前往我的牌組')
      start.onclick=()=>window.HoloDeck.go('mine')
      container.replaceChildren(el('p','ownedEmpty','請先加入卡片或在「我的牌組」讀取代碼。'),start)
      return
    }
    if(deck){
      const all=Array.isArray(deck),separate=$('gapSeparate').checked
      const diff=all?D.allShortage(deck,owned,exact,separate)
        :comparison.getDiff?.(exact)??D.shortage(deck,owned,exact,comparison.others)
      if(all&&transferring&&comparison.allocations){
        // Show how many copies each deck actually holds, including manual reservations.
        const supplies=comparison.allocations()
        if(!supplies){
          stats.textContent='無法讀取牌組分配'
          container.replaceChildren()
          return
        }
        for(const item of diff.rows){
          let used=0
          for(const source of item.sources){
            source.assigned=supplies.get(source.name)?.rows.find(r=>r.card.id===item.card.id)?.assigned??0
            used+=source.assigned
          }
          item.missing=item.need-used
        }
      }else if(all&&separate&&!exact){
        // Manual reservations remain missing even if there are idle copies.
        diff.missing=0
        for(const row of diff.rows){
          const marked=deck.reduce((sum,d)=>sum+(d.missing?.[row.card.id]||0),0)
          row.missing=Math.max(row.missing,marked)
          diff.missing+=row.missing
        }
      }
      if(transferring){
        // Include fully assigned copies and cards currently held by other decks.
        rows=diff.rows.filter(r=>total(r.card)>0)
        stats.textContent=rows.length+' 個卡號 · 持有 '+rows.reduce((n,r)=>n+total(r.card),0)+' 張'
        if(rows.length)container.replaceChildren(...gapRows(rows))
        else container.replaceChildren(el('p','ownedEmpty','目前沒有可調度的主推卡或主牌。'))
        return
      }
      const missing=diff.rows.filter(r=>r.missing)
      $('gapPrint').setAttribute('aria-pressed',String(exact))
      $('gapCard').setAttribute('aria-pressed',String(!exact))
      $('gapSeparateLabel').hidden=!all
      $('gapHint').textContent=all
        ?separate?(exact?'按指定版本合計實際需求，不計手動保留。':'同時組齊所有存檔，計入手動保留，持有張數只扣一次。'):'各副可共用卡片，取單副最高需求，不計手動保留。'
        :exact?'比對指定版本，扣除其他牌組已分配的張數，不計本副手動保留。':'同卡號的不同版本合計，計入其他牌組已分配的張數及手動保留。'
      if(!exact&&gapGroup.value==='set')$('gapHint').textContent+='同卡跨彈顯示，缺數只計一次。'
      const available=(diff.rows.some(r=>r.assigned!==undefined)?'本副分配 ':'可用 ')+(diff.total-diff.missing)+' / '+diff.total+' 張'
      stats.textContent=all
        ?deck.length+' 副存檔 · '+(separate?'':'已集齊 '+diff.completed+' 副 · ')+available
        :available+'（主推與主牌）'
      $('gapCount').textContent=!diff.total?'沒有主推或主牌可比對':diff.missing?'缺 '+missing.length+(exact?' 個版本':' 個卡號')+'，共 '+diff.missing+' 張':all?'全部已集齊':'這副牌已集齊'
      // Keep the player's filter choice for the next deck, even when this one is complete.
      const only=$('gapOnly')
      only.checked=onlyMissing
      rows=only.checked?missing:diff.rows
      empty=!diff.total?'缺卡表只計算主推和主牌。':all?'所有存檔的主推與主牌都已持有。':'這份牌表的主推與主牌都已持有。'
    }else{
      const terms=norm($('ownedSearch').value).split(/\s+/).filter(Boolean)
      const filters=readFilters(),filtered=Object.values(filters).some(Boolean)
      const result=groups(terms,filters)
      rows=result.rows
      $('ownedClear').hidden=!filtered&&!terms.length
      // Preserve the overall collection total, but don't expose hidden quantities via a search.
      const showTotal=!rows.length||rows.some(row=>showPrintTotal(row.prints))
      stats.textContent=filtered||terms.length
        ?'符合 '+rows.length+' / '+result.count+' 個卡號'
        :rows.length+' 個卡號 · '+owned.size+' 個版本'
      if(showTotal)stats.textContent+=' · '+rows.reduce((n,r)=>n+r.have,0)+' 張'
      $('ownedExport').disabled=!owned.size
      empty=owned.size?'找不到相符的收藏。':'還沒有收藏。點導覽列的「拍卡」輸入新增張數，或用「手動找卡」在卡片詳情按「＋」收錄。'
    }
    const visible=deck?rows:rows.slice(0,showCount)
    container.replaceChildren(...(deck?gapRows(visible):visible.map(groupRow)))
    if(!rows.length)container.append(el('p','ownedEmpty',empty))
    if(visible.length<rows.length){
      const more=el('button','ownedMore','顯示更多（剩 '+(rows.length-showCount)+' 個卡號）')
      more.onclick=()=>{showCount+=60;render()}
      container.append(more)
    }
  }
  function open(choices=null,index=0,mode='gaps'){
    load()
    transferring=mode==='transfers'
    const name=transferring?'調度':'缺卡'
    library.setAttribute('aria-label',choices?name:'我的收藏')
    $('gapDeckLabel').textContent=transferring?'調度牌組':'比對牌組'
    gapGroup.setAttribute('aria-label',name+'分類方式')
    gapLayout.setAttribute('aria-label',name+'檢視方式')
    const select=$('gapDeck')
    $('ownedTools').hidden=!!choices
    $('gapSelect').hidden=!choices||!choices.length
    resetFilters()
    $('ownedBackup').open=false
    onlyMissing=true
    $('gapSeparate').checked=true
    exact=false
    select.replaceChildren(...(choices||[]).map(({label},i)=>new Option(label,String(i))))
    select.selectedIndex=index
    select.onchange=()=>{
      comparison=choices?.[select.selectedIndex]||null
      render()
    }
    select.onchange()
  }
  function backup(){
    if(!load()||!owned.size){notify('沒有可匯出的收藏。');return}
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([encode(owned)],{type:'application/json'}))
    link.download='HoloTCG-收藏-'+new Date().toISOString().slice(0,10)+'.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }
  async function restore(){
    const file=$('ownedFile').files[0]
    $('ownedFile').value=''
    if(!file)return
    try{
      if(file.size>2000000)throw Error('檔案過大')
      const incoming=parse(await file.text())
      if($('mine').hidden||library.hidden||$('ownedTools').hidden)return
      if(!load())throw Error('無法讀取收藏')
      const next=new Map(owned)
      let count=0
      for(const [file,n] of incoming)if(n>qty(file)){
        count+=n-qty(file)
        next.set(file,n)
      }
      if(!count){notify('沒有需要新增的收藏。');return}
      const expected=loadedRaw
      if(window.confirm('合併備份將增加 '+count+' 張。同版本保留較多的張數。確定匯入？')&&save(next,expected))
        notify('已匯入收藏，新增 '+count+' 張。')
    }catch{notify('無法匯入，請確認是此圖鑑匯出的完整收藏備份。原資料已保留。')}
  }
  function syncExternal(){
    const previous=loadedRaw
    load()
    if(editor.open&&(failed||previous!==loadedRaw||qty(edition.value)!==before)){
      editor.close()
      notify('收藏已在其他分頁變更，請重新確認張數。')
    }
    refresh()
  }
  function init(openFile){
    showFile=openFile
    load()
    window.HoloDeck.refreshStock?.()
    preference(sort,['newest','oldest','set','character','number','quantity'],render)
    preference(layout,['list','small','medium','large'],applyLayout)
    const sizes=['list','large','medium','small']
    preference(gapLayout,sizes,applyLayout)
    const groupings=['none','set','character','type']
    preference(gapGroup,groupings,render)
    preference($('wishGroup'),groupings,()=>window.HoloWishes.open())
    const showWishes=()=>applyGrid($('wishRows'),wishLayout.value)
    preference(wishLayout,sizes,showWishes)
    showWishes()
    if(window.ResizeObserver)new ResizeObserver(fitCaptions).observe($('ownedRows'))
    if(window.MutationObserver){
      const visibility=new MutationObserver(applyLayout)
      for(const node of [library,$('mine')])visibility.observe(node,{attributes:true,attributeFilter:['hidden']})
    }
    for(const dialog of [editor,result]){
      dialog.querySelector('.closeDialog').onclick=()=>dialog.close()
      dialog.onclick=e=>{
        if(e.target!==dialog)return
        const b=dialog.getBoundingClientRect()
        if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close()
      }
    }
    $('collectPrint').onclick=()=>{
      if(canEditOwned&&detailFile)edit(detailFile,!showHeld(detailFile)&&qty(detailFile)?'adjust':'add')
    }
    $('collectMore').onclick=()=>stepPrint(1)
    $('collectLess').onclick=()=>stepPrint(-1)
    $('ownedChangeMode').onclick=()=>{if(editMode!=='scan')setMode(editMode==='adjust'?'add':'adjust')}
    $('scanTw').onclick=()=>showEffects(false)
    $('scanJa').onclick=()=>showEffects(true)
    $('scanFold').onclick=()=>foldEffects(!$('scanEffects').hidden)
    const canAct=()=>result.open&&!editor.open&&!$('wishEditor').open&&!$('zoom').open
    $('scanCollect').onclick=()=>{if(canAct())edit(scanFile,'scan')}
    $('scanWish').onclick=()=>{if(canAct())window.HoloWishes.scan(scanFile)}
    $('scanAgainCard').onclick=()=>{
      if(!canAct())return
      result.close()
      window.HoloScanner.again()
    }
    function zoomResult(image){
      $('bigImage').src=image.src
      $('bigImage').alt=image.alt
      $('zoom').showModal()
      $('zoom').scrollTop=0
    }
    $('ownedZoom').onclick=()=>zoomResult($('ownedImage'))
    $('scanPrintZoom').onclick=()=>zoomResult($('scanPrint'))
    $('scanSheetZoom').onclick=()=>{
      if(canAct()&&!showOriginal)zoomResult($('scanSheet'))
    }
    $('ownedFind').onclick=()=>{window.HoloDeck.go('builder',$('wishes').hidden?'collection':'wish');$('clear').click();$('q').focus()}
    setupFilters()
    $('gapOnly').onchange=()=>{onlyMissing=$('gapOnly').checked;render()}
    $('gapSeparate').onchange=render
    $('gapPrint').onclick=()=>{exact=true;render()}
    $('gapCard').onclick=()=>{exact=false;render()}
    $('ownedForm').onsubmit=submit
    edition.onchange=chooseEdition
    number.onfocus=()=>number.select()
    number.oninput=updateNumber
    const restoreEmpty=()=>{
      if(number.value===''&&!number.validity.badInput){
        number.value=editMode==='adjust'?before:0
        updateNumber()
      }
    }
    number.onblur=restoreEmpty
    $('ownedMinus').onclick=()=>{number.stepDown();updateNumber()}
    $('ownedPlus').onclick=()=>{restoreEmpty();number.stepUp();updateNumber()}
    $('ownedExport').onclick=backup
    $('ownedImport').onclick=()=>$('ownedFile').click()
    $('ownedFile').onchange=restore
    window.addEventListener('storage',e=>{if(!e.key||e.key===key)syncExternal()})
    window.addEventListener('pageshow',e=>{if(e.persisted)syncExternal()})
  }
  // Report balances without exposing or consuming the collection.
  const availableStock=(others=[],exact=false)=>failed?null:D.availableStock(owned,others,exact)
  const allocateStock=decks=>failed?null:D.allocateStock(owned,decks)
  const checkExact=(deck,others=[])=>failed?null:D.shortage(deck,owned,true,others)
  const missing=(deck,others=[])=>failed?null:D.shortage(deck,owned,false,others).missing
  function reloadStorage(){
    comparison=null
    $('ownedRows').replaceChildren()
    $('gapDeck').replaceChildren()
    resetFilters()
    load();refresh()
  }
  function refreshGaps(){
    if(comparison&&!library.hidden&&!$('mine').hidden)render()
    else if(detailFile&&$('detail').open)detail(detailFile,canEditOwned)
  }
  function refreshDraft(){
    if(comparison?.isDraft)refreshGaps()
  }
  function selectedDeck(){
    if(!comparison||comparison.aggregate)return undefined
    return comparison.isDraft?null:comparison.label
  }
  window.HoloCollection={init,badge,detail,open,scan,cardGroups,missing,availableStock,allocateStock,checkExact,reloadStorage,refreshDraft,refreshGaps,refreshList:render,
    selectedDeck,refreshScan,showHeld,held:file=>failed?null:qty(file),stockRevision:()=>failed?undefined:loadedRaw}
})()
