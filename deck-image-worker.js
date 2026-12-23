// Optional extension of the ordinary card scanner. Only an actual spread of
// matching cards can open a deck preview. All other photos use the existing flow.
'use strict'
importScripts('./deck-image-layout.js','./deck-image-quantity.js','./deck-image-match.js','./deck-image-warp.js')
self.DeckImageReader={
  async read(pixels,entries,loadIndex){
    const original=pixels
    let layout=self.DeckImageLayout.detect(pixels)
    if(!layout.cards.length){
      const corners=self.DeckImageWarp.detect(pixels)
      if(!corners)return null
      pixels=self.DeckImageWarp.rectify(pixels,corners)
      layout=self.DeckImageLayout.detect(pixels)
      if(!layout.cards.length){
        const outline=self.DeckImageWarp.detect(original,{inkOnly:true})
        if(!outline)return null
        pixels=self.DeckImageWarp.rectify(original,outline)
        layout=self.DeckImageLayout.detect(pixels)
      }
    }
    const {cards,mode}=layout
    if(cards.length<4||cards.length>71)return null
    const match=self.DeckImageMatch.create(await loadIndex(),entries)
    const results=cards.map(rect=>{
      const single=mode==='holosim'||rect.zone==='oshi'||(mode==='grid'&&rect.zone==='main')
      const count=single?{qty:1,confident:true}:self.DeckImageQuantity.read(pixels,rect)
      const hit=match(pixels,rect)
      return {rect,candidates:hit.candidates,qty:count.qty,checkQty:!count.confident,checkCard:!hit.confident}
    })
    const main=results.filter(r=>r.rect.zone==='main')
    const reliable=main.filter(r=>!r.checkCard)
    if(reliable.length<Math.max(2,main.length*.3))return null
    return {results,mode,corrected:pixels!==original?pixels:null}
  }
}
