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
