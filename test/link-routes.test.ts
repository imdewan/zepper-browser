/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { linkMatches, routeLink, type LinkRoute } from '../src/shared/settings'
import { parseArcRouting } from '../src/main/arc-routes'

const route = (match: LinkRoute['match'], text: string, to: LinkRoute['to'] = 'little'): LinkRoute => ({ id: text, match, text, to })

test('Contains looks anywhere in the address, without case', () => {
  assert.equal(linkMatches('https://meet.google.com/abc-defg-hij', route('contains', 'meet.google.com')), true)
  assert.equal(linkMatches('https://MEET.google.com/x', route('contains', 'meet.Google.com')), true)
  assert.equal(linkMatches('https://calendar.google.com/', route('contains', 'meet.google.com')), false)
})

test('Starts with and Is ignore the scheme and www.', () => {
  assert.equal(linkMatches('https://www.github.com/acme/app/pull/1', route('startsWith', 'github.com/acme')), true)
  assert.equal(linkMatches('https://github.com/other/acme', route('startsWith', 'github.com/acme')), false)
  assert.equal(linkMatches('http://example.com/page/', route('is', 'https://www.example.com/page')), true)
  assert.equal(linkMatches('https://example.com/page2', route('is', 'example.com/page')), false)
})

test('Site is takes the site and its subdomains, not names that merely end the same', () => {
  assert.equal(linkMatches('https://www.figma.com/file/1', route('domain', 'figma.com')), true)
  assert.equal(linkMatches('https://help.figma.com/', route('domain', 'https://figma.com/')), true)
  assert.equal(linkMatches('https://notfigma.com/', route('domain', 'figma.com')), false)
})

test('a pattern matches as a regular expression, and one that does not compile matches nothing', () => {
  assert.equal(linkMatches('https://acme.notion.so/Page-1', route('regex', '^https://.*\\.notion\\.so/')), true)
  assert.equal(linkMatches('https://acme.notion.so/', route('regex', '([')), false)
  assert.equal(linkMatches('https://example.com/', route('contains', '   ')), false)
})

test('the first route that matches takes a link; otherwise it goes where everything else goes', () => {
  const routes = [route('contains', 'meet.google.com', 'space:work'), route('domain', 'google.com', 'little')]
  assert.equal(routeLink('https://meet.google.com/x', routes, 'window'), 'space:work')
  assert.equal(routeLink('https://docs.google.com/x', routes, 'window'), 'little')
  assert.equal(routeLink('https://example.com/', routes, 'window'), 'window')
  assert.equal(routeLink('https://example.com/', undefined, undefined), 'window')
})

test("Arc's routes: address conditions in each shape Arc writes, its spaces, Little Arc and everything else", () => {
  const urlMatch = (kind: string, text: string): unknown => ({ componentType: { urlMatch: { _0: { [kind]: {} }, _1: text } } })
  const parsed = parseArcRouting({
    version: 1,
    defaultDestination: { littleArc: { _0: { mostRecent: {} } } },
    rules: [
      {
        id: 'a',
        sourceComponents: [urlMatch('contains', 'meet.google.com')],
        destination: { space: { _0: { specific: { _0: 'S-WORK' } } } }
      },
      { id: 'b', sourceComponents: [urlMatch('isEqualTo', 'news.ycombinator.com')], destination: { space: { _0: { 'S-HOME': {} } } } },
      { id: 'c', sourceComponents: [urlMatch('matches', 'example.com')], destination: { space: { _0: 'S-HOME' } } },
      { id: 'd', sourceComponents: [urlMatch('contains', 'spotify')], destination: { littleArc: { _0: { mostRecent: {} } } } },
      { id: 'e', sourceComponents: [urlMatch('contains', 'x.com')], destination: { space: { _0: { mostRecent: {} } } } },
      // By the app a link comes from (Zepper isn't told), with nothing to match, or with two conditions: left out.
      {
        id: 'f',
        sourceComponents: [{ componentType: { application: { _0: 'com.tinyspeck.slackmacgap' } } }],
        destination: { littleArc: {} }
      },
      { id: 'g', sourceComponents: [urlMatch('contains', '  ')], destination: { littleArc: {} } },
      { id: 'h', sourceComponents: [urlMatch('contains', 'a'), urlMatch('contains', 'b')], destination: { littleArc: {} } }
    ]
  })
  assert.deepEqual(parsed.routes, [
    { match: 'contains', text: 'meet.google.com', to: { kind: 'space', arcSpaceId: 'S-WORK' } },
    { match: 'is', text: 'news.ycombinator.com', to: { kind: 'space', arcSpaceId: 'S-HOME' } },
    { match: 'is', text: 'example.com', to: { kind: 'space', arcSpaceId: 'S-HOME' } },
    { match: 'contains', text: 'spotify', to: { kind: 'little' } },
    { match: 'contains', text: 'x.com', to: { kind: 'recent' } }
  ])
  assert.deepEqual(parsed.otherwise, { kind: 'little' })
  assert.equal(parsed.skipped, 3)
  assert.deepEqual(parseArcRouting(null), { routes: [], otherwise: null, skipped: 0 })
})
