import { ArrowLeft, ArrowUpRight, Check, Copy, Mail } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { BUSINESS_EMAIL, COOPERATION_OPTIONS } from '../constants'
import { useBusinessTranslation } from '../i18n'
import { createBusinessMailto, createInquiryBody } from '../lib/email'
import type { BusinessInquiry } from '../types'

export function MailPreview(props: {
  inquiry: BusinessInquiry
  onEdit: () => void
}) {
  const { t } = useBusinessTranslation()
  const heading = useRef<HTMLHeadingElement>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle'
  )
  const option = COOPERATION_OPTIONS.find(
    (item) => item.value === props.inquiry.cooperation
  )
  const direction = t(option?.labelKey ?? 'form.partnership')
  const subject = t('draft.subject', { direction })
  const body = createInquiryBody(
    props.inquiry,
    {
      cooperation: t('draft.direction'),
      name: t('form.name'),
      email: t('form.email'),
      description: t('form.description'),
      company: t('form.company'),
      contact: t('form.contact'),
    },
    direction
  )

  useEffect(() => {
    heading.current?.focus()
  }, [])

  async function copyEmail(): Promise<void> {
    try {
      await navigator.clipboard.writeText(
        `${BUSINESS_EMAIL}\n\n${subject}\n\n${body}`
      )
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }

  return (
    <div className='business-mail-preview'>
      <span className='business-icon-well'>
        <Mail aria-hidden='true' />
      </span>
      <h2 ref={heading} tabIndex={-1}>
        {t('draft.title')}
      </h2>
      <p className='business-muted'>{t('draft.description')}</p>
      <div className='business-mail-recipient'>
        <span>{t('draft.recipient')}</span>
        <a href={`mailto:${BUSINESS_EMAIL}`}>{BUSINESS_EMAIL}</a>
      </div>
      <div className='business-mail-body' tabIndex={0}>
        <strong>{subject}</strong>
        <p>{body}</p>
      </div>
      <a
        className='business-primary'
        href={createBusinessMailto(subject, body)}
      >
        {t('draft.open')}
        <ArrowUpRight size={18} aria-hidden='true' />
      </a>
      <button
        className='business-secondary'
        type='button'
        onClick={() => void copyEmail()}
      >
        {copyState === 'copied' ? (
          <Check size={16} aria-hidden='true' />
        ) : (
          <Copy size={16} aria-hidden='true' />
        )}
        {copyState === 'copied' ? t('draft.copied') : t('draft.copy')}
      </button>
      <p role='status' className='business-muted'>
        {copyState === 'failed' ? t('draft.copyFailed') : t('draft.fallback')}
      </p>
      <button
        className='business-text-button'
        type='button'
        onClick={props.onEdit}
      >
        <ArrowLeft size={16} aria-hidden='true' />
        {t('draft.edit')}
      </button>
    </div>
  )
}
