import { addFiles } from './store'

export function pickFiles(dir = false) {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = true
  input.accept = '.pdf,.png,.jpg,.jpeg,.webp,.tif,.tiff,.heic,.heif,.docx,.bmp,.gif'
  if (dir) (input as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true
  input.onchange = () => {
    if (input.files?.length) void addFiles([...input.files])
  }
  input.click()
}
