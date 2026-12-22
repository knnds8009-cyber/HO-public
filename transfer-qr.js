// QR Model 2, level M, one byte-mode segment. Matrices are [y][x], true = dark.
// The renderer adds four light modules on every side.
;((host)=>{
  'use strict'
  // Versions 1–22, matching the QR tables in our local jsQR decoder.
  // Each entry lists data bytes, block count, parity per block and alignment centers.
  const versions=[
    [16,1,10], [28,1,16,6,18], [44,1,26,6,22], [64,2,18,6,26],
    [86,2,24,6,30], [108,4,16,6,34], [124,4,18,6,22,38], [154,4,22,6,24,42],
    [182,5,22,6,26,46], [216,5,26,6,28,50], [254,5,30,6,30,54],
    [290,8,22,6,32,58], [334,9,22,6,34,62], [365,9,24,6,26,46,66],
    [415,10,24,6,26,48,70], [453,10,28,6,26,50,74], [507,11,28,6,30,54,78],
    [563,13,26,6,30,56,82], [627,14,26,6,30,58,86], [669,16,26,6,34,62,90],
    [714,17,26,6,28,50,72,94], [782,17,28,6,26,50,74,98]
  ].map(([data,count,ecc,...centers],i)=>({
    version:i+1,size:21+4*i,data,count,ecc,centers,capacity:data-(i<9?2:3)
  }))

  // QR's GF(256) has primitive polynomial x^8+x^4+x^3+x^2+1.
  function multiply(a,b){
    let result=0
    while(b){
      if(b&1)result^=a
      b>>=1
      a=(a<<1)^(a&128?0x11d:0)
    }
    return result
  }
  function polynomial(ecc){
    const generator=[1]
    for(let root=1,i=0;i<ecc;i++,root=multiply(root,2)){
      generator.push(0)
      for(let j=generator.length-1;j>0;j--)generator[j]^=multiply(root,generator[j-1])
    }
    return generator
  }
  function parity(data,generator){
    const ecc=generator.length-1
    const work=data.concat(Array(ecc).fill(0))
    for(let i=0;i<data.length;i++)
      for(let j=1;j<=ecc;j++)work[i+j]^=multiply(work[i],generator[j])
    return work.slice(-ecc)
  }
  function codewords(text,{version,data,count,ecc}){
    // Byte count widens from 8 to 16 bits starting with version 10.
    const bytes=version<10?[0x40|(text.length>>4)]:[0x40,text.length>>4]
    bytes.push((text.length&15)<<4)
    for(const ch of text){
      const n=ch.charCodeAt(0)
      bytes[bytes.length-1]|=n>>4
      bytes.push((n&15)<<4)
    }
    for(let i=0;bytes.length<data;i++)bytes.push(i%2?0x11:0xec)
    // When lengths differ, the longer blocks come last.
    const length=Math.floor(data/count),shortCount=count-data%count
    const blocks=Array.from({length:count},(_,i)=>bytes.splice(0,length+(i<shortCount?0:1)))
    const generator=polynomial(ecc),out=[]
    for(const parts of [blocks,blocks.map(block=>parity(block,generator))])
      for(let i=0;i<parts[count-1].length;i++)
        for(const block of parts)if(i<block.length)out.push(block[i])
    return out
  }
  function bch(value,bits,polynomial){
    let r=value
    for(let i=0;i<bits;i++)r=(r<<1)^(r>>(bits-1)?polynomial:0)
    return (value<<bits)|r
  }
  function layout(mask,{size,centers,version}){
    const grid=Array.from({length:size},()=>Array(size).fill(null))
    function target(x,y,r){
      for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
        if(x+i<0||x+i>=size||y+j<0||y+j>=size)continue
        const d=Math.max(Math.abs(i),Math.abs(j))
        grid[y+j][x+i]=r===4?d<=1||d===3:d!==1
      }
    }
    for(let i=8;i<size-8;i++)grid[6][i]=grid[i][6]=i%2===0
    target(3,3,4);target(size-4,3,4);target(3,size-4,4)
    for(const x of centers)for(const y of centers){
      if((x===6&&(y===6||y===size-7))||(x===size-7&&y===6))continue
      target(x,y,2)
    }
    if(version>=7){
      const bits=bch(version,12,0x1f25)
      for(let i=0;i<18;i++){
        const x=size-11+i%3,y=Math.floor(i/3)
        grid[y][x]=grid[x][y]=!!(bits&(1<<i))
      }
    }
    const format=bch(mask,10,0x537)^0x5412 // M = 00
    for(let i=0;i<15;i++){
      const dark=!!(format&(1<<i))
      if(i<8)grid[i<6?i:i+1][8]=grid[8][size-1-i]=dark
      else grid[8][i===8?7:14-i]=grid[size-15+i][8]=dark
    }
    grid[size-8][8]=true
    return grid
  }
  const masks=[
    (x,y)=>(x+y)%2,(x,y)=>y%2,x=>x%3,(x,y)=>(x+y)%3,
    (x,y)=>(Math.floor(y/2)+Math.floor(x/3))%2,
    (x,y)=>x*y%2+x*y%3,(x,y)=>(x*y%2+x*y%3)%2,(x,y)=>((x+y)%2+x*y%3)%2
  ]
  function place(data,mask,spec){
    const grid=layout(mask,spec),pattern=masks[mask],size=spec.size
    let bit=0
    for(let right=size-1,up=true;right>0;right-=2,up=!up){
      if(right===6)right-- // skip the vertical timing pattern
      for(let i=0;i<size;i++){
        const y=up?size-1-i:i
        for(let x=right;x>=right-1;x--)if(grid[y][x]===null){
          const value=(data[bit>>3]>>(7-bit%8))&1
          grid[y][x]=Boolean(value)!==(pattern(x,y)===0)
          bit++
        }
      }
    }
    return grid
  }
  function penalty(grid){
    const size=grid.length
    let score=0,dark=0
    // Score runs and finder-like patterns in both directions.
    for(const column of [false,true])for(let i=0;i<size;i++){
      let previous,run=0,window=0
      for(let j=0;j<size;j++){
        const bit=column?grid[j][i]:grid[i][j]
        run=bit===previous?run+1:1
        previous=bit
        if(run>=5)score+=run===5?3:1
        window=((window<<1)|bit)&2047
        if(j>=10&&(window===0b00001011101||window===0b10111010000))score+=40
      }
    }
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const bit=grid[y][x]
      if(bit)dark++
      if(x&&y&&bit===grid[y][x-1]&&bit===grid[y-1][x]&&bit===grid[y-1][x-1])score+=3
    }
    return score+10*Math.floor(Math.abs(20*dark/(size*size)-10))
  }
  function encode(text,spec){
    const data=codewords(text,spec)
    let best,lowest=Infinity
    for(let i=0;i<8;i++){
      const grid=place(data,i,spec),cost=penalty(grid)
      if(cost<lowest){lowest=cost;best=grid}
    }
    return best
  }
  function matrix(url){
    if(typeof url!=='string'||url.length>152||!/^https:\/\/[!-~]+$/.test(url))
      throw Error('換機網址必須是 152 個 ASCII 字元以內的 HTTPS 網址。')
    return encode(url,versions[7]) // Transfer links always use version 8.
  }
  // HT1.~ is a QR transport only. Keep the original label bytes, entry order
  // and HT1 checksum so reading a QR reproduces the exact text sharing code.
  const plainHT1=/^HT1\.[\w-]{7,850}$/
  const invalidDeck=()=>Error('牌組 QR 需要有效的 HT1 分享碼。')
  const unbase64=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0))
  const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
  function readPayload(text){
    if(text.length%4===1)throw invalidDeck()
    const bytes=unbase64(text.replaceAll('-','+').replaceAll('_','/'))
    if(base64url(bytes)!==text)throw invalidDeck()
    return bytes
  }

  // Frozen, zero-based QR IDs. First 3,491 tokens: 2026-12-17 DeckCore.byFile
  // token values sorted as unsigned numbers once, serialized as big-endian u32.
  // Never regenerate from a new catalog, reorder or reuse an ID. Append only
  // (up to 4,096 tokens). Missing tokens always use the original HT1 format.
  const tokenTable=
    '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'+
    'rBjxaaw2zM+sVc7qrGEsDaxrpI+sqszCrK0LWa0gkN2tILKQrSfXia0tyV+tTyBPrWJVt618fyCtft5vraMqn62qzlWtzoJLrdxN7a34TMmuAR5C'+
    'rivse65Z/s2ubhReroP8KK6MXh6ulXERrqP+ca6tDn+uuPzbrr4ULq7UUMKu2JEQrvDeC6730KivCa/5ryhWc68q5FmvO/JJr7QlWa/M/eiv4uTh'+
    'sAFZfbACs/OwF4/ssDUZY7A6SGCwPoCZsFig87BbsFuwXHsYsI36ZrCQuLuwoA0JsKTEiLCmHrOwsdNXsLdVJbC5y/Owy0kwsNLeGbDVtAaw2rB+'+
    'sQPUJ7EGWFWxBz9ZsRbp/rEbKuCxGz0FsU9worFRIn6xYAaHsYN4TbGmNVuxp4MlsbFsXrHF0BaxzS1hsgD+oLIdipWyKzJHsj4MLrJFJNSybC95'+
    'soxrErKa6ouytQYWsr+xN7LLSWizBs5ssw0v87MPyE+zGPAes0DnnrNdYE2zd1ugs59GTLOf+CezpL1/s6hbGLPv43Cz/HmUtALQ/rRdcSy0aaPI'+
    'tHNyg7R+rtC0tb21tOq6NrUC0pG1COvjtRPxDrUkEE+1MslstULkOrVsIxm1nZd9ta3Pr7WyDYm1ueF9tcPeKLXebRW16yN0tfnTW7X8fLq2BG2u'+
    'tiIfmbZFnOa2StTRtkyz27ZUnYq2XXUXtl5g4rZkV7a2lxxvtpriJrazMbu2v9k0tsFME7bGEfu20alettIqs7btMRO2/H5Nt1wXQrduycC3gPmR'+
    't4ZkO7fKKu+35pL8t/E/zLgAxOq4BUiJuAiR9rg4rP24PA63uF/Cl7hggp64bbOWuHdx87iZCnq4nsEzuLNXFbi5J8m4uVhJuN5Pcbj9DHy5Cto7'+
    'uQ7GDLkltRe5JtOKuSxvhLlkvj25a5lJuXdM2LmFCG65mSCWuZ/qirmkB0i5q/odub8CBrntp1i6B+PMugnTwroYVHK6Gf+OuiS5NLoxhVa6XTAM'+
    'umU9LrqOG9K6rTqUusflErrVGQK66edkuvvBaLsQEGe7O4Siu0yhJrtngf67f30eu4gLP7upX9W7rNU+u7GgJLvRVV274l0Nu/j5xLwZ/+S8NROv'+
    'vE661rxhw6q8erqOvLGht7y5FbK8viqjvMsJS7zXt2q85k0yvPoz/Lz6Pbq9DUptvR6Cxb0oXqG9QRKMvVQKMb1Z/lq9XO19vWFI071i9Q+9hYbY'+
    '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'+
    '7jUKe+44E4PuOSyY7j+4Gu5HHSHuSEu97mfR1+6AatbuishX7pqU7+6eZ63uqcdg7sjLc+7KXUzu13FY7tnGce7mmiXu8SLN7vkOjO8BKt3vDery'+
    '7xEChu8VEa7vI/Mu7yg89O8y6q/vM6Rv70iW+u9KqDXvTAPM70wYle9NFhDvXjIn72DxDu9rTLXvdBcv74rSFe+R7IDvniQr77Fo+++6WSXvxGn9'+
    '78jNBu/Xcuvv3xs47+BuRu/l1vPv98yk7/iM6vAh8h3waePm8HiYG/CN9aPwlzrf8KyQYvC7vcfwvgqj8MjOmfDU6V3w3OWY8PQ+0fD8ckTxBSLT'+
    '8QoNvPEmEHzxOKRz8U+OSfFakFfxdNiJ8YzU5fGkLPnxvIWt8by/JvHRs/Px8aKH8fPZ0fIRnaDyJRF28i+2U/KEICnymjr58rAan/KxGDjyuzw8'+
    '8smAnfMBcm7zC42X81AEOvNjW6zzsW9H89L/v/PTVNnz3b2Z8+2jB/Pxpa3z8v2y9BjTJfQ2/gz0OPza9EcuFfRnU8D0zenp9NsnGPUWryH1Nv4t'+
    '9UdJMvVXSEj1kFFD9cR/RvXjdMj15HJN9gJm3PY45Ob2PYQu9lB82/ZXxpD2bcES9oPE2vaHrj/2lblw9pgYwfaoIkv26tCu9vdFi/cDtxL3HM+0'+
    '9y/Ez/c5cCz3Xr7x94APVPeJ0xf3k4s3954epffY4Ob33e2h9+JodvfihVD38HxF+AHWK/gS+dH4KUYH+DwZSfhBEWX4TOSn+E6UBPhTbvD4ZI1k'+
    '+If3PviXqzv4yD8x+Pj+9/kFhB35COju+Q0lPfklTPb5NT7W+TVr1/lG8EX5TI3k+VIbtvlbdPD5XRUT+YJ3mfmbtLP5nH44+bJBRvnKxFH6GQpS'+
    '+hwEGfomGtD6LE1y+ohalPqORXP6nhbd+qJ2W/q8OGX62wSJ+up2H/rtfdv6/cuC+weWUfsMQ0j7JI0G+0PXGfuDZxz7l/92+8jf6vvgPyz8Ijgy'+
    '/DYYyPxP9nv8WJyH/FjQ9fxZbof8dOna/HWWrfyI7kf8j6bQ/J9u9fy1+bv8wvYj/MjhffzOOSv80oJx/NYy3vzedfT84nxN/ORJmfzzfg39GgfJ'+
    '/R/JhP0xsKf9Vb0h/VmRwf18oOr9n3de/aXhX/2qvKj9vl3v/eRSC/31cQf9+43M/hWpqv4rqOL+NwDs/kFI0/5OSrj+XhTG/ncrl/59aIj+kaMs'+
    '/piWzP65hq/+uyq4/sUWO/7fBVb+4ZcB/uHOLv7nTqL+9QiX/wCkzf8jGwH/Xmx9/3LGi/9+Qef/gPVa/4ubxP+Ne9v/mX8J/5ttOv+bzvH/oNLa'+
    '/8m5///VTYT/1enO/+YEH//5das='
  let dictionary
  function deckDictionary(){
    if(!dictionary){
      const tokens=unbase64(tokenTable),view=new DataView(tokens.buffer),ids=new Map()
      for(let i=0;i<tokens.length;i+=4)ids.set(view.getUint32(i),i/4)
      dictionary={tokens,ids}
    }
    return dictionary
  }
  function compact(code){
    if(typeof code!=='string'||!plainHT1.test(code))throw invalidDeck()
    host.DeckCore.decode(code)
    const bytes=readPayload(code.slice(4)),view=new DataView(bytes.buffer)
    const start=bytes[0]+1,end=bytes.length-4
    if(start===end)return code
    const {ids}=deckDictionary(),packed=Array.from(bytes.subarray(0,start))
    for(let i=start;i<end;i+=5){
      const id=ids.get(view.getUint32(i)),qty=bytes[i+4]
      if(id===undefined)return code
      // 12-bit printing ID, 4-bit count. Zero introduces a count of 16+.
      packed.push(id>>4,((id&15)<<4)|(qty<16?qty:0))
      if(qty>=16)packed.push(qty)
    }
    packed.push(...bytes.subarray(end))
    return 'HT1.~'+base64url(packed)
  }
  function expand(code){
    if(typeof code!=='string')throw invalidDeck()
    if(plainHT1.test(code))return code
    // Up to 255 label bytes and 71 entries. A long count takes a third
    // byte but consumes at least 16 cards, so entries take at most 142 bytes.
    if(!/^HT1\.~[\w-]{10,536}$/.test(code))throw invalidDeck()
    const bytes=readPayload(code.slice(5)),start=bytes[0]+1,end=bytes.length-4
    if(start>=end)throw invalidDeck()
    const {tokens}=deckDictionary(),raw=Array.from(bytes.subarray(0,start))
    for(let i=start;i<end;){
      if(i+2>end)throw invalidDeck()
      const offset=((bytes[i]<<4)|(bytes[i+1]>>4))*4
      let qty=bytes[i+1]&15
      i+=2
      if(offset>=tokens.length)throw invalidDeck()
      if(!qty){
        if(i===end||bytes[i]<16)throw invalidDeck()
        qty=bytes[i++]
      }
      raw.push(...tokens.subarray(offset,offset+4),qty)
    }
    raw.push(...bytes.subarray(end))
    const full='HT1.'+base64url(raw)
    host.DeckCore.decode(full)
    return full
  }
  function deckMatrix(code){
    // The longest DeckCore export is 724 ASCII bytes including its HT1. prefix.
    const spec=typeof code==='string'&&versions.find(v=>code.length<=v.capacity)
    if(!spec)throw invalidDeck()
    if(!plainHT1.test(code))expand(code)
    return encode(code,spec)
  }
  host.TransferQR=Object.freeze({matrix})
  host.DeckQR=Object.freeze({matrix:deckMatrix,compact,expand})
})(globalThis)
