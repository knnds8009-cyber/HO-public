'use strict'
importScripts('./recognizer.js')
let ready
onmessage=async({data})=>{
  const {id,pixels}=data
  try{
    if(!ready)ready=fetch('./recognizer.bin').then(r=>{
      if(!r.ok)throw Error('index')
      return r.arrayBuffer()
    }).then(buf=>self.CardRecognizer.load(buf))
    await ready
    if(pixels)postMessage({id,result:self.CardRecognizer.match(pixels)})
    else postMessage({id,loaded:true})
  }catch(e){ready=null;postMessage({id,error:true})}
}
