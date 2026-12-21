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
  function deckMatrix(code){
    // The longest DeckCore export is 724 ASCII bytes including its HT1. prefix.
    const spec=typeof code==='string'&&versions.find(v=>code.length<=v.capacity)
    if(!spec||!/^HT1\.[\w-]{7,}$/.test(code))throw Error('牌組 QR 需要 HT1 分享碼。')
    return encode(code,spec)
  }
  host.TransferQR=Object.freeze({matrix})
  host.DeckQR=Object.freeze({matrix:deckMatrix})
})(globalThis)
