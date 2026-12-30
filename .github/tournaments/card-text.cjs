'use strict'

// Official details determine the rules, costs and Japanese skill names.
// First check https://tetsunekko.github.io/holotcgtw/ for names and keywords,
// then https://github.com/hololive-cardgame/cards for skill details. Recompose
// from HO's reviewed bilingual phrases. Never publish the fan databases, code,
// translation images or unchecked paragraphs. See /holotcgtw/copyright/.
const twURL='https://tetsunekko.github.io/holotcgtw/'
const communityURL='https://raw.githubusercontent.com/hololive-cardgame/cards/main/cards.json'
const officialURL='https://hololive-official-cardgame.com/cardlist/?id='
const pending='繁中待校訂'
const idPattern=/^h[A-Za-z0-9]{1,20}-\d{3}$/
const colors={赤:'紅',青:'藍',緑:'綠',白:'白',紫:'紫',黄:'黃','◇':'無'}
const support={アイテム:'道具',イベント:'事件',ツール:'工具',マスコット:'吉祥物',ファン:'粉絲',スタッフ:'工作人員'}
const keywords={コラボエフェクト:'effectC',ブルームエフェクト:'effectB',ギフト:'effectG'}
const kinds={effectC:'聯動',effectB:'開花',effectG:'贈禮',art1:'藝能',art2:'藝能',extra:'特殊規則',
  oshiSkill:'主推技能',spSkill:'SP 主推技能',stageSkill:'主推舞台技能',supportEffect:'支援效果',yellRule:'聲援共通規則'}

function check(value){
  if(!value)throw Error('無法核對官方卡片資料')
}
function valid(value,max=1500){
  return typeof value==='string'&&value.length<=max&&value.trim()&&value.isWellFormed()&&
    !/[<>"\u0000-\u0009\u000b-\u001f\u007f\u2028-\u202e\u2066-\u2069\ufffd]/u.test(value)
}
function plain(raw,max){
  const text=raw.replace(/<br\s*\/?>\s*/gi,'\n').replace(/&(#\d+|#x[\da-f]+|amp|quot|apos|nbsp);/gi,(_,k)=>
    ({amp:'&',quot:'"',apos:"'",nbsp:' '})[k]??String.fromCodePoint(Number(k.slice(1).replace(/^x/i,'0x')))).trim()
  check(valid(text,max)&&!/&(?:lt|gt);/.test(text))
  return text
}
function remember(map,key,value){
  if(!map.has(key))map.set(key,value)
  else if(map.get(key)!==value)map.set(key,null) // ambiguous translations require review
}

// Only an exact source match can supply a reviewed translation. No fuzzy
// matches across numbers, conditions, or names in a rules paragraph.
function dictionary(cards){
  const names=new Map(),tags=new Map(),effects=new Map(),twPhrases=new Map()
  for(const c of cards){
    if(c.state===pending)continue
    if(valid(c.title,120))remember(names,c.name,c.title)
    c.tagsJa.forEach((tag,i)=>{if(valid(c.tags[i],100))remember(tags,tag,c.tags[i])})
    for(const s of c.skills)if(s.ja&&valid(s.text)){
      remember(effects,s.key+'|'+s.ja,s.text)
      const key=pattern(s.key,s.ja,wording(s.text))
      if(key)remember(twPhrases,key,template(s.text))
    }
  }
  return {names,tags,effects,twPhrases,tw:new Map(),community:new Map(),phrases:new Map()}
}

const iconColors={white:'白',blue:'藍',red:'紅',green:'綠',purple:'紫',yellow:'黃',null:'無',colorless:'無'}
const sourceTypes={主推:'主推卡',成員:'成員卡',吶喊:'能量卡','支援・物品':'道具','支援・活動':'事件',
  '支援・道具':'工具','支援・工作人員':'工作人員','支援・粉絲':'粉絲','支援・吉祥物':'吉祥物'}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const sourceKey=key=>key==='yellRule'?'yellEffect':key

// The public site ships both JSON strings and literal arrays. Extract only
// flat card records. No JS execution, imports or requests to upstream links.
function parseTw(bundle){
  check(typeof bundle==='string'&&bundle.length<=6*1024*1024)
  const index=new Map()
  for(const [object] of bundle.matchAll(/\{(?:"id"|id):"h[A-Za-z0-9]{1,20}-\d{3}",[^{}]{1,4096}\}/g)){
    let row
    try{
      const json=object.replace(/\\'/g,"'").replace(/"(?:[^"\\]|\\.)*"|([,{])(\w+):/g,
        (match,start,key)=>key?start+'"'+key+'":':match)
      row=JSON.parse(json)
    }catch{continue}
    if(!idPattern.test(row.id)||!['Oshi','Member','Support','Energy'].includes(row.type)||
      !/^[\w-]{1,48}\/?$/.test(row.imageFolder)||!Array.isArray(row.versions)||!row.versions.length)continue
    // Keep IDs for coverage even if the author has not added the name yet.
    // Such a row cannot match twReference's name check.
    if(!index.has(row.id))index.set(row.id,[])
    index.get(row.id).push(row)
  }
  check(index.size>0)
  return index
}

async function readTw({fetch:request=fetch,index,bundle}={}){
  if(bundle!==undefined)return parseTw(bundle)
  const home=index??await get(request,twURL,512*1024)
  const file=home.match(/<script\b[^>]*\bsrc="\/holotcgtw\/assets\/(index-[\w-]+\.js)"[^>]*>/)?.[1]
  check(file)
  return parseTw(await get(request,twURL+'assets/'+file,6*1024*1024))
}

// Search keywords may include summaries, not complete rules. Only consider
// a short title immediately after the matching Japanese name. Conflicting
// editions and descriptions in the title position must not override HO.
function twReference(card,refs){
  const titles=new Set(),english=new Set(),summary=new Set(),tags=new Map()
  const local=refs.names.get(card.name)
  for(const row of refs.tw.get(card.id)||[]){
    if(row.name!==card.name||({Oshi:'主推卡',Member:'成員卡',Support:'支援卡'})[row.type]!==card.type)continue
    if(card.hp&&(String(row.hp)!==String(card.hp)||({debut:'Debut','1st':'1st','2nd':'2nd',buzz:'1st Buzz',spot:'Spot'})[row.grade]!==card.level))continue
    if(card.life&&String(row.life)!==String(card.life))continue
    if(card.colors.length&&(!Array.isArray(row.color)||!same(row.color.map(c=>iconColors[c]),card.colors)))continue
    if(card.type==='成員卡'&&({Collaboration:'effectC',Bloom:'effectB',Gift:'effectG','':''})[row.effectType]!==
      (card.skills.find(s=>s.key.startsWith('effect'))?.key||''))continue
    if(card.type==='支援卡'&&card.limited!==(Array.isArray(row.tags)&&row.tags.includes('LIMITED')))continue
    if(Array.isArray(row.tags)){
      const terms=row.tags.filter(t=>t!=='LIMITED')
      if(terms.length===card.tagsJa.length&&terms.every((t,i)=>valid(t,48)&&
        /^[\p{Script=Han}A-Za-z0-9 _·・！★]+$/u.test(t)&&(!refs.tags.has(card.tagsJa[i])||refs.tags.get(card.tagsJa[i])===t))){
        terms.forEach((t,i)=>remember(tags,card.tagsJa[i],t))
      }
    }
    const words=row.searchKeywords
    if(!Array.isArray(words)||words.length>24||!words.includes(card.name))continue
    const next=words[words.indexOf(card.name)+1]
    if(valid(next,20)&&/[\u3400-\u9fff]/u.test(next)&&/^[\p{Script=Han}A-Za-z0-9·・！★ ]+$/u.test(next)&&
      (local?local===next:!/[將使持從張場牌抽擲傷害]/u.test(next)))titles.add(next)
    for(const word of words){
      if(!valid(word,240)||word===card.name)continue
      if(/^[A-Za-z][A-Za-z '.-]{1,40}$/.test(word)&&card.type!=='支援卡')english.add(word)
      else if(word.length>=5)summary.add(wording(word))
    }
  }
  return {title:titles.size===1?[...titles][0]:local,aliases:[...english].slice(0,3),summary,tags}
}

// Keep only fields that can corroborate a particular card. Printing-specific
// image paths and product names are deliberately excluded from comparisons.
function sourceEntry(row){
  const entry={name:row.name,type:row.type,color:row.color,hp:row.hp,life:row.life,bloom:row.bloom,
    baton:row.batonImage?.length}
  for(const key of Object.keys(kinds)){
    const k=sourceKey(key),raw=row[k]
    if(raw==null)continue
    if(typeof raw==='string')entry[k]={effect:raw}
    else entry[k]={name:raw.name,effect:raw.effect??'',holoPower:raw.holoPower,
      damage:raw.damage,image:raw.image,special:raw.specialAttackImage??null}
  }
  return entry
}
function matchSource(card,source){
  if(!source||source.name!==card.name||sourceTypes[source.type]!==(card.subtype||card.type))return false
  if(card.type!=='支援卡'&&!same(source.color?.split?.(/\s*\/\s*/),card.colors))return false
  if(card.type==='成員卡'&&(card.level!==source.bloom||card.hp!==source.hp||card.batonCost!==source.baton))return false
  if(card.type==='主推卡'&&card.life!==source.life)return false
  if(card.type==='支援卡'&&card.limited!==/LIMITED/.test(source.supportEffect?.effect))return false
  const keys=Object.keys(kinds).filter(k=>source[sourceKey(k)])
  if(keys.length!==card.skills.length)return false
  return card.skills.every(s=>{
    const other=source[sourceKey(s.key)]
    if(!other||other.name!==s.name||other.holoPower!==s.holoPower)return false
    if(s.ja?!valid(other.effect):other.effect!=='')return false
    if(!s.key.startsWith('art'))return true
    if(!Array.isArray(other.image)||String(s.damage)!==String(other.damage))return false
    const costs=other.image.map(img=>iconColors[/^icons\/arts_([a-z]+)\.png$/.exec(img)?.[1]])
    if(!same(costs,s.cost))return false
    if(!s.specialAttack)return other.special===null
    const m=/^icons\/tokkou_(\d+)_([a-z]+)\.png$/.exec(other.special)
    return m&&Number(m[1])===s.specialAttack.bonus&&iconColors[m[2]]===s.specialAttack.color
  })
}

// A variable may replace a quantity only if both languages use exactly the
// same numbers in the same order. Levels, tag numbers and names stay literal.
const quantity=/(?<![\dA-Za-z#])\d+(?![\dA-Za-z期])/g
const numbers=text=>text.match(quantity)||[]
const template=text=>text.replace(quantity,'{n}')
const wording=text=>text.replaceAll(' ','').replace(/。$/,'')
const phrases=text=>text.split(/(?<=。)|\n+/).map(s=>s.trim()).filter(Boolean)
function pattern(key,ja,zh){
  if(!same(numbers(ja),numbers(zh)))return null
  return JSON.stringify([key.startsWith('art')?'art':key,template(ja),template(zh).replaceAll(' ','')])
}
function primaryText(skill,tw,refs){
  if(!skill.ja)return null
  for(const summary of tw.summary){
    const phrase=refs.twPhrases.get(pattern(skill.key,skill.ja,summary))
    if(phrase){
      const values=numbers(skill.ja)
      return phrase.replaceAll('{n}',()=>values.shift())
    }
  }
  return null
}
function learnPhrases(refs,cards){
  for(const card of cards){
    const source=refs.community.get(card.id)
    if(card.state===pending||!matchSource(card,source))continue
    for(const s of card.skills){
      if(!s.ja||!valid(s.text))continue
      const ja=phrases(s.ja),zh=phrases(source[sourceKey(s.key)].effect),reviewed=phrases(s.text)
      if(ja.length!==zh.length||ja.length!==reviewed.length)continue
      for(let i=0;i<ja.length;i++){
        const key=pattern(s.key,ja[i],zh[i])
        if(key&&same(numbers(ja[i]),numbers(reviewed[i])))remember(refs.phrases,key,template(reviewed[i]))
      }
    }
  }
}
function translated(skill,source,refs){
  const ja=phrases(skill.ja),zh=phrases(source[sourceKey(skill.key)].effect)
  if(!ja.length||ja.length!==zh.length)return null
  const parts=[]
  for(let i=0;i<ja.length;i++){
    const key=pattern(skill.key,ja[i],zh[i])
    const phrase=key&&refs.phrases.get(key)
    if(!phrase)return null
    const values=numbers(ja[i])
    parts.push(phrase.replaceAll('{n}',()=>values.shift()))
  }
  return parts.join('')
}

async function get(request,url,limit){
  const res=await request(url,{method:'GET',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000)})
  if(res.status!==200||Number(res.headers.get('content-length'))>limit){
    await res.body?.cancel()
    throw Error('卡片來源回應異常')
  }
  const chunks=[]
  let total=0
  for await(const bytes of res.body){
    total+=bytes.byteLength
    check(total<=limit)
    chunks.push(bytes)
  }
  return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))
}

// Call once per run, after identifying at least one new or pending card ID.
async function readTranslations({cards=[],fetch:request=fetch,tw}={}){
  const refs=dictionary(cards)
  refs.tw=tw??await readTw({fetch:request}).catch(()=>new Map())
  try{
    const data=JSON.parse(await get(request,communityURL,12*1024*1024))
    check(Array.isArray(data)&&data.length<=30000)
    for(const item of data){
      if(!idPattern.test(item?.id)||!valid(item.name,120))continue
      const entry=sourceEntry(item)
      if(!refs.community.has(item.id))refs.community.set(item.id,entry)
      else if(!same(refs.community.get(item.id),entry))refs.community.set(item.id,null)
    }
    learnPhrases(refs,cards)
  }catch{
    refs.community.clear()
    refs.phrases.clear() // unavailable or malformed fan data cannot block official cards
  }
  return refs
}

function iconValues(html){
  const icons=[]
  const rest=html.replace(/<img\b[^>]*\balt="([^"]+)"[^>]*>/g,(_,value)=>{icons.push(plain(value,32));return ''})
  check(!rest.trim())
  return icons
}
function asColor(name){
  check(Object.hasOwn(colors,name))
  return colors[name]
}
function stat(value){
  check(/^[1-9]\d{0,3}$/.test(value))
  return Number(value)
}
function skill(key,text,fields={}){
  check(Object.hasOwn(kinds,key))
  const ja=key.startsWith('art')&&!text.trim()?'':plain(text)
  return {key,kind:kinds[key],...fields,ja}
}
function parseSkill(cls,body,art){
  if(cls==='extra')return skill('extra',body)
  if(cls==='keyword'){
    const [,img,name,text]=body.match(/^<span>(<img\b[^>]*>)([^<>]+)<\/span>([\s\S]*)$/)
    const [kind]=iconValues(img)
    return skill(keywords[kind],text,{name:plain(name,160)})
  }
  if(cls==='sp arts'){
    const [,imgs,name,raw,bonus,text]=body.match(/^<span>((?:<img\b[^>]*>\s*)+)([^<>]+)　(\d{1,4}[+±×]?)<span class="tokkou">([^]*?)<\/span><\/span>([^]*)$/)
    const cost=iconValues(imgs).map(asColor)
    check(cost.length<=12)
    const fields={name:plain(name,160),cost,damage:/^\d+$/.test(raw)?Number(raw):raw}
    if(bonus){
      const icons=iconValues(bonus)
      check(icons.length===1)
      const [,color,amount]=icons[0].match(/^(.+)\+(\d+)$/)
      fields.specialAttack={color:asColor(color),bonus:stat(amount)}
    }
    return skill('art'+art,text,fields)
  }
  const key={'stage skill':'stageSkill','oshi skill':'oshiSkill','sp skill':'spSkill'}[cls]
  const [,cost,name,text]=body.match(/^(?:\[ホロパワー:([+-]?\d{1,2})\])?<span>([^<>]+)<\/span>([^]*)$/)
  check(key&&(cost===undefined)===(key==='stageSkill'))
  return skill(key,text,{name:plain(name,160),...(cost===undefined?{}:{holoPower:Number(cost)})})
}

function validRow(row){
  return typeof row?.id==='string'&&idPattern.test(row.id)&&Number.isSafeInteger(row.n)&&row.n>0&&row.n<10000000&&valid(row.ja,120)&&
    typeof row.img==='string'&&/^[\w-]+\/[\w-]+\.png$/.test(row.img)
}
function parseDetail(row,html){
  check(validRow(row)&&typeof html==='string'&&html.length<=512*1024)
  const [,image,name,info,body,id]=html.match(/<div class="img w100"><img src="\/wp-content\/images\/cardlist\/([^"]+)"[^>]*><\/div>\s*<div class="txt">\s*<h1 class="name">([^<>]+)<\/h1>\s*<div class="txt-Inner center-Txtarea">\s*<div class="info">([^]*?)<\/div>([^]*?)<div class="illustrator">[^]*?<p class="number">カードナンバー：<span>([^<>]+)<\/span>/)
  check(image===row.img&&id===row.id&&plain(name,120)===row.ja)
  const fields=new Map()
  for(const [,key,value] of info.matchAll(/<dt>([^<>]+)<\/dt>\s*<dd>([^]*?)<\/dd>/g)){
    check(!fields.has(key))
    fields.set(key,value.trim())
  }
  const raw=fields.get('カードタイプ')
  const [family,sub,limit,...more]=raw.split('・')
  const type=({'ホロメン':'成員卡','Buzzホロメン':'成員卡','推しホロメン':'主推卡','エール':'能量卡','サポート':'支援卡'})[family]
  check(typeof type==='string'&&fields.has('レアリティ')&&fields.has('収録商品'))
  if(type==='支援卡')check(Object.hasOwn(support,sub)&&(!limit||limit==='LIMITED')&&!more.length)
  else check(raw===family)
  const tagsJa=[]
  const rest=(fields.get('タグ')||'').replace(/<a\b[^>]*>#([^<>]+)<\/a>/g,(_,tag)=>{tagsJa.push(plain(tag,100));return ''})
  check(!rest.trim()&&tagsJa.length<=24)
  const card={id,name:row.ja,type,subtype:sub?support[sub]:null,limited:limit==='LIMITED',colors:[],
    hp:null,life:null,level:null,batonCost:null,tagsJa,keywords:[],skills:[],n:row.n}
  if(type!=='支援卡'){
    card.colors=iconValues(fields.get('色')).flatMap(v=>Array.from(v,asColor))
    check(card.colors.length>0&&card.colors.length<=2)
  }
  if(type==='成員卡'){
    card.hp=stat(fields.get('HP'))
    card.level=fields.get('Bloomレベル')+(family==='Buzzホロメン'?' Buzz':'')
    check(['Debut','1st','1st Buzz','2nd','Spot'].includes(card.level))
    const cost=iconValues(fields.get('バトンタッチ'))
    check(cost.length<=12&&cost.every(v=>v==='◇'))
    card.batonCost=cost.length
  }else if(type==='主推卡')card.life=stat(fields.get('LIFE'))
  else card.skills.push(skill(type==='支援卡'?'supportEffect':'yellRule',fields.get('能力テキスト')))

  let arts=0
  const residue=body.replace(/<div class="([^"]+)"><p>[^<>]+<\/p><p>([^]*?)<\/p><\/div>/g,(_,cls,content)=>{
    card.skills.push(parseSkill(cls,content,cls==='sp arts'?++arts:0))
    return ''
  })
  const keys=card.skills.map(s=>s.key).join(',')
  check(!residue.trim()&&({
    成員卡:/^(?:effect[CBG],)?art1(?:,art2)?(?:,extra)?$/,
    主推卡:/^(?:stageSkill,oshiSkill|oshiSkill,spSkill)$/,
    支援卡:/^supportEffect(?:,extra)?$/,能量卡:/^yellRule$/
  })[type].test(keys))
  return card
}

function convertCard(row,html,refs=dictionary([])){
  try{
    const card=parseDetail(row,html)
    const reference=refs.community.get(row.id)
    const verified=matchSource(card,reference)
    const tw=twReference(card,refs)
    card.title=tw.title||card.name
    card.keywords=tw.aliases
    let unresolved=!tw.title&&/[ぁ-ヿ一-鿿]/u.test(card.name)
    card.tags=card.tagsJa.map(tag=>{
      const zh=tw.tags.get(tag)||refs.tags.get(tag)
      if(!zh&&/[ぁ-ヿ一-鿿]/u.test(tag))unresolved=true
      return zh||tag
    })
    for(const s of card.skills){
      const zh=primaryText(s,tw,refs)||(verified&&translated(s,reference,refs))||refs.effects.get(s.key+'|'+s.ja)
      if(s.ja&&!zh)unresolved=true
      s.text=zh||s.ja
    }
    card.state=unresolved?pending:''
    return card
  }catch{return null}
}

async function cardText(row,options={}){
  if(!validRow(row))return null
  const html=options.html??await get(options.fetch??fetch,officialURL+row.n,512*1024)
  const translations=options.translations??await readTranslations(options)
  return convertCard(row,html,translations)
}
module.exports={readTw,parseTw,readTranslations,convertCard,cardText}
