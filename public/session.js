import {roomCode} from './invite.js'

// Only the server can determine whether a room and its token are still valid.
export function remember(code,token,name,privateRoom=false){
  if(privateRoom){
    forget(code)
    try{
      sessionStorage.setItem('a20:name:'+code,name)
      sessionStorage.setItem(code,token)
      return true
    }catch{return false}
  }
  try{
    if(name) localStorage.setItem('a20:name:'+code,name)
    localStorage.setItem('a20:session:'+code,token)
    return true
  }catch{
    try{
      if(name) sessionStorage.setItem('a20:name:'+code,name)
      sessionStorage.setItem(code,token)
    }catch{}
    return false
  }
}
export function previousName(code){
  try{const name=localStorage.getItem('a20:name:'+code);if(name) return name}catch{}
  try{return sessionStorage.getItem('a20:name:'+code)}catch{}
}
export function forget(code){
  try{localStorage.removeItem('a20:name:'+code)}catch{}
  try{sessionStorage.removeItem('a20:name:'+code)}catch{}
  try{localStorage.removeItem('a20:session:'+code)}catch{}
  try{sessionStorage.removeItem(code)}catch{}
}
export function entry(input){
  const code=roomCode(input)
  let token
  if(code){
    try{token=localStorage.getItem('a20:session:'+code)}catch{}
    // Migrate sessions from older tabs after successful authentication.
    if(!token) try{token=sessionStorage.getItem(code)}catch{}
  }
  return token?{action:'poll',code,token}:{action:'join',code}
}

// Resolve the room first so a saved host or guest session is never overwritten.
export async function joinRandom(request){
  for(let attempt=0;attempt<3;attempt++){
    const match=await request({action:'random'})
    if(!match.ok) return match
    const {code}=await match.json()
    const session=entry(code)
    const response=await request({...session,randomJoin:true})
    if(response.status===400 || response.status===409){
      if(session.token) forget(code)
      continue
    }
    if(session.token && response.ok){
      const view=await response.clone().json()
      if(view.end || view.hostReturnIn) continue
    }
    return response
  }
  return Response.json({error:'방 상태가 바뀌었어요. 다시 시도해 주세요.'},{status:400})
}

export async function confirmLeave(state,request,confirm=window.confirm.bind(window)){
  if(!state.host) return true
  const warning=state.end?'나가도 방 종료 예정 시간은 그대로예요.':
    '지금 나가면 게임이 즉시 종료되고 정답이 공개됩니다. 60초 안에 새 게임을 시작하지 않으면 방이 사라집니다.'
  if(!confirm(warning+' 나가시겠어요?')) return false
  let response,data
  try{
    response=await request({action:'leave',code:state.code,token:state.token,round:state.round})
    data=await response.json()
  }catch{
    throw Error('게임 종료 여부를 확인하지 못했어요. 연결을 확인해 주세요.')
  }
  if(!response.ok || !data.end) throw Error(data.error||'종료하지 못했어요. 다시 시도해 주세요.')
  return true
}
