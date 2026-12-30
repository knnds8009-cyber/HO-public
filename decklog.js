;(globalThis.HoloCardStart||(fn=>fn()))(()=>{
// Only public codes are sent to the local reader. Never use a pasted URL as a fetch target.
;((host)=>{
  'use strict'
  const D=host.DeckCore
  const cards=new Map(host.CATALOG.cards.map(c=>[c.id.toUpperCase(),c]))
  const upper=value=>String(value??'').normalize('NFKC').trim().toUpperCase()
  const regions={jp:'日版'}
  const builtInOnly=typeof document!=='undefined'&&document.documentElement.dataset.decklog==='offline'
  const localError=documentHostError()
  function documentHostError(){
    return typeof document!=='undefined'&&document.documentElement.dataset.pocket
      ?'目前無法查詢日版 Deck Log，請確認網路連線後重試。'
      :'請用資料夾裡的「開啟圖鑑.cmd」啟動本機版，才能查詢官方 Deck Log。'
  }
  const errors={
    missing:'查無公開牌表，請確認地區與牌碼，或檢查牌表是否已公開。',
    game:'這個牌碼屬於其他遊戲，請確認 Deck Log 地區與牌碼。',
    format:'官方回傳的牌表格式無法辨識。',
    incomplete:'公開牌表張數不完整，已保留草稿。',
    timeout:'官方查詢逾時，請稍後再試。',
    network:'暫時無法連上官方 Deck Log，請檢查網路後重試。',
    busy:'查詢次數過多，請稍後再試。',
    local:localError
  }
  function parse(input,region='jp'){
    const raw=String(input??'').normalize('NFKC').trim()
    const url=raw.match(/^https?:\/\/decklog\.bushiroad\.com\/(?:ja\/)?view\/([a-z0-9]{4,8})\/?(?:[?#].*)?$/i)
    if(url)return {region:'jp',code:upper(url[1]),url:true}
    if(!/^[a-z0-9]{4,8}$/i.test(raw)||!Object.hasOwn(regions,region))return null
    return {region,code:upper(raw),url:false}
  }
  function choosePrint(c,row){
    const [folder='',base='']=upper(row.image).split('/').slice(-2)
    const stem=base.replace(/\.(PNG|WEBP|JPG)$/,'')
    const name=p=>upper(p.file.split('/').pop().replace(/\.\w+$/,''))
    const prints=c.prints
    const sameName=prints.filter(p=>name(p)===stem)
    const inFolder=p=>upper(p.set)===folder
    const byId=p=>upper(row.official)===String(p.n)
    const exact=sameName.find(p=>inFolder(p)&&byId(p))||sameName.find(inFolder)||sameName.find(byId)||
      prints.find(p=>byId(p)&&inFolder(p))||prints.find(p=>byId(p)&&D.isOriginal(c,p))||
      prints.find(byId)||sameName.find(p=>D.isOriginal(c,p))||sameName[0]
    if(exact)return {print:exact}
    // Keep the card number even if the official filename contains a typo.
    const version=stem.split('_').slice(1).join('_')
    const sameVersion=p=>upper(p.version)===version
    const sameRarity=p=>upper(p.rarity)===upper(row.rarity)
    const print=prints.find(p=>sameVersion(p)&&inFolder(p))||prints.find(sameVersion)||
      prints.find(p=>sameRarity(p)&&inFolder(p))||prints.find(sameRarity)||prints[0]
    return {print,notice:c.id+' '+(version||upper(row.rarity))+' → '+print.set+' '+print.version}
  }
  function convert(data,request){
    const {code,region}=request
    if(region!=='jp'||data?.code!==code||data.region!==region||!Array.isArray(data.cards)||data.cards.length>71)
      throw Error(errors.format)
    const items=[],missing=new Set(),notes=new Set(),totals=[0,0,0]
    for(const row of data.cards){
      const id=upper(row?.number),zone=row?.zone
      if(!/^H[A-Z0-9]+-[A-Z0-9]+$/.test(id)||![0,1,2].includes(zone)||!/^[1-9]\d?$/.test(String(row.qty)))
        throw Error(errors.format)
      const qty=Number(row.qty)
      totals[zone]+=qty
      const c=cards.get(id)
      if(!c){missing.add('h'+id.slice(1));continue}
      if(D.zone(c)!==zone)throw Error(c.id+' 所屬牌組與官方資料不符。')
      const {print,notice}=choosePrint(c,row)
      if(notice)notes.add(notice)
      items.push({file:print.file,qty})
    }
    if(totals.some((n,i)=>n!==D.limits[i]))throw Error(errors.incomplete)
    if(missing.size)throw Error('圖鑑缺少 '+Array.from(missing).join('、')+'，已保留草稿。')
    const title=String(data.title||'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,44)
    const name=(title||'Deck Log')+' · '+code
    return {deck:D.validate({name,items}),notes:[...notes]}
  }
  async function read(request,signal){
    const {region,code}=request
    if(!Object.hasOwn(regions,region)||!/^[A-Z0-9]{4,8}$/.test(code))throw Error(errors.format)
    if(builtInOnly){
      const error=new Error('備用站沒有收錄這組牌碼，可到官方網站查看牌表。')
      error.deckLogCode=code
      throw error
    }
    if(location.protocol!=='https:'&&!(location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname)))throw Error(localError)
    let res
    try{
      res=await fetch(new URL('api/decklog/'+region+'/'+code,document.baseURI),{
        headers:{'X-HoloTCG':'decklog'},credentials:'same-origin',cache:'no-store',
        mode:'same-origin',redirect:'error',referrerPolicy:'no-referrer',signal
      })
    }catch{throw Error(signal.aborted?errors.timeout:localError)}
    if(res.status===403&&document.documentElement.dataset.pocket==='web'){
      const error=new Error('這次查詢未獲允許，請稍後再試或到官方網站查看。')
      error.deckLogCode=code
      throw error
    }
    if(!res.headers.get('Content-Type')?.includes('application/json'))throw Error(localError)
    const data=await res.json()
    if(!res.ok)throw Error(errors[data.error]||errors.network)
    return convert(data,request)
  }
  host.HoloDeckLog={parse,read,convert,regions,builtInOnly}
})(globalThis)

})
