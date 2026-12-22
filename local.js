// Local preview only. Vercel calls api/game.js directly.
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {play,GameError} from './game.js'
export function memory(){
  const rooms=new Map()
  return async (op,key,...args)=>{
    if(op==='GET') return rooms.get(key)
    if(op==='SET'){
      if(rooms.has(key)) return null
      rooms.set(key,args[0])
    }else if(op==='EVAL'){
      const [,room,expected,next]=args
      if(rooms.get(room)!==expected) return 0
      rooms.set(room,next)
    }else throw Error(op)
    return 'OK'
  }
}
if(import.meta.main || process.argv[1]?.endsWith('/local.js')){
  const redis=memory()
  const files={'/':'index.html','/app.js':'app.js','/style.css':'style.css','/schema.js':'schema.js','/characters.json':'characters.json'}
  const types={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json'}
  createServer(async(req,res)=>{
    const path=req.url.split('?')[0]
    if(Object.hasOwn(files,path)){
      const file=files[path]
      res.setHeader('Content-Type',types[file.split('.').pop()]+'; charset=utf-8')
      return res.end(readFileSync('public/'+file))
    }
    if(path!=='/api/game'||req.method!=='POST') return res.writeHead(404).end()
    res.setHeader('Content-Type','application/json')
    try{
      let body=''
      for await(const part of req) body+=part
      const result=await play(JSON.parse(body),redis)
      if(!result) return res.writeHead(204).end()
      res.end(JSON.stringify(result))
    }catch(e){res.writeHead(400).end(JSON.stringify({error:e instanceof GameError?e.message:'요청 오류'}))}
  }).listen(3000,'127.0.0.1',()=>console.log('http://127.0.0.1:3000'))
}
