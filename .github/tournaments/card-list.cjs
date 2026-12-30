'use strict'
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')

const origin='https://hololive-official-cardgame.com'
const pageSize=15
const ruleTitle='デッキ構築ルール'
const productCode=/^[a-zA-Z0-9_-]{1,48}$/
const check=(ok,reason)=>assert.ok(ok,'日本官方卡表：'+reason)

// One sequential client for the entire audit, including requests between products.
function reader({fetch:request=fetch,delayMs=1000,timeoutMs=15000,retries=2,wait=pause}={}){
  check(Number.isInteger(retries)&&retries>=0&&retries<=2,'重試次數錯誤')
  check(Number.isInteger(delayMs)&&delayMs>=0&&Number.isInteger(timeoutMs)&&timeoutMs>0,'連線時間設定錯誤')
  let first=true
  return async path=>{
    for(let attempt=0;;attempt++){
      if(!first)await wait(attempt?Math.max(delayMs,2000*attempt):delayMs)
      first=false
      let res
      try{
        res=await request(origin+path,{method:'GET',redirect:'error',signal:AbortSignal.timeout(timeoutMs),
          headers:{Accept:'text/html'}})
        if(res.ok){
          check(res.status===200,'不完整回應')
          const html=await res.text()
          check(html.length>0&&html.length<=512*1024&&!html.includes('\uFFFD'),'回應大小或編碼錯誤')
          return html
        }
        await res.body?.cancel()
      }catch(e){
        if(e.code==='ERR_ASSERTION'||attempt>=retries)throw e
        continue
      }
      // A refusal or a rate limit ends this audit. Leave the prior snapshot intact.
      if(attempt>=retries||!(res.status===408||res.status>=500))throw Error('日本官方卡表 HTTP '+res.status)
    }
  }
}

function text(value){
  const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}
  const result=value.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-fA-F]+);/g,(_,entity)=>
    named[entity]??String.fromCodePoint(Number(entity.slice(1).replace(/^x/,'0x')))).trim()
  check(result.length>0&&result.length<=256&&!/[\u0000-\u001f]/.test(result),'名稱格式錯誤')
  return result
}

function parseProducts(html){
  const select=html.match(/<select\b[^>]*\bname="expansion_name"[^>]*>([\s\S]*?)<\/select>/)?.[1]
  check(select,'找不到商品選單')
  const entries=new Map()
  for(const [,code,name] of select.matchAll(/<option\b[^>]*\bvalue="([^"]+)"[^>]*>([^<>]*)<\/option>/g)){
    check(productCode.test(code)&&!entries.has(code),'商品代號無效或重複')
    // Selection Cup lists are rule subsets, not additional printings.
    if(!/^sele\d+$/.test(code))entries.set(code,text(name))
  }
  const links=new Set()
  for(const [,code] of html.matchAll(/href="\/cardlist\/cardsearch\/\?expansion=([^"&]+)"/g)){
    if(!/^sele\d+$/.test(code))links.add(code)
  }
  check(entries.size>0&&entries.size<=200&&links.size===entries.size&&
    [...links].every(code=>entries.has(code)),'商品目錄與選單不符')
  return Array.from(entries,([code,name])=>({code,name}))
}

function parseRows(list,{expansion,rare,keyword}){
  const rows=[]
  const item=/<li\b[^>]*>\s*<a\b[^>]*\bhref="\/cardlist\/\?([^"]+)"[^>]*>\s*<img\b([^>]*)>\s*<\/a>\s*<\/li>/g
  for(const [,query,attrs] of list.matchAll(item)){
    const params=new URLSearchParams(query.replaceAll('&amp;','&'))
    const number=params.get('id'),n=Number(number)
    check(params.getAll('id').length===1&&/^[1-9]\d*$/.test(number)&&Number.isSafeInteger(n)&&params.get('view')==='image'&&
      params.get('expansion')===(expansion??null)&&params.get('keyword')===(keyword??null)&&
      (params.get('rare[0]')??params.get('rare[]'))===(rare??null),'卡片編號或篩選條件不符')
    const img=attrs.match(/\bsrc="\/wp-content\/images\/cardlist\/([\w-]+\/[\w-]+\.png)"/)?.[1]
    const alt=attrs.match(/\balt="([^"]+)"/)?.[1]
    check(img&&alt,'圖檔或日文名稱缺失 #'+n)
    let id=img.match(/^.+\/(h[A-Za-z0-9]+-\d{3})(?:_\w+)?\.png$/)?.[1]
    // The official HR image filename has a typo. Its printed card is hBP02-065.
    if(n===1373&&img==='hBP05/hBP02-085_HR.png')id='hBP02-065'
    // Count the rule sheet when checking pagination, but never import it as a card.
    check(id||/^(sele\d+)\/\1_teaching\.png$/.test(img),'未知卡圖格式 #'+n)
    rows.push({n,img,ja:text(alt),id})
  }
  check(!list.replace(item,'').trim(),'清單包含無法解析的項目')
  return rows
}

function search({expansion,rare,keyword},page){
  check(expansion===undefined||typeof expansion==='string'&&productCode.test(expansion),'商品參數錯誤')
  check(rare===undefined||typeof rare==='string'&&/^[A-Z0-9]{1,12}$/.test(rare),'稀有度參數錯誤')
  check(keyword===undefined||keyword===ruleTitle,'規則圖查詢錯誤')
  const params=new URLSearchParams()
  if(keyword)params.set('keyword',keyword)
  if(expansion)params.set('expansion',expansion)
  if(rare)params.set('rare[]',rare)
  params.set('view','image')
  if(page>1)params.set('page',page)
  return '/cardlist/cardsearch'+(page>1?'_ex?':'/?')+params
}

async function start(get,filters){
  const html=await get(search(filters,1))
  const count=Number(html.match(/class="cardlist-Result_Target_Num"[^>]*>\s*検索結果\s*<span\b[^>]*>(\d+)<\/span>\s*件/)?.[1])
  const pages=Number(html.match(/\bvar\s+max_page\s*=\s*(\d+)\s*;/)?.[1])
  const list=html.match(/<ul\b[^>]*class="[^"]*\bcardlist-Result_List_Gallery\b[^"]*"[^>]*>([\s\S]*?)<\/ul>/)?.[1]
  check(list&&count>0&&pages===Math.ceil(count/pageSize)&&pages<=1000,'搜尋結果總數或頁數異常')
  const rows=parseRows(list,filters)
  check(rows.length===Math.min(count,pageSize),'首頁筆數不符')
  return {count,pages,rows}
}

async function collect(get,filters,includeRules=false){
  const {count,pages,rows}=await start(get,filters)
  const seen=new Set()
  const cards=[]
  for(let page=1;page<=pages;page++){
    const batch=page===1?rows:parseRows(await get(search(filters,page)),filters)
    check(batch.length===Math.min(pageSize,count-seen.size),'分頁筆數不符，第 '+page+' 頁')
    for(const row of batch){
      check(!seen.has(row.n),'同一搜尋中官方編號重複 #'+row.n)
      seen.add(row.n)
      if(row.id||includeRules)cards.push(row)
    }
  }
  check(seen.size===count&&cards.length,'未取得完整卡表')
  return cards
}

const directory=async get=>parseProducts(await get('/cardlist/'))
const products=options=>directory(reader(options))
const cardList=(options={})=>collect(reader(options),options)

// Read actual expansion membership, not the image directory. One official
// number can appear in several products with the same original image.
async function allCards(options={}){
  const get=reader(options)
  const products=await directory(get)
  const initial=await start(get,{})
  const index=new Map()
  for(const {code} of products){
    const entries=await collect(get,{expansion:code})
    for(const row of entries){
      const prior=index.get(row.n)
      if(!prior)index.set(row.n,{...row,sets:[code]})
      else{
        check(prior.img===row.img&&prior.ja===row.ja,'同一官方編號跨商品內容不符 #'+row.n)
        prior.sets.push(code)
      }
    }
  }
  const rules=new Set()
  const verify=({n,img,ja,id})=>{
    const row=index.get(n)
    if(id)check(row?.img===img&&row.ja===ja,'全站與商品資料不符 #'+n)
    else{
      check(!row&&ja===ruleTitle,'規則圖資料不符 #'+n)
      rules.add(n)
    }
  }
  initial.rows.forEach(verify)
  // New releases can displace the rule sheet from the first 15 results.
  // Only query the exact title if needed. A matching real card still has to
  // belong to a product, and overlapping rule IDs count only once.
  if(initial.pages>1&&index.size+rules.size<initial.count){
    const matches=await collect(get,{keyword:ruleTitle},true)
    matches.forEach(verify)
  }
  check(index.size+rules.size===initial.count,'全站與各商品合計筆數不符')
  const end=await start(get,{})
  assert.deepEqual(end,initial,'日本官方卡表核對期間首頁已更新')
  return {products,cards:[...index.values()].sort((a,b)=>a.n-b.n)}
}

module.exports={products,cardList,allCards}
