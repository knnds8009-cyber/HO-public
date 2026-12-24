// Public announcements only. Expiration follows calendar dates in Taiwan.
;((root)=>{
  'use strict'
  // Both the home screen and notices open this dialog. Keep its screenshots
  // out of the initial page so link previews cannot pick them as cover art.
  const guide=typeof document!=='undefined'&&document.getElementById('installHelp')
  if(guide&&typeof MutationObserver==='function'){
    function loadGuideImages(){
      if(!guide.open)return
      for(const image of guide.querySelectorAll('img[data-install]')){
        if(!image.hasAttribute('src')||(image.complete&&!image.naturalWidth)){
          image.src='install-'+image.dataset.install+'.png'
        }
      }
    }
    new MutationObserver(loadGuideImages).observe(guide,{attributeFilter:['open']})
    loadGuideImages()
  }
  const day=86400000,offset=8*3600000
  const localDay=ms=>new Date(ms+offset).toISOString().slice(0,10)
  function recent(date,now=Date.now()){
    return date<=localDay(now)&&date>=localDay(now-29*day)
  }
  function entries(posts,category,now=Date.now()){
    return posts.filter(p=>p.category===category&&recent(p.date,now))
      .sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))
  }
  const readKey='holotcg-tw.noticeReads.v1'
  // Store only public IDs. A daily bulletin can arrive after a different
  // day's bulletin, so "read all" must never skip an unseen backfill.
  function readState(host,posts,wasSeen){
    const seen=new Set(),stores=['localStorage','sessionStorage']
    function valid(id){
      if(typeof id!=='string')return false
      if(/^\d{4}-\d\d-\d\d\.\d\d$/.test(id))return recent(id.slice(0,10))
      return /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(id)&&
        Number.isFinite(Date.parse(id))&&recent(localDay(Date.parse(id)))
    }
    function merge(){
      let found=false
      for(const type of stores){
        try{
          const ids=JSON.parse(host[type].getItem(readKey))
          if(!Array.isArray(ids))continue
          found=true
          for(const id of ids)if(valid(id))seen.add(id)
        }catch{} // Private browsing or invalid storage.
      }
      return found
    }
    function save(){
      for(const id of seen)if(!valid(id))seen.delete(id)
      for(const type of stores){
        try{host[type].setItem(readKey,JSON.stringify([...seen]));break}catch{}
      }
    }
    // Persist even an empty migration so a dismissed popup cannot become
    // "read" on the next launch just because it has already popped up.
    if(!merge()){
      for(const id of posts.keys())if(wasSeen(id))seen.add(id)
      save()
    }
    return {
      has:id=>seen.has(id),merge,
      mark(ids){
        merge()
        const changed=[]
        for(const id of ids){
          const post=posts.get(id)
          if(post&&!seen.has(id)&&recent(post.date)){
            seen.add(id)
            changed.push(id)
          }
        }
        if(changed.length)save()
        return changed
      }
    }
  }
  function mount(current,resultsText,{wasSeen,acknowledge}){
    const panel=document.getElementById('noticePanel')
    const list=document.getElementById('noticeList')
    const home=document.getElementById('aboutBtn')
    const all=document.getElementById('noticeReadAll')
    const tabs=[...panel.querySelectorAll('[role=tab]')]
    const posts=new Map()
    for(const post of [...(root.HoloNoticeHistory||[]),current]){
      posts.set(post.id,{...post,date:post.id.slice(0,10)})
    }
    const el=(tag,text)=>{
      const node=document.createElement(tag)
      node.textContent=text
      return node
    }
    // Keep the guide tied to this release when it moves into the archive.
    const install=document.getElementById('installHelp')
    const skip=document.getElementById('skipToInstall')
    if(skip)skip.onclick=()=>{
      const phones=document.getElementById('installPhones')
      phones.querySelector('summary').focus({preventScroll:true})
      install.scrollTop=phones.offsetTop-install.querySelector('.detailBar').offsetHeight
    }
    function guideButton(){
      const button=el('button','查看手機安裝與轉移圖解')
      button.type='button'
      button.className='installWalkthrough'
      button.setAttribute('aria-haspopup','dialog')
      button.setAttribute('aria-controls','installHelp')
      button.onclick=()=>{
        install.showModal()
        install.scrollTop=0
      }
      return button
    }
    if(install?.dataset.notice===current.id){
      const button=guideButton()
      button.id='releaseInstall'
      document.getElementById('releaseDismiss').before(button)
    }
    let selected,signature,midnight
    function indicator(node,unread,label=node){
      node.toggleAttribute('data-unread',unread)
      if(unread)label.setAttribute('aria-label',label.textContent+'，未讀')
      else label.removeAttribute('aria-label')
    }
    function indicators(){
      const categories=new Set()
      for(const post of posts.values()){
        if(!state.has(post.id)&&recent(post.date))categories.add(post.category)
      }
      indicator(home,categories.size>0)
      all.disabled=categories.size===0
      for(const tab of tabs)indicator(tab,categories.has(tab.dataset.category))
      for(const row of list.querySelectorAll('details')){
        indicator(row,!state.has(row.dataset.id),row.firstElementChild)
      }
    }
    function read(ids){
      for(const id of state.mark(ids))acknowledge(id)
      indicators()
    }
    function show(tab,reset=false){
      const rows=entries([...posts.values()],tab.dataset.category)
      const next=tab.id+'|'+rows.map(r=>r.id).join('|')
      if(next===signature)return
      const expanded=new Set([...list.querySelectorAll('details[open]')].map(d=>d.dataset.id))
      const focused=document.activeElement?.closest('#noticeList details')?.dataset.id
      const scroll=list.scrollTop
      signature=next
      selected=tab
      for(const t of tabs){
        t.setAttribute('aria-selected',String(t===tab))
        t.tabIndex=t===tab?0:-1
      }
      list.setAttribute('aria-labelledby',tab.id)
      const content=document.createDocumentFragment()
      let date,restore
      for(const post of rows){
        if(post.date!==date){
          date=post.date
          const stamp=el('time',date.replaceAll('-','.'))
          stamp.dateTime=date
          content.append(stamp)
        }
        const row=el('details',''),title=el('summary',post.title)
        row.dataset.id=post.id
        row.open=reset?post===rows[0]&&state.has(post.id):expanded.has(post.id)
        row.append(title,el('p',post.summary))
        indicator(row,!state.has(post.id),title)
        row.ontoggle=()=>{if(row.open&&!state.has(post.id))read([post.id])}
        if(post.detailTitle)row.append(el('strong',post.detailTitle))
        if(post.detail)row.append(el('p',post.detail))
        if(install?.dataset.notice===post.id)row.append(guideButton())
        if(post.id===focused)restore=title
        content.append(row)
      }
      if(!rows.length)content.append(el('p','目前沒有這類通知。'))
      list.replaceChildren(content)
      list.scrollTop=reset?0:scroll
      restore?.focus({preventScroll:true})
    }
    tabs.forEach((tab,i)=>{
      tab.onclick=()=>show(tab,true)
      tab.onkeydown=e=>{
        const n=tabs.length
        const target={ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,Home:0,End:n-1}[e.key]
        if(!Number.isInteger(target))return
        e.preventDefault()
        tabs[target].focus()
        show(tabs[target],true)
      }
    })
    function collect(records){
      for(const record of records){
        const {updated,today,title,summary}=resultsText(record)
        posts.set(updated,{id:updated,date:today,category:'event',title:'大賽牌組'+title,summary,
          detailTitle:'查看入賞牌表',detail:'到「大賽牌組」點選名次查看牌表，或切換「環境分析」比較主推的入賞占比。'})
      }
    }
    collect(root.HoloTournamentNotices||[])
    const state=readState(root,posts,wasSeen)
    all.onclick=()=>read(posts.keys())
    function add(records){
      collect(records)
      refresh()
    }
    function render(){
      state.merge()
      indicators()
      const first=tabs.find(tab=>tab.hasAttribute('data-unread'))||selected||
        tabs.find(tab=>entries([...posts.values()],tab.dataset.category).length)||tabs[0]
      show(first,first!==selected)
    }
    function refresh(){
      indicators()
      if(selected&&panel.closest('dialog').open&&!panel.hidden)show(selected)
      clearTimeout(midnight)
      midnight=setTimeout(refresh,day-((Date.now()+offset)%day)+100)
    }
    root.addEventListener('storage',e=>{
      if(e.key===readKey){state.merge();refresh()}
    })
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden){state.merge();refresh()}
    })
    refresh()
    return {render,add,read}
  }
  root.HoloNotices={mount,recent,entries,readState}
})(typeof window==='undefined'?module.exports:window)
