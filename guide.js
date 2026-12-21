// Illustrated operations. Use catalog art only, never the player's own data or QR.
;(()=>{
  'use strict'
  const $=id=>document.getElementById(id),dialog=$('guide')
  if(!dialog)return
  const accent='#6ee1d2',ink='#e8effa',dim='#a5b3c6',gold='#ffda81'
  const paths={
    photo:'M3 3h18v18H3zM3 18l6-6 4 4 3-3 5 5M13 8a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    book:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15M5 9l4 1m6 0 4-1',
    scan:'M3 8V5h4m10 0h4v3M3 16v3h4m10 0h4v-3M2 12h20M9 3h6q1.5 0 1.5 2v14q0 2-1.5 2H9q-1.5 0-1.5-2V5Q7.5 3 9 3Z',
    mine:'M7 7a5 5 0 1 0 10 0 5 5 0 1 0-10 0M3 21v-2q0-6 9-6t9 6v2Z',
    heart:'M12 21 4 13C-3 6 6-1 12 6 18-1 27 6 20 13Z',
    cup:'M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 6 5 6m11-6h4q0 6-5 6m-5 4v5m-5 1h10',
    chart:'M3 3v18h18M7 17v-5m6 5V6m6 11V9',
    qr:'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15v4h6m-2-4h2v1m-6 3v2',
    chat:'M20 11v5a3 3 0 0 1-3 3H9l-5 3v-4a3 3 0 0 1-1-2V7a3 3 0 0 1 3-3h6M10 11l8-8a2 2 0 0 1 3 3l-8 8-4 1z',
    search:'M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0M15 15l6 6',
    check:'M4 12l5 5L20 6',plus:'M4 12h16M12 4v16',minus:'M5 12h14',
    save:'M4 3h12l5 5v13H3V3zM8 3v6h8V3M8 20v-6h8v6',
    stack:'M8 6h13v15H8ZM4 17 2 4l13-2M11 13h7m-3.5-3.5v7',
    camera:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    send:'M21 3 14 21 10 13 2 9ZM10 13 21 3',
    bug:'M6 12a6 6 0 1 1 12 0v3a6 6 0 1 1-12 0zM8 3l2 3m6-3-2 3M2 9l4 2m12 0 4-2M2 14h4m12 0h4M3 20l4-3m10 0 4 3M7 11h10m-5 0v9',
    bulb:'M9 17c0-4-4-4-4-9a7 7 0 1 1 14 0c0 5-4 5-4 9zM10 21h4',
    arrow:'M3 12h18m-7-7 7 7-7 7',
    pen:'M5 15 17 3l4 4L9 19l-6 2zM14 6l4 4'
  }
  const icon=(key,x,y,w=22,color=ink)=>'<g transform="translate('+x+' '+y+') scale('+w/24+')" stroke="'+color+'" stroke-width="1.9" fill="none"><path d="'+paths[key]+'"/></g>'
  const box=(x,y,w,h,r=8,fill='#282828',edge='#494949')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+edge+'"/>'
  const line=(x,y,w,h=4,color='#646970')=>box(x,y,w,h,h/2,color,'none')
  const at=(x,y,s)=>'<g transform="translate('+x+' '+y+')">'+s+'</g>'
  const badge=(key,x,y,color=accent)=>at(x,y,'<circle r="15" fill="#121212" stroke="'+color+'" stroke-width="1.6"/>'+icon(key,-10,-10,20,color))
  const tap=(x,y)=>at(x,y,'<circle r="13" fill="#65e2d233" stroke="'+accent+'" stroke-width="1.5"/><circle r="6" fill="'+accent+'"/><path fill="white" stroke="#161616" stroke-width="1.4" d="M1 16-2 3Q-2 0 1 1L6 11Q8 8 11 10Q14 9 16 12Q20 13 20 20L17 28 8 30-3 21Q-7 16-3 15L2 18Z"/>')
  const samples=['hBP10-004','hBP10-046','hBP10-047','hBP10-048','hBP10-049','hBP10-052','hEB01-001','hBP06-059',
    'hBP10-050','hBP10-051','hBP10-093','hBP10-094','hBP06-087','hBP04-094','hBP01-104','hBP06-090','hBP08-094','hY04-001']
  const files=samples.map(id=>window.CATALOG.cards.find(c=>c.id===id)?.prints[0].file)
  const card=(i,x,y,w)=>{
    const h=Math.round(w*1.4),src=files[i]
    return box(x,y,w,h,3,'#3b414b','#737373')+icon('book',x+w*.25,y+w*.45,w*.5,dim)+
      (/^cards\/[\w-]+\/[\w.-]+\.(webp|png)$/.test(src)?'<image x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" href="'+src+'"/>':'')
  }
  const row=(ids,x,y,w)=>ids.map((v,i)=>card(v,x+i*(w+5),y,w)).join('')
  const arrow=(x=152,y=59)=>icon('arrow',x,y,22,dim)
  const tabs=key=>['book','scan','mine','cup','chart'].map((k,i)=>{
    const x=26+i*56
    return (k===key?box(x,48,50,44,10,'#eeeeee','none'):'')+icon(k,x+13,57,25,k===key?'#141414':k==='cup'?gold:dim)
  }).join('')+tap(52+56*['book','scan','mine','cup','chart'].indexOf(key),80)
  const sheet=(i,x=63)=>at(x,18,card(i,0,0,73)+box(85,0,118,102,6,'#f8fbff','none')+
    box(85,0,118,32,6,'#28547c','none')+line(95,10,52,5,'#f6faff')+line(95,20,30,3,'#bfd4e8')+
    line(95,42,28,9,'#96d5ee')+line(95,60,94,4)+line(95,70,81,4)+line(95,80,89,4)+line(95,90,42,4))
  const shelf=(i=0)=>box(45,25,236,88,9)+card(i,55,36,47)+line(116,44,81,7,ink)+line(116,62,123)+line(116,75,96)+line(116,88,50,4,accent)
  const grip=(x,y,w,h)=>at(x,y,'<path d="M0 14V0h14M'+(w-14)+' 0h14v14M0 '+(h-14)+'v14h14M'+(w-14)+' '+h+'h14v-14" fill="none" stroke="'+accent+'" stroke-width="3"/>')
  const qr=(x,y)=>at(x,y,box(0,0,86,86,6,'white','none')+icon('qr',5,5,76,'#161616'))
  const count=(n,x,y,size=13)=>'<text x="'+x+'" y="'+y+'" fill="white" text-anchor="middle" font-size="'+size+'" font-weight="700">'+n+'</text>'
  const counted=(id,n,x,y,w)=>at(x,y,card(id,0,0,w)+at(w,Math.round(w*1.4),
    box(n>9?-24:-14,-14,n>9?26:16,16,2,'#050505','none')+count(n,n>9?-11:-6,-1)))
  // The sample has a leader, 50 main cards and 20 cheers.
  const deckGrid=()=>card(0,24,17,34)+counted(17,20,24,73,34)+
    [[1,4],[2,4],[3,4],[4,3],[8,4],[9,3],[5,4],[10,4],[11,4],[12,4],[13,2],[14,4],[15,2],[16,4]]
      .map(([id,n],i)=>counted(id,n,73+(i%7)*34,23+Math.floor(i/7)*48,29)).join('')
  const deckGuide={
    steps:[
      '點「拍卡」，橫拿手機對準牌組圖片<br>也能從「相簿」選取截圖',
      '讓主推、主牌、能量和張數都入鏡<br>按「拍照」，辨識後會自動組牌',
      '核對卡片和張數，用「＋」「−」調整<br>按「儲存到我的牌組」新增一副'
    ],
    paint:()=>[
      icon('scan',9,44,42,accent)+tap(31,72)+arrow(59)+
        box(91,15,225,108,15,'#282828','#777')+box(100,23,178,92,7,'#0b0b0b','none')+
        '<g transform="translate(100 30) scale(.55)">'+deckGrid()+'</g>'+
        grip(106,29,166,80)+icon('photo',285,32,21)+box(280,71,31,31,16,'#eee','none')+icon('camera',285,76,21,'#111')+tap(299,91),
      grip(12,7,302,124)+deckGrid(),
      box(14,22,164,94,10)+card(1,24,34,50)+icon('minus',82,59,19)+count(4,118,75,19)+icon('plus',143,59,19,accent)+
        arrow(187)+box(218,41,90,54,11,'#eee','none')+icon('save',247,52,32,'#111')+tap(273,78)+badge('check',307,42)
    ]
  }
  const pages=[]
  const add=(key,title,steps,paint)=>pages.push({key,title,steps,paint})
  add('book','圖鑑',[
    '點選導覽列的「圖鑑」',
    '搜尋卡號或卡名，再點選卡圖',
    '對照原卡與「繁中說明」'
  ],()=>[
    tabs('book'),
    box(34,14,258,33)+icon('search',42,20,21)+line(72,29,82)+row([0,1,2,3,4],43,58,44)+tap(116,92),
    sheet(1)])
  const scanPage=pages.length
  add('scan','拍卡',[
    '點「拍卡」，允許使用相機',
    '讓卡片四角入鏡，再按「拍照」',
    '核對卡圖和卡號，查看繁中說明'
  ],()=>[
    tabs('scan'),
    card(7,89,20,70)+grip(82,13,84,112)+box(193,44,65,50,15,'#eeeeee','none')+icon('camera',211,53,29,'#131313')+tap(234,78),
    sheet(7)+badge('check',266,109)])
  add('mine','組牌',[
    '點「我的」，進入「我的牌組」',
    '點「開始組牌」，按「＋」加牌',
    '打開牌組，按「儲存」並輸入名稱'
  ],()=>[
    tabs('mine'),
    icon('mine',35,43,39,accent)+icon('stack',86,44,39)+tap(105,72)+arrow()+row([1,3,4],185,22,38)+badge('plus',247,99)+tap(254,97),
    shelf()+icon('save',236,34,26,accent)+tap(251,55)])
  add('heart','收藏與願望',[
    '拍卡後選好版本，點「收錄」或「許願」',
    '輸入這次要新增的張數並確認',
    '到「我的」查看收藏與願望'
  ],()=>[
    card(1,43,17,74)+row([1,2,3],143,18,39)+box(141,82,63,34)+icon('plus',161,87,23,accent)+box(211,82,61,34)+icon('heart',230,87,23,'#ffacc4')+tap(177,99),
    box(38,39,249,60,11)+icon('minus',55,57,24)+card(1,111,50,27)+icon('plus',169,56,26)+tap(182,73)+badge('check',254,69),
    icon('mine',37,50,36,accent)+arrow(90)+row([1,2,3],133,30,50)+badge('check',168,98)+badge('heart',276,98,'#ffacc4')])
  add('cup','大賽與環境分析',[
    '點選導覽列的「大賽牌組」',
    '點選比賽名次，查看入賞牌表',
    '點「生成牌組」，或到「環境分析」看排行'
  ],()=>[
    tabs('cup'),shelf()+icon('cup',211,38,25,gold)+tap(181,68),
    row([0,1,2],24,32,43)+badge('stack',89,99)+tap(95,98)+arrow(174)+icon('chart',218,37,60,'#b8c9ff')])
  if(location.origin==='https://holotcg-sleep.pages.dev'&&document.documentElement.dataset.transfer==='enabled')
    add('qr','換機',[
      '舊機到「我的」→「備份與轉移」<br>點「產生 QR Code」',
      '新機用「拍卡」掃碼<br>5 分鐘內完成還原',
      '核對頭貼與名稱，再按「確認還原」<br>這會取代新機的存檔'
    ],()=>[
      icon('mine',48,47,39,accent)+box(105,45,50,44)+icon('qr',116,53,27)+tap(133,71)+arrow(164)+qr(204,25),
      qr(44,26)+arrow()+box(201,10,104,118,14)+qr(210,26)+grip(216,30,74,75)+badge('scan',210,105),
      box(31,27,97,83)+icon('mine',61,43,38)+line(51,92,57,5,accent)+arrow()+box(199,27,97,83)+icon('mine',229,43,38)+line(219,92,57,5,accent)+badge('check',291,101)])
  add('chat','用戶回饋',[
    '點右上角的「用戶回饋」',
    '選擇分類，寫下建議或遇到的問題',
    '按「送出回饋」，等候送出成功提示'
  ],()=>[
    box(32,36,262,64)+icon('book',47,52,32,accent)+line(91,65,70)+icon('chat',218,52,33,ink)+tap(235,72),
    box(30,30,53,60)+icon('bulb',43,45,27)+box(94,30,53,60,9,'#3b3b3b','#cccccc')+icon('bug',106,45,28,accent)+tap(124,76)+arrow(161)+box(198,24,100,89)+line(210,42,50)+line(210,56,72)+line(210,70,32)+icon('pen',254,67,27,accent),
    box(42,45,96,45,9,'#eee','none')+icon('send',77,54,26,'#111')+tap(96,69)+arrow(164)+badge('check',242,69)])
  const topics=$('guideTopics'),art=$('guideArt'),dots=$('guideDots')
  const scanModes=$('guideScanModes'),single=$('guideSingle'),deck=$('guideDeck')
  let page=0,start,showDeck=false
  for(const [i,p] of pages.entries()){
    const btn=document.createElement('button')
    btn.type='button'
    btn.setAttribute('aria-label',p.title)
    btn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[p.key]+'"/></svg>'
    btn.onclick=()=>show(i)
    topics.append(btn)
    dots.append(document.createElement('i'))
  }
  function show(i,wholeDeck=false){
    page=(i+pages.length)%pages.length
    showDeck=page===scanPage&&wholeDeck
    scanModes.hidden=page!==scanPage
    single.setAttribute('aria-pressed',String(!showDeck))
    deck.setAttribute('aria-pressed',String(showDeck))
    const current=showDeck?deckGuide:pages[page]
    for(const [n,btn] of Array.from(topics.children).entries()){
      btn.setAttribute('aria-pressed',String(page===n))
      dots.children[n].classList.toggle('selected',page===n)
    }
    $('guideTitle').textContent=pages[page].title
    $('guideSteps').innerHTML=current.paint().map((scene,n)=>
      '<li><span>'+current.steps[n]+'</span><svg aria-hidden="true" viewBox="0 0 326 138" stroke-linecap="round" stroke-linejoin="round">'+scene+'</svg></li>'
    ).join('')
    art.scrollTop=0
    dialog.scrollTop=0
  }
  function move(direction){
    if(page===scanPage){
      if(direction>0&&!showDeck)return show(scanPage,true)
      if(direction<0&&showDeck)return show(scanPage)
    }
    show(page+direction,direction<0)
  }
  single.onclick=()=>show(scanPage)
  deck.onclick=()=>show(scanPage,true)
  // A touch-opened dialog can leave keyboard focus on the first topic after a swipe.
  const trackPointer=e=>dialog.setAttribute('data-input',e.pointerType)
  $('guideBtn').addEventListener('pointerdown',trackPointer)
  dialog.addEventListener('pointerdown',trackPointer)
  $('guideBtn').addEventListener('keydown',()=>dialog.setAttribute('data-input','keyboard'))
  $('guideBtn').onclick=()=>{show(page,showDeck);dialog.showModal()}
  $('guidePrev').onclick=()=>move(-1)
  $('guideNext').onclick=()=>move(1)
  dialog.addEventListener('keydown',e=>{
    dialog.setAttribute('data-input','keyboard')
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return
    e.preventDefault()
    move(e.key==='ArrowLeft'?-1:1)
    const active=page===scanPage?(showDeck?deck:single):topics.children[page]
    active.focus()
  })
  art.onpointerdown=e=>{start=e.isPrimary?[e.clientX,e.clientY,e.pointerId]:null}
  art.onpointercancel=()=>{start=null}
  art.onpointerup=e=>{
    if(!start||start[2]!==e.pointerId)return
    const dx=e.clientX-start[0],dy=e.clientY-start[1]
    start=null
    if(Math.abs(dx)>45&&Math.abs(dx)>1.6*Math.abs(dy))move(dx<0?1:-1)
  }
})()
