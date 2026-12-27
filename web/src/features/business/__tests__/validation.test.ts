import assert from 'node:assert/strict'
import { test } from 'node:test'

import { businessSchema, emailNotificationFormSchema } from '../lib/schema'

const inquiry = {
  cooperation: 'supplier',
  name: ' 张先生 ',
  email: ' contact@example.com ',
  description: ' 可提供模型 API 资源 ',
  company: '',
  contact: '',
}

test('a complete inquiry trims input and accepts omitted company details', () => {
  const parsed = businessSchema.parse(inquiry)
  assert.equal(parsed.name, '张先生')
  assert.equal(parsed.email, 'contact@example.com')
  assert.equal(parsed.company, '')
})

test('blank required fields and invalid addresses cannot be submitted', () => {
  for (const invalid of [
    { ...inquiry, name: '   ' },
    { ...inquiry, email: 'not-an-email' },
    { ...inquiry, description: '   ' },
  ]) {
    assert.equal(businessSchema.safeParse(invalid).success, false)
  }
})

test('unknown directions and oversized descriptions cannot be submitted', () => {
  assert.equal(
    businessSchema.safeParse({ ...inquiry, cooperation: 'unknown' }).success,
    false
  )
  assert.equal(
    businessSchema.safeParse({ ...inquiry, description: 'a'.repeat(2001) })
      .success,
    false
  )
})

test('notification recipients accept line breaks and English or Chinese separators while retaining the first spelling', () => {
  assert.deepEqual(
    emailNotificationFormSchema.parse({
      enabled: true,
      recipients:
        ' First@Example.com \r\nsecond@example.com,THIRD@example.com;fourth@example.com，fifth@example.com； first@example.COM \n',
    }),
    {
      enabled: true,
      recipients: [
        'First@Example.com',
        'second@example.com',
        'THIRD@example.com',
        'fourth@example.com',
        'fifth@example.com',
      ],
    }
  )
})

test('notification recipients may be empty only when notifications are disabled', () => {
  assert.deepEqual(
    emailNotificationFormSchema.parse({
      enabled: false,
      recipients: ' ;\n， ',
    }),
    { enabled: false, recipients: [] }
  )
  const result = emailNotificationFormSchema.safeParse({
    enabled: true,
    recipients: ' ;\n， ',
  })
  assert.equal(result.success, false)
  if (!result.success) {
    assert.deepEqual(result.error.issues[0].path, ['recipients'])
    assert.equal(result.error.issues[0].message, 'required')
  }
})

test('notification recipients allow 20 unique addresses but reject 21', () => {
  const recipients = Array.from(
    { length: 20 },
    (_, i) => `team${i}@example.com`
  )
  assert.equal(
    emailNotificationFormSchema.parse({
      enabled: true,
      recipients: [...recipients, 'TEAM0@example.com'].join('\n'),
    }).recipients.length,
    20
  )
  const result = emailNotificationFormSchema.safeParse({
    enabled: false,
    recipients: [...recipients, 'extra@example.com'].join('\n'),
  })
  assert.equal(result.success, false)
  if (!result.success) {
    assert.equal(result.error.issues[0].message, 'maxRecipients')
  }
})

test('notification recipients enforce the 254 character limit after trimming', () => {
  const address = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`
  assert.equal(address.length, 254)
  assert.deepEqual(
    emailNotificationFormSchema.parse({
      enabled: true,
      recipients: ` ${address} `,
    }).recipients,
    [address]
  )
  const result = emailNotificationFormSchema.safeParse({
    enabled: false,
    recipients: `${address}m`,
  })
  assert.equal(result.success, false)
  if (!result.success) assert.equal(result.error.issues[0].message, 'tooLong')
})

for (const recipients of [
  'not-an-email',
  'Partner <partner@example.com>',
  '<partner@example.com>',
  'one@example.com two@example.com',
  'one@example.com\r\nBcc: two@example.com',
  'one@\r\nexample.com',
]) {
  test(`notification recipients reject malformed or header-injecting input even while disabled: ${JSON.stringify(recipients)}`, () => {
    const result = emailNotificationFormSchema.safeParse({
      enabled: false,
      recipients,
    })
    assert.equal(result.success, false)
    if (!result.success) {
      assert.equal(result.error.issues[0].message, 'invalidEmail')
    }
  })
}
