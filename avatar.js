// Only the rendered circle is saved and transferred. The full photo stays in the editor.
;((host)=>{
  'use strict'
  const key='holotcg-tw.avatar.v1',limit=32*1024*1024
  function avatarFor(raw,name){
    try{
      const value=JSON.parse(raw)
      if(value?.name===name)return host.BackupData.avatar(value.image)
    }catch{}
    return ''
  }
  function paint(holder,url){
    holder.querySelector('img')?.remove()
    holder.querySelector('svg').toggleAttribute('hidden',!!url)
    if(!url)return
    const img=new Image()
    img.alt=''
    img.onerror=()=>{img.remove();holder.querySelector('svg').removeAttribute('hidden')}
    img.src=url
    holder.append(img)
  }
  function display(name){
    let url=''
    try{url=avatarFor(localStorage.getItem(key),name)}catch{}
    paint(document.querySelector('#profileEdit .profileIcon'),url)
  }
  function editor(owner,submit,message){
    const root=document.getElementById('avatarTemplate').content.firstElementChild.cloneNode(true)
    const find=selector=>root.querySelector(selector)
    const choose=find('#avatarChoose'),file=find('#avatarFile'),remove=find('#avatarRemove')
    const pick=find('.avatarSelect'),controls=find('.avatarControls'),canvas=find('#avatarCrop'),zoom=find('#avatarZoom')
    const ctx=canvas.getContext('2d'),size=canvas.width,original=localStorage.getItem(key)
    const saved=avatarFor(original,owner),fingers=new Map()
    let selected=saved,photo=null,serial=0,x=0,y=0,scale=1
    pick.append(document.querySelector('#profileEdit .profileIcon svg').cloneNode(true))
    paint(pick,selected)
    remove.hidden=!selected
    pick.onclick=choose.onclick=()=>file.click()

    // Coordinates are measured in canvas widths, independent of DPR and screen size.
    function draw(){
      if(!photo)return
      const w=photo.naturalWidth,h=photo.naturalHeight,side=Math.min(w,h)/scale
      x=Math.max(1-w/side,Math.min(0,x))
      y=Math.max(1-h/side,Math.min(0,y))
      ctx.clearRect(0,0,size,size)
      ctx.save()
      ctx.beginPath()
      ctx.arc(size/2,size/2,size/2,0,2*Math.PI)
      ctx.clip()
      ctx.fillStyle='#173637'
      ctx.fillRect(0,0,size,size)
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(photo,-x*side,-y*side,side,side,0,0,size,size)
      ctx.restore()
    }
    function transform(next,from,to){
      const z=Math.min(4,Math.max(1,next))
      x=to.x-(from.x-x)*z/scale
      y=to.y-(from.y-y)*z/scale
      scale=z
      zoom.value=String(z)
      draw()
    }
    const center={x:.5,y:.5}
    zoom.oninput=()=>transform(Number(zoom.value),center,center)
    function point(event){
      const rect=canvas.getBoundingClientRect()
      return {x:(event.clientX-rect.left)/rect.width,y:(event.clientY-rect.top)/rect.height}
    }
    function gesture(){
      const [a,b]=fingers.values()
      return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,dist:Math.hypot(a.x-b.x,a.y-b.y)}:{...a,dist:0}
    }
    canvas.onpointerdown=event=>{
      if(!photo||event.button!==0||fingers.size>=2)return
      canvas.setPointerCapture(event.pointerId)
      fingers.set(event.pointerId,point(event))
    }
    canvas.onpointermove=event=>{
      if(!fingers.has(event.pointerId))return
      const before=gesture()
      fingers.set(event.pointerId,point(event))
      const after=gesture()
      transform(before.dist>.01?scale*after.dist/before.dist:scale,before,after)
    }
    canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>fingers.delete(e.pointerId)
    canvas.onkeydown=event=>{
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key]
      if(!delta)return
      event.preventDefault()
      x+=delta[0]/32;y+=delta[1]/32;draw()
    }
    canvas.oncontextmenu=e=>e.preventDefault()
    function refresh(){
      pick.hidden=!!photo
      canvas.hidden=controls.hidden=!photo
      remove.hidden=!photo&&!selected
      choose.textContent=photo?'重新選擇':'從相簿選擇'
      fingers.clear()
    }
    remove.onclick=()=>{
      serial++
      selected='';photo=null
      paint(pick,'')
      ctx.clearRect(0,0,size,size)
      refresh();message('')
    }
    file.onchange=async()=>{
      const blob=file.files?.[0]
      file.value=''
      if(!blob)return
      if(blob.size>limit||!blob.size){message('請選擇小於 32 MB 的照片。',true);return}
      if((blob.type&&!blob.type.startsWith('image/'))||blob.type==='image/svg+xml'||/\.svgz?$/i.test(blob.name)){
        message('請選擇相簿中的照片。',true);return
      }
      const request=++serial,url=URL.createObjectURL(blob)
      submit.disabled=choose.disabled=pick.disabled=remove.disabled=true
      message('載入照片中…')
      try{
        const img=new Image()
        img.src=url
        await img.decode()
        if(!root.isConnected||request!==serial)return
        const w=img.naturalWidth,h=img.naturalHeight,side=Math.min(w,h)
        if(!side)throw Error()
        photo=img
        scale=1;zoom.value='1'
        x=(1-w/side)/2;y=(1-h/side)/2
        draw();refresh();message('')
      }catch{
        if(root.isConnected&&request===serial)message('讀不到照片，請改選 JPG 或 PNG。',true)
      }finally{
        URL.revokeObjectURL(url)
        if(request===serial)submit.disabled=choose.disabled=pick.disabled=remove.disabled=false
      }
    }
    function save(name){
      if(submit.disabled)return
      if(localStorage.getItem(key)!==original)throw Error('頭貼已在其他分頁變更，請重新開啟確認。')
      const image=photo?canvas.toDataURL('image/webp',.9):selected
      if(photo&&!image.startsWith('data:image/'))throw Error('無法裁切這張照片，請重新選擇。')
      try{
        host.BackupStore.setProfile(name,image)
      }catch(error){
        if(error.name==='QuotaExceededError')throw Error('儲存空間不足，頭貼與名稱未變更。')
        throw error
      }
    }
    return {root,save}
  }
  function icon(url){
    const holder=document.createElement('span')
    holder.className='profileIcon'
    holder.setAttribute('aria-hidden','true')
    holder.append(document.querySelector('#profileEdit .profileIcon svg').cloneNode(true))
    paint(holder,url)
    return holder
  }
  host.HoloAvatar={display,editor,key,icon}
})(globalThis)
