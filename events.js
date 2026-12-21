(() => {
  'use strict'
  let data=window.HOLO_EVENTS_DATA
  const get=code=>Object.hasOwn(data.decks,code)?data.decks[code]:null
  function parseCode(input){
    const parsed=window.HoloDeckLog.parse(input)
    return parsed?.region==='jp'?parsed.code:''
  }
  function lookup(code) {
    code=parseCode(code)
    const d=get(code)
    if(!d) return null
    const items=[]
    for(let j=1;j<d.length;j+=2)items.push({file:data.files[d[j]],qty:d[j+1]})
    const title=d[0].trim()
    return {name:(title?title.slice(0,49)+' · ':'Deck Log ')+code,items}
  }
  const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
  const norm=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/[・·\s]/g,'')
  const num=v=>v.toLocaleString('zh-TW')
  const pct=v=>(100*v).toFixed(1)+'%'
  const date=t=>new Date(t).toISOString().slice(0,10)
  const day=86400000
  let latest=Date.parse(data.events[0].date), earliest=Date.parse(data.events.at(-1).date)
  const prefs='— 北海道 青森 岩手 宮城 秋田 山形 福島 茨城 栃木 群馬 埼玉 千葉 東京 神奈川 新潟 富山 石川 福井 山梨 長野 岐阜 靜岡 愛知 三重 滋賀 京都 大阪 兵庫 奈良 和歌山 鳥取 島根 岡山 廣島 山口 德島 香川 愛媛 高知 福岡 佐賀 長崎 熊本 大分 宮崎 鹿兒島 沖繩'.split(' ')
  const tiers={S:'頂級賽事',A:'大型賽事',B:'官方店賽',C:'一般店賽',U:'尚未分級'}
  const byFile=new Map(),byId=new Map(),search=new Map()
  const img=(file,alt='')=>`<img src="${esc(file)}" loading="lazy" alt="${esc(alt)}">`
  const pic=(c,file)=>img(file||c.prints[0].file,c.title)
  const rank=r=>r===1?'冠軍':r===2?'亞軍':'第 '+r+' 名'
  const link=(url,text)=>`<a class="ev-link" href="${url}" target="_blank" rel="noopener noreferrer">${text} ↗</a>`
  const gloss=()=>`<details class="ev-notes"><summary>資料來源與統計方式</summary>
    <p>日本賽事入賞紀錄來自ブシナビ與 Deck Log。收錄 ${date(earliest)} 至 ${date(latest)} 的 ${num(data.events.length)} 場賽事，資料更新於 ${date(Date.parse(data.updated)+8*3600000)}。搜尋和統計均在本機完成。</p>
    <p>正式站與備用站每天上午檢查新賽事。連線時從 GitHub 讀取公開賽事資料，不傳送個人牌組或收藏。離線時顯示最近可用的資料。</p>
    <p>每位入賞者各計 1 筆，團體賽的各隊員分開計算。列表保留沒有牌表的名次，環境統計只計入有公開牌碼的紀錄。主推占比為該主推卡號的入賞筆數除以篩選後入賞總筆數，無法據此推算全部參賽者的使用率或勝率。</p>
    <p>卡片採用率按 Deck Log 牌碼去重，同一卡號的不同版本合計。平均張數僅計入有使用該卡的牌組。聲援分布則計算每副牌的平均張數。近幾天均由最後一場比賽的日期往前計算。</p>
    <p>牌圖依卡號、版本與收錄系列配對。點「加入牌組」可先核對印刷版本與張數，確認後存入「我的牌組」。</p></details>`
  let rows,oshis,el,api,mode,s
  function init() {
    if(rows)return
    for(const c of window.CATALOG.cards){
      byId.set(c.id,c)
      for(const p of c.prints)byFile.set(p.file,c)
      search.set(c.id,norm([c.id,c.title,c.name,...c.keywords].join('|')))
    }
    const os=new Set()
    rows=[]
    for(const e of data.events){
      const detail=norm([e.id,e.series,e.title,e.organizer,prefs[e.pref]].join('|'))
      for(const [r,n,code,team,group] of e.entries){
        const d=get(code)
        const o=d?byFile.get(data.files[d[1]]):null
        if(o)os.add(o.id)
        rows.push({i:rows.length,e,r,n,code,team,group,d,o,t:Date.parse(e.date),detail,term:norm([code,n,team,d?.[0],o&&search.get(o.id)].join('|'))})
      }
    }
    oshis=Array.from(os,id=>byId.get(id)).sort((a,b)=>a.title.localeCompare(b.title,'zh-TW')||a.id.localeCompare(b.id))
  }
  const fresh=meta=>({period:meta?'30':'',min:meta?'16':'',tier:'',rank:'',team:'',oshi:'',query:'',page:1,detail:null,focus:'',event:null,sort:'count',cards:'core',scroll:0})
  const states={tournament:fresh(false),meta:fresh(true)}
  const select=(k,label,options)=>`<label><span>${label}</span><select data-filter="${k}">${options.map(([v,n])=>`<option value="${esc(v)}"${s[k]===v?' selected':''}>${esc(n)}</option>`).join('')}</select></label>`
  function draw(){
    if(s.detail!==null){deck(rows[s.detail]);return}
    const meta=mode==='meta'
    el.innerHTML=`<div class="ev-head"><div><h2>${meta?'環境分析':'大賽牌組'}</h2><span>日本賽事　${date(earliest)} 至 ${date(latest)}</span></div>
      <button class="ev-btn" data-act="cross">${meta?'查閱大賽牌組':'查看環境分析'} →</button></div>
      <div class="ev-filters">
        ${meta?'':`<label class="ev-query"><span>搜尋 · 輸入牌碼或網址後按 Enter 預覽牌組</span><input type="search" data-query placeholder="牌碼、主推、選手、卡號或賽事" value="${esc(s.query)}"></label>`}
        ${select('period','賽事日期',[['','全部期間'],...[14,30,60,90].map(n=>[String(n),'近 '+n+' 天']),...data.months.map(m=>[m,m])])}
        ${select('min','參賽人數',[['','不限人數'],...['8','16','32','64','128'].map(n=>[n,n+' 人以上'])])}
        ${select('tier','賽事等級',[['','全部等級'],...Object.entries(tiers).filter(([k])=>data.events.some(e=>e.tier===k)).map(([k,n])=>[k,k+' · '+n])])}
        ${select('rank','入賞名次',[['','全部名次'],['1','冠軍'],['2','前 2 名'],['4','前 4 名'],['8','前 8 名']])}
        ${select('team','賽制',[['','全部賽制'],['1','個人賽'],['3','三人團體賽']])}
        ${meta?select('sort','主推排序',[['count','入賞筆數'],['wins','冠軍筆數'],['unique','不同牌碼']]):select('oshi','主推卡',[['','全部主推'],...oshis.map(o=>[o.id,o.title+' · '+o.id])])}
        <button class="ev-btn" data-act="clear">重設</button>
      </div>
      <div data-content></div>${gloss()}`
    refresh()
  }
  function period(){
    const p=s.period
    if(!p)return [earliest,latest]
    if(p.includes('-')){
      const [year,month]=p.split('-').map(Number)
      return [Math.max(earliest,Date.UTC(year,month-1,1)),Math.min(latest,Date.UTC(year,month,0))]
    }
    return [latest-(+p-1)*day,latest]
  }
  function refresh(){
    const meta=mode==='meta',code=parseCode(s.query)
    const exact=!meta&&code&&get(code)
    const terms=exact?[]:s.query.split(/\s+/).filter(Boolean).map(norm)
    const [start,end]=period(),prev=start-(end-start+day)
    const list=[],before=[]
    const filters=terms.map(t=>new Set([...search.keys()].filter(id=>search.get(id).includes(t))))
    for(const x of rows){
      const e=x.e
      if(exact&&x.code!==code)continue
      if(x.t>end||x.t<(meta?prev:start)||+s.min>e.players||s.tier&&s.tier!==e.tier||s.team&&+s.team!==e.teamSize||s.rank&&+s.rank<x.r)continue
      if(meta&&!x.d||s.event&&s.event!==e.id||s.oshi&&x.o?.id!==s.oshi)continue
      if(!terms.every((q,i)=>{
        if(x.term.includes(q)||x.detail.includes(q))return true
        if(x.d&&filters[i].size)for(let j=1;j<x.d.length;j+=2)if(filters[i].has(byFile.get(data.files[x.d[j]]).id))return true
        return false
      }))continue
      if(x.t<start)before.push(x)
      else list.push(x)
    }
    const good=list.filter(x=>x.d),codes=new Set(good.map(x=>x.code)),nEvents=new Set(list.map(x=>x.e.id)).size
    const remote=!meta&&!exact&&window.HoloDeckLog.parse(s.query)
    const lookupAction=remote&&window.HoloDeckLog.builtInOnly
      ?`<a class="ev-btn ev-main" href="https://decklog.bushiroad.com/view/${remote.code}" target="_blank" rel="noopener noreferrer">到官方 Deck Log 查看 ↗</a>`
      :'只會向官方 Deck Log 查詢這組牌碼。<button class="ev-btn ev-main" data-official>查詢並預覽牌組</button>'
    el.querySelector('[data-content]').innerHTML=`<div class="ev-summary" role="status">
      <span>${s.event?data.events.find(e=>e.id===s.event).date:date(start)+' 至 '+date(end)}</span><span><b>${num(nEvents)}</b> 場</span><span><b>${num(list.length)}</b> 筆入賞</span>
      <span><b>${num(codes.size)}</b> 組不同牌碼</span>
      ${list.length>good.length?`<span>${list.length-good.length} 筆未提供牌表</span>`:''}
      ${s.event?`<button data-act="unevent">解除單場篩選 ×</button>`:''}</div>
      ${remote&&(!list.length||remote.url)?`<div class="ev-empty">沒有內建的${window.HoloDeckLog.regions[remote.region]}牌碼 ${remote.code}。${lookupAction}</div>`:
        list.length?(meta?analyse(list,prev>=earliest?before:[],prev,start):tournament(list)):'<div class="ev-empty">找不到符合條件的入賞紀錄。<button class="ev-btn" data-act="clear">重設篩選</button></div>'}`
  }
  function row(x){
    const {e,o,d,code,n,r,team,group}=x
    return `<article class="ev-entry">
      <button class="ev-view" data-open="${x.i}" ${d?'':'disabled'}>
      <b class="ev-rank ${r===1?'ev-gold':''}">${rank(r)}${group?`<small>${esc(group)} 組</small>`:''}</b>
      ${o?pic(o,data.files[d[1]]):'<span class="ev-blank"></span>'}
      <span class="ev-ident"><strong>${esc(o?.title||'未提供牌表')}</strong><small>${esc(n)}${team?' · '+esc(team):''}</small></span>
      <span class="ev-mid"><strong>${esc(d?.[0]||'—')}</strong><small>${esc(code)}</small></span>
      <span class="ev-end">${d?'查看 ›':'—'}</span></button>
      ${d?`<button class="ev-btn ev-generate" data-import="${esc(code)}" aria-haspopup="dialog" aria-label="加入牌組 ${esc(code)}">加入牌組</button>`:''}
    </article>`
  }
  function eventName(e){
    return `<span class="ev-level">${esc(e.tier)}</span> ${esc(e.series||e.title)}<small>${e.date} · ${esc(prefs[e.pref])} · ${e.players} 人 · ${e.teamSize===1?'個人賽':'三人團體賽'} · ${esc([...new Set([e.title,e.organizer])].filter(t=>t&&t!==e.series).join(' / '))}</small>`
  }
  function tournament(list){
    const size=s.event?list.length:24,total=Math.ceil(list.length/size)
    s.page=Math.min(s.page,total)
    let last=null,html=''
    for(const x of list.slice((s.page-1)*size,s.page*size)){
      if(last!==x.e){
        if(last)html+='</div>'
        last=x.e
        html+=`<div class="ev-event"><div class="ev-evtitle"><div>${eventName(x.e)}</div>${s.event?'':`<button class="ev-btn" data-event="${x.e.id}">整場名次</button>`}</div>`
      }
      html+=row(x)
    }
    const pager=total<2?'':`<div class="ev-pager"><button class="ev-btn" data-evpage="${s.page-1}" ${s.page===1?'disabled':''}>上一頁</button>
      <label><select aria-label="前往頁碼" data-pageno>${Array.from({length:total},(_,i)=>`<option value="${i+1}" ${i+1===s.page?'selected':''}>${i+1} / ${total}</option>`).join('')}</select></label>
      <button class="ev-btn" data-evpage="${s.page+1}" ${s.page===total?'disabled':''}>下一頁</button></div>`
    return pager+html+'</div>'+pager
  }
  function deck(x){
    const {e,o,d,code,n,r,team,group}=x
    const {items}=lookup(code)
    const blocks=['主推卡','主牌組','聲援牌組'].map((name,i)=>{
      const cards=items.filter(t=>{
        const c=byFile.get(t.file)
        return i===(c.type==='主推卡'?0:c.type==='能量卡'?2:1)
      })
      return `<div class="ev-block"><h3>${name} <span>${cards.reduce((v,a)=>v+a.qty,0)} 張</span></h3><div class="ev-grid">
        ${cards.map(({file,qty})=>{
          const c=byFile.get(file),p=c.prints.find(p=>p.file===file)
          const flag=window.DeckCore.reprintLabel(c,p)
          return `<button class="ev-cell" data-file="${esc(file)}" title="${esc(c.title)} · ${c.id} · ${esc(flag||p.set)} ${esc(p.version)}">
          ${pic(c,file)}<b>×${qty}</b><span>${esc(c.title)}</span><small>${c.id} · ${esc(p.rarity)}</small>${flag?`<small class="reprintText">${esc(flag)}</small>`:''}</button>`
        }).join('')}</div></div>`
    })
    el.innerHTML=`<div class="ev-head"><button class="ev-btn" data-act="back">← 返回${mode==='meta'?'分析':'列表'}</button>
      <button class="ev-btn ev-main" data-import="${code}" aria-haspopup="dialog">加入牌組</button></div>
      <div class="ev-event"><div class="ev-evtitle"><div>${eventName(e)}</div></div>
      <div class="ev-info"><span class="ev-gold">${rank(r)}${group?' · '+esc(group)+' 組':''}</span>
      <h2>${esc(d[0]||o.title)}</h2>
      <p>${esc(n)}${team?' · '+esc(team):''}　${esc(o.title)} · ${o.id}</p>
      ${link('https://decklog.bushiroad.com/view/'+code,'Deck Log '+code)}
      ${items.some(i=>i.file==='cards/hBP01/hSD01-019_C_02.webp')?'<p>公開牌表的 hSD01-019 標為 C_02，圖鑑以 hBP01 收錄的同圖 C_02 顯示。</p>':''}
      ${code==='R641S'?'<p>來源中的 1 張圖片檔名與卡號不符，已按卡號 hBP02-065 配對 HR 版。</p>':''}</div></div>
      <div class="ev-deck"><div>${blocks[0]}${blocks[2]}</div>${blocks[1]}</div>${gloss()}`
  }

  function analyse(list,before,prev,start) {
    const map=new Map(),old=new Map()
    for(const x of before)old.set(x.o.id,(old.get(x.o.id)||0)+1)
    for(const x of list){
      if(!map.has(x.o.id))map.set(x.o.id,{o:x.o,rows:[],codes:new Set(),wins:0})
      const g=map.get(x.o.id)
      g.rows.push(x);g.codes.add(x.code);if(x.r===1)g.wins++
    }
    const groups=[...map.values()]
    const value=g=>s.sort==='wins'?g.wins:s.sort==='unique'?g.codes.size:g.rows.length
    groups.sort((a,b)=>value(b)-value(a)||b.rows.length-a.rows.length||b.wins-a.wins||a.o.id.localeCompare(b.o.id))
    const sel=map.get(s.focus)
    if(sel)return profile(sel,list.length)
    const max=Math.max(...groups.map(g=>g.rows.length))
    return `<div class="ev-event"><div class="ev-info"><h3>主推入賞占比 · ${groups.length} 種</h3>
      <small>以公開牌表的入賞人次計算。點選主推可檢視卡片採用率與實際牌組。${before.length?`增減與上一期（${date(prev)} 至 ${date(start-day)}）比較。`:'沒有完整前期資料時不顯示增減。'}</small></div>
      ${groups.map((g,i)=>{
        const rate=g.rows.length/list.length
        const change=before.length?(rate-(old.get(g.o.id)||0)/before.length)*100:null
        return `<button data-oshi="${g.o.id}" class="ev-stat">
          <span class="ev-index">${i+1}</span>${pic(g.o)}
          <span class="ev-ident"><strong>${esc(g.o.title)}</strong><small>${g.o.id}</small></span>
          <span class="ev-meter"><i style="width:${pct(g.rows.length/max)}"></i></span>
          <span class="ev-pct">${pct(rate)}${change===null?'':`<small class="${change>.05?'ev-up':change<-.05?'ev-down':''}">${change>.05?'+':''}${Math.abs(change)<.05?'0.0':change.toFixed(1)} 個百分點</small>`}</span>
          <span class="ev-n">${num(g.rows.length)} 筆入賞 · 冠軍 ${g.wins}<small>${g.codes.size} 組不同牌碼　›</small></span>
        </button>`
      }).join('')}</div>`
  }
  const tones=['#f5f5f5','#777','#c1c1c1','#525252','#a0a0a0','#dcdcdc']
  const palette={綠:'#6cd58b',藍:'#519ffa',黃:'#ffd865',白:'#e7effa',紫:'#b889ff',紅:'#ff777e'}
  function usage(g){
    const N=g.codes.size
    if(N<10)return `<div class="ev-info">僅有 ${N} 組不同牌碼，未滿 10 組，暫不計算卡片採用率。</div>`
    const tally=new Map(),yells=new Map()
    for(const code of g.codes){
      const d=get(code),seen=new Map()
      for(let i=3;i<d.length;i+=2){
        const file=data.files[d[i]],c=byFile.get(file),qty=d[i+1],id=c.id
        if(c.type==='能量卡'){
          const color=c.colors[0]
          yells.set(color,(yells.get(color)||0)+qty)
          continue
        }
        if(!tally.has(id))tally.set(id,{c,file,total:0,dist:{},decks:0})
        seen.set(id,(seen.get(id)||0)+qty)
      }
      for(const [id,n] of seen){
        const r=tally.get(id);r.total+=n;r.decks++
        r.dist[n]=(r.dist[n]||0)+1
      }
    }
    const all=[...tally.values()].sort((a,b)=>b.decks-a.decks||b.total-a.total)
    const categories={core:[],regular:[],flex:[]}
    for(const a of all)categories[a.decks/N>=.8?'core':a.decks/N>=.4?'regular':'flex'].push(a)
    const names={core:'核心 · 80% 以上',regular:'常用 · 40% 至未滿 80%',flex:'彈性 · 未滿 40%'}
    if(!categories[s.cards].length)s.cards=Object.keys(categories).find(k=>categories[k].length)
    const colors=[...yells.entries()].sort((a,b)=>b[1]-a[1])
    return `<div class="ev-info"><h3>聲援配置 <span>每副平均</span></h3>
      <div class="ev-strip">${colors.map(([,n],i)=>`<i style="width:${pct(n/N/20)};background:${tones[i]}"></i>`).join('')}</div>
      <div class="ev-colors">${colors.map(([c,n],i)=>`<span style="--tone:${tones[i]};color:${palette[c]}">${c}色 ${(n/N).toFixed(2)} 張</span>`).join('')}</div>
      <h3>主牌組採用率</h3><small>以 ${N} 組不同牌碼為分母，相同卡號合併計算。點選卡片查看詳情。</small>
      <div class="ev-pills">${Object.keys(categories).map(k=>`<button class="ev-btn" data-cat="${k}" aria-pressed="${k===s.cards}" ${categories[k].length?'':'disabled'}>${names[k]}（${categories[k].length}）</button>`).join('')}</div>
      <div class="ev-usage">${categories[s.cards].map(a=>{
        const ratio=a.decks/N
        const modal=Object.entries(a.dist).sort((x,y)=>y[1]-x[1])[0][0]
        return `<button data-file="${esc(a.file)}">${pic(a.c,a.file)}
          <span class="ev-ident"><strong>${esc(a.c.title)}</strong><small>${a.c.id} · ${esc(a.c.level||a.c.subtype||a.c.type)}</small>
          <span class="ev-meter"><i style="width:${pct(ratio)}"></i></span>
          <small>平均 ${(a.total/a.decks).toFixed(1)} 張 · 最常放 ${modal} 張</small></span>
          <span class="ev-pct">${pct(ratio)}<small>${a.decks} 副</small></span></button>`
      }).join('')}</div></div>`
  }
  function profile(g,total){
    const choices=g.rows.slice().sort((a,b)=>a.r-b.r||b.t-a.t)
    return `<div class="ev-head"><h2>${esc(g.o.title)} <small>${g.o.id}</small></h2>
      <button class="ev-btn" data-act="ranking">← 主推排行</button></div>
      <div class="ev-event"><div class="ev-evtitle">入賞 ${g.rows.length} 筆 · 占比 ${pct(g.rows.length/total)} · 冠軍 ${g.wins} 筆 · ${g.codes.size} 組不同牌碼</div>
        ${usage(g)}</div>
      <div class="ev-event"><div class="ev-evtitle">入賞牌組精選<button class="ev-btn" data-act="seeall">查看全部 ${g.rows.length} 筆</button></div>
      ${choices.slice(0,6).map(x=>`<div class="ev-stamp">${x.e.date} · ${esc(x.e.series||x.e.title)}</div>`+row(x)).join('')}</div>`
  }
  function top(){el.scrollIntoView({block:'start'})}
  function openPage(n){s.page=+n;refresh();top()}
  function changePage(filtered){
    const next=mode==='meta'?'tournament':'meta'
    if(filtered)states[next]={...fresh(false),period:s.period,min:s.min,rank:s.rank,tier:s.tier,team:s.team,oshi:s.focus}
    api.go(next)
  }
  function click(e){
    const b=e.target.closest('button')
    if(!b||!el.contains(b)||b.disabled)return
    const a=b.dataset
    if(b.hasAttribute('data-official')){api.generate(s.query);return}
    api.cancelRead()
    if(a.file){api.showCard(a.file);return}
    if(a.import){api.generate(a.import);return}
    if(a.evpage){openPage(a.evpage);return}
    if(a.open!==undefined){s.scroll=window.scrollY;s.detail=+a.open;draw();top();return}
    if(a.oshi){s.focus=a.oshi;s.cards='core';s.rankScroll=window.scrollY;refresh();top();return}
    if(a.cat){const y=b.getBoundingClientRect().top;s.cards=a.cat;refresh()
      window.scrollBy(0,el.querySelector('[data-cat="'+s.cards+'"]').getBoundingClientRect().top-y);return}
    if(a.event){
      s.saved={...s,scroll:window.scrollY}
      Object.assign(s,fresh(false),{event:+a.event,saved:s.saved})
      draw();top();return
    }
    if(a.act==='unevent'){s=states[mode]=s.saved||fresh(false);draw();window.scrollTo(0,s.scroll);return}
    if(a.act==='back'){s.detail=null;draw();window.scrollTo(0,s.scroll);return}
    if(a.act==='ranking'){s.focus='';refresh();window.scrollTo(0,s.rankScroll||0);return}
    if(a.act==='clear'){s=states[mode]=fresh(mode==='meta');draw();return}
    if(a.act==='cross'||a.act==='seeall')changePage(a.act==='seeall')
  }
  function render(container,page,host){
    init();el=container;mode=page;api=host;s=states[page]
    el.onclick=click
    el.oninput=e=>{
      if(e.target.hasAttribute('data-query')){api.cancelRead();s.query=e.target.value;s.page=1;refresh()}
    }
    el.onkeydown=e=>{
      if(e.key!=='Enter'||e.isComposing||!e.target.hasAttribute('data-query'))return
      const code=parseCode(e.target.value)
      if(code&&get(code)&&el.querySelector('.ev-generate')){e.preventDefault();api.generate(code)}
      else if(el.querySelector('[data-official]')&&( /\d/.test(s.query)||window.HoloDeckLog.parse(s.query)?.url )){
        e.preventDefault();api.generate(s.query)
      }
    }
    el.onchange=e=>{
      if(e.target.hasAttribute('data-query'))return
      api.cancelRead()
      const k=e.target.dataset.filter
      if(k){s[k]=e.target.value;s.page=1;if(k==='sort')s.focus='';refresh()}
      else if(e.target.hasAttribute('data-pageno'))openPage(e.target.value)
    }
    draw()
  }
  function update(next){
    if(next.updated<=data.updated)return false
    data=window.HOLO_EVENTS_DATA=next
    latest=Date.parse(next.events[0].date)
    earliest=Date.parse(next.events.at(-1).date)
    if(!rows)return true
    // A new result can move every row. Preserve the selected event and its
    // entry offset (ranks may tie, and several people can use the same code).
    const previous=rows
    rows=null
    init()
    for(const view of Object.values(states)){
      if(view.detail===null)continue
      const id=previous[view.detail].e.id
      const offset=view.detail-previous.findIndex(x=>x.e.id===id)
      const start=rows.findIndex(x=>x.e.id===id)
      view.detail=start<0?null:start+offset
    }
    if(el&&!el.hidden&&s.detail===null){
      // Keep the keyboard and any in-progress text composition alive.
      if(el.querySelector('[data-query]')===document.activeElement)refresh()
      else draw()
    }
    return true
  }
  window.HoloEvents={render,lookup,parseCode,update}
})()
