import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { EmailNotificationSettings } from './components/email-notification-settings'
import { useBusinessTranslation } from './i18n'
import type { BusinessInquiry } from './types'

type Invitation = BusinessInquiry & {
  id: number
  user_id: number
  username: string
  created_at: number
}

const pageSize = 10

export function BusinessInquiries() {
  const { t } = useTranslation()
  const { t: business } = useBusinessTranslation()
  const [page, setPage] = useState(1)
  const adminId = useAuthStore((state) => state.auth.user?.id)
  const { data, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ['business-inquiries', adminId, page],
    gcTime: 0,
    queryFn: async () => {
      const response = await api.get('/api/business-inquiries', {
        params: { p: page, page_size: pageSize },
      })
      if (!response.data.success) throw new Error(response.data.message)
      return response.data.data as { total: number; items: Invitation[] }
    },
  })

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        {t('Business Inquiries')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Button
          variant='outline'
          disabled={isFetching}
          onClick={() => refetch()}
        >
          {t('Refresh')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='space-y-4 pb-6'>
          <EmailNotificationSettings key={adminId} adminId={adminId} />
          {isPending && <p role='status'>{t('Loading')}</p>}
          {isError && <p role='alert'>{t('Failed to load')}</p>}
          {data?.items.length === 0 && <p>{t('No data')}</p>}
          {data?.items.map((item) => (
            <article
              key={item.id}
              className='bg-card space-y-3 rounded-xl border p-5 wrap-anywhere'
            >
              <div className='flex flex-wrap items-baseline justify-between gap-2'>
                <h2 className='font-semibold'>
                  {item.name} · {business(`form.${item.cooperation}`)}
                </h2>
                <span className='text-muted-foreground text-sm'>
                  {new Date(item.created_at * 1000).toLocaleString()}
                </span>
              </div>
              <div className='text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 text-sm'>
                <span>
                  {item.user_id
                    ? `${item.username} (#${item.user_id})`
                    : t('Guest')}
                </span>
                <a
                  className='text-primary underline'
                  href={`mailto:${encodeURIComponent(item.email)}`}
                >
                  {item.email}
                </a>
                {item.company && (
                  <span>
                    {business('form.company')} · {item.company}
                  </span>
                )}
                {item.contact && (
                  <span>
                    {business('form.contact')} · {item.contact}
                  </span>
                )}
              </div>
              <p className='whitespace-pre-wrap'>{item.description}</p>
            </article>
          ))}
          {data && data.total > pageSize && (
            <div className='flex items-center justify-end gap-3'>
              <Button
                variant='outline'
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                {t('Previous')}
              </Button>
              {page} / {Math.ceil(data.total / pageSize)}
              <Button
                variant='outline'
                disabled={page * pageSize >= data.total}
                onClick={() => setPage(page + 1)}
              >
                {t('Next')}
              </Button>
            </div>
          )}
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
