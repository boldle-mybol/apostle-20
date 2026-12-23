import {sendChat} from '../chat.js'
import {stream} from '../stream.js'
import {play,NewGameError,GameError,RateError} from '../game.js'
import {limitedPlay} from '../limits.js'
async function redis(...args) {
  const url=process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL
  const token=process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN
  const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(args),signal:AbortSignal.timeout(5000)})
  const {result,error}=await response.json()
  if (!response.ok || error) throw Error('Redis')
  return result
}
export default function handler(req,res) {
  return handle(req,res,redis)
}
export async function handle(req,res,store,listen) {
  res.setHeader('Cache-Control','no-store')
  const reject=(status,error)=>res.status(status).json({error})
  if(req.method!=='POST') return reject(405,'POST 필요')
  if(req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json') return reject(415,'JSON 필요')
  const tooLarge=()=>reject(413,'요청은 2 KiB 이하로 보내세요.')
  if(Number(req.headers['content-length'])>2048) return tooLarge()
  let body
  try {
    if(req.readable && !req.readableEnded){
      const parts=[]
      let size=0
      for await(const part of req.iterator({destroyOnReturn:false})){
        size+=Buffer.byteLength(part)
        if(size>2048) return tooLarge()
        parts.push(Buffer.from(part))
      }
      body=JSON.parse(Buffer.concat(parts).toString())
    }else{
      body=req.body
      if(Buffer.byteLength(JSON.stringify(body))>2048) return tooLarge()
    }
  } catch {return reject(400,'JSON 형식을 확인하세요.')}
  try {
    const ip=req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress
    if(body?.action==='stream'||body?.action==='chat'){
      const session=await limitedPlay({action:'poll',code:body.code,token:body.token,stream:body.action==='stream'},ip,store,play)
      if(body.action==='chat') return res.status(200).json(await sendChat(session,body.text,store))
      return stream(res,session,store,listen)
    }
    const result=await limitedPlay(body,ip,store,play)
    return result?res.status(200).json(result):res.status(204).end()
  } catch(e) {
    if(e instanceof NewGameError) return reject(409,e.message)
    if(e instanceof RateError){
      res.setHeader('Retry-After',String(e.seconds))
      return reject(429,e.message)
    }
    return e instanceof GameError?reject(400,e.message):reject(503,'Redis 연결을 확인하세요.')
  }
}
