function setupLanguage() {
  const key='sl_ac_lang_mode'
  const modes=['auto','ja','en']
  const buttons=document.querySelectorAll('[data-lang-mode]')
  const links=Array.from(document.querySelectorAll('[data-lang-link]'),link=>[link,link.href])
  const sections=document.querySelectorAll('[data-lang-section]')
  const labels=new WeakMap()
  let mode='auto'
  let lang='en'

  function paint(el) {
    for(const [attribute,message] of labels.get(el)){
      const value=Array.isArray(message)?message[lang==='ja'?0:1]:message
      if(attribute)el.setAttribute(attribute,value)
      else el.textContent=value
    }
  }

  function text(el,message,attribute='') {
    if(!labels.has(el)){
      labels.set(el,new Map())
      el.setAttribute('data-lang-label','')
    }
    labels.get(el).set(attribute,message)
    paint(el)
  }

  function apply(next) {
    mode=next
    const preferences=navigator.languages?.length?navigator.languages:[navigator.language]
    lang=mode==='auto'?(preferences.some(value=>/^ja/i.test(value))?'ja':'en'):mode
    document.documentElement.lang=lang
    for(const button of buttons){
      const selected=button.dataset.langMode===mode
      button.classList.toggle('active',selected)
      button.setAttribute('aria-pressed',String(selected))
    }
    for(const section of sections)section.hidden=section.dataset.langSection!==lang
    for(const [link,href] of links){
      const target=new URL(href)
      target.searchParams.set('lang',mode)
      link.href=target.href
    }
    document.querySelectorAll('[data-lang-label]').forEach(paint)
  }

  let saved
  try{saved=localStorage.getItem(key)}catch{}
  const requested=new URLSearchParams(location.search).get('lang')
  document.querySelectorAll('[data-ja]').forEach(el=>text(el,[el.dataset.ja,el.textContent]))
  apply(modes.includes(requested)?requested:modes.includes(saved)?saved:'auto')

  function updateAddress(next) {
    // A file URL may have separate storage for each page. Carry the mode in links as well.
    const url=new URL(location.href)
    if(location.protocol==='file:')url.searchParams.set('lang',next)
    else url.searchParams.delete('lang')
    try{history.replaceState(history.state,'',url)}catch{}
  }

  for(const button of buttons)button.addEventListener('click',()=>{
    const next=button.dataset.langMode
    try{localStorage.setItem(key,next)}catch{}
    updateAddress(next)
    apply(next)
  })

  window.addEventListener('languagechange',()=>{if(mode==='auto')apply(mode)})
  window.addEventListener('storage',event=>{
    if(event.key!==key)return
    const next=modes.includes(event.newValue)?event.newValue:'auto'
    updateAddress(next)
    apply(next)
  })
  return {text}
}
