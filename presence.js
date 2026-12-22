// Host streams renew independent leases so closing an old tab cannot evict a new one.
export const hostLease=35000
export const reconnectGrace=120000

export function updatePresence(room,now,event){
  if(room.end) return false
  const previous=room.hostUntil
  if(previous==null) room.hostUntil=now+hostLease
  if(now>=room.hostUntil+reconnectGrace){
    room.end='방장이 120초 안에 돌아오지 않아 게임이 종료됐어요.'
    return true
  }
  if(!event) return previous==null
  const links=room.hostLinks??={}
  for(const [id,until] of Object.entries(links)){
    if(until<=now) delete links[id]
  }
  if(event.type==='close'||event.type==='rotate'){
    if(!links[event.id]) return false
    delete links[event.id]
  }else{
    links[event.id]=now+hostLease
  }
  // A scheduled SSE rollover gets the remainder of its lease to reconnect.
  room.hostUntil=event.type==='rotate' && !Object.keys(links).length
    ?previous:Math.max(now,...Object.values(links))
  return true
}
