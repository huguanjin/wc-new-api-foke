import assert from 'node:assert/strict'
import { test } from 'node:test'

import { BUSINESS_EMAIL } from '../constants'
import { createBusinessMailto, createInquiryBody } from '../lib/email'

test('email drafts target the configured address and encode user input as body text', () => {
  const subject = '合作 & 资源'
  const body = '模型 API\n&bcc=another@example.com\n用量 100%'
  const url = new URL(createBusinessMailto(subject, body))
  assert.equal(url.pathname, BUSINESS_EMAIL)
  assert.equal(url.searchParams.get('subject'), subject)
  assert.equal(url.searchParams.get('body'), body)
  assert.equal(url.searchParams.has('bcc'), false)
})

test('drafts include the selected cooperation label and omit empty optional fields', () => {
  const body = createInquiryBody(
    {
      cooperation: 'purchase',
      name: 'Lee',
      email: 'lee@example.com',
      description: 'API needs',
      company: '',
      contact: '',
    },
    {
      cooperation: 'Direction',
      name: 'Name',
      email: 'Email',
      description: 'Needs',
      company: 'Company',
      contact: 'Other contact',
    },
    'API procurement'
  )
  assert.match(body, /Direction: API procurement/)
  assert.match(body, /Email: lee@example.com/)
  assert.doesNotMatch(body, /Company:|Other contact:/)
})
