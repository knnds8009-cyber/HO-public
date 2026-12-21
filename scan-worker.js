'use strict'
importScripts('./recognizer.js')
let ready
onmessage=async({data})=>{
  const {id,pixels,scanQR,frame,entries}=data
  // Only inspect a photo the user submitted. QR transfers do not need the card index.
  if(scanQR===true&&pixels){
    try{
      if(!self.jsQR)importScripts('./jsqr.js')
      const code=self.jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'dontInvert'})
      if(code){postMessage({id,qr:code.data});return}
    }catch{} // Keep card recognition available if the optional decoder could not load.
  }
  try{
    if(!ready)ready=fetch('./recognizer.bin').then(r=>{
      if(!r.ok)throw Error('index')
      return r.arrayBuffer()
    }).then(buf=>{self.CardRecognizer.load(buf);return buf})
    await ready
    if(frame&&entries){
      try{
        if(!self.DeckImageReader)importScripts('./deck-image-worker.js')
        const deck=await self.DeckImageReader.read(frame,entries,()=>ready)
        if(deck){
          postMessage({id,deck},deck.corrected?[deck.corrected.data.buffer]:[])
          return
        }
      }catch{} // Unavailable optional modules must not break single-card scans.
    }
    if(pixels)postMessage({id,result:self.CardRecognizer.match(pixels)})
    else postMessage({id,loaded:true})
  }catch(e){ready=null;postMessage({id,error:true})}
}
