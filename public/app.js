import {remember,forget,entry,joinRandom,confirmLeave} from './session.js'
import {roomCode} from './invite.js'
import {dataLines} from './events.js'
import {labels,titles,replies,autoFields,remaining,pending,hasAttributeKeyword} from './schema.js'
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
  $('denialSettings').hidden=mode!=='create'
  $('picker').hidden=mode==='join'
  $('enter').textContent=mode==='create'?'방 만들기':'참여하기'
}
function pick(action){
  move=action
  tabs('ask','guess',move)
  $('manual').classList.toggle('active',move==='manual')
  $('options').hidden=move!=='ask'
  $('custom').hidden=move!=='manual'
  $('picker').hidden=move!=='guess'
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
  $('submit').textContent=move==='guess'?'정답 제출 · 1회 사용':move==='ask'?'속성 질문 · 1회 사용':'직접 질문 · 1회 사용'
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
function updateFields(history){
  const previous=$('field').value
  const available=state.chances<2?[]:autoFields.filter(field=>remaining(history,field)>0)
  options($('field'),available.map(field=>[field,titles[field]+' · '+remaining(history,field)+'회 남음']))
  if(available.includes(previous)) $('field').value=previous
  $('ask').disabled=!available.length
  if(!available.length && move==='ask') pick('manual')
  if(available.length) $('field').onchange()
}
$('field').onchange=()=>{
  const field=$('field').value
  const previous=$('value').value
  const choices=Object.entries(labels[field]).filter(([,name])=>
    !state.history.some(h=>h.kind!=='manual' && h.question===titles[field]+' · '+name))
  options($('value'),choices)
  if(choices.some(([code])=>code===previous)) $('value').value=previous
}
function showTraits(s){
  const bar=$('traits')
  bar.hidden=!s.host
  if(!s.host) return
  bar.replaceChildren(...autoFields.map(field=>{
    const icon=document.createElement('img')
    const value=s.attributes[field]
    const slot=document.createElement('span')
    slot.title=icon.alt=titles[field]+' · '+labels[field][value]
    slot.setAttribute('aria-label',slot.title)
    slot.setAttribute('role','img')
    slot.textContent=labels[field][value][0]
    icon.onload=()=>slot.replaceChildren(icon)
    const path='/assets/icons/'+field+'/'+value
    icon.onerror=()=>{
      icon.onerror=null
      icon.src=path+'.png'
    }
    icon.src=path+'.webp'
    return slot
  }), s.denialLimit?'부정 '+s.denials+'회 남음':'부정 꺼짐')
}
let hostCountdown
function showHostStatus(s){
  clearInterval(hostCountdown)
  const notice=$('hostAway')
  notice.hidden=!s.hostReturnIn
  if(notice.hidden) return
  const until=Date.now()+s.hostReturnIn
  function tick(){
    const seconds=Math.ceil((until-Date.now())/1000)
    notice.textContent=seconds>0?'방장 연결이 끊겼어요. '+seconds+'초 안에 돌아오지 않으면 게임이 종료돼요.':'게임 종료 확인 중…'
    if(seconds<=0) clearInterval(hostCountdown)
  }
  tick()
  hostCountdown=setInterval(tick,1000)
}
let revealCountdown
function showPending(s){
  clearInterval(revealCountdown)
  const item=s.end?null:pending(s.history)
  $('controls').hidden=s.host||!!s.end||!!item||!!s.hostReturnIn
  $('waiting').hidden=!item
  $('replies').replaceChildren()
  if(!item) return
  $('pendingTitle').textContent=s.host?'답변을 선택하세요':'방장이 답변하는 중이에요'
  $('hostHint').hidden=!s.host
  $('pendingQuestion').textContent=item.name+' · '+item.question
  if(item.kind==='ask'){
    $('hostHint').hidden=true
    $('pendingQuestion').textContent=s.host?
      item.question+'? · '+(item.denied?'부정 적용':'실제 답')+' · '+(item.yes?'예':'아니요'):
      item.name+' 님의 속성 질문'
    const button=document.createElement('button')
    if(s.host && !item.denied && s.denials){
      button.textContent='부정 · '+(item.yes?'아니요':'예')+'로 변경'
      button.onclick=()=>send('deny',{turn:s.history.length})
      $('replies').append(button)
    }
    const deadline=Date.now()+s.revealIn
    function tick(){
      const seconds=Math.ceil((deadline-Date.now())/1000)
      $('pendingTitle').textContent=seconds>0?seconds+'초 뒤 공개':'공개 중…'
      if(seconds<=0){
        clearInterval(revealCountdown)
        button.disabled=true
      }
    }
    revealCountdown=setInterval(tick,100)
    tick()
  }else if(s.host){
    for(const reply of replies){
      const button=document.createElement('button')
      button.textContent=reply
      button.onclick=()=>send('reply',{reply,turn:s.history.length})
      $('replies').append(button)
    }
  }
}
for(const id of ['create','join']) $(id).onclick=()=>setup(id)
for(const id of ['ask','manual','guess']) $(id).onclick=()=>pick(id)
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
function updateDenialSettings(){
  $('denialLimit').disabled=!$('allowDenial').checked
}
$('allowDenial').onchange=updateDenialSettings
updateDenialSettings()
setup(invite?'join':'create')
function showNextGame(s,previous){
  const newRound=previous && s.round!==previous.round
  const managing=s.host && !!s.end
  $('nextGame').hidden=!s.end
  $('hostActions').hidden=!managing
  if(previous && previous.players[0]!==s.players[0]){
    message(s.host?'방장이 되었어요.':s.players[0]+' 님이 방장이 되었어요.')
  }
  if(newRound || previous?.host!==s.host || !!previous?.end!==!!s.end){
    choose(null)
    $(managing?'nextPicker':'target').append($('picker'))
    $('caption').textContent=managing?'다음 게임의 비밀 사도':'정답 후보'
    pick('manual')
    $('picker').hidden=!managing
    $('question').value=''
    if(newRound){
      $('gamePane').scrollTop=0
      unread.log=0
      $('logTab').querySelector('span').hidden=true
      if(activeFeed==='chat') $('preview').hidden=true
      message(s.round+'번째 게임이 시작됐어요.')
    }
  }
  if(!s.end) return
  $('nextHost').textContent=managing?'다음 게임을 시작하거나 방장을 넘겨주세요.':
    s.players[0]+' 님이 다음 게임을 준비하고 있어요.'
  if(!managing) return
  const select=$('successor'),previousName=select.value
  const online=s.successors
  options(select,[['',online.length?'다음 방장 선택':'접속 중인 참가자 없음'],...online.map(name=>[name,name])])
  if(online.includes(previousName)) select.value=previousName
  select.disabled=!online.length
  $('transfer').disabled=!select.value
}
$('successor').onchange=()=>{$('transfer').disabled=!$('successor').value}
$('transfer').onclick=()=>{
  const target=$('successor').value
  if(target && window.confirm(target+' 님에게 방장을 넘기시겠어요?')) send('transfer',{target})
}
$('restart').onclick=()=>send('restart',{id:selected?.id})
function render(s){
  if(state && s.version<state.version) return
  if(!state){
    history.replaceState(null,'','/?room='+s.code)
    if(!remember(s.code,s.token)) message('저장소가 차단되어 탭을 닫으면 복귀가 어려울 수 있어요.')
  }
  const previousState=state
  state=s
  until=Date.now()+s.cooldown
  updateSubmit()
  $('home').hidden=true
  const entering=$('room').hidden
  $('room').hidden=false
  $('chatForm').hidden=s.host && !s.end
  $('chatReadOnly').hidden=!$('chatForm').hidden
  if(entering) layoutFeeds()
  $('number').textContent=s.code
  $('count').textContent='방장 '+s.players[0]+' · 참가자 '+(s.players.length-1)+'명 (누적)'
  $('myName').textContent=(s.host?'방장 · ':'나 · ')+s.myName
  $('names').textContent=s.players.join(' · ')
  $('status').textContent=s.end||'공동 기회 '+s.chances+'회 남음'
  const notice=$('denialNotice')
  notice.hidden=s.host||!!s.end
  if(!notice.hidden){
    if(s.denialLimit){
      const count=document.createElement('strong')
      count.textContent=['','한 번','두 번','세 번'][s.denialLimit]
      notice.replaceChildren('방장은 속성 질문에 ',count,' 거짓말할 수 있어요.')
    }else notice.textContent='부정이 꺼져 있어요. 속성 질문에는 실제 답이 공개돼요.'
  }
  document.querySelector('progress').value=20-s.chances
  $('answer').textContent=s.answer?'정답은 '+s.answer+(s.end?'':' · 방장에게만 보여요'):''
  showNextGame(s,previousState)
  const finalTurn=s.chances===1 && !pending(s.history) && !s.end
  $('actions').hidden=finalTurn
  if(finalTurn){
    $('status').textContent='마지막 1회 · 정답 도전만 가능해요'
    if(move!=='guess') choose(null)
    pick('guess')
  }else updateFields(s.history)
  showTraits(s)
  showHostStatus(s)
  showPending(s)
  $('log').replaceChildren(...s.history.filter(h=>!h.revealAt).map((h,i)=>{
    const row=document.createElement('div'),text=document.createElement('span'),result=document.createElement('strong')
    const denied=s.end && h.denied
    row.className=denied?'row denied':'row'
    text.textContent=(i+1)+'. '+(denied?'[부정] ':'')+h.name+' › '+h.question+(h.kind==='manual'?'':'?')
    result.textContent=h.kind==='manual'?(h.reply||'답변 대기'):(h.yes?'예':'아니요')
    if(denied) result.textContent+=' → 실제 '+(h.yes?'아니요':'예')
    result.className=result.textContent==='예'?'yes':result.textContent==='아니요'?'':'neutral'
    row.append(text,result)
    return row
  }).reverse())
  if(!$('log').childElementCount) $('log').textContent='공개된 질문과 답이 여기에 쌓여요.'
  if(previousState){
    for(const [index,h] of s.history.entries()){
      const old=previousState.history[index]
      if(h.revealAt || (h.kind==='manual' && !h.reply)) continue
      if(old && !old.revealAt && (old.kind!=='manual'||old.reply)) continue
      notifyFeed('log',(h.reply||(h.yes?'예':'아니요'))+' · '+h.question)
    }
  }
  if(!s.end && s.host && pending(s.history) && previousState?.history.length!==s.history.length){
    $('waiting').scrollIntoView({block:'nearest'})
  }
}
let expired=false,connection,delay=1000,retryAfter=0
function disconnect(){
  clearTimeout(timer)
  connection?.abort()
  connection=null
  $('live').textContent=''
}
function connect(){
  clearTimeout(timer)
  if(!state||expired||(document.hidden&&!state.host)||connection) return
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
      expired=true
      $('chatSend').disabled=true
      $('controls').hidden=$('waiting').hidden=true
      $('live').textContent='방이 만료됐어요.'
      return
    }
    if(response.status===429) retryAfter=Date.now()+(Number(response.headers.get('Retry-After'))||10)*1000
    if(!response.ok) throw Error()
    for await(const line of dataLines(response.body,reset)){
      if(connection!==controller) return
      delay=1000
      $('live').textContent='● 실시간 연결됨'
      const event=JSON.parse(line)
      if(event.chat) showChat(event.chat,event.snapshot)
      else render(event)
    }
  }catch{
    // Network interruptions and function timeouts reconnect below.
  }finally{
    clearTimeout(watchdog)
    controller.abort()
    if(connection===controller){
      connection=null
      if(!expired && (!document.hidden||state.host)){
        $('live').textContent='다시 연결 중…'
        retryAfter=Math.max(retryAfter,Date.now()+delay+Math.random()*500)
        delay=Math.min(30000,delay*2)
        connect()
      }
    }
  }
}
const messages=$('messages'),chatInput=$('chatInput')
const messageIds=new Set()
const feeds=['log','chat']
const unread={log:0,chat:0}
const mobile=window.matchMedia('(max-width:760px)')
let activeFeed='log',chatLoaded=false
function scrollChat(){
  messages.scrollTop=messages.scrollHeight
}
function selectFeed(id){
  activeFeed=id
  for(const feed of feeds){
    const selected=id===feed,tab=$(feed+'Tab')
    $(feed).hidden=mobile.matches && !selected
    tab.setAttribute('aria-selected',String(selected))
    tab.tabIndex=selected?0:-1
  }
  unread[id]=0
  $(id+'Tab').querySelector('span').hidden=true
  $('preview').hidden=true
  if(id==='chat') scrollChat()
  else $('log').scrollTop=0
}
function layoutFeeds(){
  for(const id of feeds){
    unread[id]=0
    $(id+'Tab').querySelector('span').hidden=true
    $(id).setAttribute('role',mobile.matches?'tabpanel':'region')
    $(id).setAttribute('aria-labelledby',id+(mobile.matches?'Tab':'Title'))
  }
  selectFeed(activeFeed)
  if(!mobile.matches) scrollChat()
}
mobile.addEventListener('change',layoutFeeds)
layoutFeeds()
for(const id of feeds){
  const tab=$(id+'Tab')
  tab.onclick=()=>selectFeed(id)
  tab.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return
    e.preventDefault()
    const next=e.key==='Home'?'log':e.key==='End'?'chat':id==='log'?'chat':'log'
    selectFeed(next)
    $(next+'Tab').focus()
  }
}
function notifyFeed(id,text){
  if(!mobile.matches || activeFeed===id) return
  const badge=$(id+'Tab').querySelector('span')
  badge.hidden=false
  badge.textContent=++unread[id]
  const preview=$('preview')
  preview.hidden=false
  preview.textContent=(id==='chat'?'채팅  ':'새 답변  ')+text
  preview.title=preview.textContent
  preview.onclick=()=>{
    selectFeed(id)
    $(id+'Tab').focus()
  }
}
function showChat(batch,snapshot=false){
  const silent=snapshot && !chatLoaded
  chatLoaded=true
  const atBottom=messages.scrollHeight-messages.scrollTop-messages.clientHeight<20
  for(const item of batch){
    if(messageIds.has(item.id)) continue
    messageIds.add(item.id)
    const line=document.createElement('div'),name=document.createElement('strong')
    name.textContent=(item.host?'방장 · ':'')+item.name
    if(item.host) name.className='chatHost'
    if(item.name===state.myName) line.className='mine'
    line.append(name,document.createTextNode(item.text))
    messages.append(line)
    if(messageIds.size>50){
      messageIds.delete(messageIds.values().next().value)
      messages.firstElementChild.remove()
    }
    if(!silent && item.name!==state.myName) notifyFeed('chat',item.name+' · '+item.text)
  }
  if((!mobile.matches || activeFeed==='chat') && atBottom) scrollChat()
}
$('chatForm').onsubmit=async e=>{
  e.preventDefault()
  const button=$('chatSend'),status=$('chatStatus'),text=chatInput.value.trim()
  if(button.disabled||!state||(state.host&&!state.end)||expired) return
  if(!text||[...text].length>100){
    status.textContent='채팅은 1~100자로 입력하세요.'
    return
  }
  button.disabled=true
  status.textContent=''
  let wait=0
  try{
    const response=await fetch('/api/game',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'chat',code:state.code,token:state.token,text}),
      signal:AbortSignal.timeout(10000)
    })
    const data=await response.json()
    if(!response.ok){
      status.textContent=data.error||'메시지를 보내지 못했어요.'
      return
    }
    wait=1000
    if(chatInput.value.trim()===text) chatInput.value=''
    showChat([data.message])
    scrollChat()
    if(!$('chat').hidden && document.activeElement===button) chatInput.focus()
  }catch{
    status.textContent='전송 여부를 확인하지 못했어요. 채팅 기록을 확인해 주세요.'
  }finally{
    setTimeout(()=>{button.disabled=expired},wait)
  }
}
function requestGame(body){
  return fetch('/api/game',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(10000)})
}
async function send(action,extra={}){
  if(busy) return
  if(['create','guess','restart'].includes(action)&&!selected) return message('검색 결과에서 사도를 선택하세요.')
  busy=true
  $('submit').disabled=$('enter').disabled=$('randomJoin').disabled=true
  if(action==='random') $('randomJoin').textContent='참여할 방을 찾고 있어요…'
  try{
    const response=action==='random'?await joinRandom(requestGame):await requestGame({
      action,code:state?.code,token:state?.token,version:state?.version,round:state?.round,turn:state?.history.length,...extra
    })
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
    if(action==='manual' && $('question').value===extra.question) $('question').value=''
    render(data)
  }catch{message('연결을 확인해 주세요.')}
  finally{
    busy=false
    $('enter').disabled=$('randomJoin').disabled=false
    $('randomJoin').textContent='랜덤 방 참여'
    updateSubmit()
    connect()
  }
}
$('randomJoin').onclick=()=>send('random')
$('enter').onclick=()=>{
  if(mode==='create'){
    const denialLimit=$('allowDenial').checked?Number($('denialLimit').value):0
    return send('create',{id:selected?.id,denialLimit})
  }
  const request=entry($('code').value)
  if(!request.code) return message('8자리 방 코드를 확인하세요.')
  return send(request.action,request)
}
$('submit').onclick=()=>{
  if(move==='manual'){
    const question=$('question').value
    if(hasAttributeKeyword(question) && !window.confirm(
      '속성 키워드가 포함되어 있어요. 속성을 직접 물으면 방장이 ‘답변 불가’를 선택할 수 있어요.\n답변 불가여도 공동 기회 1회가 차감됩니다. 그대로 제출할까요?'
    )) return
    return send(move,{question})
  }
  if(move==='guess') return send(move,{id:selected?.id})
  return send(move,{field:$('field').value,value:$('value').value})
}
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(location.href);message('초대 링크를 복사했어요.')}
  catch{message('주소창의 링크를 공유하세요.')}
}
$('leave').onclick=async()=>{
  $('leave').disabled=true
  try{
    if(!await confirmLeave(state,requestGame)) return
  }catch(error){
    return message(error.message)
  }finally{
    $('leave').disabled=false
  }
  location.assign('/')
}
function sizeRoom(){
  const viewport=window.visualViewport
  if(!viewport) return
  $('room').style.setProperty('--visible-height',viewport.height+'px')
}
window.visualViewport?.addEventListener('resize',sizeRoom)
sizeRoom()
document.onvisibilitychange=()=>document.hidden&&!state?.host?disconnect():connect()
window.addEventListener('pagehide',disconnect)
window.addEventListener('pageshow',connect)
try{
  rows=await (await fetch('/characters.json')).json()
  const saved=entry(invite)
  if(saved.token) await send('poll',saved)
  $('enter').disabled=$('randomJoin').disabled=false
}catch{message('사도 데이터를 불러오지 못했어요. 새로고침해 주세요.')}
