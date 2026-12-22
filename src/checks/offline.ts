/**
 * navigator.onLine only says whether a network is connected, so ask the server for something.
 * The query string makes the address miss the offline cache.
 */
export async function isOnline(): Promise<boolean> {
  if (!navigator.onLine) return false
  try {
    const url = `${import.meta.env.BASE_URL}icon.svg?online=${Date.now()}`
    return (await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(5000) })).ok
  } catch {
    return false
  }
}

export const isInstalled = () => matchMedia('(display-mode: standalone)').matches
