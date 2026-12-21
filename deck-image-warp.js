// Four corner handles use fractions of the photo's full width and height.
// Cyclically changing their order also rotates the corrected image.
(function(root){
  'use strict';
  const distance=(p,q)=>Math.hypot(q.x-p.x,q.y-p.y);
  const turn=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  const valid=({data,width:w,height:h})=>Number.isInteger(w)&&Number.isInteger(h)&&w>1&&h>1&&data?.length===4*w*h;
  const convex=p=>p.every((a,i)=>turn(a,p[(i+1)%4],p[(i+2)%4])>0);
  function rectify(image,points){
    const invalid=()=>{throw Error('請依序對齊牌組圖片的四個角落');};
    if(!valid(image)||!Array.isArray(points)||points.length!==4||
      !points.every(p=>p&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1))invalid();
    const {data:src,width:W,height:H}=image;
    const p=points.map(v=>({x:v.x*W,y:v.y*H}));
    if(!convex(p))invalid();
    const [a,b,c,d]=p;
    const edges=p.map((v,i)=>distance(v,p[(i+1)%4]));
    if(Math.min(...edges)<4)invalid();
    const w=(edges[0]+edges[2])/2,h=(edges[1]+edges[3])/2;
    const scale=Math.min(1,Math.sqrt(3800000/(w*h)));
    const width=Math.max(1,Math.floor(w*scale)),height=Math.max(1,Math.floor(h*scale));
    const data=new Uint8ClampedArray(width*height*4);
    // Homography from the unit square into the source quadrilateral.
    const sx=a.x-b.x+c.x-d.x,sy=a.y-b.y+c.y-d.y,det=turn(c,b,d);
    const g=(sx*(d.y-c.y)-sy*(d.x-c.x))/det;
    const k=((b.x-c.x)*sy-(b.y-c.y)*sx)/det;
    const xx=(1+g)*b.x-a.x,xy=(1+k)*d.x-a.x;
    const yx=(1+g)*b.y-a.y,yy=(1+k)*d.y-a.y;
    for(let y=0,i=0;y<height;y++){
      const v=(y+.5)/height;
      for(let x=0;x<width;x++){
        const u=(x+.5)/width,den=1+g*u+k*v;
        const tx=Math.min(W-1,Math.max(0,(xx*u+xy*v+a.x)/den-.5));
        const ty=Math.min(H-1,Math.max(0,(yx*u+yy*v+a.y)/den-.5));
        const ix=Math.min(W-2,Math.floor(tx)),iy=Math.min(H-2,Math.floor(ty));
        const dx=tx-ix,dy=ty-iy;
        for(let j=(ix+iy*W)*4,end=j+4;j<end;j++){
          data[i++]=(src[j]*(1-dx)+src[j+4]*dx)*(1-dy)+
            (src[j+4*W]*(1-dx)+src[j+4*W+4]*dx)*dy;
        }
      }
    }
    return {data,width,height};
  }

  function area(p){
    return p.reduce((s,a,i)=>s+turn(p[0],a,p[(i+1)%p.length]),0)/2;
  }
  // Convex hull of the outermost illuminated pixels, sorted by scanline.
  function halfHull(points){
    const hull=[];
    for(const pt of points){
      while(hull.length>1&&turn(hull.at(-2),hull.at(-1),pt)<=0)hull.pop();
      hull.push(pt);
    }
    hull.pop();
    return hull;
  }
  // Glare and dark details at a corner can move a hull vertex several pixels.
  // Fit the middle of each edge, then intersect adjacent fitted lines.
  function fitEdges(points,outline,w,h){
    const sides=points.map((p,i)=>{
      const q=points[(i+1)%4],len=distance(p,q);
      const ux=(q.x-p.x)/len,uy=(q.y-p.y)/len;
      let slope=0,shift=0;
      for(const tolerance of [.03*Math.min(w,h),1.35]){
        let n=0,x=0,y=0,xx=0,xy=0;
        for(const v of outline){
          const a=(v.x-p.x)*ux+(v.y-p.y)*uy;
          const b=(v.y-p.y)*ux-(v.x-p.x)*uy;
          if(a<len*.07||a>len*.93||Math.abs(b-slope*a-shift)>tolerance)continue;
          n++;x+=a;y+=b;xx+=a*a;xy+=a*b;
        }
        if(n<.28*len||n*xx<=x*x)break;
        slope=(n*xy-x*y)/(n*xx-x*x);
        shift=(y-x*slope)/n;
      }
      return {x:p.x-shift*uy,y:p.y+shift*ux,dx:ux-slope*uy,dy:uy+slope*ux};
    });
    return sides.map((b,i)=>{
      const a=sides.at(i-1),den=a.dx*b.dy-a.dy*b.dx;
      if(Math.abs(den)<.22)return points[i];
      const t=((b.x-a.x)*b.dy-(b.y-a.y)*b.dx)/den;
      return {x:Math.min(w,Math.max(0,a.x+t*a.dx)),y:Math.min(h,Math.max(0,a.y+t*a.dy))};
    });
  }
  function detect(image,{bridge=false,inkOnly=false}={}){
    if(!valid(image))return null;
    const {data,width:W,height:H}=image;
    const scale=Math.min(1,560/Math.max(W,H)),w=Math.floor(W*scale),h=Math.floor(H*scale);
    if(Math.min(w,h)<60)return null;
    const n=w*h,mono=new Uint8Array(n),edge=[],hist=new Uint32Array(256);
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
      const j=4*(Math.floor((y+.5)*H/h)*W+Math.floor((x+.5)*W/w));
      mono[i]=((data[j]+2*data[j+1]+data[j+2])>>2)*data[j+3]/255;
      hist[mono[i]]++;
      if(!x||!y||x===w-1||y===h-1)edge.push(mono[i]);
    }
    let bright=255,count=0;
    while(bright>0&&(count+=hist[bright])<.10*n)bright--;
    const bg=edge.sort((a,b)=>a-b)[edge.length>>1];
    // In a light desktop window the ink and border outline the sheet. On
    // dark desktops the illuminated paper itself provides the outline.
    const light=bg>185&&bright-bg<24;
    if(bright<130||(!light&&(inkOnly||bright-bg<48)))return null;
    if(light)for(let i=0;i<n;i++)mono[i]=255-mono[i];
    // A grey scrollbar or an attached caption may skew the white page's
    // first outline. A second pass uses only the dark printed frame.
    const threshold=inkOnly?255-bg*.4:light?255-bg+26:bg+(bright-bg)*.36;
    // Connect the illustrations across paper gutters on a light page. On
    // dark desktops bridge only hairlines so toolbars stay separate.
    const mask=new Uint8Array(n),queue=new Int32Array(n);
    const radius=Math.max(1,Math.round((inkOnly ? .012 : light ? .03 : bridge ? .02 : .006)*Math.min(w,h)));
    // Separable sliding maximum. Reuse the future flood-fill queue as scratch.
    for(let y=0;y<h;y++){
      let last=-w;
      for(let x=0;x<w+radius;x++){
        if(x<w&&mono[y*w+x]>=threshold)last=x;
        if(x>=radius&&x-last<=2*radius)queue[y*w+x-radius]=1;
      }
    }
    for(let x=0;x<w;x++){
      let last=-h;
      for(let y=0;y<h+radius;y++){
        if(y<h&&queue[y*w+x])last=y;
        if(y>=radius&&y-last<=2*radius)mask[(y-radius)*w+x]=1;
      }
    }
    let best=0,outline=[],boundary=[];
    for(let i=0;i<n;i++){
      if(!mask[i])continue;
      queue[0]=i;mask[i]=0;
      let total=1;
      for(let j=0;j<total;j++){
        const a=queue[j];
        if(a%w&&mask[a-1]){queue[total++]=a-1;mask[a-1]=0;}
        if((a+1)%w&&mask[a+1]){queue[total++]=a+1;mask[a+1]=0;}
        if(mask[a-w]){queue[total++]=a-w;mask[a-w]=0;}
        if(mask[a+w]){queue[total++]=a+w;mask[a+w]=0;}
      }
      if(total<.14*n)continue;
      // Wide divider bars can separate two substantial regions of one
      // sheet. Only in that case try joining them across a wider gap.
      if(!light&&!bridge&&best)return detect(image,{bridge:true});
      if(total<=best)continue;
      best=total;
      const left=new Int32Array(h).fill(w),right=new Int32Array(h).fill(-1);
      const top=new Int32Array(w).fill(h),bottom=new Int32Array(w).fill(-1);
      for(let j=0;j<total;j++){
        const a=queue[j],x=a%w,y=(a/w)|0;
        if(mono[a]<threshold)continue;
        left[y]=Math.min(x,left[y]);right[y]=Math.max(x,right[y]);
        top[x]=Math.min(y,top[x]);bottom[x]=Math.max(y,bottom[x]);
      }
      outline=[];
      for(let y=0;y<h;y++)if(right[y]>=0)outline.push({x:left[y],y:y+.5},{x:right[y]+1,y:y+.5});
      boundary=outline.slice();
      for(let x=0;x<w;x++)if(bottom[x]>=0)boundary.push({x:x+.5,y:top[x]},{x:x+.5,y:bottom[x]+1});
    }
    if(outline.length<8)return null;
    const points=halfHull(outline).concat(halfHull(outline.reverse()));
    const original=area(points);
    while(points.length>4){
      let cost=Infinity,remove=0;
      for(let i=0;i<points.length;i++){
        const loss=turn(points.at(i-1),points[i],points[(i+1)%points.length]);
        if(loss<cost){cost=loss;remove=i;}
      }
      points.splice(remove,1);
    }
    const size=area(points);
    if(points.length!==4||!convex(points)||size<.90*original||size>.96*n||size<.16*n||
      best<.45*size||points.some((p,i)=>distance(p,points[(i+1)%4])<Math.min(w,h)*.21))return null;
    const fitted=fitEdges(points,boundary,w,h);
    if(!convex(fitted))return null;
    const start=fitted.reduce((j,p,i)=>p.x+p.y<fitted[j].x+fitted[j].y?i:j,0);
    return fitted.slice(start).concat(fitted.slice(0,start)).map(p=>({x:p.x/w,y:p.y/h}));
  }
  root.DeckImageWarp={detect,rectify};
})(typeof self!=='undefined'?self:globalThis);
