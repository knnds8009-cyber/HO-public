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
      // Thin strokes seldom reach paper white after camera blur or downscaling.
      const value = Math.min(1,ink/(192*9))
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
    const histogram = new Uint32Array(256)
    for (let j=0,k=0; j<H; j++) for (let i=0; i<W; i++,k++) {
      const src = ((top+j)*width + left+i)*4
      gray[k] = (data[src]+2*data[src+1]+data[src+2])/4
      histogram[gray[k]]++
    }
    // Estimate contrast independently at each corner. Ignore the brightest
    // and darkest outliers so glare and screen stripes don't set the range.
    let lo=0, hi=255, darkTail=.055*gray.length, lightTail=.055*gray.length
    while ((darkTail-=histogram[lo])>0) lo++
    while ((lightTail-=histogram[hi])>0) hi--
    if (hi-lo<48) return unknown
    for (let i=0; i<gray.length; i++) gray[i]=Math.max(0, Math.min(255,(gray[i]-lo)*255/(hi-lo)))

    // Most scans need just one pass. For ambiguous outlines, compare several
    // ink thresholds and leave disagreements flagged for the player's review.
    const white = new Uint8Array(W*H)
    const groups = new Map()
    for (const threshold of [120,102,137,87,154]) {
      for (let i=0; i<gray.length; i++) white[i]=gray[i]>=threshold
      const result=probe(gray,white,W,H,left,top,rect)
      if (!result) continue
      const {qty,confident}=result
      if (threshold===120 && confident && qty!==7) return result
      const row=groups.get(qty) ?? {qty,score:0,strong:0}
      row.score+=confident ? 2 : 1
      if (confident) row.strong++
      groups.set(qty,row)
    }
    const [best,next]=[...groups.values()].sort((a,b)=>b.score-a.score)
    if (!best) return unknown
    const confident=best.strong>0 && best.score>=3 && (!next || (best.strong>=2 && best.score>next.score+1))
    return {qty:best.qty,confident}
  }

  function probe(gray, white, W, H, left, top, {x,y,w,h,zone}) {
    const cheer=zone==='cheer'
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
    if (!last || x+w-left-last.x-last.w>w*.21) return null
    const prev=glyphs.slice(1).find(v=>Math.abs(v.y-last.y)<last.h*.22 &&
      Math.abs(v.h-last.h)<last.h*.22 && last.x-v.x-v.w<last.h*.38)
    const qty=(prev?prev.digit*10:0)+last.digit
    // A faint lower stroke can turn 2 or 3 into an apparent 7.
    const certain=v=>v.error<.185 && v.gap>(v.digit===7 ? .06 : .012)
    if (qty<1 || qty>(cheer ? 20 : 50)) return null
    return {qty,confident:certain(last)&&(!prev||certain(prev))&&(!prev||prev.digit>0)}
  }
  root.DeckImageQuantity = {read}
})(globalThis)
