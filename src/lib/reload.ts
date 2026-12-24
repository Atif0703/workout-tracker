/** For when the user asks. */
export const reloadPage = () => location.reload()

/** Reloads the page, unless that would leave the browser's own error page in place of the app. */
export async function reloadIfReachable(reload = () => location.reload()) {
  try {
    const response = await fetch(location.href, { cache: 'no-store' })
    if (response.ok) reload()
  } catch {
    // Offline, and not cached: stay.
  }
}
