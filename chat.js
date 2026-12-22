import {roomTTL} from './rooms.js'
import {randomUUID} from 'node:crypto'
import {GameError,RateError} from './game.js'

// Save and publish in one operation so every subscriber sees the same order.
export const appendChat=`
if redis.call('exists',KEYS[1]) == 0 then return -1 end
if not redis.call('set',KEYS[3],'1','NX','EX',1) then return 0 end
redis.call('rpush',KEYS[2],ARGV[1])
redis.call('ltrim',KEYS[2],-50,-1)
redis.call('expire',KEYS[2],ARGV[4])
redis.call('expire',KEYS[1],ARGV[4])
redis.call('publish',ARGV[2],ARGV[3])
return 1`

export async function sendChat(session,input,store){
  if(session.host) throw new GameError('방장은 채팅을 읽을 수만 있어요.')
  const text=typeof input==='string'?input.trim().replace(/[\r\n]+/g,' '):''
  if(!text || [...text].length>100) throw new GameError('채팅은 1~100자로 입력하세요.')
  const {code,myName:name,host}=session
  const message={id:randomUUID(),name,host,text}
  const json=JSON.stringify(message)
  const key='a20:'+code
  const result=await store('EVAL',appendChat,3,key,key+':chat',key+':chat:'+name,
    json,'a20-'+code,'chat:'+Buffer.from(json).toString('base64url'),roomTTL)
  if(result===-1) throw new GameError('방이 만료됐어요.')
  if(result===0) throw new RateError(1)
  return {message}
}

export function channelEvent(payload){
  if(!payload?.startsWith('chat:')) return 'message'
  return {chat:[JSON.parse(Buffer.from(payload.slice(5),'base64url').toString())]}
}
