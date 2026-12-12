/** Addresses a browser opens itself (or not at all), never another app. */
const BROWSER_SCHEMES = new Set([
  'about',
  'blob',
  'chrome',
  'chrome-error',
  'chrome-extension',
  'chrome-untrusted',
  'data',
  'devtools',
  'file',
  'filesystem',
  'ftp',
  'http',
  'https',
  'javascript',
  'view-source',
  'ws',
  'wss'
])

/** Links Chrome never hands to another app, whatever the site says. */
const REFUSED_SCHEMES = new Set([
  'afp',
  'disk',
  'disks',
  'hcp',
  'ie.http',
  'mk',
  'ms-help',
  'nntp',
  'res',
  'shell',
  'vbscript',
  'vnd.ms.radio'
])

/** The scheme of a link another app opens ("claude", "zoommtg", "mailto"), or null if it isn't one. */
export function appLinkScheme(url: string): string | null {
  let scheme: string
  try {
    scheme = new URL(url).protocol.slice(0, -1).toLowerCase()
  } catch {
    return null
  }
  // zepper: and zepper-…: are Zepper's own.
  if (!scheme || /^zepper(-|$)/.test(scheme) || BROWSER_SCHEMES.has(scheme) || REFUSED_SCHEMES.has(scheme)) return null
  return scheme
}
