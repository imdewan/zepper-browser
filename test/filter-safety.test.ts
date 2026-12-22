/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FiltersEngine, Request } from '@ghostery/adblocker'

import { blockedByMistake, parseSafely, withoutUnreadableRules } from '../src/main/filter-safety'

/** One of uBlock Origin's rules from December 2026, with a header= option Ghostery's engine misreads. */
const HEADER_RULE =
  '/^https:\\/\\/[-a-z]{8,}\\.com\\/[f-j][-0-9A-Z_a-z]{2,}\\/[0-9A-Za-z][-\\/0-9A-Z_a-z]{115,132}$/$script,xhr,3p,match-case,to=com,method=get,header=X-Request-ID:/^[0-9a-f]{32}$/'
const IP_RULE =
  '/^https:\\/\\/[0-9a-z]{6,12}\\.(?:com|de|in)(?:\\/[a-z]{2,10}){1,3}(?:\\?id=\\d+)?$/$script,xhr,3p,match-case,from=~edu|~gov,to=com|de|in,ipaddress=/^64\\.120\\.116\\.15[34]$/'
const ORDINARY = ['||doubleclick.net^', '||googlesyndication.com^$third-party', 'example.com##.ad-banner']

test('read as they are, the rules block ordinary requests (why they go)', () => {
  const engine = FiltersEngine.parse([HEADER_RULE, IP_RULE].join('\n'))
  assert.ok(blockedByMistake(engine).length > 0)
})

test('rules with header= or ipaddress= are left out; the rest, and comments and hiding rules, stay', () => {
  const text = withoutUnreadableRules(
    [...ORDINARY, HEADER_RULE, IP_RULE, '! header= in a comment', 'site.com##[data-x="$header=1"]'].join('\n')
  )
  assert.deepEqual(text.split('\n'), [...ORDINARY, '! header= in a comment', 'site.com##[data-x="$header=1"]'])
})

test('an engine that would block ordinary requests is made without the rules that do', () => {
  const warnings: string[] = []
  const engine = parseSafely(
    [...ORDINARY, HEADER_RULE, '||jsdelivr.net^', '/youtube\\.com\\/s\\/desktop/$script'].join('\n'),
    (t) => FiltersEngine.parse(t),
    (m) => warnings.push(m)
  )
  assert.ok(engine)
  assert.deepEqual(blockedByMistake(engine), [])
  // Ads are still blocked.
  assert.equal(engine.match(fromUrl('https://ad.doubleclick.net/x.js')).match, true)
  assert.match(warnings.join('\n'), /jsdelivr/)
})

test('ordinary lists come through untouched', () => {
  const warnings: string[] = []
  assert.ok(
    parseSafely(
      ORDINARY.join('\n'),
      (t) => FiltersEngine.parse(t),
      (m) => warnings.push(m)
    )
  )
  assert.deepEqual(warnings, [])
})

function fromUrl(url: string): Request {
  return Request.fromRawDetails({ url, sourceUrl: 'https://example.org/', type: 'script' })
}
