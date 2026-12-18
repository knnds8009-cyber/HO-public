// Store complete local snapshots independently of the live localStorage records.
;((host)=>{
  'use strict'
  const limit=10,name='holotcg-tw.backups.v1',table='snapshots'

  function openHistory(scope,mode,visit){
    return new Promise((resolve,reject)=>{
      if(typeof scope!=='string'||!scope.trim())return reject(Error('缺少備份範圍。'))
      let db,tx,done=false,result,failure
      const timer=setTimeout(()=>finish(Error('讀取備份逾時，請重新開啟圖鑑後再試。')),10000)
      function finish(error){
        if(done)return
        done=true
        clearTimeout(timer)
        if(error)try{tx?.abort()}catch{}
        db?.close()
        if(!error)return resolve(result)
        if(error.name==='QuotaExceededError')reject(Error('裝置空間不足，無法儲存自動備份。'))
        else if(error.name==='SecurityError')reject(Error('瀏覽器不允許儲存本機備份。'))
        else reject(error instanceof Error&&error.name==='Error'?error:Error('無法存取本機備份，請檢查瀏覽器儲存權限。'))
      }
      try{
        if(!host.indexedDB)throw Error('這個瀏覽器不支援本機自動備份。')
        const request=host.indexedDB.open(name,1)
        request.onblocked=()=>finish(Error('請關閉其他圖鑑分頁，再重試本機備份。'))
        request.onerror=()=>finish(request.error)
        request.onupgradeneeded=()=>{
          if(done){request.transaction.abort();return}
          const store=request.result.createObjectStore(table,{keyPath:'id',autoIncrement:true})
          store.createIndex('scope','scope')
        }
        request.onsuccess=()=>{
          db=request.result
          if(done){db.close();return}
          db.onversionchange=()=>db.close()
          try{
            // Keep read, deduplication, pruning, and insertion in the same transaction.
            // A second tab will see either the previous or the complete new history.
            tx=db.transaction(table,mode)
            tx.oncomplete=()=>finish()
            tx.onabort=()=>finish(failure||tx.error||Error('本機備份已中止，請稍後再試。'))
            tx.onerror=e=>{failure=e.target.error||Error('本機備份失敗。')}
            const store=tx.objectStore(table),read=store.index('scope').getAll(scope)
            read.onsuccess=()=>{
              if(done)return
              // Matching index keys are ordered by the auto-incremented primary key.
              try{result=visit(store,read.result.reverse())}catch(error){finish(error)}
            }
          }catch(error){finish(error)}
        }
      }catch(error){finish(error)}
    })
  }
  const list=scope=>openHistory(scope,'readonly',(_,rows)=>rows)
  async function save(scope,raw,reason,force=false){
    if(typeof raw!=='string'||!raw||typeof reason!=='string')throw Error('備份內容不完整。')
    return openHistory(scope,'readwrite',(store,rows)=>{
      const latest=rows[0],record={scope,raw,reason,created:Date.now()}
      if(latest?.raw===raw){
        if(!force)return latest
        record.id=latest.id
        store.put(record)
        return record
      }
      let kept=0
      for(const row of rows){
        if(row.raw===raw||kept>=limit-1)store.delete(row.id)
        else kept++
      }
      const add=store.add(record)
      add.onsuccess=()=>{record.id=add.result}
      return record
    })
  }
  host.BackupHistory={save,list,limit}
})(globalThis)
