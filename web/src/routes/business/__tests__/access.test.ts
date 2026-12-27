import assert from 'node:assert/strict'
import { after, afterEach, describe, test } from 'node:test'

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { Window } from 'happy-dom'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

const domWindow = new Window({ url: 'http://localhost' })
const domGlobals = ['window', 'document'] as const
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
const { Route } = await import('../index')
const originalAdapter = api.defaults.adapter
const originalAuth = useAuthStore.getState()
const originalRouteOptions = { ...Route.options }

afterEach(() => {
  api.defaults.adapter = originalAdapter
  useAuthStore.setState(originalAuth)
  Route.options = { ...originalRouteOptions }
  domWindow.localStorage.clear()
})

after(() => {
  domWindow.close()
  for (const key of domGlobals) {
    const descriptor = originalGlobals.get(key)
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else Reflect.deleteProperty(globalThis, key)
  }
})

describe('business route access', () => {
  for (const scenario of [
    {
      name: 'public guests',
      access: { enabled: true, requireAuth: false },
      authenticated: false,
      path: '/business',
    },
    {
      name: 'disabled guests',
      access: { enabled: false, requireAuth: false },
      authenticated: false,
      path: '/',
    },
    {
      name: 'disabled users',
      access: { enabled: false, requireAuth: true },
      authenticated: true,
      path: '/',
    },
    {
      name: 'guests required to sign in',
      access: { enabled: true, requireAuth: true },
      authenticated: false,
      path: '/sign-in',
    },
    {
      name: 'signed-in users',
      access: { enabled: true, requireAuth: true },
      authenticated: true,
      path: '/business',
    },
    {
      name: 'failed status requests',
      access: null,
      authenticated: false,
      path: '/',
    },
  ]) {
    test(`checks fresh server access for ${scenario.name}`, async () => {
      useAuthStore
        .getState()
        .auth.setUser(
          scenario.authenticated ? { id: 1, username: 'tester', role: 1 } : null
        )
      domWindow.localStorage.setItem(
        'status',
        JSON.stringify({
          HeaderNavModules: JSON.stringify({
            business: {
              enabled: !scenario.access?.enabled,
              requireAuth: false,
            },
          }),
        })
      )
      const statusRequests: string[] = []
      api.defaults.adapter = async (config) => {
        assert.equal(config.url, '/api/status')
        statusRequests.push(config.url)
        if (!scenario.access) throw new Error('Status unavailable')
        return {
          data: {
            success: true,
            data: {
              HeaderNavModules: JSON.stringify({ business: scenario.access }),
            },
          },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }
      }
      const rootRoute = createRootRoute()
      const businessRouteOptions = {
        ...Route.options,
        path: '/business',
        getParentRoute: () => rootRoute,
      }
      const businessRoute = Route.update(businessRouteOptions)
      const router = createRouter({
        routeTree: rootRoute.addChildren([
          createRoute({ getParentRoute: () => rootRoute, path: '/' }),
          createRoute({ getParentRoute: () => rootRoute, path: '/sign-in' }),
          businessRoute,
        ]),
        history: createMemoryHistory({
          initialEntries: ['/business?from=nav'],
        }),
        isServer: false,
      })
      await router.load()
      assert.ok(
        statusRequests.length > 0,
        'Route must request fresh /api/status access'
      )
      assert.equal(router.state.location.pathname, scenario.path)
      if (scenario.path === '/sign-in') {
        assert.equal(
          router.state.location.search.redirect,
          '/business?from=nav'
        )
      }
    })
  }
})
