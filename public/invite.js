export function roomCode(text){
  const input=text.trim()
  let code=input
  if(/^https?:\/\//i.test(input)){
    try{
      code=new URL(input).searchParams.get('room')?.trim() || ''
    }catch{return ''}
  }
  return /^[a-f0-9]{8}$/i.test(code)?code.toUpperCase():''
}
