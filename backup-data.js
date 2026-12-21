// Only the rendered avatar is portable. Camera frames, original photos, view
// preferences and unrelated storage keys are never part of a backup.
;((host)=>{
  'use strict'
  const D=host.DeckCore,format='HoloTCG-backup-v1',collectionFormat='HoloTCG-collection-v1'
  const empty=()=>({draft:{name:'',items:[]},library:[],collection:{format:collectionFormat,items:[]}})
  const hasData=data=>!!(data.draft.name||data.draft.items.length||data.library.length||data.collection.items.length||data.wishes?.length||data.userName?.trim()||data.avatar)
  const count=items=>items.reduce((n,item)=>n+item.qty,0)
  const summary=data=>data.library.length+' 副牌組 · 草稿 '+count(data.draft.items)+' 張 · 收藏 '+count(data.collection.items)+' 張'+
    (data.wishes?' · 願望 '+count(data.wishes)+' 張':'')

  function userName(value){
    // Allow emoji and script joiners, but reject controls, bidi overrides and lone surrogates.
    if(typeof value!=='string'||/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]|(?![\u200c\u200d])\p{Cf}/u.test(value))
      throw Error('使用者名稱含有不支援的字元，請重新輸入。')
    const name=value.trim().normalize('NFC')
    if(name.length>48||Array.from(name).length>24)throw Error('使用者名稱最多 24 個字元。')
    return name
  }
  const imageTypes=['','data:image/png;base64,','data:image/webp;base64,']
  const avatarError=()=>Error('頭貼格式不符，請重新選擇照片。')
  let checkedAvatar=''
  function avatar(value){
    if(value===''||value===checkedAvatar)return value
    if(typeof value!=='string'||value.length>400000)throw avatarError()
    const type=imageTypes.findIndex(prefix=>prefix&&value.startsWith(prefix))
    if(type<1)throw avatarError()
    const body=value.slice(imageTypes[type].length)
    let binary
    try{binary=atob(body)}catch{throw avatarError()}
    if(binary.length<32||btoa(binary)!==body)throw avatarError()
    const byte=i=>binary.charCodeAt(i)
    const little=(i,n)=>n===1?byte(i):byte(i)+256*little(i+1,n-1)
    // Require the canvas dimensions before allowing the browser to decode the image.
    if(type===1){
      if(!binary.startsWith('\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\x01\0\0\0\x01\0')||
         !binary.endsWith('\0\0\0\0IEND\xaeB\x60\x82'))throw avatarError()
    }else{
      if(!binary.startsWith('RIFF')||little(4,4)!==binary.length-8||binary.slice(8,12)!=='WEBP')throw avatarError()
      const chunk=binary.slice(12,16)
      const valid=chunk==='VP8X'?!(byte(20)&2)&&little(24,3)===255&&little(27,3)===255:
        chunk==='VP8L'?byte(20)===47&&(little(21,4)&0x0fffffff)===(255|(255<<14)):
        chunk==='VP8 '&&binary.slice(23,26)==='\x9d\x01\x2a'&&little(26,2)===256&&little(28,2)===256
      if(!valid)throw avatarError()
    }
    checkedAvatar=value
    return value
  }
  function timestamp(value){
    if(!Number.isSafeInteger(value)||value<0||!Number.isFinite(new Date(value).getTime()))
      throw Error('備份中的日期無效。')
    return value
  }
  // A manual shortage belongs to a card number, across all its printings.
  function demand(items){
    const totals=new Map()
    for(const {file,qty} of items){
      const id=D.byFile.get(D.resolveFile(file)).card.id
      totals.set(id,(totals.get(id)||0)+qty)
    }
    return totals
  }
  function normalizeMissing(items,missing,minimum=0){
    const result={}
    if(!missing||typeof missing!=='object'||Array.isArray(missing))return result
    for(const [id,total] of demand(items)){
      if(!Object.hasOwn(missing,id))continue
      const qty=missing[id]
      if(Number.isSafeInteger(qty)&&qty>=minimum)result[id]=Math.min(qty,total)
    }
    return result
  }
  // Reserved copies may be alternate printings, but must fit the saved list.
  // Keep their first-seen order even though deck validation sorts the printings.
  function normalizeStockPrints(items,prints){
    const reserved=D.validate({items:prints}).items,remaining=demand(items)
    const ordered=new Map(prints.map(({file})=>[D.resolveFile(file),null]))
    for(const item of reserved){
      const {card,zone}=D.byFile.get(item.file)
      const left=(remaining.get(card.id)||0)-item.qty
      if(zone===2||left<0)throw Error('牌組保留版本須符合主推或主牌的卡號及需求張數。')
      remaining.set(card.id,left)
      ordered.set(item.file,item)
    }
    return Array.from(ordered.values())
  }
  function deck(entry){
    if(typeof entry?.name!=='string'||entry.name.length>60)throw Error('牌組名稱格式不符。')
    // DeckCore migrates old card paths, sums copies and enforces zone limits.
    // Preserve the text as typed, including unfinished names in the draft.
    const items=D.validate(entry).items,missing=normalizeMissing(items,entry.missing)
    const result={name:entry.name,items}
    if(Object.keys(missing).length)result.missing=missing
    return result
  }
  function normalizeWishes(items){
    if(!Array.isArray(items))throw Error('願望清單格式不符。')
    const wishes=new Map()
    for(const item of items){
      const file=D.resolveFile(item?.file)
      if(!file)throw Error('願望清單含有此版本無法辨識的卡片，請更新圖鑑後再試。')
      const qty=item.qty
      if(!Number.isSafeInteger(qty)||qty<1||qty>99999)throw Error('願望張數必須是 1 到 99,999 的整數。')
      if(wishes.has(file)&&wishes.get(file)!==qty)throw Error('願望清單中同一印刷版本有不同張數，請先核對。')
      wishes.set(file,qty)
    }
    return Array.from(wishes,([file,qty])=>({file,qty}))
  }
  function normalize(data){
    if(!Array.isArray(data?.library)||data.collection?.format!==collectionFormat||!Array.isArray(data.collection.items))
      throw Error('完整備份必須包含草稿、已儲存牌組和收藏。')
    const draft=deck(data.draft),names=new Set()
    const library=Array.from(data.library,entry=>{
      const saved=deck(entry),name=saved.name.trim()
      if(!name||!saved.items.length)throw Error('存檔牌組缺少名稱或卡片。')
      if(names.has(name))throw Error('備份含有同名牌組，請先檢查檔案。')
      names.add(name)
      saved.updated=timestamp(entry.updated)
      if(Object.hasOwn(entry,'featured')&&entry.featured===true)saved.featured=true
      if(Object.hasOwn(entry,'stockSince'))saved.stockSince=timestamp(entry.stockSince)
      const deferred=normalizeMissing(saved.items,entry.stockDeferred,1)
      if(Object.keys(deferred).length)saved.stockDeferred=deferred
      if(Object.hasOwn(entry,'stockPrints')){
        const prints=normalizeStockPrints(saved.items,entry.stockPrints)
        if(prints.length)saved.stockPrints=prints
      }
      return saved
    })
    // A restored edit must not compete with its own saved deck for stock.
    // An unchanged draft already relinks by name, printings and manual counts.
    const ref=data.draft.editSource
    const source=ref&&library.find(d=>d.name===ref.name&&d.updated===ref.updated)
    if(source&&(source.name!==draft.name||JSON.stringify(source.items)!==JSON.stringify(draft.items)||
      JSON.stringify(source.missing)!==JSON.stringify(draft.missing))){
      draft.editSource={name:source.name,updated:source.updated}
    }
    const totals=new Map()
    for(const item of data.collection.items){
      const file=D.resolveFile(item?.file)
      if(!file)throw Error('收藏含有此版本無法辨識的卡片，請更新圖鑑後再試。')
      if(!Number.isSafeInteger(item.qty)||item.qty<1)throw Error('收藏張數不正確。')
      const qty=(totals.get(file)||0)+item.qty
      if(qty>99999)throw Error('同一版本的收藏合計超過 99,999 張。')
      totals.set(file,qty)
    }
    const collection={format:collectionFormat,items:Array.from(totals,([file,qty])=>({file,qty}))}
    const normalized={draft,library,collection}
    // Legacy snapshots omit wishes. Only an explicit [] clears the receiving list.
    if(Object.hasOwn(data,'wishes'))normalized.wishes=normalizeWishes(data.wishes)
    const name=Object.hasOwn(data,'userName')?userName(data.userName):''
    if(name)normalized.userName=name
    if(Object.hasOwn(data,'avatar'))normalized.avatar=avatar(data.avatar)
    return normalized
  }
  function pack(data,created=Date.now()){
    return JSON.stringify({format,created:timestamp(created),data:normalize(data)})
  }
  function unpack(raw){
    let file
    try{file=JSON.parse(raw.replace(/^\uFEFF/,''))}
    catch{throw Error('讀不到備份檔，請確認已選取完整的 JSON 檔案。')}
    if(file?.format===collectionFormat)
      throw Error('這是單獨的收藏備份，請到「我的收藏」的「收藏備份與還原」匯入。')
    if(file?.format!==format)throw Error('這個檔案不屬於支援的完整備份格式。')
    return {created:timestamp(file.created),data:normalize(file.data)}
  }

  // HB1 stores the timestamp, draft, dated saved decks and collection in order.
  // Counts, timestamps and quantities use unsigned base-128 integers. Print tokens
  // and the final typo checksum are the same big-endian 32-bit values as HT1.
  const codeLimit=1000000
  const tooLong=()=>Error('完整備份碼超過 1,000,000 字元，請改用完整備份檔。')
  const invalid=()=>Error('備份碼不完整或已被修改，請重新複製整段 HB1 備份碼。')
  function base64url(bytes){
    const chunks=[]
    for(let i=0;i<bytes.length;i+=8192)chunks.push(String.fromCharCode(...bytes.subarray(i,i+8192)))
    return btoa(chunks.join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
  }
  function encode(data,created=Date.now()){
    const {draft,library,collection,userName:profile,avatar:image,wishes}=normalize(data)
    const bytes=new Uint8Array((codeLimit-4)*3/4),view=new DataView(bytes.buffer)
    let pos=0
    function put(n){
      if(pos>=bytes.length)throw tooLong()
      bytes[pos++]=n
    }
    function integer(n){
      while(n>=128){put(n%128+128);n=Math.floor(n/128)}
      put(n)
    }
    function word(n){
      if(pos+4>bytes.length)throw tooLong()
      view.setUint32(pos,n);pos+=4
    }
    function writeItems(list){
      integer(list.length)
      for(const {file,qty} of list){word(D.byFile.get(file).token);integer(qty)}
    }
    function writeText(name){
      // Preserve JS text exactly, including trailing spaces and unfinished drafts.
      integer(name.length)
      for(let i=0;i<name.length;i++){
        const unit=name.charCodeAt(i)
        put(unit>>>8);put(unit&255)
      }
    }
    function writeDeck(entry){
      writeText(entry.name)
      writeItems(entry.items)
    }
    integer(timestamp(created))
    writeDeck(draft)
    integer(library.length)
    for(const entry of library){integer(entry.updated);writeDeck(entry)}
    writeItems(collection.items)
    // Optional extension 1. Unnamed HB1 backups retain their original bytes.
    if(profile){put(1);writeText(profile)}
    // Extension 2 stores the thumbnail as binary. Type 0 explicitly clears a
    // previous avatar, whereas legacy backups have no profile image instruction.
    if(image!==undefined){
      const type=image?imageTypes.findIndex(prefix=>prefix&&image.startsWith(prefix)):0
      put(2);put(type)
      if(type){
        const binary=atob(image.slice(imageTypes[type].length))
        integer(binary.length)
        for(let i=0;i<binary.length;i++)put(binary.charCodeAt(i))
      }
    }
    // Extension 3 keeps the desired quantity per printing in display order.
    if(wishes){put(3);writeItems(wishes)}
    // Extension 4 is sparse. Deck 0 is the draft, then saved decks in order.
    // Within a deck use the first appearance of each card number on the wire.
    function writeMarks(cards,marks){
      integer(marks?Object.keys(marks).length:0)
      if(!marks)return
      cards.forEach((id,index)=>{
        if(Object.hasOwn(marks,id)){integer(index);integer(marks[id])}
      })
    }
    // Bits 8 and 16 preserve featured status and the actual reserved printings.
    const marked=[draft,...library].flatMap((d,i)=>
      d.missing||d.stockSince!==undefined||d.editSource||d.stockDeferred||d.featured||d.stockPrints?[i]:[])
    if(marked.length){
      put(4);integer(marked.length)
      for(const index of marked){
        const {items,missing,stockSince,editSource,stockDeferred,featured,stockPrints}=index?library[index-1]:draft
        const cards=Array.from(demand(items).keys())
        integer(index)
        put((stockSince!==undefined?1:0)|(editSource?2:0)|(stockDeferred?4:0)|(featured?8:0)|(stockPrints?16:0))
        if(stockSince!==undefined)integer(stockSince)
        if(editSource)integer(library.findIndex(d=>d.name===editSource.name)+1)
        writeMarks(cards,missing)
        if(stockDeferred)writeMarks(cards,stockDeferred)
        if(stockPrints)writeItems(stockPrints)
      }
    }
    word(D.checksum(bytes.subarray(0,pos)))
    return 'HB1.'+base64url(bytes.subarray(0,pos))
  }
  function decode(code){
    if(typeof code!=='string')throw invalid()
    if(code.length>codeLimit)throw tooLong()
    const raw=code.replace(/\s/g,'')
    if(raw.startsWith('HT1.'))throw Error('這是 HT1 單副牌組分享碼。請到「我的牌組 → 讀取代碼」，或貼上以 HB1. 開頭的完整備份碼。')
    if(!/^HB1\.[\w-]+$/.test(raw))throw invalid()
    const payload=raw.slice(4)
    let bytes
    try{
      const binary=atob(payload.replace(/-/g,'+').replace(/_/g,'/'))
      bytes=new Uint8Array(binary.length)
      for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i)
    }catch{throw invalid()}
    const view=new DataView(bytes.buffer),end=bytes.length-4
    // Re-encoding also rejects nonzero padding bits in a damaged last character.
    if(end<5||view.getUint32(end)!==D.checksum(bytes.subarray(0,end))||base64url(bytes)!==payload)throw invalid()
    let pos=0
    function read(){
      if(pos>=end)throw invalid()
      return bytes[pos++]
    }
    function integer(){
      let value=0
      for(let factor=1;factor<=2**49;factor*=128){
        const byte=read()
        value+=(byte&127)*factor
        if(byte<128){
          if(!Number.isSafeInteger(value)||(factor>1&&byte===0))throw invalid()
          return value
        }
      }
      throw invalid()
    }
    function items(limit){
      const count=integer(),list=[],seen=new Set()
      if(count>limit||count>(end-pos)/5)throw invalid()
      for(let i=0;i<count;i++){
        if(pos+4>end)throw invalid()
        const token=view.getUint32(pos);pos+=4
        if(seen.has(token))throw invalid()
        seen.add(token)
        const file=D.resolveToken(token)
        if(!file)throw Error('備份碼含有此版本無法辨識的卡片，請更新圖鑑後再試。')
        list.push({file,qty:integer()})
      }
      return list
    }
    function readText(limit){
      const length=integer()
      if(length>limit)throw invalid()
      let name=''
      for(let i=0;i<length;i++)name+=String.fromCharCode(read()*256+read())
      return name
    }
    function readDeck(){
      return {name:readText(60),items:items(71)}
    }
    function readMarks(cards,minimum){
      const size=integer(),marks={}
      if(size>cards.length)throw invalid()
      let last=-1
      for(let j=0;j<size;j++){
        const card=integer(),qty=integer()
        if(card<=last||card>=cards.length||qty<minimum||qty>cards[card][1])throw invalid()
        last=card
        marks[cards[card][0]]=qty
      }
      return size?marks:null
    }
    const created=timestamp(integer()),data=empty()
    data.draft=readDeck()
    const count=integer()
    // Each saved deck needs a timestamp, a name and at least one printing.
    if(count>(end-pos)/10)throw invalid()
    for(let i=0;i<count;i++){
      const updated=timestamp(integer())
      data.library.push({...readDeck(),updated})
    }
    data.collection.items=items(Infinity)
    if(pos<end&&bytes[pos]===1){
      read()
      const profile=readText(48)
      if(!profile||userName(profile)!==profile)throw invalid()
      data.userName=profile
    }
    if(pos<end&&bytes[pos]===2){
      read()
      const type=read()
      if(!type)data.avatar=''
      else{
        const length=integer()
        if(!imageTypes[type]||!length||length>300000||length>end-pos)throw invalid()
        const chunks=[],imageEnd=pos+length
        for(;pos<imageEnd;pos=Math.min(imageEnd,pos+8192))chunks.push(String.fromCharCode(...bytes.subarray(pos,Math.min(pos+8192,imageEnd))))
        data.avatar=imageTypes[type]+btoa(chunks.join(''))
      }
    }
    if(pos<end&&bytes[pos]===3){
      read()
      data.wishes=items(Infinity)
    }
    if(pos<end&&bytes[pos]===4){
      read()
      const marked=integer()
      if(!marked||marked>data.library.length+1)throw invalid()
      let lastDeck=-1
      for(let i=0;i<marked;i++){
        const index=integer()
        if(index<=lastDeck||index>data.library.length)throw invalid()
        lastDeck=index
        const entry=index?data.library[index-1]:data.draft
        const flags=read(),cards=Array.from(demand(entry.items))
        if(flags&~(index?(1|4|8|16):2))throw invalid()
        if(flags&8)entry.featured=true
        if(flags&1)entry.stockSince=timestamp(integer())
        if(flags&2){
          const source=data.library[integer()-1]
          if(!source)throw invalid()
          entry.editSource={name:source.name,updated:source.updated}
        }
        const missing=readMarks(cards,0)
        if(missing)entry.missing=missing
        else if(!flags)throw invalid()
        if(flags&4){
          entry.stockDeferred=readMarks(cards,1)
          if(!entry.stockDeferred)throw invalid()
        }
        if(flags&16){
          entry.stockPrints=items(D.limits[0]+D.limits[1])
          if(!entry.stockPrints.length)throw invalid()
        }
      }
    }
    if(pos!==end)throw invalid()
    return {created,data:normalize(data)}
  }
  host.BackupData={normalize,normalizeMissing,normalizeWishes,empty,hasData,pack,unpack,summary,encode,decode,userName,avatar}
})(globalThis)
