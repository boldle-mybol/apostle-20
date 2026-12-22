import {remember,forget,entry} from './session.js'
import {roomCode} from './invite.js'
import {dataLines} from './events.js'
import {labels,titles} from './schema.js'
const $=id=>document.getElementById(id)
const invite=roomCode(new URLSearchParams(location.search).get('room')||'')
let state,rows=[],mode,move,busy=false,timer,notice
function message(text){
  $('error').textContent=text
  clearTimeout(notice)
  notice=setTimeout(()=>$('error').textContent='',4000)
}
function options(el,items){
  el.replaceChildren(...items.map(([key,text])=>new Option(text,key)))
}
function tabs(a,b,choice){
  for(const id of [a,b]) $(id).classList.toggle('active',id===choice)
}
function setup(action){
  mode=action
  tabs('create','join',mode)
  $('invite').hidden=mode==='create'
  $('picker').hidden=mode==='join'
  $('enter').textContent=mode==='create'?'방 만들기':'참여하기'
}
function pick(action){
  move=action
  tabs('ask','guess',move)
  $('options').hidden=move==='guess'
  $('picker').hidden=move==='ask'
  updateSubmit()
}
let until=0, countdown
function updateSubmit(){
  clearTimeout(countdown)
  const seconds=Math.ceil((until-Date.now())/1000)
  $('submit').disabled=busy||seconds>0
  if(seconds>0){
    $('submit').textContent=seconds+'초 후 제출 가능'
    countdown=setTimeout(updateSubmit,250)
    return
  }
  $('submit').textContent=move==='ask'?'질문하기 · 1회 사용':'정답 제출 · 1회 사용'
}
let selected
const input=$('search'), matches=$('matches')
function choose(c){
  selected=c
  input.value=c?.name??''
  matches.hidden=true
  $('info').textContent=c?Object.keys(labels).map(k=>labels[k][c.attributes[k]]).join(' · '):''
}
function search(){
  const q=input.value.trim().toLowerCase()
  const results=rows.filter(c=>[c.name,...c.aliases].some(n=>n.toLowerCase().includes(q)))
  selected=results.find(c=>c.name.toLowerCase()===q)
  $('info').textContent=selected?Object.keys(labels).map(k=>labels[k][selected.attributes[k]]).join(' · '):''
  matches.replaceChildren(...results.map(c=>{
    const button=document.createElement('button')
    button.textContent=c.name
    button.onclick=()=>choose(c)
    return button
  }))
  if(!results.length) matches.textContent='일치하는 사도가 없어요.'
  matches.scrollTop=0
  matches.hidden=false
}
input.onfocus=search
input.onclick=()=>{if(matches.hidden) search()}
input.oninput=search
input.onkeydown=e=>{
  if(e.isComposing) return
  if(e.key==='Escape') matches.hidden=true
  if(e.key==='ArrowDown'){e.preventDefault(); matches.querySelector('button')?.focus()}
  if(e.key==='Enter'&&!matches.hidden){
    if(selected) choose(selected)
    else matches.querySelector('button')?.click()
  }
}
document.addEventListener('click',e=>{
  if(!$('picker').contains(e.target)) matches.hidden=true
})
options($('field'),Object.entries(titles))
$('field').onchange=()=>options($('value'),Object.entries(labels[$('field').value]))
$('field').onchange()
for(const id of ['create','join']) $(id).onclick=()=>setup(id)
for(const id of ['ask','guess']) $(id).onclick=()=>pick(id)
$('code').value=invite||''
// Read the full clipboard before the browser applies maxlength.
$('code').onpaste=e=>{
  if(!e.clipboardData) return
  const text=e.clipboardData.getData('text/plain')
  const code=roomCode(text)
  if(!code && text.length<=8 && !text.includes('/')) return
  e.preventDefault()
  $('code').value=code
  if(!code) message('8자리 방 코드나 초대 링크를 확인하세요.')
}
setup(invite?'join':'create')
function render(s){
  if(state && s.version<state.version) return
  if(s.end) disconnect()
  if(!state){
    $('target').append($('picker'))
    $('caption').textContent='정답 후보'
    choose(null)
    pick('ask')
    history.replaceState(null,'','/?room='+s.code)
    if(!remember(s.code,s.token)) message('저장소가 차단되어 탭을 닫으면 복귀가 어려울 수 있어요.')
  }
  state=s
  until=Date.now()+s.cooldown
  updateSubmit()
  $('home').hidden=true
  $('room').hidden=false
  $('number').textContent=s.code
  $('count').textContent='방장 '+s.players[0]+' · 참가자 '+(s.players.length-1)+'명 (누적)'
  $('myName').textContent='내 닉네임 · '+s.myName
  $('names').textContent=s.players.join(' · ')
  $('status').textContent=s.end||'공동 기회 '+(20-s.history.length)+'회 남음'
  document.querySelector('progress').value=s.history.length
  $('answer').textContent=s.answer?'정답은 '+s.answer+(s.end?'':' · 방장에게만 보여요'):'질문과 추측은 모두가 공유해요.'
  $('controls').hidden=s.host||!!s.end
  $('log').replaceChildren(...s.history.map((h,i)=>{
    const row=document.createElement('div'),text=document.createElement('span'),result=document.createElement('strong')
    row.className='row'
    text.textContent=(i+1)+'. '+h.name+' › '+h.question+'?'
    result.textContent=h.yes?'예':'아니요'
    result.className=h.yes?'yes':''
    row.append(text,result)
    return row
  }).reverse())
  if(!s.history.length) $('log').textContent='아직 질문이 없어요.'
}
let connection,delay=1000,retryAfter=0
function disconnect(){
  clearTimeout(timer)
  connection?.abort()
  connection=null
  $('live').textContent=''
}
function connect(){
  clearTimeout(timer)
  if(!state||state.end||document.hidden||connection) return
  timer=setTimeout(receive,Math.max(0,retryAfter-Date.now()))
}
async function receive(){
  const controller=new AbortController()
  connection=controller
  $('live').textContent='연결 중…'
  let watchdog
  const reset=()=>{
    clearTimeout(watchdog)
    watchdog=setTimeout(()=>controller.abort(),40000)
  }
  reset()
  try{
    const response=await fetch('/api/game',{
      method:'POST',signal:controller.signal,
      headers:{'Content-Type':'application/json',Accept:'text/event-stream'},
      body:JSON.stringify({action:'stream',code:state.code,token:state.token})
    })
    if(response.status===400){
      forget(state.code)
      state.end=true
      $('controls').hidden=true
      $('live').textContent='방이 만료됐어요.'
      return
    }
    if(response.status===429) retryAfter=Date.now()+(Number(response.headers.get('Retry-After'))||10)*1000
    if(!response.ok) throw Error()
    for await(const line of dataLines(response.body,reset)){
      if(connection!==controller) return
      delay=1000
      $('live').textContent='● 실시간 연결됨'
      render(JSON.parse(line))
      if(state.end) return
    }
  }catch{
    // Network interruptions and function timeouts reconnect below.
  }finally{
    clearTimeout(watchdog)
    controller.abort()
    if(connection===controller){
      connection=null
      if(!state.end && !document.hidden){
        $('live').textContent='다시 연결 중…'
        retryAfter=Math.max(retryAfter,Date.now()+delay+Math.random()*500)
        delay=Math.min(30000,delay*2)
        connect()
      }
    }
  }
}
async function send(action,extra={}){
  if(busy) return
  if((action==='create'||action==='guess')&&!selected) return message('검색 결과에서 사도를 선택하세요.')
  busy=true
  $('submit').disabled=$('enter').disabled=true
  try{
    const response=await fetch('/api/game',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,code:state?.code,token:state?.token,version:state?.version,turn:state?.history.length,...extra}),
      signal:AbortSignal.timeout(10000)})
    if(response.status===204) return
    if(response.status===429){
      const seconds=Number(response.headers.get('Retry-After'))||5
      return message(seconds+'초 후 다시 시도하세요.')
    }
    const data=await response.json()
    if(!response.ok){
      if(action==='poll'&&response.status===400){
        forget(extra.code)
        if(state) state.end=true
      }
      return message(data.error)
    }
    render(data)
  }catch{message('연결을 확인해 주세요.')}
  finally{busy=false;$('enter').disabled=false;updateSubmit();connect()}
}
$('enter').onclick=()=>{
  if(mode==='create') return send('create',{id:selected?.id})
  const request=entry($('code').value)
  if(!request.code) return message('8자리 방 코드를 확인하세요.')
  return send(request.action,request)
}
$('submit').onclick=()=>send(move,{field:$('field').value,value:$('value').value,id:selected?.id})
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(location.href);message('초대 링크를 복사했어요.')}
  catch{message('주소창의 링크를 공유하세요.')}
}
$('leave').onclick=()=>location.assign('/')
document.onvisibilitychange=()=>document.hidden?disconnect():connect()
window.addEventListener('pagehide',disconnect)
window.addEventListener('pageshow',connect)
try{
  rows=await (await fetch('/characters.json')).json()
  const saved=entry(invite)
  if(saved.token) await send('poll',saved)
  $('enter').disabled=false
}catch{message('사도 데이터를 불러오지 못했어요. 새로고침해 주세요.')}
