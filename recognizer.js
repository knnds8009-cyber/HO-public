/* Offline card scanner. No DOM, network, image uploads or persistent query data.
 * Features are local binary intensity tests at corners. The hash tables only
 * propose correspondences. A card has to agree geometrically and visually.
 */
(function (root) {
  'use strict';
  const W=160, H=224, N=88, WORDS=5, STRIDE=6, TW=12, TH=16, PREVIEW=TW*TH*3;
  const MAGIC=0x31435248, HIST=65536;
  const clamp=(v,lo,hi)=>v<lo?lo:v>hi?hi:v;
  // Reproducible BRIEF sample pattern in the card's coordinate system.
  let seed=240687;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  function offset(){return Math.round(14*(rand()+rand()-1));}
  const pattern=[];
  for(let k=0;k<WORDS*32;k++){
    const x=offset(),y=offset();let a,b;
    do{a=offset();b=offset();}while((x-a)**2+(y-b)**2<23);
    pattern.push(x,y,a,b);
  }
  function offsets(w,angle){
    const cos=Math.cos(angle),sin=Math.sin(angle),out=new Int32Array(pattern.length/2);
    for(let k=0;k<pattern.length;k+=2){
      const x=pattern[k],y=pattern[k+1];
      out[k/2]=Math.round(x*cos-y*sin)+w*Math.round(x*sin+y*cos);
    }
    return out;
  }
  // Summed areas let the detector scan multiple scales without a canvas.
  function image({data,width:w,height:h}){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<8||h<8||w*h>12000000||!data||data.length!==w*h*4)
      throw new Error('無法讀取照片像素');
    const pitch=w+1, size=pitch*(h+1);
    const r=new Uint32Array(size),g=new Uint32Array(size),b=new Uint32Array(size);
    for(let y=1,i=0;y<=h;y++){
      for(let j=y*pitch+1,x=0,rr=0,gg=0,bb=0;x<w;x++,j++,i+=4){
        rr+=data[i];gg+=data[i+1];bb+=data[i+2];
        r[j]=rr+r[j-pitch];g[j]=gg+g[j-pitch];b[j]=bb+b[j-pitch];
      }
    }
    return {w,h,pitch,r,g,b};
  }
  function sum(t,p,q,a,z){return t[p]+t[q]-t[a]-t[z];}
  function level(im,s){
    const {w:iw,h:ih,pitch,r,g,b}=im,w=Math.round(iw/s),h=Math.round(ih/s);
    const data=new Float32Array(w*h),tmp=new Float32Array(w*h);
    for(let y=0,i=0;y<h;y++){
      const t=clamp(Math.round(y*s),0,ih-1),u=clamp(Math.round((y+1)*s),t+1,ih);
      for(let x=0;x<w;x++,i++){
        const l=clamp(Math.round(x*s),0,iw-1),v=clamp(Math.round((x+1)*s),l+1,iw);
        const p=t*pitch+l,q=u*pitch+v,a=t*pitch+v,z=u*pitch+l;
        data[i]=(sum(r,p,q,a,z)+2*sum(g,p,q,a,z)+sum(b,p,q,a,z))/(4*(u-t)*(v-l));
      }
    }
    for(let i=2;i<data.length-2;i++)tmp[i]=(data[i-2]+4*data[i-1]+6*data[i]+4*data[i+1]+data[i+2])/16;
    for(let i=w*2;i<data.length-w*2;i++)data[i]=(tmp[i-2*w]+4*tmp[i-w]+6*tmp[i]+4*tmp[i+w]+tmp[i+2*w])/16;
    return {w,h,s,data};
  }
  function corners({data:d,w,h},limit){
    // Shi-Tomasi on a 3x3 neighbourhood. Suppression quotas keep text
    // and the high-contrast outer frame from crowding out the illustration.
    const size=w*h,xx=new Float32Array(size),xy=new Float32Array(size),yy=new Float32Array(size);
    const score=new Float32Array(size),taken=new Uint8Array(size);
    for(let i=w+1;i<size-w-1;i++){
      const gx=d[i+1]-d[i-1],gy=d[i+w]-d[i-w];
      xx[i]=gx*gx;xy[i]=gx*gy;yy[i]=gy*gy;
    }
    for(let y=16;y<h-16;y++)for(let i=y*w+16,last=i+w-32;i<last;i++){
      let a=0,b=0,c=0;
      for(let j=i-w;j<=i+w;j+=w){
        a+=xx[j-1]+xx[j]+xx[j+1];b+=xy[j-1]+xy[j]+xy[j+1];c+=yy[j-1]+yy[j]+yy[j+1];
      }
      score[i]=(a+c)-Math.sqrt((a-c)*(a-c)+4*b*b);
    }
    const peaks=[];
    for(let i=w*16;i<size-w*16;i++){
      const v=score[i];
      if(v>220&&v>=score[i-1]&&v>score[i+1]&&v>=score[i-w]&&v>score[i+w]&&
        v>=score[i-w-1]&&v>score[i+w+1]&&v>=score[i-w+1]&&v>score[i+w-1])peaks.push(i);
    }
    peaks.sort((a,b)=>score[b]-score[a]);
    const keep=[],cw=Math.ceil(w/24),cells=new Uint8Array(cw*Math.ceil(h/24));
    for(const i of peaks){
      if(taken[i])continue;
      const cell=Math.floor(i/w/24)*cw+Math.floor(i%w/24);
      if(cells[cell]>=4)continue;
      cells[cell]++;keep.push(i);
      if(keep.length===limit)break;
      for(let j=i-w*5;j<=i+w*5;j+=w)taken.fill(1,j-5,j+6);
    }
    return keep;
  }
  function describe(data,i,off,out,pos){
    for(let k=0,m=0;k<WORDS;k++){
      let bits=0;
      for(let j=0;j<32;j++,m+=2)bits=(bits<<1)|(data[i+off[m]]<data[i+off[m+1]]);
      out[pos+k]=bits;
    }
  }
  function preview(im,m,out){
    const {w,h,pitch,r,g,b}=im;
    const radius=Math.max(1,Math.round(Math.hypot(m[0],m[3])*W/TW*.48));
    let visible=0;
    for(let i=0,y=0;y<TH;y++)for(let x=0;x<TW;x++,i+=3){
      const u=(x+.5)*W/TW,v=(y+.5)*H/TH;
      const px=Math.round(m[0]*u+m[1]*v+m[2]),py=Math.round(m[3]*u+m[4]*v+m[5]);
      const l=clamp(px-radius,0,w),t=clamp(py-radius,0,h),k=clamp(px+radius,0,w),e=clamp(py+radius,0,h);
      if(k<=l||e<=t){out[i]=out[i+1]=out[i+2]=0;continue;}
      visible++;
      const p=t*pitch+l,q=e*pitch+k,a=t*pitch+k,z=e*pitch+l,area=(e-t)*(k-l);
      out[i]=sum(r,p,q,a,z)/area;out[i+1]=sum(g,p,q,a,z)/area;out[i+2]=sum(b,p,q,a,z)/area;
    }
    return visible/(TW*TH);
  }
  function reference(input){
    const im=image(input),lev=level(im,1),pts=corners(lev,N),off=offsets(W,0);
    const desc=new Uint32Array(N*STRIDE),rgb=new Uint8Array(PREVIEW);
    pts.forEach((i,j)=>{
      desc[j*STRIDE]=(i%W)|((i/W|0)<<8);
      describe(lev.data,i,off,desc,j*STRIDE+1);
    });
    preview(im,[1,0,0,0,1,0],rgb);
    return {desc,rgb};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={reference,W,H,N,STRIDE,PREVIEW,MAGIC};
  let db;
  function load(buf){
    const bad=()=>{throw Error('卡片辨識資料版本不符');};
    if(!buf||buf.byteLength<20)bad();
    const header=new DataView(buf),count=header.getUint32(4,true),bytes=header.getUint32(8,true),offset=(bytes+19)&~3;
    if(header.getUint32(0,true)!==MAGIC||header.getUint32(12,true)!==N||!count||
       buf.byteLength!==offset+count*(N*STRIDE*4+PREVIEW))bad();
    const entries=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,16,bytes)));
    if(entries.length!==count)bad();
    const size=count*N,desc=new Uint32Array(buf,offset,size*STRIDE);
    const rgb=new Uint8Array(buf,offset+size*STRIDE*4),tables=[];
    for(let t=0;t<WORDS*2;t++){
      const shift=t%2*16,start=1+(t>>1),ptr=new Uint32Array(HIST+1);
      for(let i=start;i<desc.length;i+=STRIDE)ptr[(desc[i]>>>shift)&65535]++;
      let total=0;
      for(let j=0;j<HIST;j++){
        const n=ptr[j];ptr[j]=total;
        // Common flat areas and repeated text are not useful fingerprints.
        if(n<=80)total+=n;
      }
      ptr[HIST]=total;
      const ids=new Uint32Array(total),cur=ptr.slice();
      for(let i=start,k=0;i<desc.length;i+=STRIDE,k++){
        const key=(desc[i]>>>shift)&65535;
        if(cur[key]<ptr[key+1])ids[cur[key]++]=k;
      }
      tables.push({ptr,ids});
    }
    db={count,entries,desc,rgb,tables,size};
  }
  function pop(a){
    a-=a>>>1&0x55555555;
    a=(a&0x33333333)+(a>>>2&0x33333333);
    return ((a+(a>>>4)&0x0f0f0f0f)*0x01010101)>>>24;
  }
  function lookup(lev,pts,angle,state){
    const {desc,tables}=db,{seen,best,qx,qy,qs,used}=state;
    const {w,data,s}=lev,off=offsets(w,angle),words=new Uint32Array(WORDS);
    const found=new Uint32Array(800),dist=new Uint8Array(800);
    for(const i of pts){
      const x=i%w,y=i/w|0;
      if(angle&&(x<20||x>=w-20||y<20||y>=lev.h-20))continue;
      describe(data,i,off,words,0);
      const stamp=++state.stamp;
      let count=0,nearest=43;
      for(let t=0;t<tables.length;t++){
        const {ptr,ids}=tables[t],key=(words[t>>1]>>>(t%2*16))&65535;
        for(let j=ptr[key],end=ptr[key+1];j<end;j++){
          const f=ids[j];
          if(seen[f]===stamp)continue;
          seen[f]=stamp;
          const k=f*STRIDE;
          const d=pop(desc[k+1]^words[0])+pop(desc[k+2]^words[1])+pop(desc[k+3]^words[2])+
                  pop(desc[k+4]^words[3])+pop(desc[k+5]^words[4]);
          if(d>43)continue;
          if(d<nearest)nearest=d;
          found[count]=f;dist[count++]=d;
        }
      }
      if(count>120&&nearest>24)continue;
      for(let j=0;j<count;j++){
        const f=found[j],d=dist[j];
        if(d>nearest+7||d>=best[f])continue;
        if(best[f]===255)used.push(f);
        best[f]=d;qx[f]=(x+.5)*s;qy[f]=(y+.5)*s;qs[f]=s;
      }
    }
  }
  // Estimate a similarity using pairs of points. Refit the consensus as an
  // affine map only if it spans both axes and the shear is physically modest.
  function fit(points){
    points.sort((a,b)=>a.d-b.d);
    let top=0,model=null,scale=0;
    for(let i=0;i<Math.min(points.length,12);i++){
      const a=points[i];
      for(let j=i+1;j<Math.min(points.length,24);j++){
        const b=points[j],x=b.x-a.x,y=b.y-a.y,u=b.u-a.u,v=b.v-a.v;
        const norm=x*x+y*y;
        if(norm<22*22)continue;
        const c=(x*u+y*v)/norm,s=(x*v-y*u)/norm,k=Math.sqrt(c*c+s*s);
        if(k<.75*a.s||k>1.28*a.s||k<.75*b.s||k>1.28*b.s)continue;
        const tx=a.u-c*a.x+s*a.y,ty=a.v-s*a.x-c*a.y,limit=36*k*k;
        let n=0;
        for(const p of points){
          const dx=c*p.x-s*p.y+tx-p.u,dy=s*p.x+c*p.y+ty-p.v,e=dx*dx+dy*dy;
          if(e<limit)n+=(1-e/limit)*(1-p.d/64);
        }
        if(n>top){top=n;scale=k;model=[c,-s,tx,s,c,ty];}
      }
    }
    if(!model)return null;
    const residual=p=>(model[0]*p.x+model[1]*p.y+model[2]-p.u)**2+
                       (model[3]*p.x+model[4]*p.y+model[5]-p.v)**2;
    let ok=points.filter(p=>residual(p)<36*scale*scale);
    if(ok.length<3)return null;
    const n=ok.length;
    let x=0,y=0,u=0,v=0;
    for(const p of ok){x+=p.x;y+=p.y;u+=p.u;v+=p.v;}
    x/=n;y/=n;u/=n;v/=n;
    let xx=0,xy=0,yy=0,xu=0,yu=0,xv=0,yv=0;
    for(const p of ok){
      const a=p.x-x,b=p.y-y;
      xx+=a*a;xy+=a*b;yy+=b*b;xu+=a*(p.u-u);yu+=b*(p.u-u);xv+=a*(p.v-v);yv+=b*(p.v-v);
    }
    const det=xx*yy-xy*xy;
    if(det>90000*n*n&&n>=5){
      const a=(yy*xu-xy*yu)/det,b=(xx*yu-xy*xu)/det,c=(yy*xv-xy*yv)/det,d=(xx*yv-xy*xv)/det;
      if(Math.hypot(a-d,b+c)<.28*scale){
        model=[a,b,u-a*x-b*y,c,d,v-c*x-d*y];
        ok=points.filter(p=>residual(p)<25*scale*scale);
      }
    }
    return {model,n:ok.length,spread:Math.sqrt((xx+yy)/n),quality:ok.reduce((s,p)=>s+(1-p.d/58),0)};
  }
  // Compare the projected card face after per-channel white-balance removal.
  function similarity(a,b,offset){
    let ab=0,aa=0,bb=0,tint=0;
    for(let ch=0;ch<3;ch++){
      let x=0,y=0;
      for(let i=ch;i<PREVIEW;i+=3){
        const u=a[i],v=b[offset+i];x+=u;y+=v;ab+=u*v;aa+=u*u;bb+=v*v;
      }
      const n=TW*TH;
      aa-=x*x/n;bb-=y*y/n;ab-=x*y/n;tint+=Math.abs(x-y)/(3*n);
    }
    if(aa<5000||bb<5000)return 0;
    return clamp(ab/Math.sqrt(aa*bb)-Math.max(0,tint-22)/400,0,1);
  }
  function rank(im,state){
    const {desc,count,entries,rgb}=db,{used,best,qx,qy,qs}=state;
    const scores=new Float32Array(count),points=[],rgbQ=new Uint8Array(PREVIEW);
    for(const k of used){
      const id=k/N|0,d=best[k],p=desc[k*STRIDE];
      (points[id]||(points[id]=[])).push({x:(p&255)+.5,y:(p>>8)+.5,d,u:qx[k],v:qy[k],s:qs[k]});
      scores[id]+=(50-d)**2;
    }
    const ids=[];
    for(let i=0;i<count;i++)if(points[i]&&points[i].length>=3)ids.push(i);
    ids.sort((a,b)=>scores[b]-scores[a]);
    const out=[];
    for(const id of ids.slice(0,40)){
      const fitResult=fit(points[id]);
      if(!fitResult)continue;
      const {model,n,quality,spread}=fitResult;
      const visible=preview(im,model,rgbQ);
      if(visible<.5)continue;
      const corr=similarity(rgbQ,rgb,id*PREVIEW);
      const support=1-Math.exp(-quality/4);
      const score=(.6*corr+.4*support)*Math.min(1,spread/28)*Math.min(1,visible/.87);
      out.push({id:entries[id][1],file:entries[id][0],score,n,corr,spread,visible});
    }
    out.sort((a,b)=>b.score-a.score);
    return out.filter((v,i)=>out.findIndex(z=>z.id===v.id)===i).slice(0,8);
  }
  function confident(out){
    const a=out[0];
    return !!a&&a.score>=.66&&a.n>=5&&a.spread>=25&&a.visible>=.72&&a.corr>.46&&
      (!out[1]||a.score-out[1].score>.055);
  }
  function match(input){
    if(!db)throw Error('請先載入卡片辨識索引');
    const im=image(input),size=db.size;
    const state={used:[],seen:new Uint32Array(size),best:new Uint8Array(size).fill(255),
      qx:new Float32Array(size),qy:new Float32Array(size),qs:new Float32Array(size),stamp:0};
    const max=Math.min(Math.min(im.w,im.h)/W,Math.max(im.w,im.h)/H);
    let out=[];
    const pyramid=[];
    for(let k=0;k<7;k++){
      const s=max*Math.pow(.81,k);
      if((s<.64&&k>0)||im.w*im.h/(s*s)>480000)break;
      const lev=level(im,s);
      const pts=corners(lev,Math.min(650,Math.round(lev.w*lev.h/208)));
      pyramid.push({lev,pts});
      lookup(lev,pts,0,state);
      if(k===1||k===3){
        out=rank(im,state);
        if(confident(out)&&out[0].score>.84)break;
      }
    }
    out=rank(im,state);
    if(!confident(out)){
      // Retry in-plane tilt, landscape shots, and upside down camera input.
      const turns=im.w>im.h?[90,-90,180,20,-20]:[20,-20,180,90,-90];
      for(const degrees of turns){
        for(const {lev,pts} of pyramid)lookup(lev,pts,Math.PI*degrees/180,state);
        out=rank(im,state);
        if(confident(out))break;
      }
    }
    return {confident:confident(out),candidates:out.map(({file,score})=>({file,score}))};
  }
  root.CardRecognizer={load,match};
})(typeof self!=='undefined'?self:globalThis);
