// Standalone, scalable Traditional Chinese face. No fonts, links or images are loaded by the generated SVG.
(function (host) {
  'use strict'
  // Attribute names remain explicit even in a monochrome printout.
  const tone={紅:'#777',白:'#fff',藍:'#555',綠:'#909090',黃:'#ccc',紫:'#333',無:'#eee'}
  const kinds={effectB:'開花',effectC:'聯動',effectG:'贈禮',extra:'特殊規則',oshiSkill:'主推技能',spSkill:'SP 主推技能',stageSkill:'主推舞台技能',art:'藝能',supportEffect:'支援效果',yellRule:'聲援共通規則'}
  const xml=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
  function units(t){
    let n=0
    for(const a of Array.from(String(t)))n+=a===' '?0.32:/[!.,:;'Ili|]/.test(a)?.36:/[A-ZMWm@#%&]/.test(a)?.78:/[a-z0-9\-+~]/.test(a)?.615:a.charCodeAt(0)<128?.64:1.01
    return n
  }
  const noStart=/^[、。，！：？；）」』〉】》…]/,noEnd=/[（「『〈【《]$/
  function wrap(t,max){
    let out=[],line='',chars=Array.from(t.trim())
    while(chars.length){
      let c=chars.shift()
      if(!line&&c===' ') continue
      if(units(line+c)>max&&line&&!noStart.test(c)){
        const token=line.match(/(?:#[^\s，。#]{1,12}|[a-zA-Z0-9+\-−]+|[（「『〈【《])$/u)?.[0]
        if(token&&(noEnd.test(line)||token.startsWith('#')&&c!==' '||/[A-Za-z0-9]/.test(c))&&token!==line&&units(token)<max*.55){
          out.push(line.slice(0,-token.length).trimEnd());line=token
        }else{out.push(line.trimEnd());line=''}
      }
      line+=line||c!==' '?c:''
    }
    if(line.trim())out.push(line.trimEnd())
    return out
  }
  const titleFont="'Microsoft JhengHei','PingFang TC','Noto Sans CJK TC','Yu Gothic',sans-serif"
  const latin="Arial,'Microsoft JhengHei',sans-serif"
  const main='#181818',muted='#585858',ink='#252525',light='#ededed'
  const txt=(x,y,t,size,color=main,weight=500,width=0,end=false,font=titleFont)=>{
    const limit=width&&units(t)*size>width?' textLength="'+width+'" lengthAdjust="spacingAndGlyphs"':''
    return '<text x="'+x+'" y="'+y+'" fill="'+color+'" font-family="'+font+'" font-size="'+size+'" font-weight="'+weight+'"'+(end?' text-anchor="end"':'')+limit+'>'+xml(t)+'</text>'
  }
  const rect=(x,y,w,h,r,c,extra='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'" '+extra+'/>'
  const star=(x,y,z,c)=>'<path transform="translate('+x+' '+y+') scale('+z/24+')" fill="'+c+'" d="M0 -12 Q1 -1 12 0 Q1 1 0 12 Q-1 1 -12 0 Q-1 -1 0 -12Z"/>'
  function sheet(card){
    const {id,title,name,colors,type,level,subtype,hp,life,batonCost,limited,tags,skills}=card
    const header=type+(level?'   /   '+level:subtype?'   /   '+subtype:'')+(limited?'    ·    LIMITED':'')
    const top=200
    const attrs=[]
    if(colors.length)attrs.push('屬性  '+colors.map(t=>t==='無'?'無色':t).join('／'))
    if(batonCost!=null)attrs.push('接棒  '+(batonCost?batonCost+' 無':'無消耗'))
    if(type==='支援卡')attrs.push(limited?'LIMITED':'支援卡  /  '+subtype)
    const tagsText=tags.map(t=>'#'+t).join('   ')
    const strip=attrs.join('    ·    '),sw=units(strip)*22
    const twoLines=sw+units(tagsText)*22>667
    const bodyY=top+(twoLines?109:74)
    let body='',y=bodyY+15
    for(let [i,skill] of skills.entries()){
      const art=skill.key.startsWith('art')
      const kind=kinds[art?'art':skill.key]
      if(i){body+=rect(39,y-17,722,1,0,'#d8d8d8');y+=5}
      const x=39,bw=Math.ceil(units(kind)*23+34)
      body+=rect(x,y,bw,42,10,'#e4e4e4')+txt(x+17,y+29,kind,23,ink,750,bw-28)
      let left=x+bw+15
      if(art){
        const cc=Array.from(new Set(skill.cost))
        for(let col of cc){
          let n=skill.cost.filter(c=>c===col).length
          body+=rect(left,y,65,42,10,light)+txt(left+10,y+29,n+' '+col,22,ink,700,46)
          left+=72
        }
        body+=txt(761,y+33,skill.damage,39,ink,800,116,true,latin)
        let right=758-Math.max(56,units(skill.damage)*39)
        body+=txt(right-6,y+28,'傷害',21,muted,650,47,true)
        if(skill.specialAttack)body+=txt(right-68,y+28,'對'+skill.specialAttack.color+'特攻 +'+skill.specialAttack.bonus,22,ink,700,145,true)
      }
      if(skill.holoPower!=null)body+=txt(761,y+30,'HOLO 之力  '+String(skill.holoPower).replace('-','−'),25,ink,750,205,true)
      const titleSpace=(skill.holoPower!=null?548:761)-left
      const ownLine=skill.name&&(art||units(skill.name)*21>titleSpace)
      if(skill.name&&!ownLine)body+=txt(left,y+28,skill.name,21,muted,650,titleSpace)
      y+=42
      if(ownLine){body+=txt(41,y+33,skill.name,23,muted,650,715);y+=37}
      const size=skill.key==='extra'?26:28
      if(skill.text){
        const blocks=skill.text.split(/\n+/)
        y+=8
        for(const [k,b] of blocks.entries()){
          if(k)y+=7
          const small=/^【LIMITED】|^自己的每名成員只能|^同一名成員/.test(b)
          const fs=small?24:size
          for(const line of wrap(b,700/fs)){
            y+=Math.round(fs*1.52)
            body+=txt(41,y-8,line,fs,small?muted:main,small?600:500,713)
          }
        }
      }
      y+=40
    }
    const H=Math.max(510,y+53)
    const defs='<defs><linearGradient id="band" x1="0" y1="0" x2="1" y2=".5"><stop stop-color="#101010"/><stop offset=".62" stop-color="#282828"/><stop offset="1" stop-color="#454545"/></linearGradient><linearGradient id="sp"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#888888"/></linearGradient><clipPath id="outline"><rect width="800" height="'+H+'" rx="27"/></clipPath></defs>'
    let cap=rect(0,0,800,top,0,'url(#band)')
    for(let i=0;i<9;i++)cap+='<path d="M '+(370+i*17)+' 0 Q '+(570+i*18)+' 215 844 '+(36+i*15)+'" stroke="#fff" stroke-width="1.6" opacity=".115" fill="none"/>'
    cap+='<path d="M530 200L729 0H797L598 200Z" fill="#fff" opacity=".045"/>'+star(567,43,24,'#f2f2f2')+star(534,65,12,'#ffffff')
    cap+=rect(0,0,800,8,0,'url(#sp)')+star(54,48,32,'#f2f2f2')+txt(83,56,header,23,'#f5f5f5',700,465)
    cap+=txt(760,56,id,25,'#f8f8f8',700,198,true,latin)
    const nameW=hp||life?551:711,sz=Math.max(32,Math.min(48,Math.floor(nameW/units(title))))
    cap+=txt(39,122,title,sz,'#fff',750,nameW)
    cap+=txt(42,166,title===name?'hololive OFFICIAL CARD GAME':name,22,'#d8d8d8',550,540)
    if(hp||life){
      cap+=txt(756,104,hp?'HP':'LIFE',23,'#d8d8d8',700,120,true,latin)
      cap+=txt(757,167,hp||life,63,'#fff',800,158,true,latin)
    }
    cap+=rect(0,top,800,bodyY-top-10,0,light)
    let pos=39
    if(colors.length){
      for(let color of colors){
        cap+='<circle cx="'+(pos+10)+'" cy="'+(top+32)+'" r="11" fill="'+tone[color]+'" stroke="'+ink+'" stroke-width="1.5"/>'
        pos+=colors.length>1?18:24
      }
      pos+=8
    }
    cap+=txt(pos,top+40,strip,22,ink,700,697)
    if(tagsText)cap+=txt(twoLines?40:760,top+(twoLines?77:40),tagsText,22,ink,650,twoLines?711:Math.max(85,737-pos-sw),!twoLines)
    let foot=rect(38,H-61,724,1,0,'#d9d9d9')+star(52,H-30,20,ink)+txt(73,H-23,'HoloTCG   /   繁中校訂版',18,muted,650,360)+txt(760,H-23,id+'    ·    非官方翻譯',18,muted,600,340,true)
    return '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="'+H+'" viewBox="0 0 800 '+H+'" role="img" aria-label="'+xml(title+' '+id+' 繁中說明')+'"><title>'+xml(title+' '+id)+'</title>'+defs+'<g clip-path="url(#outline)">'+rect(0,0,800,H,0,'#fcfcfc')+cap+body+foot+'</g>'+rect(1,1,798,H-2,26,'none','stroke="#bfbfbf" stroke-opacity=".45" stroke-width="2"')+'</svg>'
  }
  if(typeof module!=='undefined')module.exports=sheet
  else host.makeSheet=sheet
})(globalThis)
