// Pixels stay in this document and its dedicated worker. No network API accepts photo data.
;(()=>{
  'use strict'
  const $=id=>document.getElementById(id)
  const sheet=$('scanner'),stage=$('scanStage'),video=$('scanVideo'),canvas=$('scanPreview')
  const shutter=$('scanShutter'),msg=$('scanStatus'),hits=$('scanHits'),list=$('hitList'),zoom=$('scanZoom')
  const c2d=canvas.getContext('2d',{willReadFrequently:true})
  let stream,worker,source,collectCard,showDetails,session=0,sequence=0,waiting,offset,drag,mode='idle',ready=false
  let pendingCamera=null,cameraTimer,picker=null,fullFrame=null
  const label=s=>shutter.querySelector('span').textContent=s
  const scanQR=document.documentElement?.dataset?.transfer==='enabled'
  const target=scanQR?'對準單張卡、完整牌表、牌組或引繼 QR 碼':'對準單張卡、完整牌表或牌組 QR 碼'
  const help=target+'，按「拍照」。'
  // Rotate the layout, never the stream. A landscape sensor can also feed a portrait viewport.
  const landscape=window.matchMedia?.('(orientation: landscape) and (max-height: 600px), (orientation: landscape) and (pointer: coarse)')
  function layout(){
    sheet.dataset.wide=String(!!landscape?.matches&&mode!=='review'&&mode!=='fallback')
  }
  function videoSize(){
    if(video.videoWidth&&video.videoHeight)stage.style.setProperty('--video-ratio',String(video.videoWidth/video.videoHeight))
  }
  function setMode(value,text){
    mode=value;msg.textContent=text
    layout()
    stage.dataset.mode=value
    video.hidden=value!=='camera'
    canvas.hidden=!source
    $('scanIdle').hidden=value==='camera'||!!source
    const busy=value==='working'
    $('scanSystem').hidden=value!=='fallback'
    shutter.disabled=busy||value==='opening'
    $('fromAlbum').disabled=busy
    $('scanTools').hidden=!source||busy
    if(value!=='review')hits.hidden=true
    label(value==='opening'?'開啟中':busy?'比對中':value==='fallback'?'重試預覽':source?'再拍一張':'拍照')
  }
  function freeCamera(){
    clearTimeout(cameraTimer)
    stream?.getTracks().forEach(t=>{t.onended=null;t.stop()})
    stream=null
    if(video.srcObject){video.pause();video.srcObject=null}
  }
  // Keep the same permission and track for the next card, but disable the
  // camera's video output while the user is reviewing a photo or saving it.
  function pauseCamera(){
    if(!stream)return
    stream.getVideoTracks().forEach(track=>{track.enabled=false})
    video.pause()
  }
  function interruptCamera(){
    freeCamera()
    if(mode==='opening'||mode==='camera'){
      ++session
      setMode('idle','預覽已暫停，按「拍照」即可重新開啟。')
    }
  }
  function dropPhoto(){
    source=null;fullFrame=null;canvas.width=canvas.height=1
    drag=null;list.replaceChildren();hits.hidden=true
    $('fromAlbum').value=$('fromCamera').value=''
  }
  function finish(){
    ++session
    picker=null
    freeCamera()
    dropPhoto()
    clearTimeout(waiting);worker?.terminate();worker=null;ready=false
    setMode('idle','')
  }
  function closeScanner(){
    // Stop every track before returning to the catalog. The native close
    // event is queued and may arrive after the user has reopened the dialog.
    finish()
    if(sheet.open)sheet.close()
  }
  function fail(){
    clearTimeout(waiting);worker?.terminate();worker=null;ready=false
    const issue=location.protocol==='file:'?'拍卡需要啟動「開啟圖鑑.cmd」或使用手機版。':'無法讀取辨識資料，請確認安裝完整或連上網路後重試。'
    setMode(source?'review':'idle',issue)
  }
  function engine(){
    if(worker)return worker
    const w=new Worker('./scan-worker.js')
    worker=w
    w.onerror=e=>{e.preventDefault();if(worker===w){if(mode==='working')fail();else{w.terminate();worker=null;ready=false}}}
    w.onmessage=({data})=>{
      if(w!==worker)return
      if(data.loaded){ready=true;return}
      if(!sheet.open||data.id!==sequence||mode!=='working')return
      if(data.error){fail();return}
      if(typeof data.qr==='string'&&data.qr.startsWith('HT1.')){
        closeScanner()
        window.HoloDeck.readShareQR(data.qr)
        return
      }
      if(scanQR&&typeof data.qr==='string'){
        // Keep the scanner underneath the confirmation dialog, without
        // keeping the camera, photo or QR pixels alive during the transfer.
        finish()
        let opened=false
        try{opened=window.HoloBackup?.readTransferQR?.(data.qr)}catch{}
        msg.textContent=opened?'按「拍照」可重新開啟相機。':window.HoloBackup?.transferQRHint?.(data.qr)||'無法讀取引繼 QR 碼。請確認是本圖鑑產生的 QR 碼，再拍照或從相簿選取。'
        return
      }
      if(data.deck&&fullFrame){
        const frame=fullFrame
        closeScanner()
        window.DeckImageImport.preview(frame,data.deck)
        return
      }
      clearTimeout(waiting);ready=true;showMatches(data.result)
    }
    return w
  }
  async function camera(retry=false){
    if(!sheet.open||document.hidden||mode==='opening'&&!retry)return
    picker=null
    const request={token:++session}
    dropPhoto()
    setMode('opening','正在開啟相機…')
    if(!navigator.mediaDevices?.getUserMedia){
      setMode('fallback','此瀏覽器無法即時預覽，可選擇相簿或使用系統相機。')
      return
    }
    // The system prompt can outlive a dialog. A deliberate quick reopen
    // adopts the outstanding request instead of opening a second prompt.
    if(pendingCamera){pendingCamera.token=request.token;return}
    const current=()=>sheet.open&&!document.hidden&&request.token===session
    function unavailable(error){
      if(!current())return
      freeCamera()
      ++session // Ignore late playback and track events for this attempt.
      const denied=error?.name==='NotAllowedError'||error?.name==='SecurityError'
      if(!denied&&!retry){
        // On a quick reopen the device may still be releasing the previous track.
        setMode('opening','正在重新連接相機…')
        cameraTimer=setTimeout(()=>camera(true),350)
        return
      }
      setMode('fallback',denied?'請允許相機權限，再按「重試預覽」。':'無法開啟預覽，請關閉其他使用相機的程式後重試。')
    }
    try{
      let track=stream?.getVideoTracks()[0]
      if(!track||track.readyState!=='live'){
        freeCamera()
        pendingCamera=request
        let incoming
        try{
          incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}}})
        }finally{pendingCamera=null}
        if(!current()){incoming.getTracks().forEach(t=>t.stop());return}
        stream=incoming
        track=stream.getVideoTracks()[0]
        if(!track||track.readyState!=='live')throw Error('Camera unavailable')
        track.onended=()=>{if(stream===incoming)interruptCamera()}
      }
      // Set inline playback before attaching each new stream, including on iOS.
      video.playsInline=true
      video.muted=true
      video.hidden=false
      stream.getVideoTracks().forEach(t=>{t.enabled=true})
      if(video.srcObject!==stream)video.srcObject=stream
      cameraTimer=setTimeout(unavailable,6000)
      await video.play()
      if(!current())return
      clearTimeout(cameraTimer)
      videoSize()
      setMode('camera',help)
    }catch(e){unavailable(e)}
  }
  // Keep only a scaled copy in memory, including in the manual adjustment view.
  function scaled(img,w,h,crop=false,limit=960){
    const out=document.createElement('canvas')
    let sw=w,sh=h
    if(crop){sw=Math.min(w,h*3/4);sh=sw*4/3}
    const ratio=Math.min(1,limit/Math.max(sw,sh),Math.sqrt(3800000/(sw*sh)))
    out.width=Math.max(1,Math.round(sw*ratio));out.height=Math.max(1,Math.round(sh*ratio))
    out.getContext('2d').drawImage(img,(w-sw)/2,(h-sh)/2,sw,sh,0,0,out.width,out.height)
    return out
  }
  // Keep the spread intact even when the single-card guide crops the camera view.
  function capture(img,w,h,crop){
    fullFrame=window.DeckImageImport?.entries&&w>=310&&h>=185?scaled(img,w,h,false,2400):null
    return scaled(img,w,h,crop)
  }
  function draw(){
    if(!source)return
    const scale=Number(zoom.value),w=canvas.width,h=canvas.height
    const mx=(scale-1)*w/2,my=(scale-1)*h/2
    offset.x=Math.max(-mx,Math.min(mx,offset.x))
    offset.y=Math.max(-my,Math.min(my,offset.y))
    c2d.fillStyle='#121212';c2d.fillRect(0,0,w,h)
    c2d.drawImage(source,offset.x-mx,offset.y-my,w*scale,h*scale)
    canvas.style.cursor=scale>1?'move':'default'
  }
  function preview(photo){
    source=photo;zoom.value='1';offset={x:0,y:0}
    canvas.width=photo.width;canvas.height=photo.height
    draw()
  }
  function recognize(original){
    if(!sheet.open||!source)return
    picker=null
    drag=null;clearTimeout(waiting)
    const id=++sequence
    setMode('working',ready?'正在辨識卡片、牌表或 QR 碼…':'準備辨識資料，首次使用需要幾秒鐘…')
    try{
      const pixels=c2d.getImageData(0,0,canvas.width,canvas.height)
      const job={id,scanQR,scanShare:true,pixels:{data:pixels.data,width:pixels.width,height:pixels.height}}
      const buffers=[pixels.data.buffer]
      if(fullFrame&&Number(zoom.value)===1){
        const raw=fullFrame.getContext('2d').getImageData(0,0,fullFrame.width,fullFrame.height)
        job.frame={width:raw.width,height:raw.height,data:raw.data}
        job.entries=window.DeckImageImport.entries
        buffers.push(raw.data.buffer)
        // A long exported deck may have only two original pixels per QR module.
        // Keep the corner at native scale without retaining a second full-size canvas.
        if(original?.naturalWidth>fullFrame.width){
          const corner=document.createElement('canvas')
          const w=corner.width=Math.min(416,original.naturalWidth)
          const h=corner.height=Math.min(400,original.naturalHeight)
          const ctx=corner.getContext('2d')
          ctx.drawImage(original,original.naturalWidth-w,0,w,h,0,0,w,h)
          job.corner={width:w,height:h,data:ctx.getImageData(0,0,w,h).data}
          buffers.push(job.corner.data.buffer)
        }
      }
      engine().postMessage(job,buffers)
      waiting=setTimeout(()=>{if(id===sequence&&mode==='working')fail()},60000)
    }catch(e){fail()}
  }
  // The system picker can suspend the page or dismiss the native dialog.
  // Keep the input intact until change/cancel, even if focus returns first.
  function resumePicker(){
    if(!picker||document.hidden)return
    if(!sheet.open){
      try{sheet.showModal()}catch{return} // Retry when the document becomes active.
    }
    if(!picker.result)return
    const {input,result}=picker
    picker=null
    if(result==='change')return fileChosen(input)
  }
  function pickerResult(input,result){
    // A previous picker can report its result after × and a quick reopen.
    if(picker?.input!==input){
      input.value=''
      return
    }
    picker.result=result
    return resumePicker()
  }
  async function fileChosen(input){
    const file=input.files?.[0];input.value=''
    if(!file||!sheet.open)return
    const token=++session
    pauseCamera();dropPhoto();setMode('working','正在讀取照片…')
    const url=URL.createObjectURL(file)
    try{
      const img=new Image();img.src=url
      await img.decode()
      if(token!==session||!sheet.open)return
      if(img.naturalWidth<96||img.naturalHeight<96)throw Error('small')
      preview(capture(img,img.naturalWidth,img.naturalHeight,false))
      recognize(img)
    }catch(e){
      if(token===session)setMode('fallback','無法讀取照片或尺寸太小。請換較清晰的 JPG 或 PNG。')
    }finally{URL.revokeObjectURL(url)}
  }
  function showMatches(result){
    const options=(result?.candidates||[]).map(o=>window.DeckCore.byFile.get(o.file)).filter(Boolean).slice(0,6)
    const found=options.length&&result.confident
    setMode('review',options.length?'點卡圖看翻譯、收錄或許願。':'沒有可靠的相符卡片。請讓卡片佔滿畫面或輸入卡號。')
    $('hitsHeading').textContent=found?'辨識結果':'可能的卡片'
    list.replaceChildren()
    for(const {card,print} of options){
      const item=document.createElement('button'),art=new Image(),group=document.createElement('span')
      const name=document.createElement('strong'),desc=document.createElement('small')
      item.type='button';art.alt='';art.src=print.file;name.textContent=card.title
      const flag=window.DeckCore.reprintLabel?.(card,print)
      if(flag){
        const label=document.createElement('span')
        label.className='printFlag';label.textContent=flag
        desc.append(card.id+' · ',label,' · '+print.rarity)
      }else desc.textContent=card.id+' · '+print.set+' · '+print.rarity
      group.append(name,desc);item.append(art,group)
      item.onclick=()=>collectCard(print.file)
      const row=document.createElement('div'),detail=document.createElement('button')
      detail.type='button';detail.textContent='詳情'
      detail.title='查看 '+card.title+' 的卡片詳情'
      detail.onclick=()=>showDetails(print.file)
      row.append(item,detail)
      list.append(row)
    }
    hits.hidden=!options.length
    if(found)collectCard(options[0].print.file,{autoMatched:true})
  }
  function openScanner(){
    if(sheet.open||document.hidden)return
    if(location.protocol==='file:'){window.HoloDeck.toast('拍卡請用手機版，或執行「開啟圖鑑.cmd」。');return}
    if(window.HoloDeck.detailMode()==='scan')window.HoloDeck.endScanSearch()
    sheet.showModal();sheet.scrollTop=0
    camera()
    try{engine().postMessage({id:0})}catch(e){}
  }
  function init(collect,inspect){
    collectCard=collect
    showDetails=inspect
    landscape?.addEventListener('change',layout)
    video.addEventListener('resize',videoSize)
    $('scanIdleTitle').textContent=target
    $('scanSystem').onclick=()=>{
      if(!sheet.open||document.hidden||mode!=='fallback')return
      $('fromCamera').click()
    }
    $('scanCard').onclick=openScanner
    $('scanClose').onclick=closeScanner
    // Neither a bubbling input cancel nor a dialog dismissal during the
    // system picker should take the user back to the catalog.
    sheet.oncancel=e=>{
      if(e.target!==sheet)return
      e.preventDefault()
      if(!picker)closeScanner()
    }
    sheet.onclose=()=>{
      if(sheet.open)return
      if(picker)resumePicker()
      else if(stream||worker||mode!=='idle')finish()
    }
    for(const id of ['fromCamera','fromAlbum']){
      const input=$(id)
      input.onclick=()=>{
        // Release the live camera synchronously, before the native picker
        // opens. Leave the trusted tap and its default action untouched.
        picker={input}
        interruptCamera()
      }
      input.onchange=()=>pickerResult(input,'change')
      input.oncancel=()=>pickerResult(input,'cancel')
    }
    shutter.onclick=()=>{
      if(!sheet.open||document.hidden||mode==='working'||mode==='opening')return
      if(mode==='camera'){
        if(!video.videoWidth||!video.videoHeight)return
        const photo=capture(video,video.videoWidth,video.videoHeight,!landscape?.matches)
        ++session;pauseCamera();preview(photo);recognize()
      }else camera()
    }
    $('scanAgain').onclick=()=>recognize()
    $('scanRotate').onclick=()=>{
      if(!source)return
      const original=fullFrame||source
      const rot=document.createElement('canvas');rot.width=original.height;rot.height=original.width
      const ctx=rot.getContext('2d');ctx.translate(rot.width,0);ctx.rotate(Math.PI/2);ctx.drawImage(original,0,0)
      if(fullFrame)fullFrame=rot
      preview(fullFrame?scaled(rot,rot.width,rot.height):rot);recognize()
    }
    zoom.oninput=()=>{draw();hits.hidden=true;msg.textContent='拖動照片對準卡片，再按「重新辨識」。'}
    canvas.onpointerdown=e=>{
      if(mode!=='review'||Number(zoom.value)<=1)return
      canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,ox:offset.x,oy:offset.y}
    }
    canvas.onpointermove=e=>{
      if(drag?.id!==e.pointerId)return
      offset.x=drag.ox+(e.clientX-drag.x)*canvas.width/canvas.clientWidth
      offset.y=drag.oy+(e.clientY-drag.y)*canvas.height/canvas.clientHeight
      hits.hidden=true;draw()
    }
    canvas.onlostpointercapture=()=>{drag=null}
    $('scanSearch').onclick=()=>{
      closeScanner()
      window.HoloDeck.go('builder','scan')
      window.HoloCatalog.startSearch()
    }
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&(stream||mode==='opening'))interruptCamera()
      if(!document.hidden)resumePicker()
    })
    window.addEventListener('pageshow',resumePicker)
    window.addEventListener('focus',resumePicker)
    window.addEventListener('pagehide',e=>{
      if(e.persisted)interruptCamera()
      else closeScanner()
    })
  }
  window.HoloScanner={init,open:openScanner,close:closeScanner,again:()=>{
    if(sheet.open&&mode==='review'){sheet.scrollTop=0;camera()}
    else if(!sheet.open&&window.HoloDeck.detailMode()==='scan')openScanner()
  }}
})()
