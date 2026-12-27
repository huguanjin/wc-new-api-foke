import assert from 'node:assert/strict'
import { after, afterEach, beforeEach, test } from 'node:test'

import { Window } from 'happy-dom'

import type { EmailNotificationConfig } from '../lib/schema'

const domWindow = new Window({ url: 'http://localhost/business-inquiries' })
domWindow.document.write(
  '<!doctype html><html><head></head><body></body></html>'
)
const domGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'HTMLElement',
  'HTMLButtonElement',
  'HTMLInputElement',
  'HTMLTextAreaElement',
  'HTMLFormElement',
  'SVGElement',
  'Node',
  'Element',
  'Event',
  'KeyboardEvent',
  'MouseEvent',
  'PointerEvent',
  'FocusEvent',
  'MutationObserver',
  'ResizeObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'getComputedStyle',
] as const
const originalGlobals = new Map(
  domGlobals.map((key) => [
    key,
    Object.getOwnPropertyDescriptor(globalThis, key),
  ])
)
for (const key of domGlobals) {
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: domWindow[key],
  })
}

const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const {
  QueryCache,
  QueryClient,
  QueryClientProvider,
  notifyManager,
  defaultScheduler,
} = await import('@tanstack/react-query')
const { AxiosError } = await import('axios')
const { default: i18n } = await import('@/i18n/config')
const { api } = await import('@/lib/api')
const { useAuthStore } = await import('@/stores/auth-store')
const { BusinessInquiries } = await import('../admin')

const reactTestGlobals = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean
}
const originalActEnvironment = reactTestGlobals.IS_REACT_ACT_ENVIRONMENT
reactTestGlobals.IS_REACT_ACT_ENVIRONMENT = true
const originalAdapter = api.defaults.adapter
const originalAuth = useAuthStore.getState()
const originalLanguage = i18n.language
const notificationUrl = '/api/business-inquiries/email-notification'
const initialConfig = {
  enabled: true,
  recipients: ['first@example.com', 'second@example.com'],
}
const status = { HeaderNavModules: '{"business":{"enabled":false}}' }
let mounted: {
  root: ReturnType<typeof createRoot>
  host: HTMLDivElement
  client: InstanceType<typeof QueryClient>
} | null = null

type NetworkReply = { status: number; data: unknown }

function success(config: EmailNotificationConfig): NetworkReply {
  return { status: 200, data: { success: true, data: config } }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

function mockNetwork(
  get: () => NetworkReply | Promise<NetworkReply>,
  put: (
    payload: EmailNotificationConfig
  ) => NetworkReply | Promise<NetworkReply> = success
) {
  const requests = { loads: 0, saves: [] as EmailNotificationConfig[] }
  api.defaults.adapter = async (config) => {
    assert.equal(config.withCredentials, true)
    if (config.url === '/api/business-inquiries') {
      assert.equal(config.method, 'get')
      return {
        data: {
          success: true,
          data: {
            total: 1,
            items: [
              {
                id: 1,
                user_id: 0,
                name: 'Partner',
                cooperation: 'supplier',
                email: 'partner@example.com',
                description: 'API resource partnership',
                created_at: 1,
              },
            ],
          },
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    assert.equal(config.url, notificationUrl)
    let reply: NetworkReply
    if (config.method === 'get') {
      requests.loads += 1
      reply = await get()
    } else {
      assert.equal(config.method, 'put')
      const payload = JSON.parse(String(config.data)) as EmailNotificationConfig
      requests.saves.push(payload)
      reply = await put(payload)
    }
    const response = {
      ...reply,
      statusText: String(reply.status),
      headers: {},
      config,
    }
    if (reply.status >= 400) {
      throw new AxiosError(
        'Service unavailable',
        'ERR_BAD_RESPONSE',
        config,
        undefined,
        response
      )
    }
    return response
  }
  return requests
}

async function renderAdmin() {
  await i18n.changeLanguage('en')
  useAuthStore.getState().auth.setUser({ id: 41, username: 'admin', role: 10 })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const redirects: string[] = []
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: 1, retryDelay: 0 },
      mutations: { retry: 1, retryDelay: 0 },
    },
    queryCache: new QueryCache({
      onError: (error) => {
        if (error instanceof AxiosError && error.response?.status === 500) {
          redirects.push('/500')
        }
      },
    }),
  })
  client.setQueryData(['status'], status)
  localStorage.setItem('status', JSON.stringify(status))
  mounted = { root, host, client }
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <BusinessInquiries />
      </QueryClientProvider>
    )
  })
  return { ...mounted, redirects }
}

async function waitForUi(condition: () => boolean): Promise<void> {
  if (condition()) return
  await act(async () => {
    await new Promise<void>((resolve, reject) => {
      const observer = new MutationObserver(() => {
        if (!condition()) return
        clearTimeout(timeout)
        observer.disconnect()
        resolve()
      })
      const timeout = setTimeout(() => {
        observer.disconnect()
        reject(
          new Error(
            `Notification UI did not settle: ${document.body.textContent}`
          )
        )
      }, 1500)
      observer.observe(document, {
        attributes: true,
        childList: true,
        characterData: true,
        subtree: true,
      })
    })
  })
}

function notificationForm(): HTMLFormElement {
  const form = document.querySelector<HTMLFormElement>(
    `form[aria-label="${i18n.t('Business inquiry email notifications')}"]`
  )
  assert.ok(form)
  return form
}

function recipients(): HTMLTextAreaElement {
  const label = [...document.querySelectorAll('label')].find(
    (element) => element.textContent === i18n.t('Recipient email addresses')
  )
  assert.ok(label)
  const input = document.querySelector(`[id="${label.htmlFor}"]`)
  assert.ok(input instanceof HTMLTextAreaElement)
  return input
}

function notificationSwitch(): HTMLElement {
  const label = [...document.querySelectorAll('label')].find(
    (element) => element.textContent === i18n.t('Enable email notifications')
  )
  assert.ok(label)
  const control = document.querySelector<HTMLElement>(
    `[role="switch"][aria-labelledby="${label.id}"]`
  )
  assert.ok(control)
  return control
}

function button(text: string): HTMLButtonElement {
  const result = [...document.querySelectorAll('button')].find(
    (element) => element.textContent === i18n.t(text)
  )
  assert.ok(result, `Expected button: ${text}`)
  return result
}

async function fillRecipients(value: string): Promise<void> {
  const input = recipients()
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value'
    )?.set
    assert.ok(setter)
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function submit(): Promise<void> {
  await act(async () => {
    notificationForm().dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    )
  })
}

async function waitForForm(): Promise<void> {
  await waitForUi(() => !!document.querySelector('textarea'))
}

async function waitForSaved(): Promise<void> {
  await waitForUi(() =>
    [...document.querySelectorAll('[role="status"]')].some(
      (element) =>
        element.textContent === i18n.t('Email notification settings saved.')
    )
  )
}

beforeEach(() => {
  notifyManager.setScheduler(queueMicrotask)
})

afterEach(async () => {
  if (mounted) {
    await act(async () => mounted?.root.unmount())
    mounted.client.clear()
    mounted.host.remove()
    mounted = null
  }
  notifyManager.setScheduler(defaultScheduler)
  api.defaults.adapter = originalAdapter
  useAuthStore.setState(originalAuth)
  await i18n.changeLanguage(originalLanguage)
  localStorage.clear()
})

after(() => {
  domWindow.close()
  for (const key of domGlobals) {
    const descriptor = originalGlobals.get(key)
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else Reflect.deleteProperty(globalThis, key)
  }
  reactTestGlobals.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment
})

test('loads shared notification settings above the inquiry list even when business navigation is disabled', async () => {
  const pending = deferred<NetworkReply>()
  const requests = mockNetwork(() => pending.promise)
  const page = await renderAdmin()
  assert.ok(
    [...document.querySelectorAll('[role="status"]')].some(
      (element) => element.textContent === i18n.t('Loading')
    )
  )
  assert.equal(document.querySelector('textarea'), null)
  assert.equal(document.querySelector('form'), null)
  await act(async () => pending.resolve(success(initialConfig)))
  await waitForForm()
  assert.equal(notificationSwitch().getAttribute('aria-checked'), 'true')
  assert.equal(recipients().value, 'first@example.com\nsecond@example.com')
  const card = notificationForm().closest('section')
  const inquiry = document.querySelector('article')
  assert.ok(card && inquiry)
  assert.ok(
    card.compareDocumentPosition(inquiry) & Node.DOCUMENT_POSITION_FOLLOWING
  )
  assert.match(card.textContent ?? '', /shared by all site administrators/)
  assert.match(
    card.textContent ?? '',
    /super administrator must configure system SMTP/
  )
  assert.match(card.textContent ?? '', /sent asynchronously to each recipient/)
  assert.match(
    card.textContent ?? '',
    /Failures are logged only and are not retried automatically/
  )
  assert.equal(requests.loads, 1)
  assert.deepEqual(
    page.client.getQueryData(['business-inquiries', 41, 'email-notification']),
    initialConfig
  )
  assert.deepEqual(page.client.getQueryData(['status']), status)
  assert.equal(localStorage.getItem('status'), JSON.stringify(status))
})

test('saves disabled empty defaults with the complete replacement payload', async () => {
  const config = { enabled: false, recipients: [] }
  const requests = mockNetwork(() => success(config))
  await renderAdmin()
  await waitForForm()
  assert.equal(notificationSwitch().getAttribute('aria-checked'), 'false')
  assert.equal(recipients().value, '')
  await submit()
  await waitForSaved()
  assert.deepEqual(requests.saves, [{ enabled: false, recipients: [] }])
})

test('disabling notifications keeps the editable recipient list and saves it unchanged', async () => {
  const requests = mockNetwork(() => success(initialConfig))
  await renderAdmin()
  await waitForForm()
  await act(async () => {
    const control = notificationSwitch()
    control.focus()
    for (const type of ['keydown', 'keyup']) {
      control.dispatchEvent(
        new KeyboardEvent(type, { key: ' ', bubbles: true, cancelable: true })
      )
    }
  })
  assert.equal(document.activeElement, notificationSwitch())
  assert.equal(notificationSwitch().getAttribute('aria-checked'), 'false')
  assert.equal(recipients().disabled, false)
  assert.equal(recipients().value, 'first@example.com\nsecond@example.com')
  await submit()
  await waitForSaved()
  assert.deepEqual(requests.saves, [{ ...initialConfig, enabled: false }])
})

test('enables notifications, normalizes multiple separators and refills the server-returned configuration without persisting it locally', async () => {
  const returned = {
    enabled: true,
    recipients: [
      'First@Example.com',
      'second@example.com',
      'third@example.com',
      'fourth@example.com',
      'fifth@example.com',
    ],
  }
  const requests = mockNetwork(
    () => success({ enabled: false, recipients: [] }),
    () => success(returned)
  )
  const page = await renderAdmin()
  await waitForForm()
  const storedBefore = { ...localStorage }
  await act(async () => notificationSwitch().click())
  await fillRecipients(
    ' First@Example.com \nsecond@example.com,third@example.com;fourth@example.com，fifth@example.com； FIRST@example.COM '
  )
  await submit()
  await waitForSaved()
  assert.deepEqual(requests.saves, [returned])
  assert.equal(recipients().value, returned.recipients.join('\n'))
  assert.equal(notificationSwitch().getAttribute('aria-checked'), 'true')
  assert.deepEqual(
    page.client.getQueryData(['business-inquiries', 41, 'email-notification']),
    returned
  )
  assert.deepEqual({ ...localStorage }, storedBefore)
  assert.deepEqual(page.client.getQueryData(['status']), status)
})

test('pending saves disable all controls and suppress simultaneous and subsequent submissions', async () => {
  const pending = deferred<NetworkReply>()
  const requests = mockNetwork(
    () => success(initialConfig),
    () => pending.promise
  )
  await renderAdmin()
  await waitForForm()
  await act(async () => {
    for (let index = 0; index < 2; index += 1) {
      notificationForm().dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true })
      )
    }
  })
  await waitForUi(() => notificationForm().getAttribute('aria-busy') === 'true')
  assert.equal(requests.saves.length, 1)
  assert.equal(recipients().disabled, true)
  assert.equal(notificationSwitch().getAttribute('aria-disabled'), 'true')
  assert.equal(button('Saving...').disabled, true)
  await act(async () => notificationSwitch().click())
  await submit()
  assert.equal(notificationSwitch().getAttribute('aria-checked'), 'true')
  assert.equal(requests.saves.length, 1)
  const returned = { enabled: false, recipients: ['server@example.com'] }
  await act(async () => pending.resolve(success(returned)))
  await waitForSaved()
  assert.equal(recipients().value, 'server@example.com')
  assert.equal(notificationSwitch().getAttribute('aria-checked'), 'false')
  assert.equal(recipients().disabled, false)
  assert.notEqual(notificationSwitch().getAttribute('aria-disabled'), 'true')
  assert.equal(button('Save notification settings').disabled, false)
})

for (const failure of [
  {
    label: 'HTTP 500',
    reply: { status: 500, data: { success: false, message: 'Internal error' } },
  },
  {
    label: 'HTTP 503',
    reply: {
      status: 503,
      data: { success: false, message: 'Service unavailable' },
    },
  },
  {
    label: 'HTTP 200 business failure',
    reply: {
      status: 200,
      data: { success: false, message: 'Permission denied' },
    },
  },
]) {
  test(`${failure.label} during loading stays on the page until the administrator explicitly retries`, async () => {
    const pending = deferred<NetworkReply>()
    let failed = false
    const requests = mockNetwork(() => {
      if (failed) return pending.promise
      failed = true
      return failure.reply
    })
    const page = await renderAdmin()
    await waitForUi(
      () =>
        document.querySelector('[role="alert"]')?.textContent ===
        i18n.t('Failed to load email notification settings.')
    )
    assert.deepEqual(page.redirects, [])
    assert.equal(document.querySelector('textarea'), null)
    assert.equal(requests.loads, 1)
    assert.equal(button('Retry').disabled, false)
    await act(async () => button('Retry').click())
    assert.equal(requests.loads, 2)
    assert.equal(document.querySelector('textarea'), null)
    assert.ok(
      [...document.querySelectorAll('[role="status"]')].some(
        (element) => element.textContent === i18n.t('Loading')
      )
    )
    await act(async () => pending.resolve(success(initialConfig)))
    await waitForForm()
    assert.equal(recipients().value, 'first@example.com\nsecond@example.com')
    assert.equal(document.querySelector('[role="alert"]'), null)
  })

  test(`${failure.label} during saving retains edits, restores controls and permits a manual save`, async () => {
    let failed = false
    const requests = mockNetwork(
      () => success(initialConfig),
      (payload) => {
        if (failed) return success(payload)
        failed = true
        return failure.reply
      }
    )
    await renderAdmin()
    await waitForForm()
    await fillRecipients('edited@example.com; second@example.com')
    await submit()
    await waitForUi(
      () =>
        document.querySelector('[role="alert"]')?.textContent ===
        i18n.t('Failed to save email notification settings. Please try again.')
    )
    assert.equal(requests.saves.length, 1)
    assert.equal(recipients().value, 'edited@example.com; second@example.com')
    assert.equal(recipients().disabled, false)
    assert.equal(button('Save notification settings').disabled, false)
    assert.notEqual(notificationSwitch().getAttribute('aria-disabled'), 'true')
    await submit()
    await waitForSaved()
    assert.equal(document.querySelector('[role="alert"]'), null)
    assert.equal(requests.saves.length, 2)
    assert.deepEqual(requests.saves[1], {
      enabled: true,
      recipients: ['edited@example.com', 'second@example.com'],
    })
  })
}

for (const invalid of [
  {
    enabled: true,
    text: '',
    message: 'Add at least one recipient to enable email notifications.',
  },
  {
    enabled: false,
    text: 'Partner <partner@example.com>',
    message: 'Enter valid email addresses without display names.',
  },
  {
    enabled: false,
    text: Array.from(
      { length: 21 },
      (_, index) => `team${index}@example.com`
    ).join('\n'),
    message: 'Enter no more than 20 recipient email addresses.',
  },
  {
    enabled: false,
    text: `${'a'.repeat(243)}@example.com`,
    message: 'Each recipient email address must be 254 characters or fewer.',
  },
]) {
  test(`invalid recipients are accessible and prevent requests: ${invalid.message}`, async () => {
    const requests = mockNetwork(() =>
      success({ enabled: false, recipients: [] })
    )
    await renderAdmin()
    await waitForForm()
    if (invalid.enabled) await act(async () => notificationSwitch().click())
    await fillRecipients(invalid.text)
    await submit()
    await waitForUi(() => recipients().getAttribute('aria-invalid') === 'true')
    assert.equal(requests.saves.length, 0)
    const error = document.querySelector('[role="alert"]')
    assert.equal(error?.textContent, invalid.message)
    assert.ok(
      error?.id &&
        recipients()
          .getAttribute('aria-describedby')
          ?.split(' ')
          .includes(error.id)
    )
    assert.equal(document.activeElement, recipients())
  })
}

test('switches labels, help, validation and actions between English and Chinese without losing edits', async () => {
  mockNetwork(() => success({ enabled: false, recipients: [] }))
  await renderAdmin()
  await waitForForm()
  await act(async () => notificationSwitch().click())
  await submit()
  await waitForUi(() => recipients().getAttribute('aria-invalid') === 'true')
  assert.equal(
    document.querySelector('[role="alert"]')?.textContent,
    'Add at least one recipient to enable email notifications.'
  )
  assert.equal(recipients().placeholder, 'Enter recipient email addresses')
  assert.ok(button('Save notification settings'))
  await act(async () => {
    await i18n.changeLanguage('zhCN')
  })
  assert.equal(
    notificationForm().getAttribute('aria-label'),
    '合作邀请邮件通知'
  )
  assert.equal(notificationSwitch().getAttribute('aria-checked'), 'true')
  assert.equal(recipients().placeholder, '请输入收件邮箱')
  assert.equal(button('Save notification settings').textContent, '保存通知设置')
  assert.equal(
    document.querySelector('[role="alert"]')?.textContent,
    '启用邮件通知时，至少填写一个收件邮箱。'
  )
  assert.match(
    document.body.textContent ?? '',
    /此配置由全站管理员共享。需先由超级管理员配置系统 SMTP/
  )
  assert.match(
    document.body.textContent ?? '',
    /发送失败仅记录日志，不会自动重试/
  )
  await fillRecipients('中文非法地址')
  await submit()
  await waitForUi(
    () =>
      document.querySelector('[role="alert"]')?.textContent ===
      '请输入合法的纯邮箱地址，不要包含显示名称。'
  )
  await act(async () => {
    await i18n.changeLanguage('en')
  })
  assert.equal(recipients().value, '中文非法地址')
  assert.equal(
    document.querySelector('[role="alert"]')?.textContent,
    'Enter valid email addresses without display names.'
  )
})

test('switching administrators during loading starts a separate request and never displays the previous response', async () => {
  const first = deferred<NetworkReply>()
  const second = deferred<NetworkReply>()
  let loads = 0
  const requests = mockNetwork(() =>
    ++loads === 1 ? first.promise : second.promise
  )
  await renderAdmin()
  await act(async () =>
    useAuthStore
      .getState()
      .auth.setUser({ id: 42, username: 'root', role: 100 })
  )
  assert.equal(requests.loads, 2)
  await act(async () =>
    second.resolve(
      success({ enabled: false, recipients: ['current@example.com'] })
    )
  )
  await waitForForm()
  await act(async () => first.resolve(success(initialConfig)))
  assert.equal(recipients().value, 'current@example.com')
  assert.equal(notificationSwitch().getAttribute('aria-checked'), 'false')
})

test('leaving the page during a save clears recipient data and its late response cannot recreate the cache', async () => {
  const pending = deferred<NetworkReply>()
  mockNetwork(
    () => success(initialConfig),
    () => pending.promise
  )
  const page = await renderAdmin()
  await waitForForm()
  await submit()
  await waitForUi(() => notificationForm().getAttribute('aria-busy') === 'true')
  const removed = new Promise<void>((resolve) => {
    const unsubscribe = page.client.getQueryCache().subscribe((event) => {
      if (
        event.type === 'removed' &&
        event.query.queryKey[2] === 'email-notification'
      ) {
        unsubscribe()
        resolve()
      }
    })
  })
  await act(async () => page.root.render(null))
  await removed
  await act(async () => pending.resolve(success(initialConfig)))
  assert.equal(
    page.client.getQueryData(['business-inquiries', 41, 'email-notification']),
    undefined
  )
})

test('switching administrators discards the old cache and late save responses cannot overwrite the new form', async () => {
  const pending = deferred<NetworkReply>()
  let loads = 0
  mockNetwork(
    () =>
      success(
        ++loads === 1
          ? initialConfig
          : { enabled: false, recipients: ['current@example.com'] }
      ),
    () => pending.promise
  )
  const page = await renderAdmin()
  await waitForForm()
  await submit()
  await waitForUi(() => notificationForm().getAttribute('aria-busy') === 'true')
  const removed = new Promise<void>((resolve) => {
    const unsubscribe = page.client.getQueryCache().subscribe((event) => {
      if (
        event.type === 'removed' &&
        event.query.queryKey[1] === 41 &&
        event.query.queryKey[2] === 'email-notification'
      ) {
        unsubscribe()
        resolve()
      }
    })
  })
  await act(async () =>
    useAuthStore
      .getState()
      .auth.setUser({ id: 42, username: 'root', role: 100 })
  )
  await waitForForm()
  await removed
  await act(async () =>
    pending.resolve(
      success({ enabled: true, recipients: ['old-save@example.com'] })
    )
  )
  assert.equal(recipients().value, 'current@example.com')
  assert.equal(notificationSwitch().getAttribute('aria-checked'), 'false')
  assert.equal(
    page.client.getQueryData(['business-inquiries', 41, 'email-notification']),
    undefined
  )
})
