// A transfer is an explicit, one-off copy. Normal edits only touch this device.
;(()=>{
  'use strict'
  const $=id=>document.getElementById(id),S=window.BackupStore,B=window.BackupData
  const modal=$('backupDialog'),content=$('backupContent'),file=$('backupFile')
  const close=modal.querySelector('.closeDialog')
  const canTransfer=document.documentElement.dataset.transfer==='enabled'
  const stamp=ms=>new Date(ms).toLocaleString('zh-TW',{month:'numeric',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'})
  let revision=0,busy=false,clock=null,pending=null
  const qrDomain='holotcg-qr-v1',lifetime=300000
  const transferPrefix=location.origin+'/#transfer='
  const destination=document.documentElement.dataset.migrationOrigin
  const originalSite='https://holotcg-tw-cards.wanin-ai-3597.chatgpt.site'
  const migration=canTransfer&&location.origin===originalSite&&
    /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.pages\.dev$/.test(destination||'')?destination:''
  const validSecret=secret=>/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(secret)
  const inactive='QR Code 已過期、已取消或已取回。請用舊手機重新產生。'
  S.init()
  function el(tag,value,cls){
    const node=document.createElement(tag)
    if(value)node.textContent=value
    if(cls)node.className=cls
    return node
  }
  function button(label,action,cls){
    const node=el('button',label,cls)
    node.type='button'
    node.onclick=()=>{if(!busy)action()}
    return node
  }
  const note=value=>el('p',value,'bkNote')
  function row(...items){
    const group=el('div','','bkRow')
    group.append(...items)
    return group
  }
  function page(title){
    clearInterval(clock)
    revision++
    $('backupTitle').textContent=title
    const status=el('div')
    status.id='bkStatus'
    status.setAttribute('role','status')
    content.replaceChildren(status)
    modal.scrollTop=0
    return revision
  }
  function message(text,error=false){
    const box=$('bkStatus')
    box.textContent=text
    box.className=error?'bkWarning':''
    modal.scrollTop=0
  }
  function lock(value){
    busy=value
    close.disabled=value
    content.setAttribute('aria-busy',String(value))
    for(const node of content.querySelectorAll('button,input'))node.disabled=value
  }
  async function run(label,task){
    if(busy)return
    const current=revision
    lock(true)
    message(label)
    try{await task()}
    catch(error){
      if(current===revision)message(error.message||'操作失敗，請稍後重試。',true)
    }finally{
      if(current===revision)lock(false)
      else{busy=false;close.disabled=false;content.setAttribute('aria-busy','false')}
    }
  }
  function summary(title,data){
    const box=el('div','','bkSummary')
    box.append(window.HoloAvatar.icon(data.avatar),el('strong',title),el('bdi',data.userName||'未設定名稱','bkName'),el('span',B.summary(data)))
    return box
  }
  function showProfile(){
    let name=''
    try{name=S.read().userName||''}catch{}
    window.HoloAvatar.display(name)
    $('profileName').textContent=name||'點此設定'
    $('profileEdit').setAttribute('aria-label',name?'編輯頭貼與用戶名稱，現在是「'+name+'」':'設定頭貼與用戶名稱')
    $('profileEdit').title=name||'設定頭貼與用戶名稱'
  }
  function editProfile(){
    page('編輯個人資料')
    const form=el('form'),input=el('input'),submit=el('button','儲存','bkPrimary')
    const current=S.read().userName||''
    const avatar=window.HoloAvatar.editor(current,submit,message)
    const nameLabel=el('label','用戶名稱','profileLabel')
    input.value=current;input.placeholder='輸入暱稱'
    input.maxLength=48;input.autocomplete='off';input.enterKeyHint='done'
    input.setAttribute('aria-label','用戶名稱')
    nameLabel.append(el('small','最多 24 個字'),input)
    submit.type='submit'
    form.append(avatar.root,nameLabel,note(canTransfer?'換機時會一併轉移頭貼和名稱。':'完整備份會包含頭貼和名稱。'),submit)
    form.onsubmit=event=>{
      event.preventDefault()
      if(submit.disabled)return
      try{
        if((S.read().userName||'')!==current)throw Error('用戶名稱已變更，請重新開啟確認。')
        avatar.save(B.userName(input.value))
        showProfile()
        modal.close()
      }catch(error){message(error.message,true)}
    }
    content.append(form)
    modal.showModal()
    if(window.matchMedia('(pointer:fine)').matches)input.focus()
  }
  function download(){
    try{
      const data=S.read()
      if(!B.hasData(data))throw Error('還沒有可以備份的資料。')
      const a=el('a'),url=URL.createObjectURL(new Blob([B.pack(data)],{type:'application/json'}))
      a.href=url
      a.download='HoloTCG-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json'
      a.hidden=true
      content.append(a);a.click();a.remove()
      setTimeout(()=>URL.revokeObjectURL(url),60000)
      message('已準備好完整備份，請確認 JSON 檔已存到安全的位置。')
    }catch(error){message(error.message,true)}
  }
  function home(){
    const current=page('備份與轉移')
    try{content.append(summary('這台裝置',S.read()))}
    catch(error){message(error.message,true)}
    const codes=el('section')
    codes.append(el('h3','完整備份碼'),row(button('複製備份碼',copyCode,'bkPrimary'),
      button('輸入備份碼',pasteCode)),note('換機時貼上整段 HB1 代碼即可讀取。代碼包含所有牌組、草稿、收藏及願望，請勿公開。'))
    content.append(codes)
    const local=el('section')
    local.append(el('h3','完整備份檔'),row(button('一鍵完整備份',download),
      button('從檔案還原',()=>{file.value='';file.click()})),
      note('備份碼太長時可改用 JSON 檔。檔案未加密，請另存一份到安全的位置。'))
    content.append(local)
    const history=el('section'),list=el('div'),status=note('讀取中…')
    history.append(el('h3','本機自動備份'),status,list)
    content.append(history)
    S.list().then(rows=>{
      if(current!==revision)return
      const indicator=$('backupIndicator')
      indicator.textContent=S.warning
      indicator.hidden=!S.warning
      status.textContent=S.warning||'資料變更時保留最近 10 份。清除網站資料也會清除這些備份。'
      if(S.warning)status.className='bkWarning'
      if(!rows.length&&!S.warning)list.append(note('有牌組、草稿、收藏或願望後就會開始備份。'))
      for(const entry of rows){
        try{
          const data=B.normalize(JSON.parse(entry.raw))
          const info=el('div'),line=el('div','','bkEntry')
          info.append(el('strong',stamp(entry.created)+' · '+entry.reason),note((data.userName?data.userName+' · ':'')+B.summary(data)))
          const review=button('還原',()=>preview({created:entry.created,data}))
          review.setAttribute('aria-label','還原 '+stamp(entry.created)+' 的備份')
          line.append(info,review);list.append(line)
        }catch{list.append(note('無法讀取 '+stamp(entry.created)+' 的備份，請更新圖鑑後重試。'))}
      }
    })
  }
  function done(title,detail,data){
    page(title)
    content.append(summary(title,data),note(detail),button('完成',()=>modal.close(),'bkPrimary'))
  }
  function preview({data,created},receipt,deadline){
    let before
    try{
      if(!B.hasData(data))throw Error('這份備份沒有資料，已停止還原。')
      before=S.read()
    }catch(error){message(error.message,true);return}
    page('確認還原')
    const fields=data.wishes?'個人資料、牌組、草稿、收藏和願望':'個人資料、牌組、草稿和收藏'
    const confirm=button('確認還原',()=>run('正在還原…',async()=>{
      if(receipt){
        const result=await remote({op:'check',...receipt})
        if(!result.active||Date.now()>=deadline)throw Error(inactive)
      }
      await S.restore(data,before)
      if(receipt&&$('scanner')?.open)window.HoloScanner?.close?.()
      let detail='已更新本機的'+fields+'。'
      try{showProfile();window.HoloDeck.reloadStorage();if(receipt)window.HoloDeck.go('mine')}catch{detail='資料已儲存，請重新整理頁面。'}
      if(receipt){
        message('本機已還原，正在刪除網站暫存…')
        try{
          const result=await remote({op:'remove',...receipt})
          if(result.removed!==true)throw Error()
          detail+='已刪除網站上的轉移備份。'
        }catch{detail+='未能確認暫存已刪除。原取回期限不變。'}
      }
      done('已還原',detail+(S.warning?' '+S.warning:''),S.read())
    }),'bkPrimary')
    const current=summary('這台裝置',before)
    current.classList.add('bkCurrent')
    const mismatch=before.userName&&data.userName&&before.userName!==data.userName
    content.append(summary((receipt?'轉移來源':'即將還原')+' · '+stamp(created),data),current)
    if(mismatch)content.append(el('strong','名稱不同，請核對轉移來源。','bkWarning'))
    if(!data.wishes&&before.wishes?.length)content.append(note('這份備份沒有願望清單，會保留這台裝置的願望。'))
    content.append(note('請核對頭貼與名稱。確認後會先備份，再取代本機的'+fields+'。'),
      row(button('取消',canTransfer?()=>modal.close():home),confirm))
    if(deadline){
      const timer=el('span','','bkTime')
      content.append(timer)
      countdown(timer,deadline,()=>{
        page('轉移已過期')
        content.append(note('請用舊手機重新產生 QR Code。這台裝置的資料沒有變更。'),button('關閉',()=>modal.close()))
      })
    }
  }
  async function remote(payload,moving=false){
    if(moving&&(!migration||!['qr','check','remove'].includes(payload.op)))throw Error('新站轉移尚未開放。')
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000)
    const unavailable='暫時無法連線，請確認網路後重試。'
    let status,result
    try{
      const response=await fetch(moving?migration+'/api/migrate':'/api/transfer',{
        method:'POST',mode:moving?'cors':'same-origin',redirect:'error',cache:'no-store',
        credentials:moving?'omit':'same-origin',referrerPolicy:moving?'no-referrer':'strict-origin-when-cross-origin',
        signal:controller.signal,headers:{'Content-Type':'application/json','X-HoloTCG':'transfer'},
        body:JSON.stringify(payload)
      })
      status=response.status
      if(response.ok){
        result=await response.json()
        // Estimate remaining time from the server's clock, not the phone's time zone or clock settings.
        const serverDate=Date.parse(response.headers.get('Date'))
        if(result?.expires)result.deadline=Date.now()+Math.min(lifetime,result.expires-(Number.isFinite(serverDate)?serverDate:Date.now()))
      }
    }catch{throw Error(unavailable)}
    finally{clearTimeout(timer)}
    if(status===404)throw Object.assign(Error(inactive),{status})
    if(status===409)throw Error('這筆轉移已變更，請重新產生 QR Code。')
    if(status===413)throw Error('資料超過單次轉移上限。')
    if(status===429)throw Error('網站暫存額度已滿，請稍後再試。')
    if(status!==200||!result)throw Error('目前無法轉移，請稍後再試。')
    return result
  }
  function countdown(label,deadline,expired,onTick){
    function update(){
      const seconds=Math.ceil((deadline-Date.now())/1000)
      if(seconds<=0){
        if(!busy){clearInterval(clock);expired()}
        return
      }
      label.textContent='剩餘 '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
      onTick?.()
    }
    clock=setInterval(update,500)
    update()
  }
  function drawQR(url){
    const matrix=window.TransferQR.matrix(url),canvas=el('canvas','','bkQR'),scale=12
    canvas.width=canvas.height=(matrix.length+8)*scale
    canvas.setAttribute('role','img')
    canvas.setAttribute('aria-label','用新手機的「拍卡」掃描引繼 QR 碼')
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.fillStyle='#000'
    matrix.forEach((line,y)=>line.forEach((dark,x)=>{
      if(dark)ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale)
    }))
    return canvas
  }
  function showQR(reopened=false){
    const {canvas,deadline,key,tag,userName,avatar,moving}=pending
    const current=page(moving?'新站專用 QR Code':migration?'原站換機 QR Code':'用新手機的「拍卡」掃描')
    const label=el('span','','bkTime')
    const finish=text=>{
      pending=null
      if(migration&&!moving){qrHome();message(text);return}
      page(moving?'轉移至新站':'換機轉移')
      content.append(note(text),button('重新產生 QR Code',()=>generateQR(moving),'bkPrimary'),button('返回',qrHome))
    }
    const revoke=button('取消轉移',()=>run('正在取消…',async()=>{
      try{await remote({op:'remove',key,tag},moving)}
      catch(error){if(error.status!==404)throw error}
      finish('QR Code 已失效，舊手機資料已保留。')
    }))
    const sender=el('div','','bkSender')
    sender.append(window.HoloAvatar.icon(avatar),el('span','轉移來源'),el('bdi',userName||'未設定名稱','bkName'))
    content.append(sender,canvas,label)
    if(moving){
      const link=el('a','開啟新站 · '+new URL(migration).hostname,'bkNote')
      link.href=migration+'/'
      link.target='_blank'
      link.rel='noopener noreferrer'
      content.append(link,note('同一支手機請先截圖。在新站開啟「拍卡 → 相簿」選取截圖，核對資料後再還原。請勿分享此碼，完成後請刪除截圖。'))
    }else content.append(note(migration?'此碼只能在原站使用。要搬到新站，請按「取消轉移」，再選「轉移至新站」。請勿分享此碼。':'在新手機開啟圖鑑，點「拍卡」對準此碼拍照。請核對頭貼與名稱，於倒數結束前確認還原。請勿分享此碼。'))
    content.append(revoke)
    let nextCheck=reopened?0:Date.now()+30000
    countdown(label,deadline,()=>finish('QR Code 已過期。'),async()=>{
      if(busy||document.hidden||Date.now()<nextCheck)return
      nextCheck=Date.now()+30000
      try{await remote({op:'check',key,tag},moving)}
      catch(error){
        if(error.status===404&&revision===current&&!busy)finish('此碼已取回或失效。舊手機資料已保留。')
      }
    })
  }
  const transferable=data=>data.library.length||data.draft.items.length||data.collection.items.length||data.wishes?.length||!!data.avatar
  function generateQR(moving=false){
    run('正在加密資料…',async()=>{
      // An explicit empty avatar also tells the receiver to replace a previous profile.
      const data={avatar:'',...S.read()}
      if(!transferable(data))throw Error('目前沒有可轉移的資料。')
      if(!window.crypto?.subtle)throw Error('無法加密，請使用支援 HTTPS 的瀏覽器。')
      const secret=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
        .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
      // The secret stays in the fragment. The site receives only a derived locator and ciphertext.
      const canvas=drawQR((moving?migration+'/#transfer=':transferPrefix)+secret)
      const {key,box}=await window.BackupLock.seal(qrDomain,secret,B.encode(data))
      const started=Date.now()
      const {tag,deadline}=await remote({op:'qr',key,box},moving)
      if(!Number.isFinite(deadline)||!/^[0-9a-f]{32}$/.test(tag))throw Error('無法產生 QR Code，請重試。')
      pending={key,tag,canvas,moving,userName:data.userName,avatar:data.avatar,deadline:Math.min(started+lifetime,deadline)}
      showQR()
    })
  }
  function qrHome(){
    if(pending?.deadline>Date.now()){showQR(true);return}
    pending=null
    page(migration?'選擇轉移目的地':'換機轉移')
    const generate=button(migration?'原站換機':'產生 QR Code',generateQR,migration?'bkGenerate':'bkPrimary bkGenerate')
    try{
      const data=S.read()
      if(!transferable(data)){
        content.append(note(migration?'這裡還沒有可轉移的資料。請在看得到收藏和牌組的原 APP 產生 QR Code。':'從原站搬來時，請在原站選「轉移至新站 → 產生新站 QR Code」。同站換機請在舊手機產生 QR Code。'),
          note('按「拍卡」掃描，或選「相簿」讀取 QR 截圖。'))
        return
      }
      content.append(summary('這台裝置',data))
    }catch(error){message(error.message,true);return}
    if(migration)content.append(note('搬到 '+new URL(migration).hostname+'，同一支手機也可以用截圖轉移。'),button('轉移至新站',()=>{
      page('轉移至新站')
      content.append(el('strong',new URL(migration).hostname),note('按下產生後，頭貼、名稱、牌組、草稿、收藏和願望會加密傳到新站，暫存 5 分鐘。原站資料會保留，兩站不會自動同步。'),
        note('在新站用「拍卡」掃碼或從相簿讀取截圖。確認還原會取代新站這台裝置的存檔。'),
        row(button('返回',qrHome),button('產生新站 QR Code',()=>generateQR(true),'bkPrimary')))
    },'bkPrimary bkGenerate'))
    content.append(note(migration?'只換手機，繼續用原網址。按下後資料會加密暫存 5 分鐘，僅限原站取回。':'頭貼、名稱、牌組、草稿、收藏和願望會加密暫存 5 分鐘。請用新手機的「拍卡」掃描引繼 QR 碼，舊手機會保留資料。'),generate)
  }
  function receive(secret){
    page('接收換機資料')
    if(!modal.open)modal.showModal()
    if(!validSecret(secret)){
      message('這個 QR Code 不完整，請重新掃描。',true);return
    }
    content.append(button('重新讀取',()=>receive(secret)))
    run('正在讀取加密備份…',async()=>{
      const key=await window.BackupLock.locate(qrDomain,secret)
      const {box,tag,deadline}=await remote({op:'get',key})
      if(!Number.isFinite(deadline)||!/^[0-9a-f]{32}$/.test(tag))throw Error('轉移資料不完整，請重新掃描。')
      let code
      try{code=await window.BackupLock.open(qrDomain,secret,box)}
      catch{throw Error('無法解開換機資料，請重新掃描舊手機上的 QR Code。')}
      const payload=B.decode(code)
      if(payload.data.avatar){
        const thumbnail=new Image()
        thumbnail.src=payload.data.avatar
        try{await thumbnail.decode()}catch{throw Error('無法讀取轉移頭貼，請在舊手機重新設定頭貼後再試。')}
      }
      preview(payload,{key,tag},deadline)
    })
  }
  function openLink(){
    if(!canTransfer||!location.hash.startsWith('#transfer='))return
    const secret=location.hash.slice(10)
    history.replaceState(history.state,'',location.pathname+location.search)
    if(busy){message('請在目前操作完成後重新掃描。',true);return}
    receive(secret)
  }
  function codeBox(value=''){
    const area=el('textarea')
    area.setAttribute('aria-label',value?'完整備份碼':'輸入完整備份碼')
    area.placeholder='貼上 HB1. 開頭的完整備份碼'
    area.autocomplete='off';area.spellcheck=false;area.autocapitalize='off'
    area.setAttribute('autocorrect','off')
    area.readOnly=!!value
    area.maxLength=1000000
    area.rows=4
    area.value=value
    return area
  }
  async function copyCode(){
    let code
    try{
      const data=S.read()
      if(!B.hasData(data))throw Error('還沒有可以備份的資料。')
      code=B.encode(data)
    }catch(error){message(error.message,true);return}
    const token=revision
    try{
      await navigator.clipboard.writeText(code)
      if(token===revision)message('已複製完整備份碼。請另存到安全的位置，或在新裝置按「讀取代碼」貼上。')
    }catch{
      if(token!==revision)return
      page('複製備份碼')
      const area=codeBox(code)
      content.append(note('請複製下方整段 HB1 代碼。內含所有牌組、草稿、收藏和願望，請勿公開。'),
        area,row(button('返回',home),button('全選代碼',()=>{area.focus();area.select()},'bkPrimary')))
      area.focus();area.select()
      try{if(document.execCommand('copy'))message('已複製完整備份碼。')}catch{}
    }
  }
  function pasteCode(){
    page('輸入備份碼')
    const area=codeBox()
    content.append(note('貼上完整的 HB1 代碼，讀取後可先核對內容。單副 HT1 牌組請用「我的牌組 → 讀取代碼」。'),
      area,row(button('返回',home),button('讀取備份碼',()=>{
        try{preview(B.decode(area.value))}catch(error){message(error.message,true)}
      },'bkPrimary')))
  }
  // Accept only the exact link emitted by this site. Never navigate to a scanned
  // URL, put its secret in history, or send the QR contents to the server.
  function readTransferQR(value){
    if(!canTransfer||busy||modal.open||typeof value!=='string'||!value.startsWith(transferPrefix))return false
    const secret=value.slice(transferPrefix.length)
    if(!validSecret(secret))return false
    receive(secret)
    return modal.open
  }
  // Diagnose a known wrong-site code locally without following the link.
  function transferQRHint(value){
    if(!canTransfer||typeof value!=='string')return ''
    const other=migration||(location.origin!==originalSite?originalSite:'')
    const prefix=other+'/#transfer='
    if(!other||!value.startsWith(prefix)||!validSecret(value.slice(prefix.length)))return ''
    return migration?'這是新站專用碼。請開啟 '+new URL(migration).hostname+'，用「拍卡 → 相簿」讀取這張截圖。':
      '這是原站換機碼。請回原站「我的 → 備份與轉移」取消舊碼，選「轉移至新站 → 產生新站 QR Code」，再讀取新截圖。'
  }
  window.HoloBackup={readTransferQR,transferQRHint,readCode(code){
    const payload=B.decode(code)
    $('deckTools').close()
    page('讀取備份碼')
    modal.showModal()
    preview(payload)
  }}
  file.onchange=()=>{
    const selected=file.files?.[0]
    if(!selected)return
    run('正在檢查備份檔…',async()=>{
      if(selected.size>16*1024*1024)throw Error('檔案過大，請確認選擇正確的備份檔。')
      preview(B.unpack(await selected.text()))
    })
  }
  $('profileEdit').onclick=()=>{
    try{editProfile()}catch(error){message(error.message,true);if(!modal.open)modal.showModal()}
  }
  showProfile()
  window.addEventListener('storage',event=>{
    if(!event.key||event.key==='holotcg-tw.username.v1'||event.key===window.HoloAvatar.key)showProfile()
  })
  window.addEventListener('pageshow',event=>{if(event.persisted)showProfile()})
  $('backupHub').onclick=()=>{if(canTransfer)qrHome();else home();modal.showModal()}
  window.addEventListener('hashchange',openLink)
  document.addEventListener('DOMContentLoaded',openLink,{once:true})
  close.onclick=()=>{if(!busy)modal.close()}
  modal.oncancel=e=>{if(busy)e.preventDefault()}
  modal.onclose=()=>{if(modal.open)return;clearInterval(clock);revision++;file.value='';content.replaceChildren()}
})()
