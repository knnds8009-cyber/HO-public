// Image import has no storage of its own. The player's explicit save goes through deck.js.
;((root)=>{
  'use strict'
  const zones=['oshi','main','cheer']
  function reviewRows(results,mode,D){
    const rows=[],groups=new Map()
    for(const hit of results){
      const {rect,candidates}=hit, zone=zones.indexOf(rect.zone)
      const file=candidates[0]?.file, entry=D.byFile.get(file)
      const qty=Number.isInteger(hit.qty)&&hit.qty>=1&&hit.qty<=D.limits[zone]?hit.qty:0
      const row={rect,zone,file,qty,candidates,checkQty:hit.checkQty||!qty,checkCard:hit.checkCard||!entry}
      // Only merge repeated faces in the individual-card grid. Leave uncertain matches editable.
      if(((mode==='grid'&&zone===1)||(mode==='holosim'&&zone>0))&&!row.checkCard&&!row.checkQty){
        const key=entry.card.id+'|'+(entry.print.art??file)
        const prior=groups.get(key)
        if(prior){prior.qty+=qty;continue}
        groups.set(key,row)
      }
      rows.push(row)
    }
    return rows
  }
  function assess(rows,D){
    const totals=[0,0,0],items=[],warnings=[]
    let pending=0,error=''
    for(const row of rows){
      const {file,qty,zone}=row
      if(row.checkQty||row.checkCard)pending++
      if(!file||D.byFile.get(file)?.zone!==zone)error='請點選未辨識的卡片，指定卡號或移除。'
      else if(!Number.isInteger(qty)||qty<1)error='請補上每張卡的數量，或移除不需要的卡片。'
      else{items.push({file,qty});totals[zone]+=qty}
    }
    if(!rows.length)error='請先加入卡片。'
    const over=totals.findIndex((n,i)=>n>D.limits[i])
    if(over!==-1)error=D.names[over]+'超過 '+D.limits[over]+' 張，請調整數量。'
    if(!error){
      if(totals.some((n,i)=>n<D.limits[i]))warnings.push('牌組未滿，仍有卡片需要補齊。')
      warnings.push(...D.stats({items}).issues)
      if(pending)warnings.push('還有 '+pending+' 筆辨識結果待核對。')
    }
    return {totals,items,pending,error,warnings}
  }
  if(typeof module==='object'&&module.exports){module.exports={reviewRows,assess};return}

  const el=(tag,cls='',label='')=>{
    const t=document.createElement(tag)
    t.className=cls;t.textContent=label
    return t
  }
  function button(label,fn,cls=''){
    const t=el('button',cls,label)
    t.type='button';t.onclick=fn
    return t
  }
  function picture(file){
    const img=el('img')
    img.alt='';img.src=file;img.loading='lazy'
    return img
  }
  function caption(entry){
    const {card,print}=entry
    const block=el('span','diLabel')
    block.append(el('b','',card.title),el('small','',card.id+' · '+(card.level||card.subtype||card.type)))
    const flag=root.DeckCore.reprintLabel(card,print)
    const meta=el('span','diMeta')
    meta.append(flag?el('span','printFlag',flag):print.set,' ')
    meta.append(el('span','rare '+print.rarity,print.rarity))
    block.append(meta)
    return block
  }
  function crop(canvas,{x,y,w,h,visibleW=w}){
    const part=el('canvas','diCrop')
    part.width=130;part.height=182
    const width=130*visibleW/w
    part.getContext('2d').drawImage(canvas,x,y,visibleW,h,(130-width)/2,0,width,182)
    part.setAttribute('aria-label','原圖中的卡片')
    return part
  }

  function init({names,save,importState}){
    const D=root.DeckCore
    const entries=[...D.byFile.values()].filter(r=>!r.print.en)
    const api=root.DeckImageImport
    api.entries=entries.map(({card,print,zone})=>({id:card.id,file:print.file,zone:zones[zone]}))
    api.preview=(frame,{mode,results,corrected})=>{
      const expected=importState()
      if(corrected){
        frame.width=corrected.width;frame.height=corrected.height
        frame.getContext('2d').putImageData(new ImageData(corrected.data,corrected.width,corrected.height),0,0)
      }
      const rows=reviewRows(results,mode,D)
      const modal=el('dialog','diDialog')
      modal.setAttribute('aria-labelledby','diTitle')
      const bar=el('div','detailBar'),title=el('strong','','牌組辨識結果'),body=el('div','diBody')
      title.id='diTitle'
      const close=button('×',()=>modal.close(),'quiet closeDialog')
      close.setAttribute('aria-label','關閉，不儲存牌組')
      bar.append(title,close)
      const progress=el('div','diProgress')
      progress.setAttribute('role','status')
      const stats=D.names.map(label=>{
        const cell=el('div','',label),count=el('b')
        cell.append(count);progress.append(cell)
        return count
      })
      const header=el('div','diName')
      const name=el('input'),cover=rows.find(row=>row.zone===0)
      const base=(D.byFile.get(cover?.file)?.card.title||'拍卡')+' · 圖片牌組'
      name.maxLength=60;name.value=base;name.placeholder='牌組名稱'
      name.setAttribute('aria-label','牌組名稱')
      const used=new Set(names())
      for(let i=2;used.has(name.value);i++)name.value=base+' '+i
      const photo=el('details','diPhoto')
      photo.append(el('summary','','查看原圖'),frame)
      header.append(el('label','','牌組名稱'),name)
      header.firstChild.htmlFor=name.id='diName'
      let help='點卡片可核對原圖、換卡或選版本。同圖再錄與稀有度請自行確認。'
      if(mode==='holosim')help=rows.some(r=>r.zone===2)
        ?'HoloSim 牌表已按卡圖合併。請核對重疊的能量卡、同圖再錄和稀有度，點卡片可換卡或選版本。'
        :'未讀到完整的能量列。請補上能量卡，或重新拍攝整張 HoloSim 牌表。'
      const hint=el('p','diHint',help)
      const list=el('div','diList')
      const footer=el('div','diFooter'),feedback=el('div','diFeedback')
      feedback.setAttribute('role','status')
      const confirm=button('儲存到我的牌組',commit,'dkMain')
      const back=button('重拍',()=>{modal.close();root.HoloScanner.open()},'diLight')
      footer.append(feedback,back,confirm)
      body.append(header,photo,hint,list)
      modal.append(bar,progress,body,footer)
      modal.onclose=()=>{frame.width=frame.height=1;modal.remove()}
      document.body.append(modal)

      function refresh(){
        const {totals,error,warnings}=assess(rows,D)
        stats.forEach((cell,n)=>{
          cell.textContent=totals[n]+' / '+D.limits[n]
          cell.classList.toggle('complete',totals[n]===D.limits[n])
        })
        feedback.textContent=error||warnings.join(' ')||expected.notice
        feedback.classList.toggle('diWarn',!!error||!!warnings.length)
        confirm.disabled=!!error||!name.value.trim()
      }
      function commit(){
        const {items,error,warnings}=assess(rows,D)
        if(error||!name.value.trim())return
        if(warnings.length&&!root.confirm(warnings.join('\n')+'\n仍要儲存為新牌組嗎？'))return
        if(save({name:name.value.trim(),items},expected))modal.close()
      }
      function display(){
        const top=body.scrollTop
        list.replaceChildren()
        D.names.forEach((label,zone)=>{
          const head=el('div','diSection')
          head.append(el('b','',label),button('＋ 補牌',()=>pick(zone),'diLink'))
          list.append(head)
          for(const row of rows.filter(row=>row.zone===zone)){
            const line=el('div','diRow'),entry=D.byFile.get(row.file)
            const open=button('',()=>pick(zone,row),'diOpen')
            if(entry)open.append(picture(row.file),caption(entry))
            else open.append(crop(frame,row.rect),el('b','','選擇卡片'))
            const tools=el('div','diTools')
            const qty=el('input')
            qty.inputMode='numeric';qty.maxLength=2;qty.value=row.qty||''
            qty.setAttribute('aria-label',(entry?.card.id||label)+' 張數')
            const badge=el('span','diWarn')
            function showWarning(){
              badge.textContent=[row.checkCard?'卡片':'',row.checkQty?'張數':''].filter(Boolean).join('、')
              if(badge.textContent)badge.textContent+='待核對'
              badge.hidden=!badge.textContent
            }
            const stepper=el('div','diStep')
            function update(value){
              if(value===0){
                if(root.confirm('要從這份預覽移除這張卡嗎？')){
                  rows.splice(rows.indexOf(row),1);display()
                }
                return
              }
              if(value>99)return
              row.qty=value;qty.value=value;row.checkQty=false;showWarning();refresh()
            }
            qty.oninput=()=>{
              qty.value=qty.value.replace(/\D/g,'').slice(0,2)
              row.qty=Number(qty.value);row.checkQty=!row.qty
              showWarning();refresh()
            }
            const minus=button('−',()=>update(Math.max(0,row.qty-1)))
            const plus=button('＋',()=>update(row.qty+1))
            minus.setAttribute('aria-label','減少一張');plus.setAttribute('aria-label','增加一張')
            stepper.append(minus,qty,plus)
            showWarning()
            tools.append(stepper,badge)
            line.append(open,tools);list.append(line)
          }
        })
        refresh();body.scrollTop=top
      }

      function pick(zone,row){
        const dialog=el('dialog','diDialog diPicker')
        dialog.setAttribute('aria-label','選擇'+D.names[zone])
        const head=el('div','detailBar')
        head.append(button('‹ 返回',()=>dialog.close(),'diLink'),el('strong','',row?'核對卡片與版本':'補入'+D.names[zone]))
        const content=el('div','diBody'),search=el('input'),options=el('div','diOptions')
        if(row?.rect){
          const sample=el('div','diSample')
          sample.append(crop(frame,row.rect),el('span','','原圖'))
          if(row.file)sample.append(el('span','','→'),picture(row.file),el('span','','目前'))
          content.append(sample)
        }
        search.type='search';search.placeholder='搜尋卡號或卡名'
        search.setAttribute('aria-label',search.placeholder)
        const choices=entries.filter(e=>e.zone===zone)
        function show(){
          const terms=root.HoloSearch.terms(search.value)
          options.replaceChildren()
          const suggested=!terms.length&&row
          const ranked=suggested?[row.file,...row.candidates.map(c=>c.file)].filter(Boolean):[]
          const candidates=suggested?Array.from(new Set(ranked.flatMap(file=>{
            const chosen=D.byFile.get(file)
            return chosen?[chosen,...choices.filter(e=>e.card===chosen.card)]:[]
          }))):choices.filter(({card,print})=>root.HoloSearch.matchesPrint(card,print,terms))
          if(!candidates.length)options.append(el('p','diHint','找不到符合的'+D.names[zone]+'，請換個關鍵字。'))
          let offset=0
          function more(){
            for(const entry of candidates.slice(offset,offset+24)){
              const file=entry.print.file
              const choice=button('',()=>{
                if(row){row.file=file;row.checkCard=false}
                else rows.push({file,qty:1,zone,candidates:[]})
                dialog.close();display()
              },'diChoice')
              choice.setAttribute('aria-pressed',String(file===row?.file))
              choice.append(picture(file),caption(entry))
              if(file===row?.file)choice.append(el('b','diLink','✓'))
              options.append(choice)
            }
            offset+=24
            if(offset<candidates.length){
              const next=button('顯示更多',()=>{next.remove();more()},'diLight')
              options.append(next)
            }
          }
          more()
        }
        search.oninput=show
        content.append(search,options)
        dialog.append(head,content)
        dialog.onclose=()=>dialog.remove()
        modal.append(dialog)
        show();dialog.showModal()
      }
      name.oninput=refresh
      display();modal.showModal()
    }
  }
  root.DeckImageImport={init}
})(globalThis)
