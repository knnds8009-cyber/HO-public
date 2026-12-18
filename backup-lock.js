// Only the locator and the authenticated ciphertext leave this module on seal.
// The caller validates the HB1 payload with BackupData before use.
;((host)=>{
  'use strict'
  const version='HL1',maxRaw=1000000,maxBox=1400000
  const encoder=new TextEncoder()
  const utf8=text=>encoder.encode(text)
  const header=utf8(version)
  function webCrypto(){
    if(!host.crypto?.subtle||!host.crypto.getRandomValues)
      throw Error('此環境無法使用加密功能，請用支援 Web Crypto 的瀏覽器開啟 HTTPS 網頁。')
    return host.crypto
  }
  function normalizeId(value){
    const invalid=()=>Error('ID 請使用 4 至 40 個可見字元，不能包含 @ 或控制字元。')
    if(typeof value!=='string'||/[@＠\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value))throw invalid()
    const id=value.trim().normalize('NFC').toLowerCase().normalize('NFC')
    if(id.length>80||[...id].length>40||[...id.replace(/[\s\p{M}\p{Default_Ignorable_Code_Point}]/gu,'')].length<4)
      throw invalid()
    return id
  }
  async function credentials(subtle,id,password){
    id=normalizeId(id)
    if(typeof password!=='string'||password.length>256||!password.trim()||/[\0\p{Cs}]/u.test(password)
       ||[...password].length<10||[...password].length>128)
      throw Error('密碼請使用 10 至 128 個字元，不能全是空白。')
    const secret=await subtle.importKey('raw',utf8(password),'PBKDF2',false,['deriveBits','deriveKey'])
    return {id,secret}
  }
  // Domain separation keeps the stable lookup value independent of each AES key.
  function params(id,purpose,salt=new Uint8Array()){
    const prefix=utf8('HoloTCG\0'+version+'\0'+purpose+'\0'+id+'\0')
    const bytes=new Uint8Array(prefix.length+salt.length)
    bytes.set(prefix)
    bytes.set(salt,prefix.length)
    return {name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:bytes}
  }
  async function locator(subtle,{id,secret}){
    const bits=await subtle.deriveBits(params(id,'locator'),secret,256)
    return Array.from(new Uint8Array(bits),n=>n.toString(16).padStart(2,'0')).join('')
  }
  function aesKey(subtle,{id,secret},salt,usage){
    return subtle.deriveKey(params(id,'encryption',salt),secret,{name:'AES-GCM',length:256},false,[usage])
  }
  const aes=iv=>({name:'AES-GCM',iv,additionalData:header,tagLength:128})
  function encode(bytes){
    let str=''
    for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192))
    return btoa(str).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
  }
  function decode(value){
    const binary=atob(value.replace(/-/g,'+').replace(/_/g,'/'))
    const bytes=new Uint8Array(binary.length)
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i)
    if(encode(bytes)!==value)throw Error()
    return bytes
  }
  function payload(raw){
    if(typeof raw!=='string'||raw.length>maxRaw||!/^HB1\.[\w-]+$/.test(raw))
      throw Error('完整備份碼格式有誤或長度超過上限。')
    return raw
  }
  async function locate(id,password){
    const {subtle}=webCrypto()
    return locator(subtle,await credentials(subtle,id,password))
  }
  async function seal(id,password,raw){
    payload(raw)
    const crypto=webCrypto(),{subtle}=crypto
    const input=await credentials(subtle,id,password)
    const salt=crypto.getRandomValues(new Uint8Array(16))
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const [key,aesSecret]=await Promise.all([locator(subtle,input),aesKey(subtle,input,salt,'encrypt')])
    const ciphertext=await subtle.encrypt(aes(iv),aesSecret,utf8(raw))
    const box=[version,encode(salt),encode(iv),encode(new Uint8Array(ciphertext))].join('.')
    if(box.length>maxBox)throw Error('加密後的備份超過大小上限。')
    return {key,box}
  }
  async function open(id,password,box){
    const {subtle}=webCrypto()
    try{
      if(typeof box!=='string'||box.length>maxBox||!/^HL1\.[\w-]{22}\.[\w-]{16}\.[\w-]+$/.test(box))
        throw Error()
      const [,s,i,c]=box.split('.')
      const salt=decode(s),iv=decode(i),ciphertext=decode(c)
      if(ciphertext.length<21||ciphertext.length>maxRaw+16)throw Error()
      const input=await credentials(subtle,id,password)
      const key=await aesKey(subtle,input,salt,'decrypt')
      const plain=await subtle.decrypt(aes(iv),key,ciphertext)
      return payload(new TextDecoder('utf-8',{fatal:true}).decode(plain))
    }catch{
      throw Error('無法解開備份，請確認 ID、密碼與備份資料。')
    }
  }
  host.BackupLock=Object.freeze({seal,locate,open})
})(globalThis)
