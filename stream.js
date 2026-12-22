import {play} from './game.js'
import {dataLines} from './public/events.js'

export async function* subscribe(channel,signal){
  const url=process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL
  const token=process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN
  const response=await fetch(url.replace(/\/$/,'')+'/subscribe/'+channel,{
    method:'POST',signal,headers:{Authorization:'Bearer '+token,Accept:'text/event-stream'}
  })
  if(!response.ok) throw Error('Redis subscription failed')
  for await(const line of dataLines(response.body)){
    const [kind,topic]=line.split(',')
    if(topic===channel && (kind==='subscribe'||kind==='message')) yield kind
  }
}

export async function stream(res,session,store,listen=subscribe){
  const controller=new AbortController()
  const stop=()=>controller.abort()
  if(res.destroyed) return
  res.once('close',stop)
  const deadline=setTimeout(stop,270000)
  const startup=setTimeout(stop,10000)
  const {code,token}=session
  let version=0
  res.setHeader('Content-Type','text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control','no-cache, no-store, no-transform')
  res.setHeader('X-Accel-Buffering','no')
  res.write(': connected\n\n')
  const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000)
  try{
    // Read after subscription acknowledgement to cover the authentication gap.
    for await(const event of listen('a20-'+code,controller.signal)){
      clearTimeout(startup)
      if(controller.signal.aborted) break
      const view=await play({action:'poll',code,token,version},store)
      if(!view || controller.signal.aborted) continue
      version=view.version
      if(!res.write('data: '+JSON.stringify(view)+'\n\n') || view.end) break
    }
  }catch(e){
    if(!controller.signal.aborted) console.warn('SSE disconnected',e.name)
  }finally{
    clearInterval(heartbeat)
    clearTimeout(startup)
    clearTimeout(deadline)
    res.off('close',stop)
    stop()
    if(!res.destroyed) res.end()
  }
}
