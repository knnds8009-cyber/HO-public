'use strict'
importScripts('./recognizer.js')
let ready
// A small single card can lose fine detail in the scaled landscape preview.
// Only retry an uncertain full-view match, using the original centre pixels.
function singleCard(pixels,frame){
  const first=self.CardRecognizer.match(pixels)
  if(first.confident||!frame||frame.width<=pixels.width||frame.width<=frame.height)return first
  const height=Math.min(960,frame.height),width=Math.round(height*.75)
  const x=Math.floor((frame.width-width)/2),y=Math.floor((frame.height-height)/2)
  const data=new Uint8ClampedArray(width*height*4)
  for(let row=0;row<height;row++){
    const pos=((y+row)*frame.width+x)*4
    data.set(frame.data.subarray(pos,pos+4*width),row*4*width)
  }
  const detail=self.CardRecognizer.match({width,height,data})
  return detail.confident?detail:first
}
// Both deck image styles put the entire QR, including its quiet zone, in this corner.
function deckCorner(frame){
  const width=Math.min(416,frame.width),height=Math.min(400,frame.height)
  const data=new Uint8ClampedArray(width*height*4)
  for(let y=0;y<height;y++){
    const start=((y+1)*frame.width-width)*4
    data.set(frame.data.subarray(start,start+width*4),y*width*4)
  }
  return {width,height,data}
}
function decodeQR({data,width,height}){
  return self.jsQR(data,width,height,{inversionAttempts:'dontInvert'})?.data
}
onmessage=async({data})=>{
  const {id,pixels,scanQR,scanShare,frame,entries,corner}=data
  // Only inspect a photo the user submitted. QR transfers do not need the card index.
  if((scanQR===true||scanShare===true)&&pixels){
    try{
      if(!self.jsQR)importScripts('./jsqr.js')
      const code=decodeQR(pixels)
      if(code&&(scanQR===true||code.startsWith('HT1.'))){postMessage({id,qr:code});return}
      if(scanShare===true&&frame){
        const share=decodeQR(corner||deckCorner(frame))
        if(share?.startsWith('HT1.')){postMessage({id,qr:share});return}
      }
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
    if(pixels)postMessage({id,result:singleCard(pixels,frame)})
    else postMessage({id,loaded:true})
  }catch(e){ready=null;postMessage({id,error:true})}
}
