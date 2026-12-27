import assert from 'node:assert/strict'
import { after, afterEach, describe, test } from 'node:test'

import { Window } from 'happy-dom'

const domWindow = new Window()
const domGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLButtonElement',
  'HTMLInputElement',
  'HTMLFormElement',
  'SVGElement',
  'Node',
  'Element',
  'Event',
  'KeyboardEvent',
  'MouseEvent',
  'FocusEvent',
  'CustomEvent',
  'MutationObserver',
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
const { QueryClient, QueryClientProvider } =
  await import('@tanstack/react-query')
const { createInstance } = await import('i18next')
const { I18nextProvider } = await import('react-i18next')
const { api } = await import('@/lib/api')
const { parseHeaderNavModulesFromStatus } = await import('@/lib/nav-modules')
const { default: en } = await import('@/i18n/locales/en.json')
const { default: zh } = await import('@/i18n/locales/zh.json')
const { SettingsPageProvider } =
  await import('../../components/settings-page-context')
const { HeaderNavigationSection } = await import('../header-navigation-section')
const { parseHeaderNavModules } = await import('../config')

const reactTestGlobals = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean
}
const originalActEnvironment = reactTestGlobals.IS_REACT_ACT_ENVIRONMENT
reactTestGlobals.IS_REACT_ACT_ENVIRONMENT = true

const originalAdapter = api.defaults.adapter
let rendered: {
  root: ReturnType<typeof createRoot>
  host: HTMLDivElement
  actions: HTMLDivElement
  queryClient: InstanceType<typeof QueryClient>
} | null = null

async function renderSettings(raw: string, language = 'en') {
  const host = document.createElement('div')
  const actions = document.createElement('div')
  document.body.append(host, actions)
  const root = createRoot(host)
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  const i18n = createInstance()
  await i18n.init({ lng: language, resources: { en, zh } })
  rendered = { root, host, actions, queryClient }
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <SettingsPageProvider actionsContainer={actions}>
            <HeaderNavigationSection
              config={parseHeaderNavModules(raw)}
              initialSerialized={raw}
            />
          </SettingsPageProvider>
        </I18nextProvider>
      </QueryClientProvider>
    )
  })
  return i18n
}

function getSwitch(labelText: string): HTMLElement {
  const label = [...document.querySelectorAll('label')].find(
    (candidate) => candidate.textContent === labelText
  )
  assert.ok(label, `Expected switch label: ${labelText}`)
  const control = [
    ...document.querySelectorAll<HTMLElement>('[role="switch"]'),
  ].find((candidate) =>
    candidate.getAttribute('aria-labelledby')?.split(/\s+/).includes(label.id)
  )
  assert.ok(control, `Expected accessible switch: ${labelText}`)
  return control
}

function getButton(labelText: string): HTMLButtonElement {
  const button = [...document.querySelectorAll('button')].find(
    (candidate) => candidate.textContent === labelText
  )
  assert.ok(button, `Expected button: ${labelText}`)
  return button
}

afterEach(async () => {
  if (rendered) {
    await act(async () => rendered?.root.unmount())
    rendered.queryClient.clear()
    rendered.host.remove()
    rendered.actions.remove()
    rendered = null
  }
  api.defaults.adapter = originalAdapter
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

describe('business header navigation settings', () => {
  for (const access of [
    { enabled: true, requireAuth: false },
    { enabled: false, requireAuth: false },
    { enabled: true, requireAuth: true },
  ]) {
    test(`saves and reloads business access selected by its switches: ${JSON.stringify(access)}`, async () => {
      const initial = JSON.stringify({
        home: false,
        business: { enabled: true, requireAuth: !access.requireAuth },
      })
      let payload: { key: string; value: string } | undefined
      api.defaults.adapter = async (config) => {
        assert.equal(config.method, 'put')
        assert.equal(config.url, '/api/option/')
        payload = JSON.parse(String(config.data)) as typeof payload
        return {
          data: { success: true },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }
      }
      await renderSettings(initial)
      const enabled = getSwitch('Business Consultation')
      const requireAuth = getSwitch(
        'Require login to access Business Consultation'
      )
      await act(async () => requireAuth.click())
      await act(async () => {
        if (!access.enabled) enabled.click()
      })
      assert.equal(enabled.getAttribute('aria-checked'), String(access.enabled))
      assert.equal(
        requireAuth.getAttribute('aria-checked'),
        String(access.requireAuth)
      )
      assert.equal(
        requireAuth.getAttribute('aria-disabled') === 'true',
        !access.enabled
      )

      await act(async () => getButton('Save navigation').click())
      assert.ok(payload)
      assert.equal(payload.key, 'HeaderNavModules')
      assert.deepEqual(parseHeaderNavModules(payload.value).business, access)
      assert.deepEqual(
        parseHeaderNavModulesFromStatus({ HeaderNavModules: payload.value })
          .business,
        access
      )
      assert.equal(parseHeaderNavModules(payload.value).home, false)
    })
  }

  test('preserves the login requirement while disabled and resets both controls to public defaults', async () => {
    await renderSettings(
      JSON.stringify({ business: { enabled: true, requireAuth: true } })
    )
    const enabled = getSwitch('Business Consultation')
    const requireAuth = getSwitch(
      'Require login to access Business Consultation'
    )
    await act(async () => enabled.click())
    assert.equal(requireAuth.getAttribute('aria-disabled'), 'true')
    await act(async () => requireAuth.click())
    assert.equal(requireAuth.getAttribute('aria-checked'), 'true')
    await act(async () => enabled.click())
    assert.notEqual(requireAuth.getAttribute('aria-disabled'), 'true')
    assert.equal(requireAuth.getAttribute('aria-checked'), 'true')
    await act(async () => getButton('Reset to default').click())
    assert.equal(enabled.getAttribute('aria-checked'), 'true')
    assert.equal(requireAuth.getAttribute('aria-checked'), 'false')
  })

  test('uses English and Chinese locale text for both business switches', async () => {
    const i18n = await renderSettings('{}')
    assert.ok(getSwitch('Business Consultation'))
    assert.ok(getSwitch('Require login to access Business Consultation'))
    await act(async () => {
      await i18n.changeLanguage('zh')
    })
    assert.ok(getSwitch('商务咨询'))
    assert.ok(getSwitch('访问商务咨询需要登录'))
  })
})
