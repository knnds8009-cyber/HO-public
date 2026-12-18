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
