import {roomCode} from './invite.js'

// Only the server can determine whether a room and its token are still valid.
export function remember(code,token){
  try{
    localStorage.setItem('a20:session:'+code,token)
    return true
  }catch{
    try{sessionStorage.setItem(code,token)}catch{}
    return false
  }
}
export function forget(code){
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
    if(response.status===400){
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
  const warning=state.end?'지금 나가면 접속 중인 참가자 중 한 명이 무작위로 방장이 됩니다.':
    '지금 나가면 게임이 즉시 종료되고 정답이 공개됩니다. 접속 중인 참가자 중 한 명에게 방장이 무작위로 넘어갑니다.'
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
