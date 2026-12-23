export const hostLease=35000
export const reconnectGrace=120000

export function connectedUntil(player){
  return Math.max(0,...Object.values(player.links??{}))
}

// Track each tab separately. An old stream closing must not evict a new one.
export function updatePresence(room,me,now,event){
  const host=room.players[0]
  const before=room.hostUntil
  room.hostUntil??=now+hostLease
  const timedOut=!room.end && now>=room.hostUntil+reconnectGrace
  if(timedOut) room.end='방장이 120초 안에 돌아오지 않아 게임이 종료됐어요.'
  let changed=before==null || timedOut
  let guestsChanged=false
  for(const guest of room.players.slice(1)){
    if(guest.links && connectedUntil(guest)<=now){
      delete guest.links
      guestsChanged=true
    }
  }
  if(event && (me!==host || !room.end)){
    const online=connectedUntil(me)>now
    const links=me.links??={}
    for(const [id,until] of Object.entries(links)){
      if(until<=now) delete links[id]
    }
    if(event.type==='open'||event.type==='renew'){
      links[event.id]=now+hostLease
      changed=true
    }else if(links[event.id] && (me===host || event.type!=='rotate')){
      delete links[event.id]
      changed=true
    }
    if(me!==host){
      const stillOnline=connectedUntil(me)>now
      if(!stillOnline) delete me.links
      if(online!==stillOnline) guestsChanged=true
    }else if(changed){
      // Retain the previous deadline during scheduled stream rotation.
      room.hostUntil=connectedUntil(host)||(event.type==='rotate'?before:now)
    }
  }
  const notify=guestsChanged || timedOut || (before<=now)!==(room.hostUntil<=now)
  return {changed:changed||notify,notify}
}
