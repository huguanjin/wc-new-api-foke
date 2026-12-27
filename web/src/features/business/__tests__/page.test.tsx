import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, afterEach, test } from 'node:test'

import { Window } from 'happy-dom'

import type { BusinessInquiry, BusinessProps } from '../types'

const domWindow = new Window({ url: 'http://localhost/business' })
const domGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLButtonElement',
  'HTMLInputElement',
  'HTMLTextAreaElement',
  'SVGElement',
  'Node',
  'Element',
  'Event',
  'FocusEvent',
  'MouseEvent',
  'PointerEvent',
  'MutationObserver',
  'ResizeObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'getComputedStyle',
  'scrollTo',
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
const { QueryClient, QueryClientProvider } =
  await import('@tanstack/react-query')
const {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} = await import('@tanstack/react-router')
const { default: i18n } = await import('@/i18n/config')
const { useAuthStore } = await import('@/stores/auth-store')
const { useSystemConfigStore } = await import('@/stores/system-config-store')
const { Business } = await import('../index')
const originalAuth = useAuthStore.getState()
const originalSystemConfig = useSystemConfigStore.getState()
const originalLanguage = i18n.language
const reactTestGlobals = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean
}
const originalActEnvironment = reactTestGlobals.IS_REACT_ACT_ENVIRONMENT
reactTestGlobals.IS_REACT_ACT_ENVIRONMENT = true
const stylesheet = document.createElement('style')
stylesheet.textContent = readFileSync(
  new URL('../../../styles/business.css', import.meta.url),
  'utf8'
)
document.head.append(stylesheet)
let mounted: {
  root: ReturnType<typeof createRoot>
  client: InstanceType<typeof QueryClient>
  container: HTMLDivElement
} | null = null

async function renderBusiness(
  props: BusinessProps = {},
  authenticated = false
) {
  await i18n.changeLanguage('en')
  useAuthStore
    .getState()
    .auth.setUser(authenticated ? { id: 1, username: 'tester', role: 1 } : null)
  useSystemConfigStore.setState({
    loading: false,
    loadedLogoUrl: originalSystemConfig.config.logo,
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['status'], {})
  client.setQueryData(['notice'], { success: true, data: '' })
  const rootRoute = createRootRoute()
  const businessRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/business',
    component: () => <Business {...props} />,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([businessRoute]),
    history: createMemoryHistory({ initialEntries: ['/business'] }),
    isServer: false,
  })
  await router.load()
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  mounted = { root, client, container }
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    )
  })
  return container
}

async function fillInquiryField(
  container: HTMLElement,
  id: string,
  value: string
) {
  const input = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `#business-${id}`
  )
  assert.ok(input)
  const prototype =
    input.tagName === 'TEXTAREA'
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })
}

afterEach(async () => {
  if (mounted) {
    await act(async () => mounted?.root.unmount())
    mounted.client.clear()
    mounted.container.remove()
    mounted = null
  }
  useAuthStore.setState(originalAuth)
  useSystemConfigStore.setState(originalSystemConfig)
  await i18n.changeLanguage(originalLanguage)
  domWindow.localStorage.clear()
})

after(() => {
  stylesheet.remove()
  domWindow.close()
  for (const key of domGlobals) {
    const descriptor = originalGlobals.get(key)
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else Reflect.deleteProperty(globalThis, key)
  }
  reactTestGlobals.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment
})

test('business guests retain language controls and desktop sign-in access', async () => {
  const container = await renderBusiness()
  for (const selector of [
    '.business-header-links',
    '.business-header-mobile',
  ]) {
    const actions = container.querySelector(selector)
    assert.ok(actions)
    assert.ok(
      [...actions.querySelectorAll('button')].some((button) =>
        button.textContent?.includes('Change language')
      )
    )
  }
  assert.ok(
    container.querySelector('.business-header-links a[href="/sign-in"]')
  )
})

test('business users retain their profile menu in both header layouts', async () => {
  const container = await renderBusiness({}, true)
  for (const selector of [
    '.business-header-links',
    '.business-header-mobile',
  ]) {
    const avatar = container.querySelector<HTMLButtonElement>(
      `${selector} button:has([data-slot="avatar"])`
    )
    assert.ok(avatar)
    await act(async () => avatar.click())
    assert.ok(
      [...document.querySelectorAll('[role="menuitem"]')].some((item) =>
        item.textContent?.includes('Profile')
      )
    )
    await act(async () => avatar.click())
  }
})

test('desktop navigation stays in normal flow so restored actions cannot overlap the brand', async () => {
  const container = await renderBusiness()
  const links = container.querySelector<HTMLElement>('.business-header-links')
  assert.ok(links)
  assert.notEqual(getComputedStyle(links).position, 'absolute')
})

test('other contact details are visible without expanding company details and translate', async () => {
  const container = await renderBusiness()
  const contact = container.querySelector<HTMLInputElement>('#business-contact')
  assert.ok(contact)
  assert.equal(contact.closest('details') === null, true)
  assert.equal(contact.required, false)
  assert.equal(contact.maxLength, 160)
  assert.match(contact.labels?.[0]?.textContent ?? '', /optional/i)
  assert.match(contact.placeholder, /Telegram/)
  await act(async () => {
    await i18n.changeLanguage('zhCN')
  })
  assert.match(contact.labels?.[0]?.textContent ?? '', /选填/)
  assert.match(contact.placeholder, /Telegram/)
})

for (const contact of ['Telegram: @partner_team', '']) {
  test(`a valid inquiry submits ${contact ? 'Telegram contact details' : 'without optional contact details'}`, async () => {
    const submitted: BusinessInquiry[] = []
    const container = await renderBusiness({
      submitInquiry: async (inquiry) => {
        submitted.push(inquiry)
      },
    })
    await fillInquiryField(container, 'name', 'Partner')
    await fillInquiryField(container, 'email', 'partner@example.com')
    await fillInquiryField(container, 'description', 'API resource partnership')
    await fillInquiryField(container, 'contact', contact)
    await act(async () => {
      container
        .querySelector('form')
        ?.dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true })
        )
    })
    assert.equal(submitted.length, 1)
    assert.equal(submitted[0].contact, contact)
    assert.equal(submitted[0].email, 'partner@example.com')
    assert.ok(container.querySelector('[role="status"] h2'))
  })
}

test('Telegram does not replace the required email address', async () => {
  let submissions = 0
  const container = await renderBusiness({
    submitInquiry: async () => {
      submissions += 1
    },
  })
  await fillInquiryField(container, 'name', 'Partner')
  await fillInquiryField(container, 'description', 'API resource partnership')
  await fillInquiryField(container, 'contact', 'Telegram: @partner_team')
  await act(async () => {
    container
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  assert.equal(submissions, 0)
  assert.equal(
    container.querySelector('#business-email')?.getAttribute('aria-invalid'),
    'true'
  )
})
