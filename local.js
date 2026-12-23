import {pickRoom,saveRoom} from './rooms.js'
import {appendChat,channelEvent} from './chat.js'
import {EventEmitter,on} from 'node:events'
// Local preview only. Vercel calls api/game.js directly.
import {createServer} from 'node:http'
import {readFileSync,readFile} from 'node:fs'
import {handle} from './api/game.js'
import {guard} from './limits.js'
export function memory(){
  const rooms=new Map()
  const timers=new Map()
  const available=new Map()
  const counters=new Map()
  const chats=new Map()
  const bus=new EventEmitter().setMaxListeners(0)
  const store=async (op,key,...args)=>{
    if(op==='LRANGE') return [...(chats.get(key)||[])]
    if(op==='EVAL' && key===appendChat){
      const [,room,list,limit,json,channel,payload,round,hostName]=args
      if(!rooms.has(room)) return -1
      const current=JSON.parse(rooms.get(room))
      if((current.round??1)!==round || current.players[0].name!==hostName) return -2
      if(counters.get(limit)?.until>Date.now()) return 0
      counters.set(limit,{until:Date.now()+1000})
      chats.set(list,[...(chats.get(list)||[]),json].slice(-50))
      bus.emit(channel,payload)
      return 1
    }
    if(op==='GET') return rooms.get(key)
    if(op==='EVAL' && key===guard){
      const [count,room]=args
      for(let i=2;i<=count;i++){
        const k=args[i],offset=count+2*i-2
        let entry=counters.get(k)
        if(!entry || entry.until<=Date.now()){
          entry={n:0,until:Date.now()+args[offset]*1000}
          counters.set(k,entry)
        }
        if(++entry.n>args[offset+1]) return Math.ceil((entry.until-Date.now())/1000)
      }
      return args[count+1]==='create'?0:rooms.get(room)
    }
    if(op==='EVAL' && key===pickRoom){
      const [,,now,draw]=args
      for(const [id,expires] of available) if(expires<=now) available.delete(id)
      return [...available.keys()][Math.floor(draw*available.size/2**32)]??null
    }
    if(op==='EVAL' && key===saveRoom){
      const [,room,,,expected,next,channel,,closeAt,status,,expires,mode,action]=args
      if((rooms.get(room)??'')!==expected) return 0
      if(action==='restart') chats.delete(room+':chat')
      rooms.set(room,next)
      clearTimeout(timers.get(room))
      timers.set(room,setTimeout(()=>{
        available.delete(room)
        rooms.delete(room)
        chats.delete(room+':chat')
        timers.delete(room)
      },Math.max(1,closeAt-Date.now())).unref())
      if(status==='open') available.set(room,expires)
      else available.delete(room)
      if(expected && mode!=='silent') bus.emit(channel)
    }else throw Error(op)
    return 'OK'
  }
  store.listen=async function*(channel,signal){
    const events=on(bus,channel,{signal})
    try{
      yield 'subscribe'
      for await(const [payload] of events) yield channelEvent(payload)
    }finally{await events.return()}
  }
  return store
}
if(import.meta.main || process.argv[1]?.endsWith('/local.js')){
  const redis=memory()
  const files={'/session.js':'session.js','/invite.js':'invite.js','/events.js':'events.js','/':'index.html','/app.js':'app.js','/style.css':'style.css','/schema.js':'schema.js','/characters.json':'characters.json'}
  const types={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json'}
  createServer(async(req,res)=>{
    const path=req.url.split('?')[0]
    if(/^\/assets\/icons\/[a-zA-Z]+\/[a-z]+\.(webp|png)$/.test(path)){
      return readFile('public'+path,(err,data)=>{
        if(err) return res.writeHead(404).end()
        res.writeHead(200,{'Content-Type':path.endsWith('.webp')?'image/webp':'image/png'}).end(data)
      })
    }
    if(Object.hasOwn(files,path)){
      const file=files[path]
      res.setHeader('Content-Type',types[file.split('.').pop()]+'; charset=utf-8')
      return res.end(readFileSync('public/'+file))
    }
    if(path!=='/api/game'||req.method!=='POST') return res.writeHead(404).end()
    res.setHeader('Content-Type','application/json')
    delete req.headers['x-vercel-forwarded-for']
    delete req.headers['x-forwarded-for']
    res.status=n=>{res.statusCode=n;return res}
    res.json=data=>res.end(JSON.stringify(data))
    return handle(req,res,redis,redis.listen)
  }).listen(3000,'127.0.0.1',()=>console.log('http://127.0.0.1:3000'))
}
