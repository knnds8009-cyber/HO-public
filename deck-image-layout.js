// Infer rectangles from gutters, without sending photos or sampling card text.
(function(root){
  'use strict';
  const middle=values=>values.sort((a,b)=>a-b)[values.length>>1];
  const rect=(col,row,zone)=>({x:col.start,y:row.start,w:col.size,h:row.size,zone});
  function bands(profile,threshold,gap=0){
    const out=[];
    let current;
    for(let i=0;i<profile.length;i++){
      if(profile[i]<threshold)continue;
      if(!current||i-current.end>gap){
        current={start:i};
        out.push(current);
      }
      current.end=i+1;
      current.size=current.end-current.start;
    }
    return out;
  }
  // HoloSim uses coloured gutters, with a larger leader above the grid and
  // a fan of overlapping cheer cards below it. Measure detail across each
  // strip, so desktop borders and the colour of the background don't matter.
  function holoSim(data,W,H,gray){
    const span=Math.min(W,H);
    if(span<300)return;
    for(let i=0,j=0;i<gray.length;i++,j+=4)
      gray[i]=(data[j]+2*data[j+1]+data[j+2])>>2;
    function texture(columns,left,top,right,bottom,threshold){
      const a=new Uint32Array(columns?W:H),step=columns?W:1;
      for(let y=top;y<bottom-1;y++)for(let x=left,k=y*W+x;x<right-1;x++,k++){
        if(Math.abs(gray[k]-gray[k+step])>21)a[columns?x:y]++;
      }
      // JPEG artefacts on small images can otherwise bridge a 2–3px gutter.
      const contrast=Math.min(1.8,Math.max(1,900/span));
      return bands(a,threshold*contrast,Math.floor(.002*span));
    }
    const center=b=>(b.start+b.end)/2;
    const strips=texture(false,0,0,W,H,.031*span).filter(b=>b.size>.05*span);
    for(let i=0;i+4<strips.length;i++){
      const rows=strips.slice(i,i+5),footer=strips[i+5];
      const dy=(center(rows[4])-center(rows[0]))/4,h=dy*.94;
      if(h<36||h>W*.15||rows.some((r,j)=>Math.abs(r.size-h)>.1*h||
        Math.abs(center(r)-center(rows[0])-j*dy)>.04*h))continue;
      const top=rows[0].start,bottom=rows[4].end;
      const columns=texture(true,0,top,W,bottom,.042*(bottom-top)).filter(c=>c.size>.45*h);
      for(let j=0;j+10<=columns.length;j++){
        const cols=columns.slice(j,j+10),dx=(center(cols[9])-center(cols[0]))/9,w=dx*.92;
        if(h<1.23*w||h>1.57*w||cols.some((c,k)=>Math.abs(c.size-w)>.12*w||
          Math.abs(center(c)-center(cols[0])-k*dx)>.05*w))continue;
        const left=center(cols[0])-w/2,y0=center(rows[0])-h/2;
        const leader={x:left+.085*w,y:y0-1.865*h,w:1.75*w,h:1.75*h,zone:'oshi'};
        if(leader.y<-.03*h||left<-.03*w||left+9*dx+w>W+.03*w)continue;
        const cards=[leader];
        for(let r=0;r<5;r++)for(let c=0;c<10;c++)
          cards.push({x:left+c*dx,y:y0+r*dy,w,h,zone:'main'});

        // Verify that the expected left borders are actually present. A
        // missing or cropped fan must never be filled with assumed copies.
        const layout={mode:'holosim',cards};
        if(!footer||Math.abs(footer.size-h)>.09*h||
          Math.abs(center(footer)-center(rows[4])-1.03*dy)>.07*h)return layout;
        const start=left+.04*w,stride=(9*dx-.04*w)/19,y=center(footer)-h/2;
        const a=Math.round(y+.05*h),b=Math.round(y+.95*h);
        let borders=0;
        const fan=[];
        for(let n=0;n<20;n++){
          const x=start+n*stride;
          let peak=0;
          for(let u=Math.max(1,Math.round(x-.04*w));u<=Math.round(x+.05*w);u++){
            let strength=0;
            for(let v=a,k=a*W+u;v<b;v++,k+=W)
              strength+=Math.min(75,Math.abs(gray[k]-gray[k-1]));
            peak=Math.max(peak,strength/(b-a));
          }
          if(peak>26)borders++;
          const card={x,y,w,h,zone:'cheer'};
          if(n<19)card.visibleW=stride;
          fan.push(card);
        }
        if(borders>=18)cards.push(...fan);
        return layout;
      }
    }
  }
  function detect({data,width:W,height:H}){
    const none={mode:'badges',cards:[]};
    if(!Number.isInteger(W)||!Number.isInteger(H)||W<180||H<120||W*H>12000000||data?.length!==4*W*H)return none;
    // On a dim screen the white gaps between cards can be darker than the
    // fixed ink threshold. Estimate paper white from the brightest 5% and
    // normalise only the projection, leaving the original RGBA data intact.
    const light=new Uint32Array(256);
    let samples=0;
    for(let i=0;i<data.length;i+=32)if(data[i+3]>=100){
      light[Math.min(data[i],data[i+1],data[i+2])]++;
      samples++;
    }
    let white=255,tail=0;
    while(white>0&&(tail+=light[white])<.05*samples)white--;
    const gain=white>=140&&white<239?248/white:1;
    const ink=new Uint8Array(W*H),darkLine=new Uint32Array(H);
    for(let y=0,k=0;y<H;y++){
      let streak=0;
      for(let x=0;x<W;x++,k++){
        const i=k*4;
        const v=data[i+3]<100?255:Math.min(255,Math.min(data[i],data[i+1],data[i+2])*gain);
        ink[k]=v;
        streak=v<135?streak+1:0;
        if(streak>darkLine[y])darkLine[y]=streak;
      }
    }
    // Project the amounts of ink in columns or rows of a rectangular strip.
    function project(columns,left,top,right,bottom,cut){
      const a=new Uint32Array(columns?W:H);
      for(let y=top;y<bottom;y++)for(let x=left;x<right;x++)
        if(ink[y*W+x]<cut)a[columns?x:y]++;
      return a;
    }
    function occupied({x,y,w,h}){
      let total=0,n=0;
      for(let j=y;j<y+h;j+=2)for(let i=x;i<x+w;i+=2){
        total++;if(ink[j*W+i]<192)n++;
      }
      return n>total*.18;
    }

    // Deck Log sheets have a large separator on either side of the main deck.
    // Detect the spacing rather than assuming a particular canvas size or crop.
    const lines=bands(darkLine,W*.45).filter(b=>b.size<W*.025);
    for(let i=1;i<lines.length;i++){
      const top=lines[i-1].end,bottom=lines[i].start,depth=bottom-top;
      if(depth<32||depth>W*1.5)continue;
      const inset=Math.max(1,Math.round(W*.004));
      const cols=bands(project(true,0,top+inset,W,bottom-inset,210),depth*.135)
        .filter(c=>c.size>=Math.max(18,W*.045));
      if(cols.length<3||cols.length>16)continue;
      const w=middle(cols.map(c=>c.size));
      const step=middle(cols.slice(1).map((c,j)=>c.start-cols[j].start));
      if(step<w||step>w*1.22||cols.some((c,j)=>Math.abs(c.size-w)>.2*w||
        (j&&Math.abs(c.start-cols[j-1].start-step)>.18*w)))continue;
      const n=Math.round((depth-.12*w)/(1.46*w));
      if(n<1||n>8||n*cols.length>64)continue;
      const pitch=(depth-.12*w)/n,h=Math.round(pitch-.047*w);
      if(h<1.27*w||h>1.56*w)continue;
      const range=cols.at(-1).end-cols[0].start;
      const marks=project(false,cols[0].start,top+inset,cols.at(-1).end,bottom-inset,205);
      const cards=[];
      function rowNear(expected,lo,hi,projection,threshold){
        const gap=Math.round(.055*w);
        let start=Math.max(lo,Math.round(expected)-gap);
        const limit=Math.min(hi,Math.round(expected)+gap);
        // Skip the preceding row's bottom edge when the gutter is narrow.
        while(start<limit&&(projection[start]<threshold||projection[start-1]>=threshold))start++;
        if(start>=limit)start=Math.max(lo,Math.round(expected));
        return {start,size:Math.min(h,hi-start)};
      }
      const limitTop=Math.max(0,top-2*h),limitBottom=Math.min(H,bottom+2*h);
      const sidebar=project(false,cols[0].start,limitTop,cols[0].end,limitBottom,210);
      const header=rowNear(lines[i-1].start-.075*w-h,0,lines[i-1].start,sidebar,.21*w);
      const mainRows=[];
      for(let j=0;j<n;j++){
        const row=rowNear(top+.09*w+j*pitch,top,bottom,marks,.033*range);
        mainRows.push(row);
      }
      const footer=rowNear(lines[i].end+.105*w,lines[i].end,H,sidebar,.21*w);
      if(header.size<h*.84||footer.size<h*.84)continue;
      const oshi=rect(cols[0],header,'oshi');
      if(!occupied(oshi))continue;
      cards.push(oshi);
      for(const row of mainRows)for(const col of cols){
        const card=rect(col,row,'main');
        if(occupied(card))cards.push(card);
      }
      if(cards.length<4||cards.length>51)continue;
      for(const col of cols){
        const card=rect(col,footer,'cheer');
        if(occupied(card))cards.push(card);
      }
      if(cards.at(-1).zone==='cheer')return {mode:'badges',cards};
    }

    // A full laid-out deck has 50 equal-sized slots and two larger cards beside it.
    const columns=bands(project(true,0,0,W,H,170),.14*H);
    for(const count of [10,5]){
      const rowCount=50/count;
      for(let i=0;i<=columns.length-count;i++){
        const cols=columns.slice(i,i+count),w=middle(cols.map(c=>c.size));
        if(w<20||cols.some((c,j)=>Math.abs(c.size-w)>.10*w||
          (j&&c.start-cols[j-1].end>.18*w)))continue;
        const left=cols[0].start,right=cols.at(-1).end;
        const rows=bands(project(false,left,0,right,H,184),(right-left)*.055)
          .filter(r=>r.size>1.15*w&&r.size<1.59*w);
        if(rows.length!==rowCount)continue;
        const [a,b]=left>=W-right?[0,left]:[right,W];
        if(b-a<w)continue;
        const side=[];
        for(const row of bands(project(false,a,0,b,H,176),.06*(b-a),Math.round(.06*w))){
          if(row.size<1.32*w)continue;
          const widths=bands(project(true,a,row.start,b,row.end,176),.13*row.size,Math.round(.06*w));
          const col=widths.find(c=>row.size>1.23*c.size&&row.size<1.57*c.size);
          if(col)side.push(rect(col,row,side.length?'cheer':'oshi'));
        }
        if(side.length!==2)continue;
        const body=rows.flatMap(r=>cols.map(c=>rect(c,r,'main')));
        if(body.every(occupied))return {mode:'grid',cards:[side[0],...body,side[1]]};
      }
    }
    return holoSim(data,W,H,ink)||none;
  }
  root.DeckImageLayout={detect};
})(typeof self!=='undefined'?self:globalThis);
