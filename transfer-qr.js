// QR Model 2, version 8, level M, one byte-mode segment. The renderer adds
// four light modules on every side. No URL, token or image leaves this encoder.
;((host)=>{
  'use strict'
  const size=49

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
  const generator=[1]
  for(let root=1,i=0;i<22;i++,root=multiply(root,2)){
    generator.push(0)
    for(let j=generator.length-1;j>0;j--)generator[j]^=multiply(root,generator[j-1])
  }
  function parity(data){
    const work=data.concat(Array(22).fill(0))
    for(let i=0;i<data.length;i++)
      for(let j=1;j<=22;j++)work[i+j]^=multiply(work[i],generator[j])
    return work.slice(-22)
  }
  function codewords(url){
    if(typeof url!=='string'||url.length>152||!/^https:\/\/[!-~]+$/.test(url))
      throw Error('換機網址必須是 152 個 ASCII 字元以內的 HTTPS 網址。')
    // Mode 0100, 8-bit byte count, payload and four zero terminator bits.
    const bytes=[0x40|(url.length>>4),(url.length&15)<<4]
    for(const ch of url){
      const n=ch.charCodeAt(0)
      bytes[bytes.length-1]|=n>>4
      bytes.push((n&15)<<4)
    }
    for(let i=0;bytes.length<154;i++)bytes.push(i%2?0x11:0xec)
    const blocks=[38,38,39,39].map(n=>bytes.splice(0,n)),out=[]
    for(const parts of [blocks,blocks.map(parity)])
      for(let i=0;i<parts[3].length;i++)
        for(const block of parts)if(i<block.length)out.push(block[i])
    return out
  }
  function bch(value,bits,polynomial){
    let r=value
    for(let i=0;i<bits;i++)r=(r<<1)^(r>>(bits-1)?polynomial:0)
    return (value<<bits)|r
  }
  function layout(mask){
    const grid=Array.from({length:size},()=>Array(size).fill(null))
    function target(x,y,r){
      for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
        if(x+i<0||x+i>=size||y+j<0||y+j>=size)continue
        const d=Math.max(Math.abs(i),Math.abs(j))
        grid[y+j][x+i]=r===4?d<=1||d===3:d!==1
      }
    }
    for(let i=8;i<=40;i++)grid[6][i]=grid[i][6]=i%2===0
    target(3,3,4);target(45,3,4);target(3,45,4)
    for(const [x,y] of [[24,6],[6,24],[24,24],[42,24],[24,42],[42,42]])target(x,y,2)
    const version=bch(8,12,0x1f25)
    for(let i=0;i<18;i++){
      const x=38+i%3,y=Math.floor(i/3)
      grid[y][x]=grid[x][y]=!!(version&(1<<i))
    }
    const format=bch(mask,10,0x537)^0x5412 // M = 00
    for(let i=0;i<15;i++){
      const dark=!!(format&(1<<i))
      if(i<8)grid[i<6?i:i+1][8]=grid[8][48-i]=dark
      else grid[8][i===8?7:14-i]=grid[34+i][8]=dark
    }
    grid[41][8]=true
    return grid
  }
  const masks=[
    (x,y)=>(x+y)%2,(x,y)=>y%2,x=>x%3,(x,y)=>(x+y)%3,
    (x,y)=>(Math.floor(y/2)+Math.floor(x/3))%2,
    (x,y)=>x*y%2+x*y%3,(x,y)=>(x*y%2+x*y%3)%2,(x,y)=>((x+y)%2+x*y%3)%2
  ]
  function place(data,mask){
    const grid=layout(mask),pattern=masks[mask]
    let bit=0
    for(let right=48,up=true;right>0;right-=2,up=!up){
      if(right===6)right-- // skip the vertical timing pattern
      for(let i=0;i<size;i++){
        const y=up?48-i:i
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
  function matrix(url){
    const data=codewords(url)
    let best,lowest=Infinity
    for(let i=0;i<8;i++){
      const grid=place(data,i),cost=penalty(grid)
      if(cost<lowest){lowest=cost;best=grid}
    }
    return best
  }
  host.TransferQR=Object.freeze({matrix})
})(globalThis)
