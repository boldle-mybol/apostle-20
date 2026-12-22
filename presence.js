import {randomInt} from 'node:crypto'

export const hostLease=35000
export const reconnectGrace=120000

function connectedUntil(player){
  return Math.max(0,...Object.values(player.links??{}))
}

export function candidates(room,now){
  return room.players.slice(1).filter(p=>connectedUntil(p)>now)
}

export function promote(room,player){
  const index=room.players.indexOf(player)
  room.players.splice(index,1)
  room.players.unshift(player)
  room.hostUntil=connectedUntil(player)
}

export function passHost(room,now){
  const online=candidates(room,now)
  if(online.length) promote(room,online[randomInt(online.length)])
}

// Track each tab separately. An old stream closing must not evict a new one.
export function updatePresence(room,me,now,event){
  const host=room.players[0]
  const before=room.hostUntil
  room.hostUntil??=now+hostLease
  const timedOut=!room.end && now>=room.hostUntil+reconnectGrace
  if(timedOut) room.end='방장이 120초 안에 돌아오지 않아 게임이 종료됐어요.'
  let changed=before==null || timedOut
  let rosterChanged=false
  if(event){
    const online=connectedUntil(me)>now
    const links=me.links??={}
    for(const [id,until] of Object.entries(links)){
      if(until<=now) delete links[id]
    }
    if(event.type==='open'||event.type==='renew'){
      links[event.id]=now+hostLease
      changed=true
    }else if(links[event.id]){
      delete links[event.id]
      changed=true
    }
    rosterChanged=online!==(connectedUntil(me)>now)
    if(me===host && changed){
      // Retain the previous deadline during scheduled stream rotation.
      room.hostUntil=connectedUntil(host)||(event.type==='rotate'?before:now)
    }
  }
  if(room.end && (timedOut || room.hostUntil<=now)) passHost(room,now)
  const notify=timedOut || host!==room.players[0] || (before<=now)!==(room.hostUntil<=now) ||
    (room.end && rosterChanged)
  return {changed:changed||notify,notify}
}
