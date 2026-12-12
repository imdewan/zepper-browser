/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { appLinkScheme } from '../src/shared/app-links'

test('a link to another app is known by its scheme', () => {
  assert.equal(appLinkScheme('claude://claude.ai/mcp/callback?code=1'), 'claude')
  assert.equal(appLinkScheme('ZoomMtg://zoom.us/join?confno=1'), 'zoommtg')
  assert.equal(appLinkScheme('mailto:someone@example.com'), 'mailto')
})

test('pages, files and Zepper’s own addresses are not app links', () => {
  for (const url of [
    'https://claude.ai/',
    'about:blank',
    'data:text/html,hi',
    'file:///etc/hosts',
    'javascript:alert(1)',
    'zepper://easel/1',
    '',
    'x'
  ])
    assert.equal(appLinkScheme(url), null, url)
})

test('links Chrome refuses to hand over are refused', () => {
  for (const url of ['afp://server/share', 'vbscript:x', 'shell:startup']) assert.equal(appLinkScheme(url), null, url)
})
