/** Asks the browser not to clear the data when space runs low. It may refuse. */
export async function requestPersistentStorage() {
  try {
    await navigator.storage?.persist?.()
  } catch {
    // The app works the same without it.
  }
}
