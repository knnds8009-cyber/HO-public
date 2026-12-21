'use strict'

// Public Bushi Navi result to one HOLO_EVENTS_DATA.events row. Do not copy
// entire objects: the source includes unrelated player and venue identifiers.
function convertEvent(summary,detail){
  const id=summary?.event_id
  const check=(ok,field)=>{
    if(!ok)throw new Error('ブシナビ賽事 '+(Number.isSafeInteger(id)?id:'?')+' 無法核對 '+field)
  }
  const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
  const label=(value,field)=>{
    check(typeof value==='string'&&value.trim()&&value.length<=512&&!/[\u0000-\u001f\u007f]/u.test(value),field)
    return value.trim()
  }
  const count=n=>Number.isSafeInteger(n)&&n>0
  const info=detail?.event_detail
  check(count(id)&&record(info)&&record(detail.primary_result),'event_id / event_detail')
  check(detail.code===undefined||detail.code===200,'code')
  check(info.game_title_id===10&&(summary.game_title_id===undefined||summary.game_title_id===10),'game_title_id')
  for(const source of [summary,detail,info]){
    check(source.event_id===undefined||source.event_id===id,'event_id')
    check(!source.is_event_info_hidden,'is_event_info_hidden')
  }
  // Start time may be withheld for finals. The published calendar date in
  // that case already represents the event's local day in Japan.
  const stamp=summary.start_datetime
  check(typeof stamp==='string'&&stamp===info.start_datetime&&
    /^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))?$/.test(stamp),'start_datetime')
  const time=Date.parse(stamp)
  const day=stamp.slice(0,10)
  check(Number.isFinite(time)&&new Date(day).toISOString().slice(0,10)===day,'start_datetime')
  const date=new Date(time+9*3600000).toISOString().slice(0,10)
  const series=label(summary.event_series_title,'event_series_title')
  const title=summary.event_title?label(summary.event_title,'event_title'):series
  const organizer=label(summary.organizer_name,'organizer_name')
  const pref=summary.pref_code,players=detail.joined_player_count,teamSize=summary.team_count
  check(label(info.series_title,'series_title')===series,'series_title')
  check(label(info.organizer_name,'organizer_name')===organizer,'organizer_name')
  check(count(pref)&&pref<=47,'pref_code')
  check(count(players)&&players===summary.joined_player_count&&players===info.joined_player_count,'joined_player_count')
  check([1,3].includes(teamSize)&&info.team_count===teamSize,'team_count')
  check(summary.game_format_name==='スタンダード'&&info.game_format_name===summary.game_format_name,'game_format_name')
  check(summary.series_type===info.series_type&&[2,3].includes(summary.series_type),'series_type')

  // The app's tiers are editorial. Preserve the results of new standard series
  // without guessing a tier until that family has been classified.
  const family=series.normalize('NFKC')
  let tier='U'
  if(/WGP|エクストリーマーカップ.*Final/i.test(family))tier='S'
  else if(/ホロカぐるっとツアー|エクストリーマーカップ.*エリア予選/.test(family))tier='A'
  else if(summary.series_type===3&&/ブルームカップ|セレクションカップ/.test(family))tier='B'

  const results=detail.primary_result,groups=Object.keys(results).sort()
  check(groups.length>0&&(!groups.includes('')||groups.length===1),'primary_result')
  check(detail.grouped_rankings===undefined||
    (Array.isArray(detail.grouped_rankings)&&detail.grouped_rankings.length===0),'grouped_rankings')
  if(detail.groups!==undefined){
    check(Array.isArray(detail.groups)&&detail.groups.length===groups.filter(Boolean).length,'groups')
    const expected=new Set(groups)
    for(const g of detail.groups)check(g?.event_id===id&&expected.delete(g.group_no),'groups.event_id / group_no')
  }
  const entries=[]
  for(const group of groups){
    check(group.length<=512&&/^[A-Z]*$/.test(group)&&record(results[group]),'group_no')
    const teams=Object.values(results[group])
    check(teams.length>0,'primary_result')
    for(const team of teams){
      check(count(team?.rank)&&team.rank<=players,'rank')
      check((team.group_no??'')===group,'group_no')
      check(Array.isArray(team.team_member)&&team.team_member.length===teamSize,'team_member')
    }
    // Stable sort keeps tied teams separate, including a tie at the cutoff.
    for(const team of teams.sort((a,b)=>a.rank-b.rank)){
      const teamName=teamSize===3?label(team.team_name,'team_name'):''
      const members=[...team.team_member]
      if(teamSize===3){
        check(members.every(m=>['A','B','C'].includes(m?.order))&&new Set(members.map(m=>m.order)).size===3,'order')
        members.sort((a,b)=>a.order.charCodeAt(0)-b.order.charCodeAt(0))
      }
      for(const m of members){
        label(m?.player_name,'player_name')
        const raw=m.deck_recipe_id??''
        check(typeof raw==='string'&&/^(?:[a-zA-Z0-9]{4,8})?$/.test(raw),'deck_recipe_id')
        const row=[team.rank,m.player_name,raw.toUpperCase()]
        if(teamName||group)row.push(teamName)
        if(group)row.push(group)
        entries.push(row)
      }
    }
  }
  check(entries.length<=players*teamSize,'joined_player_count')
  return {id,date,title,series,organizer,pref,players,teamSize,tier,entries}
}

module.exports={convertEvent}
