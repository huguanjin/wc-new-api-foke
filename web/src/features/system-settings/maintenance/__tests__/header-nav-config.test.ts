import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { parseHeaderNavModules as parsePublicHeaderNavModules } from '@/lib/nav-modules'

import { parseHeaderNavModules, serializeHeaderNavModules } from '../config'

describe('business header navigation configuration', () => {
  for (const raw of [undefined, null, '', '{invalid', '{}']) {
    test(`defaults missing or invalid configuration to public access: ${String(raw)}`, () => {
      const expected = { enabled: true, requireAuth: false }
      assert.deepEqual(parseHeaderNavModules(raw).business, expected)
      assert.deepEqual(parsePublicHeaderNavModules(raw).business, expected)
    })
  }

  for (const access of [
    { enabled: true, requireAuth: false },
    { enabled: false, requireAuth: false },
    { enabled: true, requireAuth: true },
    { enabled: false, requireAuth: true },
  ]) {
    test(`preserves business access through admin parsing, saving and public parsing: ${JSON.stringify(access)}`, () => {
      const raw = JSON.stringify({ business: access, home: false })
      const parsed = parseHeaderNavModules(raw)
      const saved = serializeHeaderNavModules(parsed)

      assert.deepEqual(parsed.business, access)
      assert.deepEqual(parseHeaderNavModules(saved).business, access)
      assert.deepEqual(parsePublicHeaderNavModules(saved).business, access)
      assert.equal(parsePublicHeaderNavModules(saved).home, false)
    })
  }

  for (const business of [false, 0, 'false', '0']) {
    test(`normalizes legacy disabled business configuration: ${JSON.stringify(business)}`, () => {
      const raw = JSON.stringify({ business })
      const expected = { enabled: false, requireAuth: false }
      assert.deepEqual(parseHeaderNavModules(raw).business, expected)
      assert.deepEqual(parsePublicHeaderNavModules(raw).business, expected)
    })
  }

  test('normalizes string and numeric business access flags in both parsers', () => {
    const raw = JSON.stringify({
      business: { enabled: 'true', requireAuth: 1 },
    })
    const expected = { enabled: true, requireAuth: true }
    assert.deepEqual(parseHeaderNavModules(raw).business, expected)
    assert.deepEqual(parsePublicHeaderNavModules(raw).business, expected)
  })

  test('does not share mutable business defaults between parse results', () => {
    for (const parse of [parseHeaderNavModules, parsePublicHeaderNavModules]) {
      const first = parse('{}').business
      assert.ok(first && typeof first === 'object')
      first.enabled = false
      first.requireAuth = true

      assert.deepEqual(parse('{}').business, {
        enabled: true,
        requireAuth: false,
      })
    }
  })
})
