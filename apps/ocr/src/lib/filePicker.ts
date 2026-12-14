import { addFiles } from './store'

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.tif,.tiff,.heic,.heif,.docx,.bmp,.gif'

/** Create a fresh picker each time: browsers otherwise may omit change when the same files are chosen. */
export function pickFiles(dir = false) {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = true
  input.accept = ACCEPT
  if (dir) {
    input.setAttribute('webkitdirectory', '')
    input.setAttribute('directory', '')
  }
  input.addEventListener('change', () => {
    const selected = Array.from(input.files ?? [])
    if (selected.length) void addFiles(selected)
    input.remove()
  }, { once: true })
  input.addEventListener('cancel', () => input.remove(), { once: true })
  input.style.position = 'fixed'
  input.style.left = '-10000px'
  document.body.append(input)
  input.click()
}
