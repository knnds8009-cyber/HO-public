(function hand(){
  'use strict';
  // Keep multiple matches on a single copy together. Each bucket is one
  // disjoint intersection of the criteria, weighted by combinations.
  function odds(groups, draws, goals) {
    const buckets = Array.from(groups, ([mask,n])=>({mask,n})).sort((a,b)=>a.n-b.n);
    const total = buckets.reduce((n,g)=>n+g.n,0);
    if (draws > total || draws < 0) return 0;
    const cache = new Map(),memo=new Map();
    function choose(n,k) {
      if(k<0||k>n) return 0;
      k=Math.min(k,n-k);
      const key=n*10000+k;
      if(cache.has(key)) return cache.get(key);
      let v=1;
      for(let j=1;j<=k;j++) v=v*(n+1-j)/j;
      cache.set(key,v);
      return v;
    }
    function count(i,left,n,need) {
      if(need.every(v=>v===0)) return choose(n,left);
      if(!left||need.some(v=>v>left)) return 0;
      const key=[i,left,...need].join(':');
      if(memo.has(key)) return memo.get(key);
      const group=buckets[i],rest=n-group.n;
      let ways=0;
      for(let m=Math.max(0,left-rest);m<=Math.min(group.n,left);m++) {
        const next=need.map((v,j)=>(group.mask & (1<<j)) ? Math.max(0,v-m) : v);
        ways+=choose(group.n,m)*count(i+1,left-m,rest,next);
      }
      memo.set(key,ways);
      return ways;
    }
    return Math.min(1,count(0,draws,total,goals)/choose(total,draws));
  }
  function draw(pool) {
    const cards=pool.slice(),n=Math.min(7,cards.length);
    for(let i=0;i<n;i++) {
      const j=i+Math.floor(Math.random()*(cards.length-i));
      [cards[i],cards[j]]=[cards[j],cards[i]];
    }
    return cards.slice(0,n);
  }
  const debut=x=>x.card.level==='Debut';
  function getPool(deck,catalog) {
    const byFile=new Map();
    for(const c of catalog.cards) {
      if(c.type==='成員卡'||c.type==='支援卡') for(const p of c.prints) byFile.set(p.file,c);
    }
    const pool=[];
    for(const {file,qty} of deck.items) {
      const card=byFile.get(file);
      if(!card||!Number.isSafeInteger(+qty)) continue;
      for(let i=0;i<qty;i++) pool.push({file,card});
    }
    return pool;
  }
  function values(c,kind) {
    switch(kind) {
      case 'level': return c.level?[c.level]:[];
      case 'id': return [c.id];
      case 'title': return [c.title];
      case 'tag': return c.tags;
      case 'color': return c.colors.filter(x=>x!=='無');
      case 'type': return [c.type,c.subtype,c.limited?'LIMITED':''].filter(Boolean);
    }
  }
  function query(pool,draws,conditions) {
    const counts=conditions.map(()=>0), groups=new Map();
    for(const {card} of pool) {
      let mask=0;
      conditions.forEach(({kind,value},i)=>{
        if(values(card,kind).includes(value)) {
          counts[i]++;
          mask|=1<<i;
        }
      });
      groups.set(mask,(groups.get(mask)||0)+1);
    }
    return {counts,p:odds(groups,draws,conditions.map(c=>c.need))};
  }
  function pct(p) {
    if(p<=0) return '0%';
    if(p>=1-1e-14) return '100%';
    if(p<.0001) return '<0.01%';
    if(p>.9999) return '>99.99%';
    return (p*100).toFixed(2)+'%';
  }
  const node=(tag,cls='',text='')=>{
    const e=document.createElement(tag);
    if(cls) e.className='hh-'+cls;
    if(text!=='') e.textContent=text;
    return e;
  };
  function button(label,action,cls='btn') {
    const b=node('button',cls,label);
    b.type='button';
    b.onclick=action;
    return b;
  }
  const link=(label,url)=>{
    const a=node('a','',label+' ↗');
    a.href=url;a.target='_blank';a.rel='noopener';
    return a;
  };
  const levelRule=need=>({kind:'level',value:'Debut',need});
  let active=null;
  function open(view,deck,api) {
    if(active?.open) active.close();
    const pool=getPool(deck,window.CATALOG),size=pool.length,sample=Math.min(size,7);
    const totalDebut=pool.filter(debut).length;
    const dlg=active=node('dialog','dialog');
    dlg.setAttribute('aria-label','起手測試與機率');
    const bar=node('div','bar'), tabs=node('div','tabs');
    const testTab=button('起手測試',()=>tab('test'),'tab');
    const oddsTab=button('起手機率',()=>tab('odds'),'tab');
    const close=button('×',()=>dlg.close(),'close');
    close.setAttribute('aria-label','關閉起手工具');
    tabs.append(testTab,oddsTab);
    bar.append(tabs,close);
    const main=node('div','main'),info=node('div','info'),panel=node('div');
    info.append(node('strong','name',deck.name||'未命名牌組'),node('span','',`主牌組 ${size} 張 · Debut ${totalDebut} 張`));
    main.append(info);
    if(!size) {
      main.append(node('p','empty','請先在主牌組中加入成員卡或支援卡。主推卡與能量卡不列入抽牌。'));
    } else {
      if(size!==50) main.append(node('div','alert',`預覽模式 · 主牌組需為 50 張。目前以 ${size} 張計算${size<7?'，測試時將抽出全部卡片':''}。`));
      if(!totalDebut) main.append(node('div','alert','主牌組沒有 Debut 成員，無法選出中央成員。請加入至少 1 張 Debut。'));
      main.append(panel);
      const rules=node('details','rules');
      rules.append(node('summary','','起手與重抽規則'),
        node('p','','從主牌組抽 7 張。首次可以把整手洗回再抽 7 張，沒有 Debut 則必須重抽。首次重抽不用將牌置底。'),
        node('p','','重抽後仍沒有 Debut，須公開手牌，全部洗回再抽 7 張。最多額外重抽 6 次，第 6 次仍沒有 Debut 就敗北。'),
        node('p','','先選 1 張 Debut 放到中央，再依額外重抽次數，從手牌選同樣張數依序放到牌組底。接著可將至多 5 張 Debut 或 Spot 放到後備位置。測試到此結束，不結算卡片效果。'),
        link('官方綜合規則 6.2.1','https://hololive-official-cardgame.com/wp-content/themes/tcg/assets/img/rule/whole_rule_ver1100.pdf#page=9'),
        document.createTextNode('　'),link('官方問答 Q119–124','https://hololive-official-cardgame.com/rules/question/faq/'));
      main.append(rules);
    }
    dlg.append(bar,main);
    dlg.addEventListener('close',()=>{if(active===dlg) active=null;dlg.remove()},{once:true});
    dlg.addEventListener('click',e=>{
      if(e.target!==dlg) return;
      const r=dlg.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) dlg.close();
    });
    const base=query(pool,sample,[levelRule(1)]).p;
    let state,trials=0,hits=0,draws=sample,conditions=[levelRule(1)];
    function tab(mode) {
      const test=mode!=='odds';
      testTab.setAttribute('aria-pressed',test);
      oddsTab.setAttribute('aria-pressed',!test);
      if(!size) return;
      if(!test) renderOdds();
      else if(state) renderHand();
      else deal(0);
      dlg.scrollTop=0;
    }
    function deal(redraws) {
      const cards=draw(pool),count=cards.filter(debut).length;
      if(!redraws) { trials++; if(count) hits++; }
      state={cards,count,redraws,cost:Math.max(0,redraws-1),center:-1,bottom:[],back:[],phase:'draw'};
      renderHand();
    }
    function renderHand() {
      const s=state, {cards,count,redraws,cost,center,bottom,back,phase}=s;
      const failed=!count && redraws===7;
      const locked=phase==='done',fresh=phase==='draw';
      const head=node('div','heading');
      const title=locked?'起手完成':phase==='center'?'選擇中央成員':phase==='bottom'?'選擇置底卡片':phase==='back'?'安排後備成員':
        failed?'沒有 Debut，本局敗北':redraws>1?`額外重抽 ${cost} / 6`:redraws===1?'首次重抽':`起手 ${cards.length} 張`;
      head.setAttribute('role','status');
      head.append(node('h2','',title),node('span','count',locked?`手牌 ${cards.length-1-bottom.length-back.length} 張`:`Debut ${count} 張`));
      const grid=node('div','cards');
      function advance(to) {s.phase=to;renderHand()}
      function toggle(group,i) {
        const j=group.indexOf(i);
        if(j<0) group.push(i); else group.splice(j,1);
        renderHand();
      }
      function setCenter(i) {s.center=i;advance(cost?'bottom':'back')}
      cards.forEach((x,i)=>{
        const c=x.card, cell=node('div','cell');
        const face=button('',()=>api.showCard(x.file),'face'), img=node('img');
        img.src=x.file;img.alt=`${c.title} ${c.id}，查看詳情`;face.append(img);
        const name=node('span','cardname',c.title);
        name.title=`${c.id} ${c.title}`;
        cell.append(face,name);
        const isCenter=i===center, rank=bottom.indexOf(i), reserve=back.includes(i);
        const marked=isCenter||rank>=0||reserve;
        if(marked||debut(x)&&fresh) cell.classList.add('hh-mark');
        let pick;
        if(phase==='center'&&debut(x)) pick=button('選為中央',()=>setCenter(i),'pick');
        if(phase==='bottom'&&!isCenter) {
          pick=button(rank>=0?`置底 ${rank+1}`:'選擇置底',()=>toggle(bottom,i),'pick');
          pick.disabled=rank<0 && bottom.length===cost;
        }
        if(phase==='back'&&!isCenter&&rank<0&&(debut(x)||c.level==='Spot')) {
          pick=button(reserve?'取消後備':'放到後備',()=>toggle(back,i),'pick');
          pick.disabled=!reserve&&back.length===5;
        }
        const label=isCenter?'中央':rank>=0?`置底 ${rank+1}`:reserve?'後備':locked?'手牌':(c.level||c.subtype||c.type);
        if(pick) pick.setAttribute('aria-label',`${pick.textContent} · 第 ${i+1} 張 ${c.title}`);
        cell.append(pick||node('span','kind',label));
        grid.append(cell);
      });
      const actions=node('div','buttons'), next=(label,cb)=>button(label,cb,'primary');
      let note;
      if(size<7||!totalDebut) {
        note='僅供查看目前牌組。起手測試需要至少 7 張主牌組卡片及 1 張 Debut。';
      } else if(locked) {
        note=`中央 1 張，後備 ${back.length} 張，已置底 ${bottom.length} 張。`;
      } else if(fresh) {
        if(!failed && (!count||!redraws)) {
          const label=redraws?'公開並強制重抽':count?'整手重抽':'強制重抽';
          actions.append(button(label,()=>deal(redraws+1),count?'btn':'primary'));
        }
        if(count) actions.append(next('保留手牌',()=>count===1?setCenter(cards.findIndex(debut)):advance('center')));
        note=failed?'已額外重抽 6 次，依規則本局結束。':!count?redraws?'手牌中沒有 Debut，須公開後洗回，再抽 7 張。':'手牌中沒有 Debut，須洗回並重抽 7 張。':
          !redraws?'可保留這手牌，或全部洗回重抽 1 次。':cost?`選定中央成員後，需將 ${cost} 張手牌放回牌組底。`:'已抽到 Debut，須保留這手牌。';
      } else if(phase==='center') note='選擇 1 張 Debut 放到中央位置。';
      else if(phase==='bottom') {
        note=`依序選取 ${cost} 張手牌置底，最後選的牌在最下方。再次點選可取消。`;
        const confirm=next(`確定置底 ${bottom.length} / ${cost}`,()=>advance('back'));
        confirm.disabled=bottom.length!==cost;
        actions.append(confirm);
      } else {
        note=`可將 Debut 或 Spot 放到後備位置（${back.length} / 5），也可以不放。`;
        actions.append(next('完成起手',()=>advance('done')));
      }
      if(!fresh&&phase!=='center') actions.prepend(button('重選位置',()=>{
        s.center=-1;s.bottom=[];s.back=[];advance('center');
      }));
      actions.append(button('重新抽手',()=>deal(0),locked||failed?'primary':'btn'));
      const stats=node('div','stats',`本次首抽有 Debut ${hits} / ${trials} 局　·　首抽理論機率 ${pct(base)}`);
      panel.replaceChildren(head,grid,node('p','note',note),actions,stats);
    }
    function renderOdds() {
      const names={level:'開花等級',id:'指定卡號',title:'卡名',color:'顏色',tag:'標籤',type:'卡片類別'};
      const opts={};
      for(const k in names) {
        const optsMap=new Map();
        for(const {card} of pool) for(const v of values(card,k)) {
          const label=k==='id'?`${card.id} ${card.title}`:k==='tag'?'#'+v:v;
          optsMap.set(v,label);
        }
        if(k==='level') optsMap.set('Debut','Debut');
        opts[k]=[...optsMap].sort((a,b)=>a[0].localeCompare(b[0],'zh-TW'));
      }
      function select(choices,value,aria,cb) {
        const e=node('select');
        e.setAttribute('aria-label',aria);
        for(const [v,label] of choices) e.add(new Option(label,v));
        e.value=value;
        e.onchange=()=>cb(e.value);
        return e;
      }
      function number(v,aria,cb) {
        const e=node('input');
        e.type='number';e.inputMode='numeric';e.min=1;e.max=size;e.value=v;
        e.setAttribute('aria-label',aria);
        e.oninput=()=>{
          if(e.value==='') return;
          e.value=Math.min(size,Math.max(1,Math.floor(+e.value)));
          cb(+e.value);update();
        };
        e.onchange=()=>{if(!e.value){e.value=1;e.oninput()}};
        return e;
      }
      const heading=node('div','heading');
      const drawLabel=node('label','inline','抽');
      drawLabel.append(number(draws,'抽牌張數',v=>draws=v),'張');
      heading.append(node('h2','','抽牌條件'),drawLabel);
      const edit=node('div','edit'),counts=[];
      const result=node('div','result');
      result.setAttribute('role','status');
      conditions.forEach((c,i)=>{
        const row=node('div','condition');
        const qty=node('label','inline','至少');
        qty.append(number(c.need,`條件 ${i+1} 至少張數`,v=>c.need=v),'張');
        const kind=select(Object.entries(names).filter(([k])=>opts[k].length),c.kind,`條件 ${i+1} 類別`,k=>{
          c.kind=k;c.value=opts[k][0][0];renderOdds();
        });
        const val=select(opts[c.kind],c.value,`條件 ${i+1} 目標`,v=>{c.value=v;update()});
        val.className='hh-target';
        const remove=button('×',()=>{conditions.splice(i,1);renderOdds()},'remove');
        remove.setAttribute('aria-label',`移除條件 ${i+1}`);
        counts[i]=node('span','small');
        row.append(qty,kind,val,counts[i]);
        if(conditions.length>1) row.append(remove);
        edit.append(row);
      });
      if(conditions.length<3) edit.append(button('＋ 新增條件',()=>{
        const k=opts.tag.length&&!conditions.some(c=>c.kind==='tag')?'tag':'id';
        conditions.push({kind:k,value:opts[k][0][0],need:1});renderOdds();
      },'add'));
      function update() {
        const {counts:ns,p}=query(pool,draws,conditions);
        counts.forEach((el,i)=>{
          el.textContent=`共 ${ns[i]} 張`;
          el.classList.toggle('hh-low',ns[i]<conditions[i].need||conditions[i].need>draws);
        });
        const rate=node('div','rate');
        rate.append(node('strong','',pct(p)),node('span','',`抽 ${draws} 張，${conditions.length>1?'全部條件同時成立':'符合條件'}的機率`));
        const track=node('div','track'),fill=node('div');
        fill.style.width=`${100*p}%`;
        track.append(fill);
        result.replaceChildren(rate,track);
        if(draws===7) {
          result.append(node('div','small',`若未達標就整手洗回重抽 1 次，兩手至少一手達標的機率為 ${pct(p*(2-p))}。`));
        }
      }
      update();
      const presets=node('div','buttons');
      for(const [label,n,d] of [['起手 1 張以上 Debut',7,1],['起手 2 張以上 Debut',7,2],['前 10 張有 Debut',10,1]]) {
        const b=button(label,()=>{draws=n;conditions=[levelRule(d)];renderOdds()},'preset');
        b.disabled=n>size;
        presets.append(b);
      }
      panel.replaceChildren(heading,edit,result,presets);
      if(size>=7) panel.append(node('div','stats',`首抽有 Debut ${pct(base)}　·　僅在無 Debut 時重抽，須額外重抽的機率為 ${pct((1-base)**2)}。`));
      panel.append(node('div','stats','按主牌組的實際張數計算不放回抽樣的組合機率。同卡號的各版本合計，同一張牌可同時符合多項條件。結果只看抽到的牌，不計強制重抽、置底或卡片效果。'));
    }
    tab(view);
    document.body.append(dlg);
    dlg.showModal();
  }
  window.HoloHand={open};
})();
