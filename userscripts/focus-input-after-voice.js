// @name Focus Input After Voice
// @name:zh-CN 语音结束后自动聚焦输入框
// @name:zh-TW 語音結束後自動聚焦輸入框
// @description Automatically focus the prompt input after voice dictation stops so you can press Enter right away.
// @description:zh-CN 在语音输入停止后自动聚焦消息输入框，方便直接按 Enter 发送。
// @description:zh-TW 在語音輸入停止後自動聚焦訊息輸入框，方便直接按 Enter 傳送。
// @target all

const micControls = 'speech-dictation-mic-button, button.speech_dictation_mic_button, ' +
  'button[data-test-id*="mic"], button[data-test-id*="voice"]'
const micSelector = [
  micControls, 'speech-dictation-mic-button button',
  'button[aria-label*="micro" i]', 'button[aria-label*="voice" i]', 'button[aria-label*="dictat" i]',
  'button[aria-label*="listening" i]', 'button[aria-label*="recording" i]',
  'button[aria-label*="麦克风"]', 'button[aria-label*="麥克風"]',
  'button[aria-label*="语音"]', 'button[aria-label*="語音"]',
].join(', ')

function visible(el) {
  if (!el || el.isConnected === false || el.hidden || el.getAttribute('aria-hidden') === 'true') return false
  const {width, height} = el.getBoundingClientRect()

  return width !== 0 || height !== 0
}

function isListening() {
  for (const mic of document.querySelectorAll(micSelector)) {
    if (!visible(mic)) continue
    if (mic.getAttribute('aria-pressed') === 'true') return true

    const label = [mic.getAttribute('aria-label'), mic.getAttribute('data-tooltip')].join(' ')
    if (/listening|stop recording|stop microphone|stop dictation|停止|正在聆听|正在聆聽|arrêter/i.test(label)) return true
    if (/recording|listening|active-mic|mic-active/i.test(mic.className)) return true

    const icon = mic.querySelector(
      'mat-icon[fonticon="stop"], mat-icon[data-mat-icon-name="stop"], ' +
      'mat-icon[fonticon="stop_circle"], mat-icon[data-mat-icon-name="stop_circle"], ' +
      '[class*="recording"], [class*="listening"]'
    )
    if (visible(icon)) return true
  }

  return false
}

function findEditor() {
  // Prefer the composer over unrelated textboxes earlier in the page.
  for (const selector of [
    'rich-textarea .ql-editor[contenteditable="true"]',
    'rich-textarea [contenteditable="true"]',
    '.input-area-container [contenteditable="true"][role="textbox"]',
    'input-area [contenteditable="true"][role="textbox"]',
    '[contenteditable="true"][role="textbox"]',
    'rich-textarea textarea',
  ]) {
    const editor = Array.from(document.querySelectorAll(selector)).find(visible)
    if (editor) return editor
  }

  return null
}

function canFocus(editor) {
  const active = document.activeElement
  if (!editor || editor.contains(active)) return false
  if (!active || active === document.body || active === document.documentElement) return true

  return !active.isContentEditable &&
    !active.matches('input, textarea, select, [contenteditable="true"], [role="textbox"]') &&
    !active.closest('[role="dialog"], mat-dialog-container, [id^="gdu-"]')
}

function focusPrompt() {
  if (isListening()) return

  const editor = findEditor()
  if (!canFocus(editor)) return

  try {
    editor.focus({preventScroll: true})
  } catch {
    editor.focus()
  }

  try {
    if (editor.matches('textarea, input')) {
      editor.setSelectionRange(editor.value.length, editor.value.length)
    } else {
      window.getSelection()?.collapse(editor, editor.childNodes.length)
    }
  } catch {
    // Focus still works if the editor does not support selection.
  }
}

let wasListening = false
let lastEditor = null
let lastText = ''
let checkTimer
let settleTimer
const retries = new Set()

function check() {
  const recording = isListening()
  const stopped = wasListening && !recording
  wasListening = recording

  const editor = findEditor()
  const raw = editor?.matches('textarea, input')
    ? editor.value
    : editor?.innerText ?? editor?.textContent ?? ''
  const text = raw.replace(/\u200b/g, '').trim()
  const added = editor === lastEditor && text !== lastText && text.length >= lastText.length
  lastEditor = editor
  lastText = text

  if (stopped) {
    clearTimeout(settleTimer)

    for (const delay of [30, 180, 400]) {
      const timer = setTimeout(() => {
        retries.delete(timer)
        focusPrompt()
      }, delay)
      retries.add(timer)
    }
  } else if (added && !recording && canFocus(editor)) {
    // Some versions insert the transcript without exposing a microphone state change.
    clearTimeout(settleTimer)
    settleTimer = setTimeout(focusPrompt, 150)
  }
}

function scheduleCheck() {
  clearTimeout(checkTimer)
  checkTimer = setTimeout(check, 40)
}

function onClick(event) {
  if (event.target.closest?.(micControls)) scheduleCheck()
}

function inComposer({target}) {
  const el = target.nodeType === 1 ? target : target.parentElement

  return el?.closest('input-area, .input-area-container, input-container, rich-textarea, speech-dictation-mic-button')
}

const observer = new MutationObserver(records => {
  if (wasListening || !lastEditor || records.some(inComposer)) scheduleCheck()
})
observer.observe(document.body || document, {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: ['aria-pressed', 'aria-label', 'class', 'data-mat-icon-name', 'fonticon'],
})
document.addEventListener('click', onClick, true)
check()

return () => {
  observer.disconnect()
  document.removeEventListener('click', onClick, true)
  clearTimeout(checkTimer)
  clearTimeout(settleTimer)

  for (const timer of retries) clearTimeout(timer)
}
