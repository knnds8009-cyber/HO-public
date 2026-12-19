// Mobile image retries, installation and offline updates.
;(()=>{
  'use strict'
  const $=id=>document.getElementById(id)
  const native=document.documentElement.dataset.pocket==='native'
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
      let controller=worker.controller
      // Never force a reload in the middle of a scan, edit or QR transfer.
      function syncController(){
        const current=worker.controller
        if(current===controller)return
        const updated=controller&&current
        controller=current
        if(!current)return
        retryArt(true)
        // The first claim installs offline support without replacing an old version.
        if(!updated||$('reloadUpdate'))return
        const reload=document.createElement('button')
        reload.type='button';reload.id='reloadUpdate'
        reload.textContent='重新載入新版'
        reload.onclick=()=>{
          if(window.confirm('請先完成編輯、儲存牌組並備份資料。重新載入會中斷拍卡或轉移，未儲存的變更可能遺失。確定要重新載入新版嗎？'))location.reload()
        }
        document.querySelector('header').append(reload)
        window.HoloDeck?.toast('新版已就緒，可在頁首按「重新載入新版」。')
      }
      worker.addEventListener('controllerchange',syncController)
      let registration,checking=false,lastCheck=-Infinity
      async function checkVersion(force=false){
        const now=Date.now()
        if(checking||navigator.onLine===false||(!force&&now>=lastCheck&&now-lastCheck<60000))return
        checking=true
        lastCheck=now
        try{
          registration??=await worker.register('./sw.js',{scope:'./',updateViaCache:'none'})
          if(registration.active&&!registration.installing&&!registration.waiting)await registration.update()
        }catch{registration=null} // The installed version stays available during an outage.
        finally{checking=false}
      }
      function resume(){
        if(document.hidden)return
        // A page restored from the back/forward cache may have missed the change.
        syncController()
        checkVersion()
      }
      document.addEventListener('visibilitychange',resume)
      addEventListener('pageshow',event=>{if(event.persisted)resume()})
      addEventListener('online',()=>checkVersion(true))
      checkVersion()
    }
  }
})()
