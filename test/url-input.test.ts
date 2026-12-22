/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { escapeSpaces, looksLikeUrl, textFragmentUrl } from '../src/main/url-input'

const tracking = 'https://www.bluedart.com/web/guest/trackdartresult?trackFor=0&trackNo= 90726994223'

test('a link with its scheme can have spaces after its host', () => {
  assert.equal(looksLikeUrl(tracking), true)
  assert.equal(looksLikeUrl('https://example.com/ is down'), true)
  assert.equal(looksLikeUrl('file:///Users/me/My File.html'), true)
})

test('a space in the host is a search', () => {
  assert.equal(looksLikeUrl('https://my site.com'), false)
  assert.equal(looksLikeUrl('https://example.com is down?'), false)
  assert.equal(looksLikeUrl('https://a.com https://b.com'), false)
  assert.equal(looksLikeUrl('http: something'), false)
})

test('without a scheme, any space is a search', () => {
  assert.equal(looksLikeUrl('what is example.com'), false)
  assert.equal(looksLikeUrl('example.com/a b'), false)
})

test('addresses without spaces are unchanged', () => {
  assert.equal(looksLikeUrl('example.com'), true)
  assert.equal(looksLikeUrl('localhost:3000'), true)
  assert.equal(looksLikeUrl('https://example.com'), true)
  assert.equal(looksLikeUrl('javascript:alert(1)'), false)
  assert.equal(looksLikeUrl('cats'), false)
})

test('spaces are escaped as Chrome does', () => {
  assert.equal(escapeSpaces(tracking), 'https://www.bluedart.com/web/guest/trackdartresult?trackFor=0&trackNo=%2090726994223')
  assert.equal(escapeSpaces('file:///Users/me/My File.html'), 'file:///Users/me/My%20File.html')
  assert.equal(escapeSpaces('https://example.com/a'), 'https://example.com/a')
})

test('a link to highlight marks the text, or its first and last words when it is long', () => {
  assert.equal(textFragmentUrl('https://example.com/a#top', 'Mount  Fuji'), 'https://example.com/a#:~:text=Mount%20Fuji')
  assert.equal(
    textFragmentUrl('https://example.com/', 'self-driving, cars & more'),
    'https://example.com/#:~:text=self%2Ddriving%2C%20cars%20%26%20more'
  )
  const long = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen'
  assert.equal(
    textFragmentUrl('https://example.com/', long),
    'https://example.com/#:~:text=one%20two%20three%20four%20five,twelve%20thirteen%20fourteen%20fifteen%20sixteen'
  )
})
