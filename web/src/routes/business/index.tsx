import { createFileRoute, redirect } from '@tanstack/react-router'

import { Business } from '@/features/business'
import type { BusinessInquiry } from '@/features/business/types'
import { api } from '@/lib/api'
import { getFreshModuleAccess } from '@/lib/nav-modules'
import { useAuthStore } from '@/stores/auth-store'

async function submitInquiry(inquiry: BusinessInquiry) {
  const { data } = await api.post('/api/business-inquiries', inquiry)
  if (!data.success) throw new Error(data.message)
}

export const Route = createFileRoute('/business/')({
  beforeLoad: async ({ location }) => {
    const access = await getFreshModuleAccess('business')
    if (!access.enabled) {
      throw redirect({ to: '/' })
    }
    if (access.requireAuth) {
      const { auth } = useAuthStore.getState()
      if (!auth.user) {
        throw redirect({
          to: '/sign-in',
          search: { redirect: location.href },
        })
      }
    }
  },
  component: () => <Business submitInquiry={submitInquiry} />,
})
