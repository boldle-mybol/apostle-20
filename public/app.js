import {labels,titles} from './schema.js'
const $=id=>document.getElementById(id)
const invite=new URLSearchParams(location.search).get('room')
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
function search(){
  const q=$('search').value.trim().toLowerCase()
  options($('list'),[['','사도를 선택하세요'],...rows.filter(c=>[c.name,...c.aliases].some(n=>n.toLowerCase().includes(q))).map(c=>[c.id,c.name])])
  $('info').textContent=''
}
$('search').oninput=search
$('list').onchange=()=>{
  const c=rows.find(c=>c.id===$('list').value)
  $('info').textContent=c?Object.keys(labels).map(k=>labels[k][c.attributes[k]]).join(' · '):''
}
options($('field'),Object.entries(titles))
$('field').onchange=()=>options($('value'),Object.entries(labels[$('field').value]))
$('field').onchange()
for(const id of ['create','join']) $(id).onclick=()=>setup(id)
for(const id of ['ask','guess']) $(id).onclick=()=>pick(id)
$('code').value=invite||''
setup(invite?'join':'create')
function render(s){
  if(!state){
    $('target').append($('picker'))
    $('caption').textContent='정답 후보'
    $('search').value=''
    search()
    pick('ask')
    history.replaceState(null,'','/?room='+s.code)
    sessionStorage.setItem(s.code,s.token)
  }
  state=s
  until=Date.now()+s.cooldown
  updateSubmit()
  $('home').hidden=true
  $('room').hidden=false
  $('number').textContent=s.code
  $('count').textContent='방장 '+s.players[0]+' · 참가자 '+(s.players.length-1)+'명 (누적)'
  $('names').textContent=s.players.join(' · ')
  $('status').textContent=s.end||(!s.started?'게임 시작 대기 중':'공동 기회 '+(20-s.history.length)+'회 남음')
  document.querySelector('progress').value=s.history.length
  $('answer').textContent=s.answer?'정답은 '+s.answer+(s.end?'':' · 방장에게만 보여요'):s.started?'질문과 추측은 모두가 공유해요.':'방장이 시작하면 함께 질문할 수 있어요.'
  $('start').hidden=!s.host||s.started
  $('start').disabled=s.players.length<2
  $('controls').hidden=s.host||!s.started||!!s.end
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
let retryPoll=0
function schedule(){
  clearTimeout(timer)
  if(state&&!state.end&&!document.hidden) timer=setTimeout(()=>send('poll'),Math.max(retryPoll-Date.now(),until>Date.now()?1000:state.started?3000:5000))
}
async function send(action,extra={}){
  if(busy) return
  busy=true
  clearTimeout(timer)
  $('submit').disabled=$('enter').disabled=true
  try{
    const response=await fetch('/api/game',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,code:state?.code,token:state?.token,version:state?.version,turn:state?.history.length,...extra}),
      signal:AbortSignal.timeout(10000)})
    if(response.status===204) return
    if(response.status===429){
      const seconds=Number(response.headers.get('Retry-After'))||5
      if(action==='poll') retryPoll=Date.now()+seconds*1000
      return message(seconds+'초 후 다시 시도하세요.')
    }
    const data=await response.json()
    if(!response.ok){
      if(action==='poll'&&response.status===400){
        sessionStorage.removeItem(state?.code||invite)
        if(state) state.end=true
      }
      return message(data.error)
    }
    render(data)
  }catch{message('연결을 확인해 주세요.')}
  finally{busy=false;$('enter').disabled=false;updateSubmit();schedule()}
}
$('enter').onclick=()=>send(mode,{name:$('name').value,code:$('code').value.trim().toUpperCase(),id:$('list').value})
$('start').onclick=()=>send('start')
$('submit').onclick=()=>send(move,{field:$('field').value,value:$('value').value,id:$('list').value})
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(location.href);message('초대 링크를 복사했어요.')}
  catch{message('주소창의 링크를 공유하세요.')}
}
$('leave').onclick=()=>location.assign('/')
document.onvisibilitychange=()=>{if(!document.hidden&&state&&!state.end)send('poll');else schedule()}
try{
  rows=await (await fetch('/characters.json')).json()
  search()
  if(invite&&sessionStorage.getItem(invite)) await send('poll',{code:invite,token:sessionStorage.getItem(invite)})
  $('enter').disabled=false
}catch{message('사도 데이터를 불러오지 못했어요. 새로고침해 주세요.')}
