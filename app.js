(() => {
  'use strict'
  // Track the input used, including the initial auto-focused release dialog.
  function setupInputMode(){
    const root=document.documentElement
    if(window.matchMedia?.('(pointer: coarse)').matches)root.dataset.input='touch'
    window.addEventListener('pointerdown',e=>{root.dataset.input=e.pointerType},true)
    window.addEventListener('keydown',e=>{
      if(['Tab','Enter',' ','Escape'].includes(e.key)||e.key.startsWith('Arrow'))root.dataset.input='keyboard'
    },true)
  }
  setupInputMode()
  const $=id=>document.getElementById(id)
  const el=(tag,cls='',text='')=>{const item=document.createElement(tag);if(cls)item.className=cls;if(text!=='')item.textContent=text;return item}
  const act=(label,fn,cls='')=>{const btn=el('button',cls,label);btn.onclick=fn;return btn}
  const press=(b,v)=>b.setAttribute('aria-pressed',String(v))
  const num=n=>n.toLocaleString('en-US')
  const {cards,series,tags,rarity}=window.CATALOG
  const titleMap=new Map(series)
  const filters=window.DeckCore.filters
  const typeList=['全部卡片',...filters.types]
  const search=window.HoloSearch
  const byId=new Map(cards.map(c=>[c.id,c]))
  const pairedFile=p=>p.file.replace('cards/','paired/').replace(/\.(webp|png)$/,'.jpg')
  // Use the same artwork and generated sheet in the desktop and mobile layouts.
  const svgURI=c=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(window.makeSheet(c))
  function renderFace(front,img,mode,c,p){
    img.width=238;img.height=333
    img.src=p.file
    front.append(img)
    if(mode==='paired'){
      const label=new Image()
      label.alt='';label.src=svgURI(c)
      front.classList.add('pocketPair')
      front.append(label)
    }
  }
  const pair=$('pair')
  let sheetURL,artURL,generation=0
  function release(){
    ++generation
    if(sheetURL)URL.revokeObjectURL(sheetURL)
    if(artURL)URL.revokeObjectURL(artURL)
    sheetURL=artURL=null
  }
  async function downloads(c,p){
    release()
    const run=generation
    sheetURL=URL.createObjectURL(new Blob([window.makeSheet(c)],{type:'image/svg+xml;charset=utf-8'}))
    $('download').href=sheetURL
    // Keep the pre-rendered JPG when a local browser disallows canvas export.
    if(location.protocol==='file:'&&!document.documentElement.dataset.pocket)return
    pair.removeAttribute('href')
    pair.setAttribute('aria-disabled','true')
    pair.title='正在產生對照圖'
    const card=new Image(),label=new Image()
    label.src=svgURI(c);card.src=p.file
    try{
      await Promise.all([card.decode(),label.decode()])
      if(run!==generation)return
      const canvas=document.createElement('canvas'),w=536,h=Math.round(840*label.height/label.width),height=Math.max(h,752)+64
      canvas.width=1460;canvas.height=height
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#151515';ctx.fillRect(0,0,canvas.width,height)
      ctx.drawImage(card,28,(height-766)/2,w,750)
      ctx.drawImage(label,592,(height-16-h)/2,840,h)
      ctx.font='bold 19px sans-serif';ctx.fillStyle='#b6cce0';ctx.fillText(c.id+'    /    '+p.set+'    /    '+p.version,28,height-15)
      ctx.textAlign='right';ctx.font='17px sans-serif';ctx.fillText('hololive OFFICIAL CARD GAME   © COVER',1432,height-15)
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94))
      if(run!==generation)return
      if(!blob)throw Error('jpg')
      artURL=URL.createObjectURL(blob)
      pair.href=artURL;pair.removeAttribute('aria-disabled');pair.title='原卡＋繁中 JPG'
    }catch(e){
      if(run===generation)pair.title='卡圖未載入，請確認網路後重試'
    }
  }
  pair.addEventListener('click',e=>{if(!pair.hasAttribute('href')){e.preventDefault();window.HoloDeck.toast(pair.title)}})
  $('detail').addEventListener('close',release)
  const searchIndex=new Map(cards.map(c=>[c.id,search.catalog(c)]))
  const setOrder=new Map(series.map(([code],i)=>[code,i]))
  const distinct=values=>[...new Set(values)]
  const {reprintLabel,isOriginal,reprintSets}=window.DeckCore
  const galleries=cards.map(c=>{
    const prints=[...c.prints].sort((a,b)=>
      Number(isOriginal(c,b))-Number(isOriginal(c,a))||
      setOrder.get(a.set)-setOrder.get(b.set)||rarity.indexOf(a.rarity)-rarity.indexOf(b.rarity))
    // Artwork IDs are local to a card number. Keep the full print record for each edition.
    const groups=new Map()
    for(const p of prints){
      const art=p.art??p.file
      if(!groups.has(art))groups.set(art,[])
      groups.get(art).push(p)
    }
    return {c,prints,faces:[...groups.values()]}
  })
  $('allCounts').textContent=num(galleries.length)+' 個卡號、'+num(galleries.reduce((n,g)=>n+g.faces.length,0))+' 種卡圖、'+num(galleries.reduce((n,g)=>n+g.prints.length,0))+' 筆收錄'
  $('deckCodeCount').textContent=window.HOLO_EVENTS_DATA?.decks?num(Object.keys(window.HOLO_EVENTS_DATA.decks).length):'—'
  const selector=(name,caption,opts,lg=false)=>{
    const box=el('label','choice'+(lg?' lg':'')),sel=el('select'),label=el('span','',caption)
    box.append(label,sel)
    sel.id=name;sel.setAttribute('aria-label',caption)
    sel.add(new Option('全部'+caption,''))
    for(const o of opts){
      const [key,value]=Array.isArray(o)?o:[o,o]
      const op=new Option(value,key);sel.add(op)
    }
    const sync=()=>{
      box.classList.toggle('active',!!sel.value)
      const txt=sel.selectedOptions[0].textContent
      label.textContent=sel.value?(name==='set'?sel.value:txt.split(' · ')[0]):caption
      box.title=sel.value?txt:caption
    }
    sel.onchange=()=>{
      if(name==='grade'||name==='sub'){
        type=name==='grade'?2:3
        fields[name==='grade'?'sub':'grade'].sel.value=''
      }
      render(1)
    }
    return {sel,box,sync}
  }
  const fields={
    grade:selector('grade','成員階級',['Debut','1st','2nd',['1st Buzz','Buzz'],'Spot']),
    sub:selector('sub','支援類別',[['道具','道具 · item'],['事件','事件 · event'],['工具','工具 · tool'],['吉祥物','吉祥物 · mascot'],['粉絲','粉絲 · fan'],['工作人員','工作人員 · staff']]),
    color:selector('color','顏色',filters.colors),
    set:selector('set','彈數',filters.sets,true),
    tag:selector('tag','標籤',tags.map(t=>[t,t==='LIMITED'?t:'#'+t]),true),
    rarity:selector('rarity','版本',rarity),
    ability:selector('ability','效果',['聯動','開花','贈禮'])
  }
  $('choices').replaceChildren(...Object.values(fields).map(field=>field.box),$('catalogPicker'))
  const tabs=typeList.map((text,k)=>{
    const b=act(text,()=>{type=k;fields.grade.sel.value='';fields.sub.sel.value='';render(1)})
    b.append(el('span','',num(cards.filter(c=>!k||c.type===text).length)))
    $('types').append(b)
    return b
  })
  const modes=Array.from(document.querySelectorAll('button[data-mode]'))
  const withReprints=new Set(cards.filter(c=>c.prints.some(p=>reprintLabel(c,p))))
  const editionLabel=(c,p)=>!withReprints.has(c)?p.set:isOriginal(c,p)?p.set+' 原版':reprintLabel(c,p)
  const versionInfo=prints=>distinct(prints.map(p=>p.set+' · '+(p.award||p.version))).join('、')
  function printSummary(c,prints){
    const sets=distinct(prints.map(p=>p.set))
    const repeats=withReprints.has(c)?reprintSets(c,prints):[]
    const single=sets.length===1
    const label=single?sets[0]:sets.length+' 個系列'
    const flag=repeats.length?repeats[0]+' 再錄'+(repeats.length>1?' +'+(repeats.length-1):''):''
    return {label,flag,single,detail:versionInfo(prints)}
  }
  let type=0,mode='paired',page=1,totalPages=1,results=[],pos=0,current=null,lang='tw',timer
  const layout=$('catalogLayout'),layoutKey='holotcg-tw.catalogLayout.v1'
  const validLayout=value=>['large','medium','small'].includes(value)?value:'list'
  let size='list'
  try{size=validLayout(localStorage.getItem(layoutKey))}catch{}
  const faceMode=()=>size==='list'?mode:'art'
  const pageSize=()=>faceMode()==='paired'?12:48
  function changeView(nextSize,nextMode){
    const first=(page-1)*pageSize()
    size=nextSize
    mode=nextMode
    render(Math.floor(first/pageSize())+1)
  }
  layout.onchange=()=>{
    changeView(validLayout(layout.value),mode)
    if(!savedSearch)try{localStorage.setItem(layoutKey,size)}catch{}
  }
  modes.forEach(b=>b.onclick=()=>changeView('list',b.dataset.mode))
  const badge=(p,label=p.rarity)=>el('span','rare '+p.rarity,label)
  const matches=(c,f)=>{
    if(type&&c.type!==typeList[type])return false
    if(f.grade&&f.grade!==c.level)return false
    if(f.sub&&f.sub!==c.subtype)return false
    if(f.color&&!c.colors.includes(f.color))return false
    if(f.tag&&!(f.tag==='LIMITED'?c.limited:c.tags.includes(f.tag)))return false
    if(f.ability&&!c.skills.some(a=>a.kind===f.ability))return false
    return true
  }
  function render(n){
    const f=Object.fromEntries(Object.entries(fields).map(([k,field])=>[k,field.sel.value]))
    const terms=search.terms($('q').value)
    let printCount=0,faceCount=0
    results=[]
    // Filters choose the cover. The detail view always has the entire gallery.
    for(const {c,prints,faces} of galleries){
      if(!matches(c,f))continue
      const printTerms=terms.filter(t=>!searchIndex.get(c.id).includes(t))
      const matchesPrint=p=>filters.matchesPrint(c,p,f)
        &&printTerms.every(t=>search.normalize(c.id+'_'+p.version).includes(t))
      const matching=prints.filter(matchesPrint)
      if(!matching.length)continue
      const p=matching[0]
      printCount+=matching.length
      faceCount+=faces.filter(face=>face.some(matchesPrint)).length
      results.push({c,prints,faces,p,matching})
    }
    results.sort((a,b)=>setOrder.get(a.p.set)-setOrder.get(b.p.set)||a.c.id.localeCompare(b.c.id))
    totalPages=Math.max(1,Math.ceil(results.length/pageSize()))
    page=Math.min(totalPages,Math.max(1,n))
    layout.value=size
    $('catalogLayoutLabel').textContent=layout.selectedOptions[0]?.textContent||'原本'
    $('catalogModes').hidden=size!=='list'
    if(size==='list')delete $('grid').dataset.grid
    else $('grid').dataset.grid=size
    $('grid').classList.toggle('sheets',faceMode()==='paired')
    $('grid').classList.toggle('paired',faceMode()==='paired')
    $('empty').hidden=!!results.length
    tabs.forEach((b,i)=>press(b,i===type));modes.forEach(b=>press(b,b.dataset.mode===mode))
    for(const f of Object.values(fields))f.sync()
    const filtered=terms.length>0||Object.values(f).some(Boolean)
    $('summary').innerHTML=(filtered?'符合篩選　':'')+'<b>'+num(results.length)+'</b> 個卡號　·　'+num(faceCount)+' 種卡圖　·　'+num(printCount)+' 筆收錄'
    const tiles=document.createDocumentFragment(),start=(page-1)*pageSize()
    const scanning=window.HoloDeck.detailMode()==='scan'
    results.slice(start,start+pageSize()).forEach(({c,p,prints,faces,matching},i)=>{
      const b=act('',()=>openCard(start+i),'tile')
      const count=faces.length+' 種卡圖'
      const {label,flag,single,detail}=printSummary(c,matching)
      const seriesText=single&&flag?flag:label
      b.setAttribute('aria-label',scanning?'查看拍卡結果 '+c.title+' '+c.id+' '+p.set+' '+p.version:
        c.id+' · '+seriesText+(flag&&!single?' · '+flag:'')+' '+c.title+'，查看全部 '+count+'、'+prints.length+' 筆收錄')
      b.setAttribute('aria-haspopup','dialog')
      const img=new Image()
      img.alt=c.title+' '+c.id+' '+p.version
      img.loading=i<12?'eager':'lazy';img.decoding='async'
      const front=el('span','face'),line=el('span','tileLine')
      renderFace(front,img,faceMode(),c,p)
      if(size!=='list')front.append(el('span','gridNumber',c.id))
      line.append(el('span','title',c.title))
      line.append(el('span','count'+(prints.length>1?' multiple':''),count))
      const meta=el('span','code')
      const setInfo=el('span',single&&flag?'sets reprint':'sets',seriesText)
      setInfo.title=detail
      const rarities=el('span','rarities')
      for(const value of rarity)if(matching.some(p=>p.rarity===value))rarities.append(badge({rarity:value}))
      if(size==='list')meta.append(el('span','',c.id),setInfo)
      else if(flag&&single)meta.append(setInfo)
      if(flag&&!single)meta.append(el('span','reprint',flag))
      meta.append(rarities)
      meta.append(window.HoloCollection.badge(c))
      b.append(front,line,meta)
      b.title=[c.id,flag,c.state,count,prints.length+' 筆收錄'].filter(Boolean).join('　·　')
      const tile=el('div','deckTile')
      tile.append(b,window.HoloDeck.controls(p.file,'tile'))
      tiles.append(tile)
    })
    $('grid').replaceChildren(tiles)
    const pages=$('pages');pages.replaceChildren()
    const add=(label,i)=>{const b=act(label,()=>{render(i);window.scrollTo({top:0})});b.disabled=i<1||i>totalPages;if(page===i)b.setAttribute('aria-current','page');pages.append(b)}
    if(totalPages>1){
      add('‹',page-1)
      for(let i=1;i<=totalPages;i++){
        if(i===1||i===totalPages||Math.abs(i-page)<2)add(String(i),i)
        else if(Math.abs(i-page)===2)pages.append(el('span','','…'))
      }
      add('›',page+1)
    }
  }
  const clear=()=>{
    clearTimeout(timer);type=0;page=1;$('q').value=''
    Object.values(fields).forEach(o=>o.sel.value='')
    render(1)
  }
  $('clear').onclick=$('restart').onclick=clear
  // Card-number entry borrows the catalog without losing an in-progress search.
  let savedSearch
  window.HoloCatalog={
    startSearch(){
      savedSearch={query:$('q').value,type,mode,size,page,filters:Object.entries(fields).map(([key,field])=>[key,field.sel.value])}
      mode='art'
      clear()
      $('q').focus()
    },
    restoreSearch(){
      if(!savedSearch)return
      clearTimeout(timer)
      $('q').value=savedSearch.query
      type=savedSearch.type
      mode=savedSearch.mode
      size=savedSearch.size
      for(const [key,value] of savedSearch.filters)fields[key].sel.value=value
      render(savedSearch.page)
      savedSearch=null
    }
  }
  $('home').onclick=()=>{window.HoloDeck.go('builder');mode='paired';clear()}
  $('q').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>render(1),120)}
  setupContact()
  $('sourceBtn').onclick=()=>{$('sources').showModal();$('sources').scrollTop=0}
  document.querySelectorAll('#detail,#gapDetails,#about,#sources,#guide,#zoom,#wishEditor,#installHelp').forEach(d=>{
    d.querySelector('.closeDialog').onclick=()=>d.close()
    d.addEventListener('click',e=>{if(e.target===d){const b=d.getBoundingClientRect();if(e.clientX<b.x||e.clientY<b.y||e.clientX>b.right||e.clientY>b.bottom)d.close()}})
  })
  function language(value){
    lang=value
    press($('tw'),lang==='tw');press($('ja'),lang==='ja')
    $('sheet').hidden=lang!=='tw';$('original').hidden=lang!=='ja'
  }
  $('tw').onclick=()=>language('tw');$('ja').onclick=()=>language('ja')
  function showJapanese(c){
    const region=$('original')
    region.replaceChildren(el('h2','',c.name),el('p','stat',[c.id,c.level,c.hp?'HP '+c.hp:'',c.life?'LIFE '+c.life:'',c.batonCost!=null?'バトンタッチ '+c.batonCost:''].filter(Boolean).join('　')))
    const jpKind={oshiSkill:'推しスキル',stageSkill:'推しステージスキル',spSkill:'SP推しスキル',effectB:'ブルームエフェクト',effectG:'ギフト',effectC:'コラボエフェクト',extra:'エクストラ',supportEffect:'能力テキスト',yellRule:'エール共通ルール'}
    const jcol={紅:'赤',藍:'青',黃:'黄',白:'白',綠:'緑',紫:'紫',無:'無'}
    for(const a of c.skills){
      const box=el('article')
      box.append(el('b','',(jpKind[a.key]||'アーツ')+(a.name?'　'+a.name:'')))
      if(a.holoPower!=null)box.append(el('p','stat','ホロパワー '+a.holoPower))
      if(a.cost)box.append(el('p','stat',a.cost.map(t=>jcol[t]).join('')+'　'+a.damage+(a.specialAttack?'　'+jcol[a.specialAttack.color]+'特攻 +'+a.specialAttack.bonus:'')))
      if(a.ja)box.append(el('p','',a.ja))
      region.append(box)
    }
  }
  function selectEdition(p){
    const {c,index,selected}=current
    current.p=p
    selected[index]=p
    for(const button of $('editions').querySelectorAll('button'))press(button,button.value===p.file)
    const thumb=$('rail').children[index]
    if(thumb)updateThumbnail(thumb,p)
    $('saveArt').href=p.file;$('saveArt').download=p.set+'_'+p.file.split('/').at(-1)
    $('saveArt').textContent=p.file.endsWith('.png')?'儲存原卡 PNG':'儲存原卡 WebP'
    $('pair').href=pairedFile(p);$('pair').download=p.set+'_'+pairedFile(p).split('/').at(-1)
    downloads(c,p)
    $('art').src=p.file;$('art').alt=c.id+' '+c.title+' '+p.set+' '+p.version
    const context=current.sequence?'reader':window.HoloDeck.detailMode()
    window.HoloCollection.detail(p.file,context==='collection')
    window.HoloWishes.detail(p.file)
    const qty=$('detailQty')
    qty.replaceChildren()
    if(current.sequence){
      const copies=current.sequence.find(entry=>entry.print.file===p.file)?.qty||0
      qty.append(el('strong','dkReadQty',copies?'牌組內 '+copies+' 張':'此版本未編入'))
    }
    else if(context==='edit')qty.append(window.HoloDeck.controls(p.file,'detail'))
    $('detailTools').hidden=!qty.childElementCount
    $('cardMore').open=false
    const label=titleMap.get(p.set)||''
    const name=label.startsWith(p.set)?label.slice(p.set.length).trim():label
    const cls=!withReprints.has(c)?'':isOriginal(c,p)?'printFlag baseText':'printFlag'
    const product=$('product')
    product.replaceChildren(el('span',cls,editionLabel(c,p)),badge(p,editionRank(p)))
    product.title='圖檔版本 '+p.version
    if(p.award)product.append(el('strong','',p.award))
    $('productName').textContent=name
    $('archivedArt').replaceChildren()
    if(p.archivedFile){
      const link=el('a','archived','下載舊版原圖')
      link.href=p.archivedFile;link.download=p.archivedFile.split('/').pop()
      $('archivedArt').append(link)
    }
    $('crumb').replaceChildren(el('strong','',c.title),el('span','code',c.id))
    $('official').href='https://hololive-official-cardgame.com/cardlist/?id='+p.n
  }
  // Parallel rarities within one product can have different framing (e.g. hEB01-006).
  // Only the preview splits these. The catalog still counts unique illustrations.
  function previewFaces(face){
    const parallel=new Set()
    for(const p of face){
      if(face.some(q=>q.set===p.set&&q.rarity!==p.rarity))parallel.add(p.rarity)
    }
    if(!parallel.size)return [face]
    const first=parallel.values().next().value
    return Array.from(parallel,rank=>face.filter(p=>
      p.rarity===rank||rank===first&&!parallel.has(p.rarity)))
  }
  function editionRank(p,face=current.faces[current.index]){
    const sameRank=face.some(other=>other!==p&&p.set===other.set&&p.rarity===other.rarity)
    return sameRank&&!p.award?p.version:p.rarity
  }
  function updateThumbnail(button,p,face){
    button.children[0].src=p.file
    const label=button.children[1]
    label.textContent=p.set+' '
    label.append(el('b','',editionRank(p,face)))
  }
  function showEditions(open){
    const toggle=$('editionToggle'),panel=$('editions')
    const expanded=open&&!toggle.disabled
    panel.hidden=!expanded
    toggle.setAttribute('aria-expanded',String(expanded))
    Array.from($('rail').children).forEach((button,i)=>{
      if(current.faces[i].length>1)button.setAttribute('aria-expanded',String(expanded&&i===current.index))
    })
    if(expanded)panel.scrollIntoView({block:'nearest'})
  }
  $('editionToggle').onclick=()=>showEditions($('editions').hidden)
  function pick(index,expand=false){
    const {c,faces,selected}=current,face=faces[index]
    current.index=index
    $('printCount').textContent=(index+1)+' / '+faces.length
    // Show each rarity once, with compact text links for its products.
    const picker=$('editions')
    const toggle=$('editionToggle')
    toggle.disabled=face.length===1
    $('editionCount').textContent=toggle.disabled?'':face.length+' 版'
    picker.replaceChildren()
    const groups=new Map()
    if(!toggle.disabled)for(const p of face){
      const label=editionLabel(c,p),rank=editionRank(p)
      if(!groups.has(rank)){
        const sets=el('div','editionSets')
        groups.set(rank,sets)
        picker.append(badge(p,rank),sets)
      }
      const option=act([p.set,p.award].filter(Boolean).join(' '),()=>{
        selectEdition(p)
        showEditions(false)
        const target=$('switcher').hidden?toggle:$('rail').children[index]
        target.focus({preventScroll:true})
      })
      option.value=p.file
      option.setAttribute('aria-label',[label,rank,p.award].filter(Boolean).join(' · '))
      groups.get(rank).append(option)
    }
    selectEdition(selected[index])
    const rail=$('rail')
    Array.from(rail.children).forEach((b,i)=>press(b,i===index))
    showEditions(expand)
  }
  function openCard(i,external=null,sequence=null){
    const row=external||results[i]
    if(!row)return
    if(!external&&window.HoloDeck.detailMode()==='scan'){
      window.HoloCollection.scan(row.p.file)
      return
    }
    if(!external)pos=i
    const {c,matching}=row
    const faces=row.faces.flatMap(previewFaces)
    const cover=faces.findIndex(face=>face.includes(matching[0]))
    const selected=faces.map(face=>face.find(p=>matching.includes(p))||face[0])
    current={c,faces,selected,external:!!external,sequence,at:i}
    const count=sequence?sequence.length:results.length
    $('detail').classList.toggle('swipeable',count>1&&(!external||!!sequence))
    for(const id of ['back','forward','position'])$(id).hidden=sequence?count===1:!!external
    $('back').setAttribute('aria-label',sequence?'牌組上一張':'上一個卡號')
    $('forward').setAttribute('aria-label',sequence?'牌組下一張':'下一個卡號')
    $('back').title=$('back').getAttribute('aria-label')
    $('forward').title=$('forward').getAttribute('aria-label')
    $('back').disabled=i===0;$('forward').disabled=i===count-1
    $('position').textContent=(i+1)+' / '+count
    $('sheet').innerHTML=window.makeSheet(c)
    $('download').download=c.id+'-繁中.svg'
    $('sourceNote').textContent=({校正:'已依官方資料校正',釐清:'已釐清效果措辭',補譯:c.type==='能量卡'?'能量卡 · 聲援共通規則':'依官方原文補譯'})[c.state]||'繁中校訂版'
    showJapanese(c);language(lang)
    $('switcher').hidden=faces.length===1
    const rail=$('rail')
    rail.replaceChildren(...faces.map((face,j)=>{
      const b=act('',()=>pick(j,true)),thumb=new Image()
      if(face.length>1)b.setAttribute('aria-controls','editions')
      thumb.alt=''
      b.append(thumb,el('span'))
      updateThumbnail(b,selected[j],face)
      b.setAttribute('aria-label','卡面 '+(j+1)+'，'+versionInfo(face))
      return b
    }))
    if(!$('detail').open)$('detail').showModal()
    $('detail').scrollTop=0
    pick(cover)
  }
  function openSavedCard(sequence,i){
    const entry=sequence[i]
    if(!entry)return
    const group=galleries.find(g=>g.c.id===entry.card.id)
    const print=group?.prints.find(p=>p.file===entry.print.file)
    if(!print)return
    openCard(i,{...group,matching:[print]},sequence)
  }
  function stepCard(delta){
    if(current.sequence)openSavedCard(current.sequence,current.at+delta)
    else if(!current.external)openCard(pos+delta)
  }
  $('back').onclick=()=>stepCard(-1);$('forward').onclick=()=>stepCard(1)
  // Track a single finger in the detail body. Keep the browser in charge of
  // scrolling, pinching, text selection and edge navigation throughout the drag.
  const detail=$('detail')
  let swipe=null
  function canSwipe(){
    return detail.open&&detail.classList.contains('swipeable')&&!$('zoom').open&&!$('scanResult').open&&!$('ownedEditor').open&&!$('wishEditor').open&&
      !(window.visualViewport?.scale>1.01)&&window.getSelection()?.isCollapsed!==false
  }
  detail.addEventListener('touchstart',e=>{
    swipe=null
    if(e.touches.length!==1||!canSwipe()||!e.target.closest('.detailBody')||
      e.target.closest('#switcher,.detailDeckTools,.sheetbar,a,button:not(#enlarge),input,select,textarea,[contenteditable]'))return
    const {clientX:x,clientY:y,identifier}=e.touches[0]
    if(x<24||x>window.innerWidth-24)return
    swipe={x,y,identifier,card:current,top:detail.scrollTop,time:e.timeStamp}
  },{passive:true})
  detail.addEventListener('touchmove',e=>{
    if(!swipe)return
    const touch=e.touches[0]
    if(e.touches.length!==1||touch.identifier!==swipe.identifier||
      Math.abs(touch.clientY-swipe.y)>Math.max(12,Math.abs(touch.clientX-swipe.x)))swipe=null
  },{passive:true})
  detail.addEventListener('touchcancel',()=>{swipe=null},{passive:true})
  detail.addEventListener('touchend',e=>{
    const start=swipe
    swipe=null
    if(!start||start.card!==current||e.touches.length||!canSwipe()||e.timeStamp-start.time>750||
      Math.abs(detail.scrollTop-start.top)>4)return
    const touch=e.changedTouches[0]
    if(touch?.identifier!==start.identifier)return
    const dx=touch.clientX-start.x,dy=touch.clientY-start.y
    if(Math.abs(dx)<Math.max(52,1.6*Math.abs(dy)))return
    // Suppress only the synthetic tap following a swipe on the zoom button.
    if(e.cancelable)e.preventDefault()
    if(!$(dx<0?'forward':'back').disabled)stepCard(dx<0?1:-1)
  },{passive:false})
  $('detail').onclose=()=>{lang='tw';if(!current?.external&&Math.floor(pos/pageSize())+1!==page)render(Math.floor(pos/pageSize())+1)}
  $('enlarge').onclick=()=>{$('bigImage').src=current.p.file;$('bigImage').alt=$('art').alt;$('zoom').showModal()}
  $('bigImage').onclick=()=>$('zoom').close()
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||$('zoom').open||$('about').open||$('scanResult').open||$('ownedEditor').open||$('wishEditor').open)return
    if(!$('detail').open&&(document.querySelector('dialog[open]')||$('builder').hidden||
      (e.target!==$('q')&&e.target.closest('textarea,input,select,[contenteditable]'))))return
    if($('detail').open){
      if(current.external&&!current.sequence)return
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();stepCard(e.key==='ArrowLeft'?-1:1)}
    }else if(e.key==='/'&&document.activeElement!==$('q')){e.preventDefault();$('q').focus()}
    else if(e.key==='Enter'&&e.target===$('q')&&!e.isComposing){
      e.preventDefault()
      clearTimeout(timer)
      render(1)
      if(results.length)openCard(0)
    }
  })
  function openFile(file){
    const group=galleries.find(g=>g.prints.some(v=>v.file===file))
    if(!group)return
    const p=group.prints.find(v=>v.file===file)
    openCard(-1,{...group,matching:[p]})
  }
  window.HoloDeck.init(openFile,openSavedCard)
  window.HoloCollection.init(openFile)
  window.HoloWishes.init(openFile)
  window.HoloScanner.init(window.HoloCollection.scan,openFile)
  $('q').value=new URLSearchParams(location.search).get('q')||''
  render(1)
  const start=location.hash.slice(1)
  if(byId.has(start))openCard(results.findIndex(r=>r.c.id===start))
  else if(start==='mine')window.HoloDeck.go('mine')
  setupAdminMode()
  setupUsage()
  setupReleaseNotice()

  function setupContact(){
    const panel=$('about'),form=$('feedbackForm'),field=$('feedbackText')
    const types=$('feedbackTypes'),send=$('feedbackSubmit'),error=$('feedbackError'),sent=$('feedbackSent')
    const main='https://holotcg-sleep.pages.dev'
    const backup=location.origin==='https://knnds8009-cyber.github.io'&&location.pathname.startsWith('/HO-public/')
    const enabled=backup||location.origin===main&&document.documentElement.dataset.transfer==='enabled'
    const prompts={
      suggestion:'你希望新增或改善什麼功能？可以描述使用情境，以及希望怎麼操作。',
      bug:'在哪個畫面遇到問題？請寫下操作步驟、預期結果和實際狀況。也可以補充手機型號與瀏覽器。',
      card:'請提供卡號、稀有度或收錄彈數，並指出卡圖、翻譯或效果有問題的地方。',
      other:'想讓我們知道什麼？請在這裡留言。'
    }
    function select(feedback){
      $('noticePanel').hidden=feedback
      $('feedbackPanel').hidden=!feedback
      $('contactHeading').textContent=feedback?'用戶回饋':'通知'
      $('noticeReadAll').hidden=feedback
      if(!feedback)$('releaseNotice').preview?.()
      if(!panel.open)panel.showModal()
      panel.scrollTop=0
    }
    $('aboutBtn').onclick=()=>select(false)
    $('feedbackBtn').onclick=()=>select(true)
    if(location.hash==='#feedback')select(true)
    if(!enabled){
      form.hidden=true
      $('feedbackLocal').hidden=false
      return
    }
    let busy=false
    function sync(){
      field.placeholder=prompts[form.elements.category.value]
      $('feedbackCount').textContent=num(field.value.length)+' / 2,000'
      send.disabled=busy||!field.value.trim()||field.value.length>2000
      send.querySelector('span').textContent=busy?'送出中…':'送出回饋'
      types.disabled=busy
      field.readOnly=busy
    }
    form.oninput=()=>{error.textContent='';sync()}
    form.onsubmit=async e=>{
      e.preventDefault()
      const category=form.elements.category.value,message=field.value.trim()
      if(busy||form.hidden||!message||message.length>2000||!Object.hasOwn(prompts,category))return
      busy=true
      error.textContent=''
      sync()
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000)
      try{
        const res=await fetch(main+'/api/feedback',{
          method:'POST',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
          headers:{'Content-Type':'application/json','X-HoloTCG':'feedback'},
          body:JSON.stringify({category,message}),signal:controller.signal
        })
        if(res.status===429)error.textContent='目前回饋較多，請稍後再試。文字已保留。'
        else if(res.status===400)error.textContent='請確認內容只包含一般文字，長度在 2,000 字以內。'
        else if(res.ok&&(await res.json())?.ok===true){
          form.reset()
          form.hidden=true
          sent.hidden=false
          if(panel.open&&!$('feedbackPanel').hidden){
            panel.scrollTop=0
            sent.focus({preventScroll:true})
          }
        }else throw Error()
      }catch{
        error.textContent='未能確認送出。文字已保留，請檢查網路後重試。'
      }finally{
        clearTimeout(timer)
        busy=false
        sync()
      }
    }
    $('feedbackAgain').onclick=()=>{
      sent.hidden=true
      form.hidden=false
      panel.scrollTop=0
      types.querySelector('input:checked').focus({preventScroll:true})
    }
    sync()
  }

  // A tab hint only avoids polling on player devices. It never grants access.
  function setupAdminMode(){
    if(location.origin!=='https://holotcg-sleep.pages.dev'||document.documentElement?.dataset?.transfer!=='enabled')return
    const key='holotcg-tw.adminTab.v1',button=$('adminMode'),mine=$('mine')
    let timer,request
    function hide(){
      clearTimeout(timer)
      request?.abort()
      request=null
      button.hidden=true
    }
    function forget(){
      hide()
      try{sessionStorage.removeItem(key)}catch{}
    }
    async function check(){
      hide()
      if(mine.hidden||document.hidden||navigator.onLine===false)return
      try{
        const hint=JSON.parse(sessionStorage.getItem(key))
        if(!hint)return
        if(!(hint.until>Date.now())||!/^[a-f0-9]{64}$/.test(hint.profile))return forget()
        const stored=JSON.parse(localStorage.getItem('holotcg-tw.username.v1'))
        const name=typeof stored==='string'?stored.trim().normalize('NFC'):''
        if(hint.manual!==!name)return forget()
        const active=request=new AbortController()
        if(name){
          const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(name))
          if(active!==request)return
          if(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')!==hint.profile)return forget()
        }
        const response=await fetch('/api/admin/session',{signal:active.signal,credentials:'same-origin',
          cache:'no-store',redirect:'error',headers:{'X-HoloTCG':'1','X-Holo-Profile':hint.profile}})
        if(active!==request)return
        if(response.status===401||response.status===403)return forget()
        const ms=Math.min(hint.until-Date.now(),Number(response.headers.get('X-Holo-Remaining'))*1000)
        if(response.status!==204||!(ms>0))return
        button.hidden=false
        timer=setTimeout(forget,ms)
      }catch{} // Offline, blocked storage or an interrupted navigation leaves it hidden.
    }
    button.onclick=()=>{if(!button.hidden)location.replace('/admin/')}
    const changes=new MutationObserver(check)
    changes.observe(mine,{attributes:true,attributeFilter:['hidden']})
    changes.observe($('profileName'),{childList:true})
    window.addEventListener('pageshow',check)
    window.addEventListener('pagehide',hide)
    window.addEventListener('online',check)
    window.addEventListener('offline',hide)
    document.addEventListener('visibilitychange',check)
    window.addEventListener('storage',e=>{if(!e.key||e.key==='holotcg-tw.username.v1')forget()})
    try{
      if(sessionStorage.getItem(key))new BroadcastChannel('holotcg-admin').onmessage=forget
    }catch{}
  }

  // Classify locally. Send only coarse categories and a random installation ID.
  function setupUsage(){
    if(location.origin!=='https://holotcg-sleep.pages.dev'||document.documentElement?.dataset?.transfer!=='enabled')return
    const key='holotcg-tw.usage.v1',choices=[...document.querySelectorAll('.usageChoice')]
    // Legacy versions removed the key on opt-out. Preserve a distinct off value from now on.
    const off={enabled:false}
    const backup=$('backupDialog')
    let socket,socketId,reconnect,backoff=60000,leaving=false
    let sending,paused=false,timer,pendingVisit=false,retry
    function read(){
      if(paused)return off
      try{
        const raw=localStorage.getItem(key)
        if(raw===null)return null
        const value=JSON.parse(raw)
        if(value?.enabled!==false&&typeof value?.id==='string'&&/^[a-f0-9]{32}$/.test(value.id))return value
      }catch{}
      return off
    }
    function startUsage(){
      const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
      localStorage.setItem(key,JSON.stringify({id,last:0}))
    }
    function sync(){
      const enabled=read()!==off
      if(!enabled){clearTimeout(timer);pendingVisit=false;sending?.abort();disconnect()}
      for(const label of choices)label.querySelector('input').checked=enabled
      $('usageStatus').textContent=enabled?'預設開啟，統計紀錄會永久保留。取消勾選即可停止後續回報。':'已關閉使用統計。'
    }
    function classification(){
      const ua=navigator.userAgent||''
      const platform=/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)?'iOS':
        /Android/i.test(ua)?'Android':/Windows/i.test(ua)?'Windows':/Macintosh|Mac OS X/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'其他'
      const browser=/Edg(e|A|iOS)?\//.test(ua)?'Edge':/SamsungBrowser/.test(ua)?'Samsung Internet':
        /FxiOS|Firefox/.test(ua)?'Firefox':/OPR\/|; wv\)/.test(ua)?'其他':/Chrome|CriOS/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':'其他'
      const display=navigator.standalone||window.matchMedia?.('(display-mode: standalone)')?.matches?'主畫面 App':'瀏覽器'
      return {platform,display,browser}
    }
    function available(){
      return !leaving&&!document.hidden&&navigator.onLine!==false&&
        !location.hash.startsWith('#transfer=')&&!backup?.open
    }
    function disconnect(){
      clearTimeout(reconnect)
      reconnect=null
      const previous=socket
      socket=null
      socketId=null
      try{previous?.close()}catch{}
    }
    function retryLive(){
      disconnect()
      if(!available()||!read()?.id)return
      reconnect=setTimeout(()=>{reconnect=null;watch()},backoff)
      backoff=Math.min(backoff*2,15*60000)
    }
    // An idle connection sends nothing. Only a server check requests a digest.
    function watch(){
      const id=available()&&read()?.id
      if(!id||typeof WebSocket!=='function'||!crypto.subtle){disconnect();return}
      if(reconnect||socketId===id)return
      disconnect()
      const shard=parseInt(id[0],16)%4
      let current
      try{current=new WebSocket('wss://holotcg-sleep.pages.dev/api/presence/live/'+shard)}
      catch{retryLive();return}
      socket=current
      socketId=id
      current.onerror=current.onclose=()=>{if(socket===current)retryLive()}
      const ready=()=>socket===current&&current.readyState===WebSocket.OPEN&&available()&&read()?.id===id
      current.onmessage=async event=>{
        if(event.data!=='check'||!ready())return
        backoff=60000
        try{
          const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id))
          const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
          if(ready())current.send(hash)
        }catch{}
      }
    }
    // Only a visit can increment opens. Reconnecting or answering a check never does.
    async function visitApp(){
      clearTimeout(timer)
      if(!available()){disconnect();return}
      let pref=read()
      if(pref===null){
        try{startUsage()}catch{paused=true;sync();return}
        pref=read()
      }
      watch()
      if(!pref?.id)return
      if(sending){pendingVisit=true;return}
      const now=Date.now()
      if(pref.last<=now&&now-pref.last<1800000)return
      const remaining=retry?.until-now
      if(retry?.id===pref.id&&remaining>0&&remaining<=15000){timer=setTimeout(visitApp,remaining);return}
      retry=null
      sending=new AbortController()
      const limit=setTimeout(()=>sending.abort(),12000)
      let ok=false
      try{
        const response=await fetch('/api/usage',{
          method:'POST',credentials:'omit',redirect:'error',cache:'no-store',signal:sending.signal,
          headers:{'Content-Type':'application/json','X-HoloTCG':'1'},body:JSON.stringify({id:pref.id,...classification()})})
        ok=response.ok
        if(ok&&read()?.id===pref.id)
          localStorage.setItem(key,JSON.stringify({id:pref.id,last:now}))
      }catch{}finally{
        clearTimeout(limit)
        sending=null
        if(!ok)retry={id:pref.id,until:Date.now()+15000}
        if(pendingVisit){pendingVisit=false;visitApp()}
      }
    }
    $('usageSettings').hidden=false
    for(const label of choices){
      label.hidden=false
      label.querySelector('input').onchange=e=>{
        const enable=e.target.checked
        paused=false
        try{
          if(!enable)localStorage.setItem(key,JSON.stringify(off))
          else if(!read()?.id)startUsage()
        }catch{
          paused=true
          if(!enable)try{
            localStorage.removeItem(key)
            localStorage.setItem(key,JSON.stringify(off))
          }catch{}
          window.HoloDeck.toast('無法儲存統計偏好，請檢查瀏覽器的儲存設定。')
        }
        sync()
        if(enable)visitApp()
      }
    }
    window.addEventListener('storage',e=>{
      if(!e.key||e.key===key){sync();watch()}
    })
    window.addEventListener('online',visitApp)
    window.addEventListener('offline',()=>{clearTimeout(timer);disconnect()})
    window.addEventListener('pagehide',()=>{leaving=true;clearTimeout(timer);disconnect()})
    window.addEventListener('pageshow',()=>{if(leaving){leaving=false;visitApp()}})
    window.addEventListener('hashchange',watch)
    document.addEventListener('visibilitychange',visitApp)
    if(backup&&typeof MutationObserver==='function')
      new MutationObserver(watch).observe(backup,{attributes:true,attributeFilter:['open']})
    backup?.addEventListener('close',watch)
    sync()
    visitApp()
  }

  // Show only on a normal launch. Never open a dialog when a service worker
  // downloads in the background, or obscure a card or transfer deep link.
  function setupReleaseNotice(){
    const notice=$('releaseNotice'),version=notice?.dataset?.release
    if(!version||!notice.showModal)return
    const key='holotcg-tw.release.v1',dailyKey='holotcg-tw.tournamentNotice.v1'
    // Each tournament round starts at 09:00 in Taiwan (01:00 UTC).
    const round=ms=>Math.floor((ms-3600000)/86400000)
    let daily,shownRound,dailyOnly=false
    // Archive the original release before a tournament replaces the dialog text.
    const appTitle=$('releaseHeading').textContent
    const appText=notice.querySelector('.releaseBody > p').textContent
    const appDetail=notice.querySelector('.releaseDetail p').textContent
    const storage=['localStorage','sessionStorage']
    function unread(id,v){
      for(const type of storage){
        try{if(window[type].getItem(id)>=v)return false}catch{}
      }
      return true
    }
    function mark(id,v){
      if(!unread(id,v))return
      for(const type of storage){
        try{window[type].setItem(id,v);break}catch{}
      }
    }
    function resultsText(record=daily){
      const {updated,today,latest,events,entries,codes}=record
      const title=events?'新增 '+num(events)+' 場日本賽事':'補收 '+num(entries)+' 筆公開牌表'
      const summary=(events?num(entries)+' 筆入賞紀錄，':'')+
        (codes?'新增 '+num(codes)+' 組牌碼。':'沿用已收錄的牌碼。')+
        '賽事收錄至 '+latest+'，「環境分析」已同步更新。'
      return {updated,today,title,summary}
    }
    const category=notice.dataset.category||'site'
    const label=$('noticeTabs')?.querySelector('[data-category="'+category+'"]')?.textContent
    if(label)notice.querySelector('#releaseCategory').textContent=label
    // The original keys control automatic popups only. The archive migrates
    // those markers once, before this launch has shown anything.
    const popupKey=id=>id.includes('T')?dailyKey:key
    const archive=window.HoloNotices?.mount({
      id:version,category,title:appTitle,summary:appText,
      detailTitle:notice.querySelector('.releaseDetail strong').textContent,detail:appDetail
    },resultsText,{
      wasSeen:id=>!unread(popupKey(id),id),
      acknowledge:id=>mark(popupKey(id),id)
    })
    const recent=date=>window.HoloNotices?.recent(date)??true
    const hasRelease=()=>recent(version.slice(0,10))
    const hasResults=()=>daily&&recent(daily.today)
    notice.preview=archive?.render
    function includeResults(){
      if(!hasResults()){
        notice.querySelector('[data-bulletin]')?.remove()
        return
      }
      const {updated,today,title,summary}=resultsText()
      // Keep an unread app update visible, and combine both notices in one dialog.
      if(dailyOnly||!hasRelease()||(!notice.open&&!unread(key,version))){
        dailyOnly=true
        $('releaseInstall')?.remove()
        notice.querySelector('#releaseCategory').textContent='賽事更新'
        const time=notice.querySelector('time')
        time.dateTime=today
        time.textContent=today.replaceAll('-','.')
        $('releaseHeading').textContent='大賽牌組'+title
        notice.querySelector('.releaseBody > p').textContent=summary
        notice.querySelector('.releaseDetail strong').textContent='查看入賞牌表'
        notice.querySelector('.releaseDetail p').textContent='到「大賽牌組」點選名次查看牌表，或切換「環境分析」比較主推的入賞占比。'
      }
      if(dailyOnly)notice.querySelector('[data-bulletin]')?.remove()
      else{
        let detail=notice.querySelector('[data-bulletin]')
        if(!detail){
          detail=document.createElement('div')
          detail.className='releaseDetail'
          detail.dataset.bulletin=''
          detail.append(document.createElement('strong'),document.createElement('p'))
          $('releaseDismiss').before(detail)
        }
        detail.firstChild.textContent='賽事更新 · '+today.replaceAll('-','.')+'　'+title
        detail.lastChild.textContent=summary
      }
      // A bulletin merged into yesterday's still-open dialog counts as shown.
      const published=round(Date.parse(updated))
      if(notice.open&&published===round(Date.now()))shownRound=published
      mark(dailyKey,updated)
    }
    function open(){
      includeResults()
      notice.showModal()
      notice.scrollTop=0
      shownRound=round(Date.now())
      if(hasRelease())mark(key,version)
    }
    const close=()=>notice.close()
    notice.querySelector('.closeDialog').onclick=close
    $('releaseDismiss').onclick=()=>{
      const ids=dailyOnly?[]:[version]
      if(daily&&(dailyOnly||notice.querySelector('[data-bulletin]')))ids.push(daily.updated)
      archive?.read(ids)
      close()
    }
    function showUpdate(){
      if(document.hidden)return
      document.removeEventListener('visibilitychange',showUpdate)
      if(location.hash||$('q').value||document.querySelector('dialog[open]')||
        $('builder').hidden||window.HoloDeck.detailMode()!=='browse'||
        document.activeElement?.matches('input,textarea,select,[contenteditable]'))return
      const first=shownRound===undefined
      const pending=hasResults()&&unread(dailyKey,daily.updated)
      // After the first popup, only a fresh bulletin from a later round can
      // reopen the dialog. Late cache reads still update the notification list.
      if(!first){
        const current=round(Date.now())
        if(!pending||current<=shownRound||round(Date.parse(daily.updated))!==current)return
      }
      if(pending||(first&&hasRelease()&&unread(key,version)))open()
    }
    if(document.hidden)document.addEventListener('visibilitychange',showUpdate)
    else showUpdate()
    window.HoloEventFeed?.start(window.HOLO_EVENTS_DATA,(next,bulletin)=>{
      if(!window.HoloEvents.update(next))return false
      $('deckCodeCount').textContent=num(Object.keys(next.decks).length)
      daily={...bulletin,updated:next.updated}
      archive?.add([daily])
      if(notice.open)includeResults()
      else showUpdate()
    },archive?.add)
  }
})()
