'use strict'
// Published as .github/integrity/check.cjs. Read the build's pinned hashes
// from this checkout, never from either site or the live tournament feed.
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {setTimeout:sleep}=require('node:timers/promises')

const roots={
  main:'https://holotcg-sleep.pages.dev/',
  backup:'https://knnds8009-cyber.github.io/HO-public/'
}
const asset=/^(?:index\.html|app\.webmanifest|recognizer\.bin|[a-z][a-z0-9-]{0,63}\.(?:png|svg)|[a-z][a-z0-9-]{0,63}\.(?:js|css)(?:\?v=[a-f0-9]{12})?)$/
const required=['index.html','sw.js','recognizer.bin','app.js','style.css','events-feed.js']
function validate(manifest){
  if(manifest?.format!==1)throw Error('Invalid release manifest')
  for(const site of Object.keys(roots)){
    const rows=manifest[site]
    if(!rows||typeof rows!=='object'||Array.isArray(rows)||Object.keys(rows).length>128)
      throw Error('Invalid site manifest')
    const names=new Set()
    for(const [key,hash] of Object.entries(rows)){
      const [file,revision]=key.split('?v=')
      if(!asset.test(key)||names.has(file)||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)||
         (revision&&(!hash.startsWith(revision)||file==='sw.js')))throw Error('Invalid asset or digest')
      names.add(file)
    }
    if(!required.every(file=>names.has(file)))throw Error('Missing required asset')
  }
}

async function check(site,key,rows,transport){
  try{
    const res=await transport(roots[site]+(key==='index.html'?'':key),{
      method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(20000)
    })
    if(res.status!==200||!res.body){
      await res.body?.cancel()
      return 'HTTP '+res.status
    }
    const hash=createHash('sha256'),worker=[]
    let size=0
    for await(const chunk of res.body){
      size+=chunk.length
      if(size>25*1024*1024)return 'unexpected size'
      hash.update(chunk)
      if(key==='sw.js')worker.push(chunk)
    }
    if(!size||hash.digest('hex')!==rows[key])return 'SHA-256 mismatch'
    if(key==='sw.js'){
      // Detect a truncated manifest without using the worker as a source of URLs.
      const core=Buffer.concat(worker).toString('utf8').match(/,CORE=(\[.*\])$/m)
      const files=core&&JSON.parse(core[1])
      if(!Array.isArray(files)||!files.length||files.some(f=>/\.(js|css)(?:\?|$)/.test(f)&&!Object.hasOwn(rows,f)))
        return 'incomplete CORE coverage'
    }
    if(site==='main'&&key==='index.html'){
      const csp=res.headers.get('content-security-policy')||''
      if(!/(?:^|[,;])\s*frame-ancestors\s+'none'\s*(?:[,;]|$)/i.test(csp)||
         !/^deny$/i.test(res.headers.get('x-frame-options')))return 'missing frame protection'
    }
  }catch{return 'request or response error'}
}

async function verify(manifest,{transport=fetch,wait=sleep}={}){
  validate(manifest)
  const failures=[]
  for(const site of Object.keys(roots)){
    const rows=manifest[site]
    // Gate bulk downloads on a reachable, matching deployment. Retry only
    // failed URLs to tolerate transient errors or a deployment in progress.
    const entry=['index.html','sw.js']
    for(const batch of [entry,Object.keys(rows).filter(key=>!entry.includes(key))]){
      let pending=batch,failed
      for(const delay of [0,15000,60000]){
        if(delay)await wait(delay)
        failed=[]
        let cursor=0
        async function next(){
          while(cursor<pending.length){
            const key=pending[cursor++],error=await check(site,key,rows,transport)
            if(error)failed.push({site,key,error})
          }
        }
        await Promise.all(Array.from({length:4},next))
        if(!failed.length)break
        pending=failed.map(x=>x.key)
      }
      if(failed.length){failures.push(...failed);break}
    }
  }
  return failures
}

async function run(){
  const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'expected.json'),'utf8'))
  const failures=await verify(manifest)
  for(const site of Object.keys(roots)){
    const errors=failures.filter(row=>row.site===site)
    if(!errors.length)console.log(site+': '+Object.keys(manifest[site]).length+' assets verified.')
    for(const {key,error} of errors)console.error('::error::'+site+' '+key+' — '+error)
  }
  if(failures.length)process.exitCode=1
}

if(require.main===module)run().catch(()=>{
  console.error('::error::Could not validate the release manifest or complete the checks.')
  process.exitCode=1
})
module.exports={verify,validate}
