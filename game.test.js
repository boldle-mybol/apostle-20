import test from 'node:test'
import assert from 'node:assert/strict'
import {play} from './game.js'
import {memory} from './local.js'
import {validate} from './public/schema.js'
import rows from './data/characters/characters.json' with {type:'json'}
const [answer,...others]=rows

test('schema',()=>{
  assert.equal(validate(rows).size,rows.length)
  for(const change of [{id:''},{name:' '},{aliases:[1]},{attributes:{}},{attributes:{...answer.attributes,race:'요정'}},{image:''}]){
    assert.throws(()=>validate([{...answer,...change}]))
  }
  assert.throws(()=>validate([answer,answer]))
  assert.throws(()=>validate({}))
})
async function setup(){
  const redis=memory()
  const host=await play({action:'create',name:'방장',id:answer.id},redis)
  const call=(who,action,opts={})=>play({token:who?.token,code:host.code,action,...opts},redis)
  const a=await call(null,'join',{name:'가'})
  const b=await call(null,'join',{name:'나'})
  assert(!JSON.stringify(a).includes(answer.name))
  assert(!JSON.stringify(b).includes(a.token))
  await assert.rejects(call(a,'start'))
  await call(host,'start')
  return {call,a,b,host}
}
test('shared room, private answer, simultaneous moves and late join',async()=>{
  const {call,a,b,host}=await setup()
  const q={turn:0,field:'role',value:answer.attributes.role}
  await assert.rejects(call(host,'ask',q))
  await assert.rejects(call(null,'poll'))
  await assert.rejects(call(a,'ask',{...q,value:'invalid'}))
  const results=await Promise.allSettled([call(a,'ask',q),call(b,'guess',{turn:0,id:others[0].id})])
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  const late=await call(null,'join',{name:'다'})
  assert.equal(late.history.length,1)
  assert.equal(late.history[0].yes,true)
  assert.equal(await call(a,'poll',{version:late.version}),null)
  await assert.rejects(call(a,'ask',{...q,turn:1}))
  await assert.rejects(call(b,'guess',{turn:0,id:answer.id}))
  const win=await call(b,'guess',{turn:1,id:answer.id})
  assert.equal(win.answer,answer.name)
  assert.deepEqual((await call(a,'poll')).history,win.history)
})
for(const correct of [true,false]) test('20th turn correct='+correct,async()=>{
  const {call,a,b}=await setup()
  let s
  for(let turn=0;turn<20;turn++){
    s=await call(turn%2?a:b,'guess',{turn,id:turn===19&&correct?answer.id:others[turn].id})
  }
  assert.equal(s.end.includes('맞혔어요'),correct)
  assert.equal(s.answer,answer.name)
  await assert.rejects(call(a,'guess',{turn:20,id:answer.id}))
})

import handler from './api/game.js'
test('Vercel handler with simulated Redis REST',async t=>{
  const redis=memory()
  t.mock.method(globalThis,'fetch',async (_,opts)=>{
    const cmd=JSON.parse(opts.body)
    if(cmd[0]==='EVAL') assert.equal(cmd[2],1)
    return Response.json({result:await redis(...cmd)})
  })
  async function request(body,status=200){
    const res={code:200,setHeader(){},status(n){this.code=n;return this},json(v){this.data=v},end(){}}
    await handler({method:'POST',headers:{'content-type':'application/json'},body},res)
    assert.equal(res.code,status)
    return res.data
  }
  const {code,token}=await request({action:'create',name:'host',id:answer.id})
  const guest=await request({action:'join',name:'guest',code})
  await request({action:'start',code,token})
  const view=await request({action:'poll',code,token:guest.token})
  assert.equal(view.answer,undefined)
  await request({action:'poll',code,token:guest.token,version:view.version},204)
  await request({action:'guess',code,token:guest.token,turn:0,id:'unknown'},400)
  const end=await request({action:'guess',code,token:guest.token,turn:0,id:answer.id})
  assert.equal(end.answer,answer.name)
})
