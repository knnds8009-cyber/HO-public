// Public announcements only. Expiration follows calendar dates in Taiwan.
;((root)=>{
  'use strict'
  const day=86400000,offset=8*3600000
  const localDay=ms=>new Date(ms+offset).toISOString().slice(0,10)
  function recent(date,now=Date.now()){
    return date<=localDay(now)&&date>=localDay(now-29*day)
  }
  function entries(posts,category,now=Date.now()){
    return posts.filter(p=>p.category===category&&recent(p.date,now))
      .sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))
  }
  function mount(current,resultsText){
    const panel=document.getElementById('noticePanel')
    const list=document.getElementById('noticeList')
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
    let selected,signature,midnight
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
        row.open=reset?post===rows[0]:expanded.has(post.id)
        row.append(title,el('p',post.summary))
        if(post.detailTitle)row.append(el('strong',post.detailTitle))
        if(post.detail)row.append(el('p',post.detail))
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
    function add(records){
      for(const record of records){
        const {updated,today,title,summary}=resultsText(record)
        posts.set(updated,{id:updated,date:today,category:'event',title:'大賽牌組'+title,summary,
          detailTitle:'查看入賞牌表',detail:'到「大賽牌組」點選名次查看牌表，或切換「環境分析」比較主推的入賞占比。'})
      }
      if(selected&&panel.closest('dialog').open&&!panel.hidden)show(selected)
    }
    add(root.HoloTournamentNotices||[])
    function render(){
      const first=selected||tabs.find(tab=>entries([...posts.values()],tab.dataset.category).length)||tabs[0]
      show(first,!selected)
      clearTimeout(midnight)
      midnight=setTimeout(()=>{
        if(panel.closest('dialog').open&&!panel.hidden)render()
      },day-((Date.now()+offset)%day)+100)
    }
    return {render,add}
  }
  root.HoloNotices={mount,recent,entries}
})(typeof window==='undefined'?module.exports:window)
