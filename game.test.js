import test from 'node:test'
import assert from 'node:assert/strict'
import {play,nicknames} from './game.js'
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
  let time=0
  const call=(who,action,opts={})=>play({token:who?.token,code:host.code,action,...opts},redis,time+=5000)
  const a=await call(null,'join',{name:'가'})
  const b=await call(null,'join',{name:'나'})
  assert(!JSON.stringify(a).includes(answer.name))
  assert(!JSON.stringify(b).includes(a.token))
  await assert.rejects(call(a,'start'))
  await assert.rejects(call(host,'start'))
  return {call,a,b,host}
}
test('shared room, private answer, simultaneous moves and late join',async()=>{
  const {call,a,b,host}=await setup()
  const q={turn:0,field:'race',value:answer.attributes.race}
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

    return Response.json({result:await redis(...cmd)})
  })
  async function request(body,status=200){
    const res={code:200,setHeader(){},status(n){this.code=n;return this},json(v){this.data=v},end(){}}
    await handler({method:'POST',headers:{'content-type':'application/json','x-vercel-forwarded-for':'192.0.2.1'},body},res)
    assert.equal(res.code,status)
    return res.data
  }
  const {code,token}=await request({action:'create',name:'host',id:answer.id})
  assert.deepEqual(await request({action:'random'}),{code})
  const guest=await request({action:'join',name:'guest',code})
  assert.equal(guest.started,true)
  const view=await request({action:'poll',code,token:guest.token})
  assert.equal(view.answer,undefined)
  await request({action:'poll',code,token:guest.token,version:view.version},204)
  await request({action:'guess',code,token:guest.token,turn:0,id:'unknown'},400)
  const end=await request({action:'guess',code,token:guest.token,turn:0,id:answer.id})
  assert.equal(end.answer,answer.name)
})

import {handle} from './api/game.js'
import {Readable} from 'node:stream'
test('cooldown allows polling another player’s move',async()=>{
  const redis=memory()
  const {code,token}=await play({action:'create',name:'host',id:answer.id},redis)
  const run=(who,action,opts={},now=10000)=>play({code,token:who?.token,action,...opts},redis,now)
  const a=await run(null,'join',{name:'a'})
  const b=await run(null,'join',{name:'b'})
  await run(a,'guess',{turn:0,id:others[0].id})
  await assert.rejects(run(a,'guess',{turn:1,id:answer.id},14999),/1초/)
  await run(b,'guess',{turn:1,id:others[1].id},11000)
  const s=await run(a,'poll',{},12000)
  assert.equal(s.history.length,2)
  assert.equal(s.cooldown,3000)
  assert.equal((await run(a,'guess',{turn:2,id:answer.id},15000)).answer,answer.name)
})
test('IP budgets, body limit and retry header',async()=>{
  const store=memory()
  async function post(data,ip='192.0.2.1'){
    const req=Readable.from([JSON.stringify(data)])
    req.method='POST'
    req.headers={'content-type':'application/json','x-vercel-forwarded-for':ip}
    const res={code:200,setHeader(k,v){this[k]=v},status(n){this.code=n;return this},json(v){this.data=v},end(){}}
    await handle(req,res,store)
    return res
  }
  assert.equal((await post({name:'한'.repeat(800)})).code,413)
  const create={action:'create',name:'방장',id:answer.id}
  const {code,token}=(await post(create)).data
  for(let i=1;i<5;i++) assert.equal((await post(create)).code,200)
  const blocked=await post(create)
  assert.equal(blocked.code,429)
  assert.ok(Number(blocked['Retry-After'])>0)
  assert.equal((await post(create,'192.0.2.2')).code,200)
  for(let i=0;i<13;i++) assert.equal((await post({action:'join',code,name:String(i)})).code,i<12?200:429)
  for(let i=0;i<181;i++) assert.equal((await post({action:'poll',code,token},'192.0.2.3')).code,i<180?200:429)
})

import {EventEmitter,once} from 'node:events'
import {subscribe} from './stream.js'
test('SSE parses fragmented Upstash events including subscription acknowledgement',async t=>{
  const previous=process.env.UPSTASH_REDIS_REST_URL
  process.env.UPSTASH_REDIS_REST_URL='https://example.invalid'
  t.after(()=>{
    if(previous===undefined) delete process.env.UPSTASH_REDIS_REST_URL
    else process.env.UPSTASH_REDIS_REST_URL=previous
  })
  const message={id:'m',name:'교주',host:true,text:'반가워요, 여러분!'}
  const payload=Buffer.from(JSON.stringify(message)).toString('base64url')
  const body=Readable.toWeb(Readable.from(['data: sub','scribe,a20-AB,1\r\n\r\n:data\n','data: message,a20-AB,2\n\n','data: message,a20-AB,chat:'+payload+'\n\n'].map(x=>Buffer.from(x))))
  t.mock.method(globalThis,'fetch',async()=>new Response(body))
  const events=[]
  for await(const event of subscribe('a20-AB',new AbortController().signal)) events.push(event)
  assert.deepEqual(events,['subscribe','message',{chat:[message]}])
})
test('authenticated SSE, cooldown updates, reconnect snapshot and end', {timeout:3000},async()=>{
  const store=memory()
  const host=await play({action:'create',name:'host',id:answer.id},store)
  const code=host.code
  const move=(p,action,extra={})=>play({code,token:p?.token,action,...extra},store)
  const a=await move(null,'join',{name:'a'})
  const b=await move(null,'join',{name:'b'})
  function open(token){
    const res=Object.assign(new EventEmitter(),{
      setHeader(){},status(n){this.code=n;return this},json(){},end(){this.ended=true},
      write(line){
        if(line.startsWith('data:')) this.emit('view',JSON.parse(line.slice(5)))
        return true
      }
    })
    const req={method:'POST',headers:{'content-type':'application/json','x-vercel-forwarded-for':'192.0.2.1'},body:{action:'stream',code,token}}
    res.done=handle(req,res,store,store.listen)
    return res
  }
  const bad=open('bad')
  await bad.done
  assert.equal(bad.code,400)
  const first=open(a.token)
  const [initial]=await once(first,'view')
  assert.equal(initial.answer,undefined)
  assert(!JSON.stringify(initial).includes(host.token))
  assert.equal(initial.started,true)
  const own=once(first,'view')
  await move(a,'guess',{turn:0,id:others[0].id})
  await own
  const next=once(first,'view')
  await move(b,'guess',{turn:1,id:others[1].id})
  const [view]=await next
  assert.equal(view.history.length,2)
  assert.ok(view.cooldown>0)
  first.emit('close')
  await first.done
  const c=await move(null,'join',{name:'c'})
  const resumed=open(a.token)
  assert.equal((await once(resumed,'view'))[0].players.length,4)
  const end=once(resumed,'view')
  await move(c,'guess',{turn:2,id:answer.id})
  assert.equal((await end)[0].answer,answer.name)
  const delivered=once(resumed,'view')
  const {message}=await sendChat(await move(host,'poll'),'끝나고도 대화해요',store)
  assert.equal(message.host,true)
  assert.deepEqual((await delivered)[0],{chat:[message]})
  resumed.emit('close')
  await resumed.done
  assert.ok(resumed.ended)
})

test('server assigns distinct names to a full room and preserves session names',async()=>{
  const store=memory()
  const host=await play({action:'create',id:answer.id,name:'사용자 지정'},store)
  const {code}=host
  const names=[host.myName]
  for(let i=0;i<50;i++){
    const guest=await play({action:'join',code,name:'사용자 지정'},store)
    names.push(guest.myName)
    assert.deepEqual(guest.players,names)
  }
  assert.equal(new Set(names).size,51)
  assert(!names.includes('사용자 지정'))
  assert.equal((await play({action:'poll',code,token:host.token},store)).myName,host.myName)
  await assert.rejects(play({action:'join',code},store))
})

test('100 unique 교주 nicknames',()=>{
  assert.equal(nicknames.length,100)
  assert.equal(new Set(nicknames).size,100)
  assert.ok(nicknames.every(name=>name.endsWith(' 교주')))
})

test('room starts on creation and first guest can ask immediately',async()=>{
  const redis=memory()
  const host=await play({action:'create',id:answer.id},redis)
  assert.equal(host.started,true)
  assert.equal(host.history.length,0)
  const {code}=host
  const {token}=await play({action:'join',code},redis)
  const view=await play({action:'ask',code,token,turn:0,field:'race',value:answer.attributes.race},redis)
  assert.equal(view.history.length,1)
  assert.equal(view.history[0].yes,undefined)
})

import {roomCode} from './public/invite.js'
test('paste a room code or invitation URL',()=>{
  for(const text of [' AB12cd34 ','https://example.org/?room=AB12CD34','http://localhost:3000/?x=1&room=ab12cd34#top'])
    assert.equal(roomCode(text),'AB12CD34')
  for(const text of ['https://example.org/','https://example.org/?room=AB12CD345','AB12CD3G','https://?room=AB12CD34'])
    assert.equal(roomCode(text),'')
})

import {entry,remember,forget,joinRandom,confirmLeave} from './public/session.js'
function mockSessionStorage(t){
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const data=new Map()
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k),removeItem:k=>data.delete(k)
  }})
  t.after(()=>{
    if(original) Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage
  })
}
test('reopening by invite or code resumes host and guest without resetting cooldown',async t=>{
  mockSessionStorage(t)
  const store=memory()
  const host=await play({action:'create',id:answer.id},store)
  const {code}=host
  const guest=await play(entry(code),store)
  remember(code,guest.token)
  await play({action:'guess',code,token:guest.token,turn:0,id:others[0].id},store,10000)
  for(const input of [code.toLowerCase(),'https://example.org/?room='+code]){
    const view=await play(entry(input),store,11000)
    assert.equal(view.myName,guest.myName)
    assert.equal(view.cooldown,4000)
    assert.equal(view.players.length,2)
    assert.equal(view.answer,undefined)
  }
  forget(code)
  assert.equal(entry(code).action,'join')
  remember(code,host.token)
  const resumed=await play(entry(code),store)
  assert.equal(resumed.host,true)
  assert.equal(resumed.answer,answer.name)
  assert.equal(resumed.players.length,2)
  const random=await joinRandom(async body=>Response.json(await play(body,store)))
  const restored=await random.json()
  assert.equal(restored.token,host.token)
  assert.equal(restored.host,true)
  assert.deepEqual(restored.players,resumed.players)
})

import {labels,replies,remaining,pending,hasAttributeKeyword} from './public/schema.js'

test('shared automatic question quotas are independent and enforced server-side',async()=>{
  const {call,a,b}=await setup()
  let turn=0
  for(const field of ['race','personality','role','attackType','position']){
    const values=Object.keys(labels[field]).filter(v=>v!==answer.attributes[field])
    const limit=2
    for(let i=0;i<limit;i++){
      const view=await call(a,'ask',{turn:turn++,field,value:i?values[0]:answer.attributes[field],cost:2})
      assert.equal(view.chances,20-turn)
      const result=await call(b,'poll',{version:view.version})
      assert.equal(result.history.at(-1).yes,i===0)
      assert.equal(remaining(result.history,field),limit-i-1)
    }
    await assert.rejects(call(b,'ask',{turn,field,value:values.at(-1)}),/모두 사용/)
  }
})

test('private five-second window and three host denials',async()=>{
  const redis=memory()
  const host=await play({action:'create',id:answer.id,denialLimit:3},redis)
  assert.deepEqual(host.attributes,answer.attributes)
  const guest=await play({action:'join',code:host.code},redis)
  assert.equal(guest.attributes,undefined)
  let turn=0
  for(const field of ['role','position','attackType','race']){
    const start=turn*10000
    const call=(who,action,ms,extra={})=>play({code:host.code,token:who.token,action,turn,...extra},redis,start+ms)
    const value=turn===1?Object.keys(labels[field]).find(v=>v!==answer.attributes[field]):answer.attributes[field]
    const view=await call(guest,'ask',0,{field,value})
    turn++
    assert.equal(view.history.at(-1).question,undefined)
    assert.equal(view.history.at(-1).yes,undefined)
    await assert.rejects(call(guest,'deny',100))
    await assert.rejects(call(host,'reply',100,{reply:'예'}))
    await assert.rejects(call(guest,'guess',100,{id:answer.id}),/기다려/)
    if(turn<=3){
      const changed=await call(host,'deny',4999)
      assert.equal(changed.denials,3-turn)
    }
    await assert.rejects(call(host,'deny',4999))
    assert.equal(await call(guest,'poll',4999,{version:view.version}),null)
    await assert.rejects(call(host,'deny',5000))
    const shown=await call(guest,'poll',5000,{version:view.version})
    assert.equal(shown.history.at(-1).yes,turn===2||turn===4)
    assert.equal(shown.history.at(-1).denied,undefined)
    assert.equal(shown.denials,undefined)
    assert.ok(shown.history.every(h=>!('denied' in h)))
  }
  const end=await play({action:'guess',code:host.code,token:guest.token,id:answer.id,turn},redis,50000)
  assert.ok(end.end)
  assert.deepEqual(end.history.map(h=>!!h.denied),[true,true,true,false,false])
  assert.equal(end.attributes,undefined)
  assert.equal(end.denials,undefined)
})

test('only host can reply once, all five choices sync without consuming extra turns',async()=>{
  const {call,a,b,host}=await setup()
  assert.deepEqual(replies,['예','아니요','애매해요','모르겠어요','답변 불가'])
  for(const question of ['  ','가'.repeat(121),null]){
    await assert.rejects(call(a,'manual',{turn:0,question}))
  }
  for(const [i,reply] of replies.entries()){
    const question='직접 질문 '+i
    const turn=i+1
    const view=await call(a,'manual',{turn:i,question})
    assert.equal(pending(view.history).question,question)
    assert.equal(view.answer,undefined)
    await assert.rejects(call(b,'reply',{turn,reply}))
    await assert.rejects(call(host,'reply',{turn,reply:'기타'}))
    await assert.rejects(call(host,'reply',{turn:i,reply}))
    await assert.rejects(call(b,'guess',{turn,id:answer.id}),/기다려/)
    await call(host,'reply',{turn,reply})
    await assert.rejects(call(host,'reply',{turn,reply}))
    const after=await call(b,'poll')
    assert.equal(after.history.length,turn)
    assert.equal(after.history.at(-1).reply,reply)
    assert.equal(pending(after.history),null)
  }
})

test('after manual question 19, only a character guess can use turn 20',async()=>{
  const {call,a,b,host}=await setup()
  for(let turn=0;turn<18;turn++) await call(a,'guess',{turn,id:others[turn].id})
  await call(b,'manual',{turn:18,question:'전열인가요?'})
  await assert.rejects(call(a,'guess',{turn:19,id:answer.id}),/기다려/)
  await call(host,'reply',{turn:19,reply:'모르겠어요'})
  await assert.rejects(call(a,'ask',{turn:19,field:'race',value:answer.attributes.race}),/마지막/)
  await assert.rejects(call(b,'manual',{turn:19,question:'마법인가요?'}),/마지막/)
  const win=await call(a,'guess',{turn:19,id:answer.id})
  assert.equal(win.history.length,20)
  assert.match(win.end,/맞혔어요/)
})

test('attribute question can use the penultimate chance',async()=>{
  const {call,a,b}=await setup()
  for(let turn=0;turn<18;turn++) await call(a,'guess',{turn,id:others[turn].id})
  const view=await call(b,'ask',{turn:18,field:'race',value:answer.attributes.race})
  assert.equal(view.chances,1)
  await assert.rejects(call(a,'manual',{turn:19,question:'또?'}),/마지막/)
  const end=await call(a,'guess',{turn:19,id:others[19].id})
  assert.equal(end.chances,0)
  assert.equal(end.answer,answer.name)
})

test('manual warning covers attribute names and values, including spacing variants',()=>{
  for(const keyword of ['종족','성격','역할','공격방식','위치','배치 열','모든 열',
    ...Object.values(labels).flatMap(values=>Object.values(values))]){
    assert.ok(hasAttributeKeyword(keyword+'인가요?'),keyword)
  }
  assert.equal(hasAttributeKeyword('스파이인가요?'),false)
})

import {sendChat} from './chat.js'
test('chat authenticates sender, ignores spoofed identity and is independent of turns',async()=>{
  const store=memory()
  const host=await play({action:'create',id:answer.id},store)
  const code=host.code
  const guest=await play({action:'join',code},store)
  const view=await play({action:'manual',turn:0,code,token:guest.token,question:'안녕?'},store)
  async function chat(token,text,status=200){
    const res={code:200,setHeader(){},status(n){this.code=n;return this},json(v){this.data=v}}
    const body={action:'chat',token,text,code,host:true,name:host.myName}
    await handle({method:'POST',headers:{'content-type':'application/json','x-vercel-forwarded-for':'192.0.2.1'},body},res,store)
    assert.equal(res.code,status)
    return res.data.message
  }
  await chat('wrong','hi',400)
  await chat(guest.token,' ',400)
  await chat(guest.token,'가'.repeat(101),400)
  const text='😀'.repeat(100)
  const msg=await chat(guest.token,text)
  assert.deepEqual(msg,{id:msg.id,name:guest.myName,host:false,text})
  await chat(guest.token,'again',429)
  await chat(host.token,'안녕, 반가워요',400)
  assert.equal((await store('LRANGE','a20:'+code+':chat',-50,-1)).length,1)
  assert.equal(await play({action:'poll',code,token:guest.token,version:view.version},store),null)
  const replied=await play({action:'reply',code,token:host.token,turn:1,reply:'예'},store)
  assert.equal(replied.chances,19)
  assert.equal(replied.history.length,1)
})

test('chat keeps 50 messages per room and restores them on reconnect for the read-only host',async t=>{
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const store=memory()
  const host=await play({action:'create',id:answer.id},store)
  const other=await play({action:'create',id:answer.id},store)
  const code=host.code
  const guest=await play({action:'join',code},store)
  for(let i=0;i<=50;i++){
    now+=1000
    await sendChat(guest,String(i),store)
  }
  assert.deepEqual(await store('LRANGE','a20:'+other.code+':chat',-50,-1),[])
  const events=[]
  const res=Object.assign(new EventEmitter(),{
    setHeader(){},end(){},write(line){
      if(line.startsWith('data:')) events.push(JSON.parse(line.slice(5)))
      return events.length<2
    }
  })
  const body={action:'stream',code,token:host.token}
  await handle({method:'POST',headers:{'content-type':'application/json','x-vercel-forwarded-for':'192.0.2.1'},body},res,store,store.listen)
  assert.equal(events[1].snapshot,true)
  assert.deepEqual(events[1].chat.map(m=>m.text),Array.from({length:50},(_,i)=>String(i+1)))
})

for(const limit of [0,1,2,3]) test('host denial limit '+limit+' is fixed at creation',async()=>{
  const store=memory()
  const host=await play({action:'create',id:answer.id,denialLimit:limit},store)
  const code=host.code
  const guest=await play({action:'join',code,denialLimit:3},store)
  assert.equal(host.denials,limit)
  assert.equal(guest.denialLimit,limit)
  assert.equal(guest.denials,undefined)
  for(const [turn,field] of ['race','role','position','attackType'].entries()){
    const now=turn*5000
    const ask=await play({action:'ask',code,token:guest.token,turn,field,value:answer.attributes[field]},store,now)
    assert.equal(ask.revealIn,5000)
    const deny=()=>play({action:'deny',code,token:host.token,turn:turn+1,denialLimit:3},store,now+1)
    if(turn<limit) assert.equal((await deny()).denials,limit-turn-1)
    else await assert.rejects(deny(),/부정 기회/)
    const view=await play({action:'poll',code,token:guest.token},store,now+5000)
    assert.equal(view.denialLimit,limit)
    assert.equal(view.denials,undefined)
    assert.equal(view.history.at(-1).yes,turn>=limit)
  }
})

test('reject invalid denial limits',async()=>{
  for(const denialLimit of [-1,4,1.5,'2',null,false]){
    await assert.rejects(play({action:'create',id:answer.id,denialLimit},memory()),/부정/)
  }
})

test('new rooms default to denials off',async()=>{
  const host=await play({action:'create',id:answer.id},memory())
  assert.equal(host.denialLimit,0)
  assert.equal(host.denials,0)
})

test('random matching excludes finished, full and expired rooms',async t=>{
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const store=memory()
  const pick=()=>play({action:'random'},store)
  const create=()=>play({action:'create',id:answer.id},store)
  const join=code=>play({action:'join',code},store)
  const empty=()=>assert.rejects(pick(),/참여할 수 있는 방이 없어요/)
  await empty()
  const full=await create()
  for(let i=0;i<49;i++) await join(full.code)
  assert.deepEqual(await pick(),{code:full.code})
  const last=await join(full.code)
  await sendChat(last,'만석',store)
  await empty()
  const ended=await create()
  const guest=await join(ended.code)
  const active=await create()
  assert.ok([ended.code,active.code].includes((await pick()).code))
  await play({action:'guess',turn:0,id:answer.id,token:guest.token,code:ended.code},store)
  await sendChat(guest,'종료',store)
  assert.deepEqual(await pick(),{code:active.code})
  const player=await join(active.code)
  now+=30000
  await sendChat(player,'연장',store)
  now+=6000
  await empty()
})

test('random join retries a room that filled before entry and stops on no match',async t=>{
  mockSessionStorage(t)
  const actions=[]
  const result=await joinRandom(async body=>{
    actions.push(body.action)
    if(body.action==='random') return Response.json({code:actions.length===1?'AAAA1111':'BBBB2222'})
    if(body.code==='AAAA1111') return Response.json({error:'만석'},{status:400})
    return Response.json({code:body.code,host:false})
  })
  assert.deepEqual(actions,['random','join','random','join'])
  assert.deepEqual(await result.json(),{code:'BBBB2222',host:false})
  const empty=Response.json({error:'빈 방 없음'},{status:400})
  assert.equal(await joinRandom(async()=>empty),empty)
})

test('host leave ends immediately, exposes denied answer and rejects further turns',async()=>{
  const store=memory()
  const host=await play({action:'create',id:answer.id,denialLimit:1},store)
  const {code}=host
  const guest=await play({action:'join',code},store)
  const move=(who,action,extra={})=>play({code,action,token:who.token,...extra},store)
  await assert.rejects(move(guest,'leave'),/방장만/)
  await move(guest,'ask',{turn:0,field:'race',value:answer.attributes.race})
  await move(host,'deny',{turn:1})
  const ended=await move(host,'leave')
  assert.match(ended.end,/방장이 나가서/)
  const result=await move(guest,'poll')
  assert.equal(result.answer,answer.name)
  assert.equal(result.revealIn,0)
  assert.equal(result.history[0].denied,true)
  assert.equal(result.hostReturnIn,0)
  await assert.rejects(move(guest,'guess',{turn:1,id:answer.id}))
  await assert.rejects(play({action:'random'},store))
})

test('host tab close, reconnect, timeout and random matching',async t=>{
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const store=memory()
  const host=await play({action:'create',id:answer.id},store)
  const {code}=host
  const guest=await play({action:'join',code},store)
  const hostLink=(type,id)=>play({action:'poll',code,token:host.token},store,now,{type,id})
  const poll=()=>play({action:'poll',code,token:guest.token},store)
  const random=()=>play({action:'random'},store)
  await hostLink('open','first')
  await hostLink('open','second')
  await hostLink('close','first')
  assert.equal((await poll()).hostReturnIn,0)
  await hostLink('close','second')
  assert.equal((await poll()).hostReturnIn,120000)
  await assert.rejects(random())
  await assert.rejects(play({action:'join',code,randomJoin:true},store))
  await assert.rejects(play({action:'guess',turn:0,id:answer.id,code,token:guest.token},store),/돌아올/)
  now+=119999
  assert.equal((await poll()).hostReturnIn,1)
  await hostLink('open','third')
  assert.equal((await poll()).hostReturnIn,0)
  assert.deepEqual(await random(),{code})
  await play({action:'manual',turn:0,code,token:guest.token,question:'지도자인가요?'},store)
  await hostLink('close','third')
  now+=120000
  const ended=await hostLink('open','late')
  assert.match(ended.end,/120초/)
  const result=await poll()
  assert.equal(result.answer,answer.name)
  assert.equal(result.history[0].reply,'미답변')
  assert.equal(result.hostReturnIn,0)
  await assert.rejects(random())
})

test('SSE close, reconnect and explicit host exit reach listeners', {timeout:3000},async()=>{
  const store=memory()
  const host=await play({action:'create',id:answer.id},store)
  const {code}=host
  const guest=await play({action:'join',code},store)
  function open(who){
    const res=Object.assign(new EventEmitter(),{
      setHeader(){},end(){},write(line){
        if(line.startsWith('data:')) this.emit('view',JSON.parse(line.slice(5)))
        return true
      }
    })
    const body={action:'stream',code,token:who.token}
    res.done=handle({method:'POST',headers:{'content-type':'application/json','x-vercel-forwarded-for':'192.0.2.1'},body},res,store,store.listen)
    return res
  }
  const h=open(host)
  await once(h,'view')
  const g=open(guest)
  await once(g,'view')
  const away=once(g,'view')
  h.emit('close')
  await h.done
  const [notice]=await away
  assert.ok(notice.hostReturnIn>119000)
  const back=once(g,'view')
  const h2=open(host)
  assert.equal((await back)[0].hostReturnIn,0)
  const end=once(g,'view')
  await play({action:'leave',code,token:host.token},store)
  assert.equal((await end)[0].answer,answer.name)
  h2.emit('close')
  g.emit('close')
  await Promise.all([g.done,h2.done])
})

test('only a host sees the exit warning and cancellation makes no request',async()=>{
  const host={code:'12345678',token:'host',host:true}
  const calls=[]
  const request=async body=>{calls.push(body);return Response.json({end:'종료'})}
  assert.equal(await confirmLeave(host,request,text=>{
    assert.match(text,/즉시 종료.*정답이 공개/)
    return false
  }),false)
  assert.equal(await confirmLeave({...host,host:false},request,assert.fail),true)
  assert.equal(await confirmLeave({...host,end:'종료'},request,()=>false),false)
  assert.deepEqual(calls,[])
  assert.equal(await confirmLeave(host,request,()=>true),true)
  assert.deepEqual(calls,[{action:'leave',code:host.code,token:host.token,round:undefined}])
  await assert.rejects(confirmLeave(host,async()=>Response.json({error:'실패'},{status:400}),()=>true),/실패/)
})

test('lost host heartbeat triggers a grace period even without a close event',async()=>{
  const store=memory()
  const host=await play({action:'create',id:answer.id},store,0)
  const guest=await play({action:'join',code:host.code},store,0)
  const poll=(who,now,type)=>play({action:'poll',token:who.token,code:host.code},store,now,type?{type,id:'host'}:null)
  await poll(host,0,'open')
  await poll(host,15000,'renew')
  assert.equal((await poll(guest,35000)).hostReturnIn,0)
  assert.equal((await poll(guest,50000)).hostReturnIn,120000)
  assert.equal((await poll(guest,170000)).answer,answer.name)
})

test('transfer after a win and restart with the same players, chat and fresh game state',async()=>{
  const store=memory()
  const host=await play({action:'create',id:answer.id,denialLimit:2},store)
  const {code}=host
  const guest=await play({action:'join',code},store)
  const offline=await play({action:'join',code},store)
  const move=(p,action,extra={},event)=>play({code,token:p.token,action,...extra},store,Date.now(),event)
  for(const p of [host,guest]) await move(p,'poll',{}, {type:'open',id:p.myName})
  await assert.rejects(move(host,'transfer',{target:guest.myName}),/종료 후/)
  await assert.rejects(move(host,'restart',{id:answer.id}),/종료 후/)
  await move(guest,'guess',{id:answer.id,turn:0})
  const ended=await move(host,'poll')
  assert.deepEqual(ended.successors,[guest.myName])
  await sendChat(ended,'다음 판도 같이 해요',store)
  await assert.rejects(move(host,'transfer',{target:offline.myName}),/접속 중/)
  await assert.rejects(move(guest,'transfer',{target:host.myName}),/방장만/)
  const former=await move(host,'transfer',{target:guest.myName})
  assert.equal(former.host,false)
  assert.equal(former.players[0],guest.myName)
  await assert.rejects(move(host,'restart',{id:answer.id}),/방장만/)
  const beforeRestart=await move(guest,'poll')
  const next=await move(guest,'restart',{id:others[0].id,round:1})
  await assert.rejects(sendChat(beforeRestart,'늦은 메시지',store),/바뀌었어요/)
  assert.equal(next.host,true)
  assert.equal(next.answer,others[0].name)
  assert.equal(next.round,2)
  assert.equal(next.denials,2)
  assert.equal(next.cooldown,0)
  assert.equal(next.end,undefined)
  assert.deepEqual(next.history,[])
  assert.equal(next.chances,20)
  assert.equal(next.code,code)
  assert.deepEqual(next.players,former.players)
  assert.equal((await store('LRANGE','a20:'+code+':chat',-50,-1)).length,1)
  assert.equal((await move(host,'poll')).answer,undefined)
  await assert.rejects(sendChat(next,'힌트',store),/방장은/)
  await assert.rejects(move(host,'guess',{id:answer.id,turn:0,round:1}),/새 게임/)
  assert.equal((await move(host,'guess',{id:others[0].id,turn:0,round:2})).answer,others[0].name)
})

for(const reason of ['leave','timeout','close']) test('automatic succession to an online guest on '+reason,async()=>{
  const store=memory()
  const host=await play({action:'create',id:answer.id},store)
  const {code}=host
  const a=await play({action:'join',code},store)
  const b=await play({action:'join',code},store)
  let now=Date.now()
  const link=(p,type)=>play({action:'poll',token:p.token,code},store,now,{type,id:p.myName})
  await link(host,'open')
  await link(a,'open')
  await link(b,'open')
  await link(b,'close')
  if(reason==='close') await play({action:'guess',token:a.token,code,id:answer.id,turn:0},store,now)
  if(reason==='leave') await play({action:'leave',code,token:host.token},store,now)
  else await link(host,'close')
  if(reason==='timeout'){
    for(let i=0;i<8;i++){now+=15000;await link(a,'renew')}
  }
  const promoted=await play({action:'poll',code,token:a.token},store,now)
  assert.ok(promoted.end)
  assert.equal(promoted.host,true)
  assert.equal(promoted.answer,answer.name)
  assert.deepEqual(promoted.successors,[])
  const restarted=await play({action:'restart',code,token:a.token,id:others[0].id},store,now)
  assert.equal(restarted.round,2)
  assert.equal((await link(host,'open')).host,false)
})
