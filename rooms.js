import {randomInt} from 'node:crypto'

export const openRooms='a20:open-rooms'
export const closingDelay=60000

// Keep the index and room in sync in the same compare-and-set operation.
export const saveRoom=`
local current=redis.call('GET',KEYS[1])
if (current or '') ~= ARGV[1] then return 0 end
if ARGV[10]=='restart' then redis.call('DEL',KEYS[2]) end
redis.call('SET',KEYS[1],ARGV[2])
redis.call('PEXPIREAT',KEYS[1],ARGV[5])
redis.call('PEXPIREAT',KEYS[2],ARGV[5])
if ARGV[6]=='open' then
  redis.call('ZREMRANGEBYSCORE',KEYS[3],'-inf',ARGV[7])
  redis.call('ZADD',KEYS[3],ARGV[8],KEYS[1])
else
  redis.call('ZREM',KEYS[3],KEYS[1])
end
if current and ARGV[9]~='silent' then redis.call('PUBLISH',ARGV[3],ARGV[4]) end
return 1`

export const pickRoom=`
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',ARGV[1])
local count=redis.call('ZCARD',KEYS[1])
if count==0 then return false end
local rank=math.floor(tonumber(ARGV[2])*count/4294967296)
return redis.call('ZRANGE',KEYS[1],rank,rank)[1]`

export function randomRoom(redis){
  return redis('EVAL',pickRoom,1,openRooms,Date.now(),randomInt(2**32))
}
