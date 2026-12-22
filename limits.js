import {createHash} from 'node:crypto'
import {isIP} from 'node:net'
import {GameError,RateError} from './game.js'

// Return a positive TTL on rejection. Read the room in the same round trip.
export const guard = `
for i=2,#KEYS do
  local n=redis.call('INCR',KEYS[i])
  if n==1 then redis.call('EXPIRE',KEYS[i],tonumber(ARGV[i*2-2])) end
  if n>tonumber(ARGV[i*2-1]) then
    return math.max(1,redis.call('TTL',KEYS[i]))
  end
end
if ARGV[1]=='create' then return 0 end
return redis.call('GET',KEYS[1])
`
export async function limitedPlay(body,ip,redis,play){
  if(!isIP(ip)) throw Error('Missing platform IP')
  const action=body?.action
  if(!['create','join','random','restart','transfer','leave','poll','ask','manual','reply','deny','guess'].includes(action)) throw new GameError('잘못된 요청입니다.')
  const key='a20:limit:'+createHash('sha256').update(ip).digest('hex')
  const limits=[[key,60,180]]
  if(body.stream===true && typeof body.token==='string'){
    const client=createHash('sha256').update(body.token).digest('hex')
    limits.push([key+':stream:'+client,60,8])
  }
  if(action==='create') limits.push([key+':create',600,5])
  if(action==='random') limits.push([key+':random',60,12])
  if(action==='join') limits.push([key+':join',60,12])
  async function read(room){
    const result=await redis('EVAL',guard,1+limits.length,room,...limits.map(l=>l[0]),action,...limits.flatMap(l=>l.slice(1)))
    if(typeof result==='number' && result>0) throw new RateError(result)
    return result
  }
  if(action==='create'||action==='random') await read(key+':unused')
  return play(body,(op,...args)=>op==='GET'?read(args[0]):redis(op,...args))
}
