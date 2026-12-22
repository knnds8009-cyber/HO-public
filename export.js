(() => {
  'use strict'
  const scriptURL = document.currentScript?.src || document.baseURI
  const cacheURL = new URL('export-images.js?v=12', scriptURL).href
  const teal = '#67e5d1', white = '#f4f8ff', muted = '#adc1da'
  const inks = ['#ffce77', teal, '#91afff', '#c1a1ff']
  const accent = '#f0f0f0'
  const markers = ['#cdcdcd', accent, '#9b9b9b', '#b2b2b2']
  const face = 'system-ui, "Segoe UI", "Microsoft JhengHei", "PingFang TC", sans-serif'
  const types = ['主推卡', '成員卡', '支援卡', '能量卡']
  const imageWidth = 210, imageHeight = 294, pitch = 230, row = 374, pad = 50
  let cacheLoading, printMap

  function localImages() {
    if (window.HoloExportImages) return Promise.resolve(window.HoloExportImages)
    if (!cacheLoading) {
      cacheLoading = new Promise((resolve, reject) => {
        const tag = document.createElement('script')
        tag.src = cacheURL
        tag.async = true
        const done = () => {
          tag.remove()
          if (window.HoloExportImages) resolve(window.HoloExportImages)
          else reject(new Error('離線縮圖無法載入，請確認 export-images.js 與網頁放在同一資料夾。'))
        }
        tag.onload = tag.onerror = done
        document.head.appendChild(tag)
      }).catch(err => { cacheLoading = null; throw err })
    }
    return cacheLoading
  }

  function prepare(deck) {
    if (!printMap) {
      printMap = new Map()
      for (const c of window.CATALOG.cards) {
        for (const p of c.prints) printMap.set(p.file, {c, p})
      }
    }
    const cards = new Map(), counts = [0, 0, 0, 0]
    for (const {file, qty} of deck.items) {
      const count = Number(qty)
      if (!count) continue
      const entry = printMap.get(file)
      if (!entry || !Number.isSafeInteger(count) || count < 0) {
        throw new Error('有卡片版本或數量無法辨識，請檢查牌組。')
      }
      if (!cards.has(file)) cards.set(file, {...entry, qty: 0})
      cards.get(file).qty += count
      counts[types.indexOf(entry.c.type)] += count
    }
    const entries = [...cards.values()]
    if (!entries.length) throw new Error('請先加入卡片再匯出。')
    const name = String(deck.name || '').trim().replace(/\s+/g, ' ') || '未命名牌組'
    const leaders = entries.filter(x => x.c.type === '主推卡')
    const main = entries.filter(x => x.c.type === '成員卡' || x.c.type === '支援卡')
    const energy = entries.filter(x => x.c.type === '能量卡')
    const groups = []
    if (leaders.length > 1) groups.push(['主推卡', leaders, 0])
    if (main.length) groups.push(['主牌組', main, 1])
    if (energy.length) groups.push(['能量牌組', energy, 3])
    return {name, entries, counts, groups, leader: leaders.length === 1 ? leaders[0] : null}
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image()
      image.decoding = 'async'
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('卡圖載入失敗，請確認已完整解壓縮卡表。'))
      image.src = src
    })
  }

  // Keep modules square and pixel-aligned, with four quiet modules on each side.
  function paintQR(ctx,qr,x,y,side,scale=1) {
    const n=qr.length, pixels=Math.round(side*scale), left=Math.round(x*scale), top=Math.round(y*scale)
    const unit=Math.floor(pixels/(n+8)), inset=Math.floor((pixels-unit*n)/2)
    ctx.save()
    ctx.setTransform(1,0,0,1,0,0)
    ctx.fillStyle='#fff'
    ctx.fillRect(left,top,pixels,pixels)
    ctx.fillStyle='#000'
    for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(qr[r][c]){
      ctx.fillRect(left+inset+c*unit,top+inset+r*unit,unit,unit)
    }
    ctx.restore()
  }

  function deckMatrix(code) {
    const qr=window.DeckQR
    return qr.matrix(qr.compact ? qr.compact(code) : code)
  }

  function qrCanvas(code) {
    const qr=deckMatrix(code)
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=(qr.length+8)*7
    canvas.setAttribute('aria-label','牌組分享 QR 碼')
    paintQR(canvas.getContext('2d'),qr,0,0,canvas.width)
    return canvas
  }

  function drawGrid({entries,qr}) {
    const sections = [
      entries.filter(item => item.c.type === '主推卡'),
      entries.filter(item => item.c.type === '成員卡' || item.c.type === '支援卡'),
      entries.filter(item => item.c.type === '能量卡')
    ].filter(items => items.length)
    const columns = Math.min(9, Math.max(4, ...sections.map(items => items.length)))
    // Match the scanner's row proportions and leave clear gutters between cards.
    const w = 200, h = 280, gapX = 12, gapY = 10, margin = 52
    const divider = 8, inset = 17, navy = '#22315a'
    const width = 2 * margin + columns * (w + gapX) - gapX
    const hasLeader=sections[0][0].c.type==='主推卡'
    const extra=qr?Math.max(52,(qr.length+8)*3-300):0
    const codeRow=(qr&&!hasLeader?h+gapY:0)+extra
    const height = 2 * margin + codeRow + (sections.length - 1) * (2 * inset + divider) +
      sections.reduce((sum, items) => sum + Math.ceil(items.length / columns) * (h + gapY) - gapY, 0)
    const scale = Math.min(1, 4096 / height, Math.sqrt(12000000 / (width * height)))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const ctx = canvas.getContext('2d', {alpha:false})
    if (!ctx) throw new Error('目前的瀏覽器無法產生圖片。')
    ctx.scale(scale, scale)
    ctx.imageSmoothingQuality = 'high'
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
    ctx.strokeStyle = navy
    ctx.lineWidth = divider
    ctx.beginPath()
    if (ctx.roundRect) ctx.roundRect(10, 10, width - 20, height - 20, 50)
    else ctx.rect(10, 10, width - 20, height - 20)
    ctx.stroke()
    if(qr)paintQR(ctx,qr,width-margin-300-extra,margin-10,300+extra,scale)
    // Monospaced numerals keep the "1" foot and spacing legible when rescanned.
    ctx.font = 'bold 48px Consolas, Menlo, "DejaVu Sans Mono", monospace'
    ctx.textAlign = 'center'
    let top = margin + codeRow
    for (const items of sections) {
      if (top > margin + codeRow) {
        ctx.fillStyle = navy
        ctx.fillRect(margin, top + inset, width - 2 * margin, divider)
        top += 2 * inset + divider
      }
      items.forEach((item, i) => {
        const x = margin + (i % columns) * (w + gapX)
        const y = top + Math.floor(i / columns) * (h + gapY) - (item.c.type==='主推卡'?Math.floor(extra/2):0)
        ctx.drawImage(item.img, x, y, w, h)
        if (item.c.type === '主推卡' && item.qty === 1) return
        const label = String(item.qty)
        const badge = label.length === 1 ? 56 : 76
        ctx.fillStyle = '#000'
        ctx.fillRect(x + w - badge, y + h - 48, badge, 48)
        ctx.fillStyle = '#fff'
        ctx.fillText(label, x + w - badge / 2, y + h - 8, badge - 12)
      })
      top += Math.ceil(items.length / columns) * (h + gapY) - gapY
    }
    return canvas
  }

  function drawDeck({name, counts, groups, leader, qr}) {
    const columns = Math.min(8, Math.max(5, ...groups.map(g => g[1].length)))
    const width = columns * pitch - (pitch - imageWidth) + 2 * pad
    const header = leader||qr ? 382 : 312
    const height = header + groups.reduce((v, [,cards]) => v + 78 + Math.ceil(cards.length / columns) * row, 0) + 84
    // Keep the bitmap inside common mobile canvas limits, including long lists of unique prints.
    const scale = Math.min(1, 4096 / height, Math.sqrt(12500000 / (width * height)))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const ctx = canvas.getContext('2d', {alpha: false})
    if (!ctx) throw new Error('目前的瀏覽器無法產生圖片。')
    ctx.scale(scale, scale)
    ctx.imageSmoothingQuality = 'high'
    ctx.textBaseline = 'middle'
    const rect = (x,y,w,h,r) => {
      ctx.beginPath()
      if (ctx.roundRect) ctx.roundRect(x,y,w,h,r)
      else ctx.rect(x,y,w,h)
    }
    const box = (x,y,w,h,r,color) => {
      rect(x,y,w,h,r)
      ctx.fillStyle = color
      ctx.fill()
    }
    const label = (s,x,y,size,color,weight=600,align='left',max=width) => {
      ctx.font = weight+' '+size+'px '+face
      ctx.textAlign = align
      ctx.fillStyle = color
      ctx.fillText(s,x,y,max)
      return Math.min(max,ctx.measureText(s).width)
    }
    const printLabel = ({c,p}) => {
      const set = p.set === 'energy' || c.id.startsWith(p.set+'-') ? '' : (window.DeckCore.reprintLabel(c,p)||p.set)+' · '
      return c.id+' · '+set+(p.version || p.rarity)
    }
    const card = (item,x,y,info=true) => {
      ctx.save()
      rect(x,y,imageWidth,imageHeight,13)
      ctx.clip()
      ctx.drawImage(item.img,x,y,imageWidth,imageHeight)
      ctx.restore()
      rect(x,y,imageWidth,imageHeight,13)
      ctx.strokeStyle = '#ffffff30'
      ctx.lineWidth = 1.5
      ctx.stroke()
      const qty = '×'+item.qty
      const badgeWidth = Math.min(imageWidth-8, 53+19*(qty.length-1))
      const bx = x+imageWidth-badgeWidth-4, by = y+imageHeight-48
      box(bx-3,by-3,badgeWidth+6,50,13,'#101010')
      box(bx,by,badgeWidth,44,10,accent)
      label(qty,bx+badgeWidth/2,by+21,31,'#091c29',800,'center',badgeWidth-8)
      if (info) {
        label(item.c.title,x+imageWidth/2,y+316,22,white,600,'center',imageWidth)
        label(printLabel(item),x+imageWidth/2,y+344,18,muted,500,'center',imageWidth)
      }
    }

    box(0,0,width,height,0,'#0b0b0b')
    const wash = ctx.createLinearGradient(0,0,width,header)
    wash.addColorStop(0,'#181818')
    wash.addColorStop(.58,'#222')
    wash.addColorStop(1,'#303030')
    box(0,0,width,header,0,wash)
    box(0,0,width,7,0,accent)
    ctx.save()
    rect(0,7,width,header-7,0)
    ctx.clip()
    // A quiet fan of card outlines echoes the app mark.
    ctx.translate(width-120, header+30)
    ctx.strokeStyle = '#ffffff27'
    ctx.lineWidth = 3
    for (let i = -2; i <= 2; i++) {
      ctx.save()
      ctx.rotate(i*.24+.2)
      rect(-118,-310,235,337,21)
      ctx.stroke()
      ctx.restore()
    }
    ctx.restore()
    const x = leader ? pad + imageWidth + 46 : pad
    const top = leader ? 74 : 58
    if (leader) card(leader,pad,44,false)
    ctx.save()
    ctx.translate(x,top-23)
    ctx.fillStyle = '#999'
    ctx.fill(new Path2D('M4 11 23 2l15 8-6 4-9-5-13 6v15l-6 3z'))
    ctx.fillStyle = accent
    ctx.fill(new Path2D('M13 18l10-5 16 9-1 12-15 8-10-6z'))
    ctx.fillStyle = '#222'
    ctx.fill(new Path2D('M23 18l10 6v7l-10 6z'))
    ctx.fillStyle = '#fff'
    ctx.fill(new Path2D('M35 2q0 9 9 9-9 0-9 9 0-9-9-9 9 0 9-9'))
    ctx.restore()
    const brand = label('Holo',x+55,top,30,white,700)
    label('TCG',x+55+brand,top,30,teal,700)
    label('牌組清單',x+217,top,23,muted)
    const side=qr?Math.max(352,(qr.length+8)*3/scale):0
    if(qr)paintQR(ctx,qr,width-pad-side,(header-side)/2,side,scale)
    const right=width-pad-(qr?side+26:0)
    label('共 '+counts.reduce((a,b)=>a+b,0)+' 張',right,top,27,white,600,'right')
    const textWidth = right - x
    ctx.font = '700 68px '+face
    if (ctx.measureText(name).width <= textWidth*1.45) {
      label(name,x,top+86,68,white,700,'left',textWidth)
    } else {
      const chars = Array.from(name), mid = Math.ceil(chars.length/2)
      label(chars.slice(0,mid).join(''),x,top+60,42,white,700,'left',textWidth)
      label(chars.slice(mid).join(''),x,top+109,42,white,700,'left',textWidth)
    }
    if (leader) {
      const selected = leader.c.title+'   ·   '+printLabel(leader)
      label('主推',x,top+164,25,inks[0],700)
      label(selected,x+74,top+164,25,'#d2e2f5',500,'left',textWidth-74)
    }
    const spacing = Math.min(222,textWidth/4)
    for (let i=0; i<4; i++) {
      const pos = x+i*spacing, cy = header-72
      box(pos,cy-7,14,14,7,markers[i])
      label(types[i].slice(0,2),pos+25,cy,26,'#cadeed')
      label(String(counts[i]),pos+92,cy-1,38,white,700)
    }
    let y = header
    for (const [title,items,typeIndex] of groups) {
      box(pad,y+30,7,31,3,markers[typeIndex])
      const end = pad+24+label(title,pad+24,y+46,30,white,700)
      const total = items.reduce((a,b)=>a+b.qty,0)
      const start = end+18+label(total+' 張',end+18,y+46,26,inks[typeIndex],700)
      box(start+24,y+46,width-pad-start-24,2,0,'#363636')
      y += 78
      items.forEach((item,i)=>card(item,pad+(i%columns)*pitch,y+Math.floor(i/columns)*row))
      y += Math.ceil(items.length/columns)*row
    }
    box(pad,y+8,width-2*pad,2,0,'#363636')
    label('HoloTCG  ·  繁中卡片圖鑑',pad,y+47,21,muted,600)
    label('卡圖 © COVER',width-pad,y+47,20,muted,500,'right')
    return canvas
  }

  function encode(canvas) {
    return new Promise((resolve,reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve({blob, width:canvas.width, height:canvas.height})
        else reject(new Error('瀏覽器無法產生 PNG，請重新嘗試。'))
      },'image/png')
    })
  }

  async function loadCards(deck, local, active) {
    const files = local ? await localImages() : null
    if (!active()) return
    let next=0
    const load = async () => {
      while (active() && next < deck.entries.length) {
        const item = deck.entries[next++]
        const src = files ? files[item.p.file] : item.p.file
        if (!src) throw new Error('此印刷版本未收錄於離線縮圖。')
        item.img = await loadImage(src)
      }
    }
    await Promise.all(Array.from({length:6},load))
  }

  function setupImageSave(save,album,help) {
    // A touch-enabled PC still uses downloads. iPadOS can identify as a Mac.
    const ua=navigator.userAgent||''
    const ios=/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)
    const mobile=ios||/Android|Mobile/i.test(ua)||navigator.userAgentData?.mobile===true
    if(mobile)save.remove()
    else album.remove()

    function reset(){
      if(!mobile){
        save.setAttribute('aria-disabled','true')
        save.removeAttribute('href')
        return
      }
      album.onclick=null
      album.disabled=true
      help.hidden=true
    }
    function ready(url,blob,filename){
      if(!mobile){
        save.download=filename
        save.href=url
        save.removeAttribute('aria-disabled')
        return
      }
      album.disabled=false
      help.hidden=false
      let files
      if(navigator.share&&navigator.canShare&&window.File){
        try {
          const file=new File([blob],filename,{type:'image/png'})
          if(navigator.canShare({files:[file]}))files=[file]
        } catch {} // Some browsers reject file sharing even when the API exists.
      }
      if(!files){
        help.textContent='請長按預覽圖儲存，或點「儲存到相簿」開啟原圖後長按。'
        album.onclick=()=>window.open(url,'_blank','noopener')
        return
      }
      const hint=ios?'在分享選單點「儲存影像」，即可存入「照片」。':'請在分享選單選擇相簿或相片應用程式。'
      help.textContent=hint
      album.onclick=async function shareImage(){
        if(album.disabled)return
        album.disabled=true
        help.textContent=hint
        try { await navigator.share({files}) }
        catch(error){
          if(album.onclick===shareImage&&error?.name!=='AbortError')help.textContent='無法開啟分享選單，請再試一次或長按預覽圖儲存。'
        } finally {
          // The user may have switched image styles while the share sheet was open.
          if(album.onclick===shareImage)album.disabled=false
        }
      }
    }
    return {reset,ready,mobile}
  }

  function open(input, api) {
    let deck
    try { deck = prepare(input) }
    catch (error) { api?.toast?.(error.message); return }
    const modal = document.createElement('dialog')
    modal.id = 'ht-export'
    modal.setAttribute('aria-labelledby','ht-export-title')
    modal.innerHTML = '<div class="hx-top"><h2 id="ht-export-title">牌組出圖</h2>'+
      '<button type="button" class="hx-zoom" disabled aria-pressed="false">放大</button>'+
      '<button type="button" class="hx-close" aria-label="關閉預覽" autofocus>×</button></div>'+
      '<div class="hx-head"><strong></strong><div class="hx-modes" role="group" aria-label="出圖樣式">'+
      '<button type="button" data-grid="yes" aria-pressed="true">白底牌表</button>'+
      '<button type="button" data-grid="no" aria-pressed="false">詳細清單</button></div></div>'+
      '<div class="hx-view"><div class="hx-state" role="status">正在製作牌組圖片…</div><img hidden></div>'+
      '<div class="hx-bottom"><div class="hx-info"><span class="hx-caption">牌組 QR 碼含牌組名稱</span><span class="hx-size"></span></div>'+
      '<a class="hx-save" aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>下載 PNG</a>'+
      '<button type="button" class="hx-album" disabled>儲存到相簿</button>'+
      '<span class="hx-help" role="status" hidden></span></div>'
    const el = s => modal.querySelector(s)
    const view=el('.hx-view'), image=el('img'), status=el('.hx-state'), zoom=el('.hx-zoom')
    const modes = [...modal.querySelectorAll('.hx-modes button')]
    const saving=setupImageSave(el('.hx-save'),el('.hx-album'),el('.hx-help'))
    el('.hx-head strong').textContent=deck.name
    let url, revision=0
    image.alt = deck.name+' 牌組圖片'
    const changeSize = event => {
      const fx=event.offsetX/Math.max(1,image.clientWidth), fy=event.offsetY/Math.max(1,image.clientHeight)
      const enlarge = view.classList.toggle('hx-large')
      zoom.setAttribute('aria-pressed',String(enlarge))
      zoom.textContent = enlarge ? '完整顯示' : '放大'
      if (enlarge && event.target === image) {
        view.scrollLeft = image.naturalWidth*fx-view.clientWidth/2
        view.scrollTop = image.naturalHeight*fy-view.clientHeight/2
      } else {
        view.scrollLeft = 0
        view.scrollTop = 0
      }
    }
    image.onclick = changeSize
    zoom.onclick = changeSize
    el('.hx-close').onclick = () => modal.close()
    modal.addEventListener('keydown', event => event.stopPropagation())
    modal.addEventListener('click', event => {
      if (event.target !== modal) return
      const r=modal.getBoundingClientRect()
      if (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) modal.close()
    })
    modal.addEventListener('close', () => {
      modal.remove()
      if (url) setTimeout(() => URL.revokeObjectURL(url),1500)
    }, {once:true})
    document.body.appendChild(modal)
    modal.showModal()
    const active = () => modal.open
    const load = async () => {
      if (location.protocol === 'file:') return loadCards(deck,true,active)
      try { return await loadCards(deck,false,active) }
      catch (error) {
        if (!active()) return
        if (document.documentElement.dataset.pocket) throw new Error('卡圖尚未下載完整，請連上網路後再試。')
        return loadCards(deck,true,active)
      }
    }
    const ready=load().then(()=>{
      if(active())deck.qr=deckMatrix(window.DeckCore.encode(input))
    })
    async function make(choice) {
      const id=++revision, current=()=>active()&&revision===id
      const grid=choice.dataset.grid==='yes'
      modes.forEach(btn=>btn.setAttribute('aria-pressed',String(btn===choice)))
      view.classList.remove('hx-large')
      zoom.disabled=true
      zoom.textContent='放大'
      zoom.setAttribute('aria-pressed','false')
      image.hidden=true
      status.hidden=false
      status.textContent='正在製作牌組圖片…'
      status.classList.remove('hx-error')
      el('.hx-size').textContent=''
      saving.reset()
      await ready
      if (!current()) return
      const canvas=(grid?drawGrid:drawDeck)(deck)
      let result
      try { result=await encode(canvas) }
      finally { canvas.width=canvas.height=1 }
      if (!current()) return
      if (url) URL.revokeObjectURL(url)
      url = URL.createObjectURL(result.blob)
      const filename=grid?'HoloTCG':deck.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,90)||'HoloTCG'
      saving.ready(url,result.blob,filename+(grid?'-牌表.png':'-牌組.png'))
      el('.hx-size').textContent = result.width+' × '+result.height+' px'
      image.onload = () => {
        if (!current()) return
        status.hidden = true
        image.hidden = false
        zoom.disabled = false
      }
      image.onerror = () => {
        status.textContent = saving.mobile?'無法顯示預覽，請點「儲存到相簿」。':'無法顯示預覽，仍可下載 PNG。'
        status.classList.add('hx-error')
      }
      image.src = url
    }
    function display(choice) {
      const task=make(choice), id=revision
      return task.catch(error=>{
        if(!active()||id!==revision)return
        status.textContent = error.message || '產生圖片失敗，請稍後再試。'
        status.classList.add('hx-error')
      })
    }
    for(const btn of modes)btn.onclick=()=>display(btn)
    return display(modes[0])
  }
  window.HoloExport = {open,qrCanvas}
})()
