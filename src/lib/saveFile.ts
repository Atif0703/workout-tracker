// Long enough for the browser to have read the file, even if it asks the user first.
const REVOKE_DELAY = 60_000

/**
 * Hands a file to the user: a download, or the share sheet in an installed app,
 * where iOS handles downloads poorly. Cancelling the share is not an error; if sharing
 * fails in any other way, the file is downloaded after all.
 */
export async function saveFile(file: File): Promise<void> {
  const data = { files: [file] }
  if (window.matchMedia('(display-mode: standalone)').matches && navigator.canShare?.(data)) {
    try {
      await navigator.share(data)
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }

  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY)
}
