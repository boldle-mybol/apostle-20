import {play,GameError} from '../game.js'
async function redis(...args) {
  const url=process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL
  const token=process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN
  const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(args),signal:AbortSignal.timeout(5000)})
  const {result,error}=await response.json()
  if (!response.ok || error) throw Error('Redis')
  return result
}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store')
  if (req.method!=='POST' || !req.headers['content-type']?.startsWith('application/json')) return res.status(400).json({error:'JSON POST 필요'})
  try {
    const result=await play(req.body,redis)
    return result?res.status(200).json(result):res.status(204).end()
  } catch(e) {
    return e instanceof GameError?res.status(400).json({error:e.message}):res.status(503).json({error:'Redis 연결을 확인하세요.'})
  }
}
