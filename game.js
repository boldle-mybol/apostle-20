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
export async function play(b,redis,now=Date.now()) {
  check(b && typeof b==='object')
  const {action,token,id,field,value}=b
  const creating=action==='create'
  const code=creating?randomBytes(4).toString('hex').toUpperCase():b.code
  check(typeof code==='string' && /^[A-F0-9]{8}$/.test(code),'방 코드를 확인하세요.')
  const key='a20:'+code
  const raw=creating?null:await redis('GET',key)
  check(creating||raw,'방이 없거나 만료됐어요.')
  const room=creating?{players:[],history:[],version:0}:JSON.parse(raw)
  let me=room.players.find(p=>p.token===token)
  if (creating || action==='join') {
    check(room.players.length<51 && !room.end,'입장할 수 없는 방입니다.')
    me={token:randomUUID(),name:nickname(room.players)}
    room.players.push(me)
  }
  check(me,'입장 정보가 만료됐어요.')
  const host=me===room.players[0]
  if (creating) {
    check(db.has(id),'사도를 선택하세요.')
    room.answer=db.get(id)
    room.started=true
  } else if(action==='reply'){
    const question=pending(room.history)
    check(host && !room.end && question,'방장만 대기 중인 질문에 답할 수 있어요.')
    check(b.turn===room.history.length,'이미 처리된 질문입니다.')
    check(replies.includes(b.reply),'답변을 선택하세요.')
    question.reply=b.reply
  } else if (['ask','manual','guess'].includes(action)) {
    const left=chancesLeft(room.history)
    check(!host && !room.end && left>0,'지금은 제출할 수 없어요.')
    check(!pending(room.history),'방장의 답변을 기다려 주세요.')
    check(room.history.length===b.turn,'다른 사람이 먼저 제출했어요. 기록을 확인하세요.')
    check(left>1 || action==='guess','마지막 기회에는 사도만 지목할 수 있어요.')
    check(action!=='ask' || left>=3,'속성 질문은 기회가 3회 이상 남아야 해요.')
    const wait=(me.nextMove || 0)-now
    if(wait>0) throw new RateError(Math.ceil(wait/1000))
    const entry={name:me.name,kind:action,cost:action==='ask'?2:1}
    if(action==='guess'){
      check(db.has(id),'사도를 선택하세요.')
      entry.question='정답 · '+db.get(id).name
      entry.yes=room.answer.id===id
    }else if(action==='ask'){
      check(autoFields.includes(field) && typeof value==='string' && Object.hasOwn(labels[field],value),'종족과 성격만 자동 질문할 수 있어요.')
      check(remaining(room.history,field)>0,titles[field]+' 질문은 ‘예’가 나오거나 두 번 사용하면 종료돼요.')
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
  if (action!=='poll') {
    room.version++
    const next=JSON.stringify(room)
    // Compare and set so simultaneous requests cannot overwrite a turn.
    const saved=creating?await redis('SET',key,next,'EX',7200,'NX'):
      await redis('EVAL',"if redis.call('get',KEYS[1]) == ARGV[1] then redis.call('set',KEYS[1],ARGV[2],'EX',7200) redis.call('publish',ARGV[3],ARGV[4]) return 1 end return 0",1,key,raw,next,'a20-'+code,String(room.version))
    check(saved,'방이 변경됐어요. 다시 시도하세요.')
  } else if (room.version===b.version) return null
  return {chances,cooldown:Math.max(0,(me.nextMove||0)-now),code,host,myName:me.name,token:me.token,players:room.players.map(p=>p.name),version:room.version,
    started:true,history:room.history,end:room.end,answer:host||room.end?room.answer.name:undefined}
}
