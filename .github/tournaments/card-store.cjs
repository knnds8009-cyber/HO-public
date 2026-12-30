'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const crypto=require('node:crypto')
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const json=obj=>Buffer.from(JSON.stringify(obj)+'\n')
function load(root,folder,base){
  const data=require(path.resolve(root,'card-data.js'))
  const dir=path.resolve(folder,'cards'),manifest=path.join(dir,'index.json')
  if(fs.existsSync(dir))assert.ok(fs.lstatSync(dir).isDirectory())
  const read=(file,limit)=>{
    const st=fs.lstatSync(file)
    assert.ok(st.isFile()&&st.size<=limit)
    return fs.readFileSync(file)
  }
  const old=fs.existsSync(manifest)?read(manifest,200000):null
  if(!old&&fs.existsSync(dir))assert.equal(fs.readdirSync(dir).length,0,'缺少既有卡表索引')
  const index=data.manifest(old?JSON.parse(old):{format:1,chunks:[]})
  const chunks=index.chunks.map(m=>{
    const raw=read(path.join(dir,m.sha256+'.json'),m.bytes)
    assert.ok(raw.length===m.bytes&&hash(raw)===m.sha256)
    const c=JSON.parse(raw)
    assert.equal(c.updated,m.updated)
    return c
  })
  const catalog=data.merge(base,chunks).catalog
  function append(batches){
    if(!batches.length&&old)return
    const prepared=new Map()
    const merged=data.merge(base,[...chunks,...batches]).catalog
    const changes=batches.map(batch=>{
      const raw=json(batch),sha256=hash(raw)
      prepared.set(sha256,raw)
      return {updated:batch.updated,sha256,bytes:raw.length}
    })
    const next=data.manifest({format:1,chunks:[...index.chunks,...changes]})
    fs.mkdirSync(dir,{recursive:true})
    if(old)assert.ok(read(manifest,200000).equals(old))
    else assert.ok(!fs.existsSync(manifest))
    for(const [key,bytes] of prepared)fs.writeFileSync(path.join(dir,key+'.json'),bytes,{flag:'wx'})
    const tmp=path.join(dir,'.next')
    fs.writeFileSync(tmp,json(next),{flag:'wx'});fs.renameSync(tmp,manifest)
    return merged
  }
  return {catalog,index,append}
}
module.exports={load}
