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
// A display's RGB subpixels can turn the QR finder rings into tiny stripes.
// Use the darkest channel and a separable 1:2:1 filter to damp those stripes.
// Keep the original frame intact for the card and deck readers.
function screenGray({width:w,height:h,data}){
  const gray=new Uint8Array(w*h),row=new Uint16Array(w*3)
  for(let y=0;y<h;y++){
    const curr=y%3*w,prev=(y+2)%3*w,first=(y+1)%3*w
    let left=0,mid=0
    for(let x=0,i=y*w*4;x<w;x++,i+=4){
      const right=Math.min(data[i],data[i+1],data[i+2])
      if(x){
        const j=x-1
        row[curr+j]=left+2*mid+right
        if(y>=2)gray[(y-1)*w+j]=(row[first+j]+2*row[prev+j]+row[curr+j]+8)>>4
      }
      left=mid;mid=right
    }
  }
  return gray
}

// Look for repeated dark-light-dark-light-dark runs (1:1:3:1:1) before
// asking the more expensive full-resolution locator to search a card photo.
function finderRuns(gray,width,height,threshold){
  const runs=new Uint32Array(5)
  let hits=0
  for(let y=2;y<height-1;y+=3){
    let start=0,n=0,dark=gray[y*width]<threshold
    for(let x=1;x<width;x++){
      const next=gray[y*width+x]<threshold
      if(next===dark)continue
      runs[n%5]=x-start
      if(dark&&n>=4){
        const unit=runs[(n-2)%5]/3
        const tolerance=unit*.65
        if(unit>=1.5&&Math.abs(runs[n%5]-unit)<tolerance&&Math.abs(runs[(n-1)%5]-unit)<tolerance&&
           Math.abs(runs[(n-3)%5]-unit)<tolerance&&Math.abs(runs[(n-4)%5]-unit)<tolerance){
          if(++hits>=3)return true
          break
        }
      }
      dark=next;start=x;n++
    }
  }
  return false
}

// After perspective correction, sample between pixels instead of rounding
// a module centre onto a bright monitor subpixel. Bound work to our QR sizes.
function sampleModules(gray,w,h,location,extracted,decode){
  const n=location.dimension
  if(n<21||n>105||n%4!==1)return
  const {matrix,mappingFunction}=extracted,values=new Uint8Array(n*n)
  for(const [dx,dy] of [[0,0],[-.15,0],[.15,0],[0,-.15],[0,.15]]){
    for(let y=0,k=0;y<n;y++)for(let x=0;x<n;x++,k++){
      const p=mappingFunction(x+.5+dx,y+.5+dy)
      const px=p.x-.5,py=p.y-.5,i=Math.floor(px),j=Math.floor(py)
      if(i<0||j<0||i>=w-1||j>=h-1)return
      const a=px-i,b=py-j,pos=j*w+i
      values[k]=(1-b)*(gray[pos]*(1-a)+gray[pos+1]*a)+b*(gray[pos+w]*(1-a)+gray[pos+w+1]*a)
    }
    const sorted=values.slice().sort(),edge=values.length>>3
    const black=sorted[edge],white=sorted[values.length-1-edge]
    if(white-black<28)return
    for(const bias of [.4,.5,.6]){
      const threshold=black+(white-black)*bias
      for(let k=0;k<values.length;k++)matrix.data[k]=values[k]<threshold?1:0
      const result=decode(matrix)
      if(result)return result
    }
  }
}

function screenQR(image,full){
  const {width,height}=image
  if(!self.jsQR.scanBinary||Math.min(width,height)<100)return
  const gray=screenGray(image)
  let raw=full,bits
  for(const threshold of [108,96,132]){
    if(!finderRuns(gray,width,height,threshold))continue
    if(raw){
      raw=false
      const code=decodeQR(image)
      if(code)return code
    }
    bits??=new Uint8ClampedArray(gray.length)
    for(let i=0;i<gray.length;i++)bits[i]=gray[i]<threshold?1:0
    const found=self.jsQR.scanBinary(bits,width,(loc,grid,decode)=>sampleModules(gray,width,height,loc,grid,decode))
    if(found?.data)return found.data
  }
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
      // A phone pointed at a screen often puts the code near the centre,
      // outside the export corner. The reduced preview loses small modules.
      if(!code){
        const retry=screenQR(frame||pixels,frame&&frame.width>pixels.width)
        if(retry&&(scanQR===true||retry.startsWith('HT1.'))){postMessage({id,qr:retry});return}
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
