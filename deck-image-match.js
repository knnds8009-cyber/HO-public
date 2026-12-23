// Deck screenshots contain upright, axis-aligned cards. Reuse the scanner's
// low-resolution colour previews instead of loading each original card.
(function (root) {
  'use strict'
  const cols=12,rows=16,size=cols*rows*3,points=88
  function indexPreviews(buffer,entries) {
    const invalid=()=>{throw Error('牌組辨識資料版本不符，請重新開啟圖鑑。')}
    if(!buffer||buffer.byteLength<20)invalid()
    const view=new DataView(buffer),count=view.getUint32(4,true),length=view.getUint32(8,true)
    const offset=Math.ceil((16+length)/4)*4+count*points*6*4
    if(view.getUint32(0,true)!==0x31435248||view.getUint32(12,true)!==points||
       !count||offset+count*size!==buffer.byteLength)invalid()
    const files=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,16,length)))
    if(!Array.isArray(files)||files.length!==count)invalid()
    const known=new Map(entries.map(e=>[e.file,e]))
    const zones=new Map()
    files.forEach(([file,id],i)=>{
      const e=known.get(file)
      if(!e||e.id!==id)return
      if(!zones.has(e.zone))zones.set(e.zone,[])
      zones.get(e.zone).push({file,id,rgb:new Uint8Array(buffer,offset+i*size,size)})
    })
    if(!zones.size)invalid()
    return zones
  }
  function sample({data,width,height},{x,y,w,h,zone,visibleW}) {
    const rgb=new Float32Array(size),indices=[]
    const clamp=(v,max)=>Math.max(0,Math.min(max,Math.round(v)))
    // Some screenshots crop the first column. Anchor its visible right
    // edge and infer the missing strip from the usual 5:7 card ratio.
    const missing=Math.round(h*5/7)-w
    if(x===0&&missing>w*.035&&missing<w*.2){x-=missing;w+=missing}
    let sum=0,sumSquares=0
    // Exclude outer borders and the overlaid quantity. Cheer cards sometimes
    // carry an oversized ×20 across the entire bottom.
    for(let j=1;j<rows-1;j++)for(let i=1;i<cols-1;i++){
      if((j>=12&&i>=7)||(zone==='cheer'&&j>=11))continue
      // Match the visible strip against the same columns of the full card.
      if(visibleW!=null&&w*(i+.95)>cols*visibleW)continue
      const l=clamp(x+w*(i+.05)/cols,width),r=clamp(x+w*(i+.95)/cols,width)
      const t=clamp(y+h*(j+.07)/rows,height),b=clamp(y+h*(j+.93)/rows,height)
      if(r<=l||b<=t)continue
      const k=3*(j*cols+i),area=(r-l)*(b-t)
      let red=0,green=0,blue=0
      for(let v=t;v<b;v++)for(let z=4*(v*width+l),end=z+4*(r-l);z<end;z+=4){
        red+=data[z];green+=data[z+1];blue+=data[z+2]
      }
      rgb[k]=red/area;rgb[k+1]=green/area;rgb[k+2]=blue/area
      const value=(red+2*green+blue)/(4*area)
      sum+=value;sumSquares+=value*value
      indices.push(k)
    }
    const n=indices.length
    return {rgb,indices,sum,flat:n<(visibleW==null?75:40)||sumSquares/n-(sum/n)**2<64}
  }
  function distance({rgb,indices,sum},other){
    // A phone pointed at a monitor often darkens the entire image and
    // shifts its white balance. Discount a consistent per-channel offset
    // while retaining local contrast and a small absolute colour penalty.
    let err=0,red=0,green=0,blue=0,rr=0,gg=0,bb=0,dot=0,norm=0
    for(let i=0;i<indices.length;i++){
      const k=indices[i],R=other[k],G=other[k+1],B=other[k+2]
      const r=rgb[k]-R,g=rgb[k+1]-G,b=rgb[k+2]-B
      err+=r*r+g*g+b*b
      red+=r;green+=g;blue+=b
      rr+=R;gg+=G;bb+=B
      dot+=R*r+G*g+B*b
      norm+=R*R+G*G+B*B
    }
    const n=indices.length
    // Estimate a bounded exposure ratio from mean luminance. Use the
    // accumulated dot products to avoid a second pass over every pixel.
    const shift=(red+2*green+blue)/4
    const gain=Math.max(.68,Math.min(1.22,(sum+12*n)/(sum-shift+12*n)))
    const d=1-gain
    const r=red+d*rr,g=green+d*gg,b=blue+d*bb
    const adjusted=err+2*d*dot+d*d*norm
    return Math.sqrt((adjusted-.90*(r*r+g*g+b*b)/n)/(3*n*gain)+.02*(shift/n)**2)
  }
  function create(buffer,entries){
    const zones=indexPreviews(buffer,entries)
    return (pixels,rect)=>{
      const empty={confident:false,candidates:[]}
      const pool=zones.get(rect?.zone)
      if(!pool||!pixels?.data||!Number.isInteger(pixels.width)||!Number.isInteger(pixels.height)||
         pixels.data.length!==pixels.width*pixels.height*4||
         ![rect.x,rect.y,rect.w,rect.h].every(Number.isFinite)||rect.w<12||rect.h<16)return empty
      const query=sample(pixels,rect)
      if(query.flat)return empty
      const best=new Map(),initial=[]
      function consider(ref,value){
        if(!best.has(ref.id)||value<best.get(ref.id).value)best.set(ref.id,{file:ref.file,value})
      }
      for(const ref of pool){
        const value=distance(query,ref.rgb)
        initial.push({ref,value})
        consider(ref,value)
      }
      // Refine only the shortlist when card boundaries may be off by a
      // few pixels. The small penalty favours the detected box on ties.
      if(!initial.some(hit=>hit.value<=14)){
        const shortlist=initial.sort((a,b)=>a.value-b.value).slice(0,128)
        for(let i=0;i<8;i++){
          const a=i*Math.PI/4
          const dx=Math.cos(a)*rect.w*.055
          const shifted=sample(pixels,{...rect,x:rect.x+dx,y:rect.y+Math.sin(a)*rect.h*.055,
            visibleW:rect.visibleW==null?undefined:rect.visibleW-Math.max(0,dx)})
          if(!shifted.flat)for(const {ref} of shortlist)consider(ref,distance(shifted,ref.rgb)+1)
        }
      }
      const ranked=[...best.values()].sort((a,b)=>a.value-b.value).slice(0,6)
      const candidates=ranked.map(c=>({file:c.file,score:Math.max(0,1-c.value/100)}))
      const [first,next]=ranked
      // RMS error is measured in 8-bit channel values. High error or a
      // close runner-up means the player should review this card number.
      const confident=first.value<32&&(!next||next.value-first.value>6)
      return {confident,candidates}
    }
  }
  root.DeckImageMatch={create}
})(globalThis)
