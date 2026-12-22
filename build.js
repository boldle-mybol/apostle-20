import {readFileSync,writeFileSync} from 'node:fs'
import {validate} from './public/schema.js'
const source = readFileSync('data/characters/characters.json','utf8')
const map = validate(JSON.parse(source))
if (process.argv[2]) {
  const previous = validate(JSON.parse(readFileSync(process.argv[2],'utf8')))
  for (const id of previous.keys()) if (!map.has(id)) throw Error('기존 ID 누락 '+id)
}
writeFileSync('public/characters.json',source)
console.log(map.size+'명 검증 및 정적 파일 생성 완료')
