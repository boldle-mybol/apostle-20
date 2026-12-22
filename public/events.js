// Both Upstash and our endpoint emit one data line per event.
export async function* dataLines(body,activity=()=>{}){
  let pending=''
  for await(const chunk of body.pipeThrough(new TextDecoderStream())){
    activity()
    const lines=(pending+chunk).split('\n')
    pending=lines.pop()
    for(const line of lines){
      if(line.startsWith('data:')) yield line.slice(5).trim()
    }
  }
}
