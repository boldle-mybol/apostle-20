import {channelEvent} from './chat.js'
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
    const [kind,topic,payload]=line.split(',')
    if(topic===channel && (kind==='subscribe'||kind==='message')) yield kind==='subscribe'?kind:channelEvent(payload)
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
  let version=0,revealTimer
  res.setHeader('Content-Type','text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control','no-cache, no-store, no-transform')
  res.setHeader('X-Accel-Buffering','no')
  res.write(': connected\n\n')
  const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000)
  function write(data){
    if(!res.write('data: '+JSON.stringify(data)+'\n\n')) stop()
  }
  async function refresh(){
    const view=await play({action:'poll',code,token,version},store)
    if(!view || view.version<=version || controller.signal.aborted) return
    version=view.version
    clearTimeout(revealTimer)
    if(view.revealIn){
      const delay=Math.max(1,view.history.at(-1).revealAt-Date.now()+1)
      revealTimer=setTimeout(()=>refresh().catch(stop),delay)
    }
    write(view)
  }
  try{
    // Read after subscription acknowledgement to cover the authentication gap.
    for await(const event of listen('a20-'+code,controller.signal)){
      clearTimeout(startup)
      if(controller.signal.aborted) break
      if(event.chat){
        write(event)
      }else{
        await refresh()
        if(event==='subscribe' && !controller.signal.aborted){
          const messages=await store('LRANGE','a20:'+code+':chat',-50,-1)
          if(messages.length && !controller.signal.aborted) write({chat:messages.map(json=>JSON.parse(json)),snapshot:true})
        }
      }
      if(controller.signal.aborted) break
    }
  }catch(e){
    if(!controller.signal.aborted) console.warn('SSE disconnected',e.name)
  }finally{
    clearTimeout(revealTimer)
    clearInterval(heartbeat)
    clearTimeout(startup)
    clearTimeout(deadline)
    res.off('close',stop)
    stop()
    if(!res.destroyed) res.end()
  }
}
