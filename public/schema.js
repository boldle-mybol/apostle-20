export const labels = {
  personality:{innocent:'순수',composed:'냉정',mad:'광기',vivacious:'활발',depressed:'우울',resonance:'공명'},
  race:{sprite:'요정',witch:'마녀',elf:'엘프',werebeast:'수인',elemental:'정령',phantom:'유령',dragon:'용족',mystic:'미스틱'},
  role:{tank:'탱커',dealer:'딜러',supporter:'서포터'},
  position:{front:'전열',middle:'중열',back:'후열',all:'모든열'},
  attackType:{physical:'물리',magic:'마법'}
}
export const titles = {personality:'성격',race:'종족',role:'역할',position:'배치열',attackType:'공격 방식'}
export function validate(rows) {
  if (!Array.isArray(rows) || !rows.length) throw Error('사도 배열 필요')
  const map = new Map()
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || 'image' in row) throw Error('사도 형식 오류')
    const {id,name,aliases,attributes} = row
    if (![id,name].every(v=>typeof v==='string' && v.trim()) || map.has(id)) throw Error('id 또는 이름 오류 '+id)
    if (!Array.isArray(aliases) || aliases.some(a=>typeof a!=='string')) throw Error('aliases 오류 '+id)
    for (const [key,codes] of Object.entries(labels)) {
      const value = attributes?.[key]
      if (typeof value!=='string' || !Object.hasOwn(codes,value)) throw Error(id+' '+key+' 오류')
    }
    map.set(id,row)
  }
  return map
}

export const replies=['예','아니요','애매해요','모르겠어요','답변 불가']
export const autoFields=['race','personality','role','attackType','position']
export function remaining(history,field){
  // Include older rooms whose automatic questions only stored the display text.
  const used=history.filter(h=>h.field===field ||
    (!h.kind && h.question.startsWith(titles[field]+' · ')))
  return Math.max(0,2-used.length)
}
export function pending(history){
  const last=history.at(-1)
  if(last?.kind==='ask' && last.revealAt) return last
  return last?.kind==='manual' && !last.reply ? last : null
}

const attributeKeywords=[
  ...Object.values(titles),
  ...Object.values(labels).flatMap(values=>Object.values(values)),
  '속성','위치','포지션','공격 유형','공격 타입','탱크','서포트','힐러'
]
export function hasAttributeKeyword(question){
  const compact=question.normalize('NFC').replace(/\s+/g,'')
  return attributeKeywords.some(word=>compact.includes(word.replace(/\s+/g,'')))
}
