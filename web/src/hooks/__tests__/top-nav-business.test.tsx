import assert from 'node:assert/strict'
import { after, afterEach, describe, test } from 'node:test'

import { Window } from 'happy-dom'

const domWindow = new Window()
const domGlobals = ['window', 'document', 'navigator'] as const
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
const { createInstance } = await import('i18next')
const { I18nextProvider } = await import('react-i18next')
const { default: en } = await import('@/i18n/locales/en.json')
const { default: zh } = await import('@/i18n/locales/zh.json')
const { useAuthStore } = await import('@/stores/auth-store')
const { useTopNavLinks } = await import('../use-top-nav-links')
type TopNavLink = import('../use-top-nav-links').TopNavLink

const reactTestGlobals = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean
}
const originalActEnvironment = reactTestGlobals.IS_REACT_ACT_ENVIRONMENT
reactTestGlobals.IS_REACT_ACT_ENVIRONMENT = true
const initialAuth = useAuthStore.getState()

function CaptureLinks(props: { onLinks: (links: TopNavLink[]) => void }) {
  props.onLinks(useTopNavLinks())
  return null
}

async function getLinks(
  business: unknown,
  authenticated: boolean,
  language = 'en'
): Promise<TopNavLink[]> {
  useAuthStore
    .getState()
    .auth.setUser(authenticated ? { id: 1, username: 'tester', role: 1 } : null)
  const i18n = createInstance()
  await i18n.init({ lng: language, resources: { en, zh } })
  const queryClient = new QueryClient()
  queryClient.setQueryData(['status'], {
    HeaderNavModules: JSON.stringify({ business }),
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  let links: TopNavLink[] = []
  try {
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <I18nextProvider i18n={i18n}>
            <CaptureLinks
              onLinks={(value) => {
                links = value
              }}
            />
          </I18nextProvider>
        </QueryClientProvider>
      )
    })
    return links
  } finally {
    await act(async () => root.unmount())
    queryClient.clear()
    host.remove()
  }
}

afterEach(() => {
  useAuthStore.setState(initialAuth)
  domWindow.localStorage.clear()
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

describe('business top navigation', () => {
  for (const authenticated of [false, true]) {
    test(`hides disabled business navigation for ${authenticated ? 'users' : 'guests'}`, async () => {
      const links = await getLinks(
        { enabled: false, requireAuth: false },
        authenticated
      )
      assert.equal(
        links.some((link) => link.href === '/business'),
        false
      )
    })

    test(`marks login-required business navigation for ${authenticated ? 'users' : 'guests'}`, async () => {
      const links = await getLinks(
        { enabled: true, requireAuth: true },
        authenticated
      )
      const business = links.find((link) => link.href === '/business')
      assert.ok(business)
      assert.equal(business.requiresAuth, !authenticated)
      assert.equal(business.accent, true)
    })
  }

  test('keeps missing business configuration publicly visible next to Console', async () => {
    const links = await getLinks(undefined, false)
    const businessIndex = links.findIndex((link) => link.href === '/business')
    assert.equal(
      businessIndex,
      links.findIndex((link) => link.href === '/dashboard') + 1
    )
    assert.equal(links[businessIndex].requiresAuth, false)
  })

  test('localizes business navigation using English and Chinese resources', async () => {
    const english = await getLinks({ enabled: true, requireAuth: false }, false)
    const chinese = await getLinks(
      { enabled: true, requireAuth: false },
      false,
      'zh'
    )
    assert.equal(
      english.find((link) => link.href === '/business')?.title,
      'Business Consultation'
    )
    assert.equal(
      chinese.find((link) => link.href === '/business')?.title,
      '商务咨询'
    )
  })
})
