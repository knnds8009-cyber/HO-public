// The mobile bundle renders Traditional Chinese sheets from the local card data.
;(()=>{
  'use strict'
  const $=id=>document.getElementById(id)
  const native=document.documentElement.dataset.pocket==='native'
  const svgURI=c=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(window.makeSheet(c))
  function tile(front,img,mode,c,p){
    if(mode!=='tw'){img.width=238;img.height=333}
    img.src=mode==='tw'?svgURI(c):p.file
    front.append(img)
    if(mode==='paired'){
      const label=new Image()
      label.alt='';label.src=svgURI(c)
      front.classList.add('pocketPair')
      front.append(label)
    }
  }
  const pair=$('pair')
  let sticker,artURL,generation=0
  function release(){
    ++generation
    if(sticker)URL.revokeObjectURL(sticker)
    if(artURL)URL.revokeObjectURL(artURL)
    sticker=artURL=null
  }
  async function downloads(c,p){
    release()
    const run=generation
    sticker=URL.createObjectURL(new Blob([window.makeSheet(c)],{type:'image/svg+xml;charset=utf-8'}))
    $('download').href=sticker
    pair.removeAttribute('href')
    pair.setAttribute('aria-disabled','true')
    pair.title='正在產生對照圖'
    const card=new Image(),label=new Image()
    label.src=svgURI(c);card.src=p.file
    try{
      await Promise.all([card.decode(),label.decode()])
      if(run!==generation)return
      const canvas=document.createElement('canvas'),w=536,h=Math.round(840*label.height/label.width),height=Math.max(h,752)+64
      canvas.width=1460;canvas.height=height
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#101d30';ctx.fillRect(0,0,canvas.width,height)
      ctx.drawImage(card,28,(height-766)/2,w,750)
      ctx.drawImage(label,592,(height-16-h)/2,840,h)
      ctx.font='bold 19px sans-serif';ctx.fillStyle='#b6cce0';ctx.fillText(c.id+'    /    '+p.set+'    /    '+p.version,28,height-15)
      ctx.textAlign='right';ctx.font='17px sans-serif';ctx.fillText('hololive OFFICIAL CARD GAME   © COVER',1432,height-15)
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94))
      if(run!==generation)return
      if(!blob)throw Error('jpg')
      artURL=URL.createObjectURL(blob)
      pair.href=artURL;pair.removeAttribute('aria-disabled');pair.title='原卡＋繁中 JPG'
    }catch(e){
      if(run===generation)pair.title='卡圖未載入，請確認網路後重試'
    }
  }
  pair.addEventListener('click',e=>{if(!pair.hasAttribute('href')){e.preventDefault();window.HoloDeck.toast(pair.title)}})
  $('detail').addEventListener('close',release)
  window.HoloPocket={tile,downloads}
  if(!native){
    // A first visit can request images before the service worker takes over.
    // Retry only catalog art, leaving local photos, avatars and sheets alone.
    const cardPath=img=>{
      const file=img.getAttribute('src')?.split('?')[0]
      return /^cards\/[\w-]+\/[\w-]+\.(png|webp)$/.test(file)?file:null
    }
    const retry=document.createElement('button')
    retry.type='button';retry.id='artRetry';retry.hidden=true
    retry.textContent='部分卡圖未載入，點此重試'
    document.querySelector('header').append(retry)
    function retryArt(includePending=false){
      retry.hidden=true
      for(const img of document.images){
        if(!img.classList.contains('artFailed')&&!(includePending&&!img.naturalWidth&&img.loading!=='lazy'))continue
        const path=cardPath(img)
        if(path){
          img.classList.remove('artFailed')
          img.src=path+'?retry='+Date.now()
        }
      }
    }
    document.addEventListener('error',event=>{
      const img=event.target
      if(!(img instanceof HTMLImageElement)||!cardPath(img))return
      img.classList.add('artFailed')
      retry.hidden=false
    },true)
    document.addEventListener('load',event=>{
      if(event.target instanceof HTMLImageElement)event.target.classList.remove('artFailed')
    },true)
    retry.onclick=()=>retryArt()
    addEventListener('online',()=>retryArt())
    addEventListener('pageshow',event=>{if(event.persisted)retryArt()})
    const install=$('installBtn'),help=$('installHelp')
    let promptInstall
    const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true
    install.hidden=standalone()
    addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptInstall=event;install.hidden=false})
    addEventListener('appinstalled',()=>{install.hidden=true;promptInstall=null})
    install.onclick=async()=>{
      if(!promptInstall){help.showModal();return}
      const pending=promptInstall;promptInstall=null
      try{await pending.prompt()}catch{help.showModal()}
    }
    help.querySelector('button').onclick=()=>help.close()
    if(location.protocol==='https:'&&'serviceWorker' in navigator){
      const worker=navigator.serviceWorker
      const installed=!!worker.controller
      // Never force a reload in the middle of a scan, edit or QR transfer.
      worker.addEventListener('controllerchange',()=>{
        retryArt(true)
        if(installed)window.HoloDeck?.toast('圖鑑已更新，重新開啟後即可使用。')
      })
      let checking=false
      async function checkVersion(){
        if(checking)return
        checking=true
        try{
          const registration=await worker.register('./sw.js',{scope:'./',updateViaCache:'none'})
          if(registration.active&&!registration.installing&&!registration.waiting)await registration.update()
        }catch{} // The installed version stays available during an outage.
        finally{checking=false}
      }
      addEventListener('online',checkVersion)
      checkVersion()
    }
  }
})()
