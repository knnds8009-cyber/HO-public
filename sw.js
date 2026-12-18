const VERSION='ho-public-60eaae300d51',CORE=["./","app.webmanifest","app-icon-192.png","app-icon-512.png","app-icon-180.png","catalog.js?v=f5c67036d78f","sheet.js?v=4f8f3420d11c","deck-core.js?v=16e157c0536d","events-data.js?v=b1d7e2fe7a89","decklog.js?v=929635d995fe","events.js?v=b8ea36fee670","hand.js?v=b6bcd516dfda","export.js?v=17b65db1c198","deck.js?v=3ba06c7e6a11","scan.js?v=f2e851702887","app.js?v=be19bf6d478b","scan-worker.js","recognizer.js","style.css?v=306ee963bcee","deck.css?v=ea39d91c568d","events.css?v=cb7e09e3905b","hand.css?v=30f04a4cf5fa","export.css?v=93693989903d","scan.css?v=5fe126aaa059","mark.svg","collection.js?v=313f287580ed","collection.css?v=b20d00548f11","backup-data.js?v=5b14f7a674d0","backup-history.js?v=fd86543bfccb","backup-store.js?v=c76074b92406","backup-lock.js?v=631c1ab24ab5","transfer-qr.js?v=1c218dac9ff0","avatar.js?v=daecdb59c4ec","backup.js?v=ff6071aa2c95","backup.css?v=bbabcf8f2327","pocket.js?v=abfdf2ecca61","pocket.css?v=289720583234"]
// Only static resources are cached. No codes, decks, media streams or user images.
const scope=self.registration.scope
const assets=new Set(CORE.map(p=>new URL(p,scope).pathname))
const eligible=r=>r.ok&&!r.redirected&&r.type==='basic'
// Receiving headers does not mean the server delivered a complete app shell.
async function validHome(response){
 if(!eligible(response)||response.status!==200||!response.headers.get('content-type')?.includes('text/html'))return false
 const html=await response.clone().text()
 return html.includes('id="viewNav"')&&html.includes('src="app.js')&&html.includes('</html>')
}
function retryPage(){
 return new Response(`<!doctype html><html lang="zh-Hant-TW"><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1"><title>HoloTCG 暫時無法連線</title>
 <style>body{background:#0c1422;color:#eef6ff;font:16px/1.7 system-ui;margin:12vh auto;padding:24px;max-width:26em}h1{font-size:22px}a{display:inline-block;color:#092623;background:#68e5cf;font-weight:700;padding:10px 20px;border-radius:12px;text-decoration:none}</style>
 <h1>暫時無法開啟 HoloTCG</h1><p>目前連不上圖鑑，也找不到離線版本。請檢查網路後再試一次。</p>
 <p>請保留 App 和網站資料，以免清除這台裝置上的牌組與收藏。</p><a href="./">重新載入</a></html>`,
 {status:503,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}})
}
async function openHome(req,prior){
 // Use the HTML and scripts installed together. The app checks for a newer
 // worker independently, so launching from the home screen never waits on it.
 if(prior&&req.cache!=='reload')return prior
 // A stalled connection may take minutes to fail. Bound both fetch and body validation.
 const controller=new AbortController()
 let timer
 try{
  const timeout=new Promise(resolve=>{
   timer=setTimeout(()=>{resolve(null);controller.abort()},prior?1300:8000)
  })
  const online=fetch(req,{signal:controller.signal}).then(async r=>await validHome(r)?r:null)
  return await Promise.race([online,timeout])||prior||retryPage()
 }catch{return prior||retryPage()}
 finally{clearTimeout(timer)}
}
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const store=await caches.open(VERSION)
 await Promise.all(CORE.map(async f=>{
   const u=new URL(f,scope),r=await fetch(u,{cache:'reload',credentials:'same-origin'})
   if(!eligible(r))throw Error('Incomplete cache')
   if(f==='./'){
     if(!await validHome(r))throw Error('Incomplete home page')
   }else if(r.headers.get('content-type')?.includes('text/html'))throw Error('Unexpected HTML')
   await store.put(u,r)
 }))
 await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('ho-public-')&&key!==VERSION)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url)
 if(req.method!=='GET'||!u.href.startsWith(scope))return
 const file=u.href.slice(scope.length).split('?')[0]
 const nav=req.mode==='navigate'&&(file===''||file==='index.html')
 if(!nav&&!assets.has(u.pathname)&&file!=='recognizer.bin'&&!/^cards\/[\w-]+\/[\w-]+\.(webp|png)$/.test(file))return
 event.respondWith((async()=>{
   let cache,prior
   try{
     cache=await caches.open(VERSION)
     prior=await cache.match(nav?scope:u.href)
   }catch{} // A blocked or evicted cache must not prevent an online launch.
   if(nav)return openHome(req,prior)
   if(prior)return prior
   const response=await fetch(req)
   if(cache&&eligible(response)&&!response.headers.get('content-type')?.includes('text/html')){
     try{await cache.put(u.href,response.clone())}catch{}
   }
   return response
 })())
})
