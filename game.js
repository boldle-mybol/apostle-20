import {updatePresence,reconnectGrace,candidates,passHost,promote,hostLease} from './presence.js'
import {openRooms,roomTTL,saveRoom,randomRoom} from './rooms.js'
import {randomBytes,randomUUID,randomInt} from 'node:crypto'
import rows from './data/characters/characters.json' with {type:'json'}
import {validate,labels,titles,replies,autoFields,remaining,pending} from './public/schema.js'
const db = validate(rows)
const traits=[
  ['졸린', '용감한', '신난', '느긋한', '엉뚱한', '씩씩한', '부지런한', '조용한', '유쾌한', '당당한'],
  ['장난스러운', '쾌활한', '수줍은', '명랑한', '재빠른', '다정한', '친절한', '상냥한', '차분한', '든든한'],
  ['귀여운', '깜찍한', '사랑스러운', '포근한', '따뜻한', '푸근한', '온화한', '너그러운', '순한', '착한'],
  ['영리한', '똑똑한', '현명한', '지혜로운', '예리한', '꼼꼼한', '신중한', '치밀한', '노련한', '기발한'],
  ['진지한', '대담한', '과감한', '침착한', '의젓한', '굳센', '강인한', '의연한', '묵묵한', '멋진'],
  ['발랄한', '활기찬', '활발한', '산뜻한', '상큼한', '해맑은', '밝은', '반가운', '행복한', '즐거운'],
  ['배고픈', '배부른', '나른한', '느린', '어리둥절한', '심심한', '바쁜', '한가한', '쑥스러운', '궁금한'],
  ['말랑한', '폭신한', '푹신한', '보송한', '뽀송뽀송한', '동그란', '둥글둥글한', '쫀득한', '달콤한', '고소한'],
  ['신비로운', '수상한', '비밀스러운', '특별한', '독특한', '엉성한', '어설픈', '소심한', '얌전한', '솔직한'],
  ['자유로운', '평화로운', '여유로운', '낭만적인', '근사한', '화려한', '눈부신', '찬란한', '소중한', '기운찬'],
].flat()
export const nicknames=Object.freeze(traits.map(trait=>trait+' 교주'))
function nickname(players){
  const used=new Set(players.map(p=>p.name))
  const available=nicknames.filter(name=>!used.has(name))
  return available[randomInt(available.length)]
}
export class GameError extends Error {}
export class RateError extends GameError {
  constructor(seconds){
    super(seconds+'초 후 다시 시도하세요.')
    this.seconds=seconds
  }
}
function check(ok,message='잘못된 요청입니다.') {
  if (!ok) throw new GameError(message)
}
// Preserve the original one-chance price for entries saved before costs were recorded.
function chancesLeft(history){
  return history.reduce((left,h)=>left-(h.cost??1),20)
}
export async function play(b,redis,now=Date.now(),presence=null,retries=3) {
  check(b && typeof b==='object')
  const {action,token,id,field,value}=b
  if(action==='random'){
    const key=await randomRoom(redis)
    check(key,'지금은 참여할 수 있는 방이 없어요. 새 방을 만들어 보세요.')
    return {code:key.slice(4)}
  }
  const creating=action==='create'
  const code=creating?randomBytes(4).toString('hex').toUpperCase():b.code
  check(typeof code==='string' && /^[A-F0-9]{8}$/.test(code),'방 코드를 확인하세요.')
  const key='a20:'+code
  const raw=creating?null:await redis('GET',key)
  check(creating||raw,'방이 없거나 만료됐어요.')
  const room=creating?{players:[],history:[],version:0}:JSON.parse(raw)
  let me=room.players.find(p=>p.token===token)
  if(!creating && action!=='join') check(me,'입장 정보가 만료됐어요.')
  const {changed:presenceChanged,notify:statusChanged}=updatePresence(room,me,now,presence)
  room.round??=1
  if(b.round!==undefined && action!=='poll') check(b.round===room.round,'새 게임이 시작됐어요.')
  if(action==='join' && b.randomJoin) check(room.hostUntil>now,'방장 연결이 끊겼어요.')
  if (creating || action==='join') {
    check(room.players.length<51 && !room.end,'입장할 수 없는 방입니다.')
    me={token:randomUUID(),name:nickname(room.players)}
    room.players.push(me)
  }
  check(me,'입장 정보가 만료됐어요.')
  const wasHost=me===room.players[0]
  const last=room.history.at(-1)
  if(last?.revealAt<=now) delete last.revealAt
  if(creating){
    room.denialLimit=b.denialLimit===undefined?0:b.denialLimit
    check([0,1,2,3].includes(room.denialLimit),'부정은 끄거나 1~3회로 설정하세요.')
  }
  const denialLimit=room.denialLimit??3
  if(creating || action==='restart'){
    if(!creating){
      check(wasHost && room.end,'게임 종료 후 방장만 다시 시작할 수 있어요.')
      room.round++
      room.history=[]
      delete room.end
      for(const player of room.players) delete player.nextMove
      room.hostUntil=now+hostLease
    }
    check(db.has(id),'사도를 선택하세요.')
    room.answer=db.get(id)
    room.started=true
  }else if(action==='transfer'){
    check(wasHost && room.end,'게임 종료 후 방장만 인계할 수 있어요.')
    const target=candidates(room,now).find(p=>p.name===b.target)
    check(target,'접속 중인 참가자를 선택하세요.')
    promote(room,target)
  }else if(action==='leave'){
    check(wasHost,'방장만 게임을 종료할 수 있어요.')
    room.end??='방장이 나가서 게임이 종료됐어요.'
    delete me.links
    room.hostUntil=now
    passHost(room,now)
  } else if(action==='deny'){
    check(wasHost && !room.end && last?.revealAt>now && last.kind==='ask' && b.turn===room.history.length,'부정할 수 있는 질문이 없어요.')
    check(!last.denied && room.history.filter(h=>h.denied).length<denialLimit,'부정 기회를 사용할 수 없어요.')
    last.denied=true
    last.yes=!last.yes
  } else if(action==='reply'){
    const question=pending(room.history)
    check(wasHost && !room.end && question?.kind==='manual','방장만 대기 중인 질문에 답할 수 있어요.')
    check(b.turn===room.history.length,'이미 처리된 질문입니다.')
    check(replies.includes(b.reply),'답변을 선택하세요.')
    question.reply=b.reply
  } else if (['ask','manual','guess'].includes(action)) {
    const left=chancesLeft(room.history)
    check(room.hostUntil>now,'방장이 돌아올 때까지 기다려 주세요.')
    check(!wasHost && !room.end && left>0,'지금은 제출할 수 없어요.')
    check(!pending(room.history),'방장의 답변을 기다려 주세요.')
    check(room.history.length===b.turn,'다른 사람이 먼저 제출했어요. 기록을 확인하세요.')
    check(left>1 || action==='guess','마지막 기회에는 사도만 지목할 수 있어요.')
    const wait=(me.nextMove || 0)-now
    if(wait>0) throw new RateError(Math.ceil(wait/1000))
    const entry={name:me.name,kind:action,cost:1}
    if(action==='guess'){
      check(db.has(id),'사도를 선택하세요.')
      entry.question='정답 · '+db.get(id).name
      entry.yes=room.answer.id===id
    }else if(action==='ask'){
      check(autoFields.includes(field) && typeof value==='string' && Object.hasOwn(labels[field],value),'속성과 값을 확인하세요.')
      check(remaining(room.history,field)>0,titles[field]+' 질문 기회를 모두 사용했어요.')
      entry.revealAt=now+5000
      entry.field=field
      entry.question=titles[field]+' · '+labels[field][value]
      entry.yes=room.answer.attributes[field]===value
    }else{
      check(typeof b.question==='string' && b.question.trim() && b.question.length<=120,'질문을 1~120자로 입력하세요.')
      entry.question=b.question.trim().replace(/\s+/g,' ')
    }
    check(!room.history.some(h=>h.question===entry.question && (h.kind==='manual')===(action==='manual')),'이미 확인한 내용입니다.')
    me.nextMove=now+5000
    room.history.push(entry)
    if(action==='guess' && entry.yes) room.end=me.name+' 님이 맞혔어요!'
  } else check(['join','poll'].includes(action))
  const chances=chancesLeft(room.history)
  if(!room.end && chances===0 && !pending(room.history)){
    room.end='20번의 기회를 모두 썼어요.'
  }
  if(room.end){
    if(last?.revealAt) delete last.revealAt
    if(last?.kind==='manual' && !last.reply) last.reply='미답변'
  }
  const host=me===room.players[0]
  const away=!room.end && room.hostUntil<=now
  if (action!=='poll' || presenceChanged) {
    // Denial only changes the host view until the scheduled reveal.
    const silent=action==='poll' && !statusChanged
    if(action!=='deny' && !silent) room.version++
    const next=JSON.stringify(room)
    const available=!room.end && !away && room.players.length<51
    const saved=await redis('EVAL',saveRoom,3,key,key+':chat',openRooms,
      raw||'',next,'a20-'+code,String(room.version),roomTTL,available?'open':'closed',now,room.hostUntil??0,silent?'silent':'notify')
    if(!saved && retries && !creating && action!=='join'){
      return play(b,redis,now,presence,retries-1)
    }
    check(saved,'방이 변경됐어요. 다시 시도하세요.')
  }
  const waiting=pending(room.history)
  const delay=waiting?.revealAt-now
  // Reserve intermediate versions for a private denial and the timed reveal.
  const version=room.version*6+(away?3:0)+(delay?(host && waiting.denied?1:0):2)
  if(action==='poll' && version===b.version) return null
  const history=(host || room.end)?room.history:room.history.map(({denied,...h})=>
    h.revealAt?{kind:'ask',name:h.name,revealAt:h.revealAt,cost:1}:h)
  const privateInfo=host?{attributes:room.answer.attributes,denials:denialLimit-room.history.filter(h=>h.denied).length,successors:room.end?candidates(room,now).map(p=>p.name):undefined}:{}
  const hostReturnIn=away?room.hostUntil+reconnectGrace-now:0
  return {round:room.round,hostReturnIn,hostCheckAt:room.end?(room.hostUntil>now?room.hostUntil:undefined):room.hostUntil+(away?reconnectGrace:0),
    chances,denialLimit,cooldown:Math.max(0,(me.nextMove||0)-now),code,host,myName:me.name,token:me.token,players:room.players.map(p=>p.name),version,revealIn:delay||0,...privateInfo,
    started:true,history,end:room.end,answer:host||room.end?room.answer.name:undefined}
}
