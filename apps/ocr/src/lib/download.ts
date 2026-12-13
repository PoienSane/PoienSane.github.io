export function saveBlob(blob: Blob, name: string) {
  const anchor = document.createElement('a')
  anchor.href = URL.createObjectURL(blob)
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  setTimeout(() => { URL.revokeObjectURL(anchor.href); anchor.remove() }, 2000)
}
