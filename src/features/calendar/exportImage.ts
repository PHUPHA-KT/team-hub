/** Renders a DOM node to a PNG and hands it to the user (share sheet on phones, download elsewhere). */
export async function saveNodeAsPng(node: HTMLElement, filename: string): Promise<void> {
  // Lazy: html-to-image stays out of the main bundle until someone actually exports.
  const { toBlob } = await import('html-to-image')
  if ('fonts' in document) await document.fonts.ready
  const backgroundColor = getComputedStyle(document.body).backgroundColor || '#0b0d10'
  // Safari/WebKit sometimes draws foreignObject content blank on the first pass; the second render is reliable.
  await toBlob(node, { pixelRatio: 2, backgroundColor, cacheBust: true })
  const blob = await toBlob(node, { pixelRatio: 2, backgroundColor, cacheBust: true })
  if (!blob) throw new Error('empty image')

  const file = new File([blob], filename, { type: 'image/png' })
  // Share sheet only on touch devices (phones/tablets); desktop browsers that support file sharing would
  // otherwise open the OS share dialog instead of saving the file.
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  if (touch && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return // the user closed the share sheet
      // Any other share failure: fall through to a plain download.
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
