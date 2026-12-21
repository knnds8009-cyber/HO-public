// Count white digits on the black badges printed over deck lists.
// No dependency on browser fonts, canvas text rendering, or an OCR service.
(function (root) {
  'use strict'
  const masks = [
    '0011100/0110110/1100011/1100011/1100011/1100011/1100011/0110110/0011100',
    '0011100/1111100/0011100/0011100/0011100/0011100/0011100/0011100/1111111',
    '0111100/1100110/0000011/0000011/0000110/0001100/0011000/0110000/1111111',
    '0111110/1100011/0000011/0000110/0011110/0000111/0000011/1100011/0111110',
    '0000110/0001110/0011110/0010110/0110110/1100110/1111111/0000110/0000110',
    '1111111/1100000/1100000/1111100/1000110/0000011/0000011/1000011/0111110',
    '0011110/0110011/1100000/1101110/1110011/1100011/1100011/0110011/0011110',
    '1111111/0000011/0000110/0000110/0001100/0001100/0011000/0011000/0011000',
    '0111110/1100011/1100011/0110110/0011100/0110110/1100011/1100011/0111110',
    '0111100/1100110/1100011/1100011/0111111/0000011/0000011/1100110/0111100',
    // Open-top variant of 6, often visible at lower resolutions.
    '0111110/1100000/1100000/1000000/1111110/1000001/1000001/1000001/0111110',
  ].map(s => Array.from(s.replaceAll('/', ''), Number))

  // Resample a tight glyph box to a common shape even for very small labels.
  function classify(gray, stride, box) {
    const {x,y,w,h} = box
    const scores = masks.map(() => 0)
    for (let j = 0; j < 9; j++) for (let i = 0; i < 7; i++) {
      let ink = 0
      for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
        const u = x + Math.floor((3*i+a+.5)*w/21)
        const v = y + Math.floor((3*j+b+.5)*h/27)
        ink += gray[v*stride+u]
      }
      const value = ink / (255*9)
      for (let n = 0; n < masks.length; n++) scores[n] += (value-masks[n][7*j+i])**2/63
    }
    scores[6] = Math.min(scores[6],scores[10])
    scores.length = 10
    const best = Math.min(...scores), digit = scores.indexOf(best)
    scores[digit] = Infinity
    return {...box,digit,error:best,gap:Math.min(...scores)-best}
  }

  function read(pixels, rect) {
    if (rect.zone === 'oshi') return {qty:1,confident:true}
    const {data,width,height} = pixels
    const {x,y,w,h} = rect
    const cheer = rect.zone === 'cheer'
    const unknown = {qty:1,confident:false}
    const left = Math.max(0,Math.floor(x+w*(cheer ? .16 : .5)))
    const top = Math.max(0,Math.floor(y+h*(cheer ? .61 : .73)))
    const right = Math.min(width,Math.ceil(x+w*1.1))
    const bottom = Math.min(height,Math.ceil(y+h*1.08))
    const W = right-left, H = bottom-top
    if (W<8 || H<8) return unknown
    const gray = new Uint8Array(W*H)
    const white = new Uint8Array(W*H)
    for (let j=0,k=0; j<H; j++) for (let i=0; i<W; i++,k++) {
      const src = ((top+j)*width + left+i)*4
      gray[k] = (data[src]+2*data[src+1]+data[src+2])/4
      white[k] = gray[k] >= 120
    }
    const glyphs = []
    for (let k=0; k<white.length; k++) {
      if (!white[k]) continue
      const queue = [k]
      white[k] = 0
      let l=W, r=-1, t=H, b=-1
      while (queue.length) {
        const p=queue.pop(), u=p%W, v=Math.floor(p/W)
        l=Math.min(l,u); r=Math.max(r,u); t=Math.min(t,v); b=Math.max(b,v)
        for (let a=Math.max(u-1,0); a<=Math.min(u+1,W-1); a++) {
          for (let j=Math.max(v-1,0); j<=Math.min(v+1,H-1); j++) {
            const z=j*W+a
            if (white[z]) { white[z]=0; queue.push(z) }
          }
        }
      }
      const gh=b-t+1, gw=r-l+1
      if (gh<Math.max(7,h*.078) || gh>h*(cheer ? .3 : .16) ||
          gw<gh*.26 || gw>gh*.92 || l<1 || r>=W-1 || t<1 || b>=H-1) continue
      if (Math.abs(b+top-y-h)>h*.1 || x+w-left-r>w*(cheer ? .65 : .38)) continue
      let dark=0
      for (let i=l; i<=r; i++) dark += (gray[(t-1)*W+i]+gray[(b+1)*W+i])
      for (let j=t; j<=b; j++) dark += (gray[j*W+l-1]+gray[j*W+r+1])
      if (dark>90*2*(gh+gw)) continue
      glyphs.push(classify(gray,W,{x:l,y:t,w:gw,h:gh}))
    }
    glyphs.sort((a,b)=>b.x-a.x)
    const last=glyphs[0]
    if (!last || x+w-left-last.x-last.w>w*.21) return unknown
    const prev=glyphs.slice(1).find(v=>Math.abs(v.y-last.y)<last.h*.22 &&
      Math.abs(v.h-last.h)<last.h*.22 && last.x-v.x-v.w<last.h*.38)
    const qty=(prev?prev.digit*10:0)+last.digit
    const certain=v=>v.error<.185 && v.gap>.012
    if (qty<1 || qty>(cheer ? 20 : 50)) return unknown
    return {qty,confident:certain(last)&&(!prev||certain(prev))&&(!prev||prev.digit>0)}
  }
  root.DeckImageQuantity = {read}
})(globalThis)
