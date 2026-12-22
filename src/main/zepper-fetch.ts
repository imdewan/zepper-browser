import { session } from 'electron'

/**
 * Zepper's requests for itself (updates, the filter fixes): through a session of their own, which no
 * page uses and the ad blocker doesn't watch. In December 2026 a misread filter rule blocked the update
 * check (its address has "de" in it), so the update that fixed the rule couldn't arrive.
 */
export function fetchForZepper(url: string): Promise<Response> {
  return session.fromPartition('zepper-own').fetch(url, { cache: 'no-store' })
}
