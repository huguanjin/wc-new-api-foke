import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleCheck,
  Info,
  LoaderCircle,
  Plus,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useWatch, type UseFormReturn } from 'react-hook-form'

import { COOPERATION_OPTIONS } from '../constants'
import { useBusinessTranslation } from '../i18n'
import type { BusinessInquiry, BusinessProps } from '../types'
import { MailPreview } from './mail-preview'

type InquiryFormProps = BusinessProps & { form: UseFormReturn<BusinessInquiry> }

export function InquiryForm(props: InquiryFormProps) {
  const { t } = useBusinessTranslation()
  const [draft, setDraft] = useState<BusinessInquiry | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const direction = useWatch({
    control: props.form.control,
    name: 'cooperation',
  })
  const { errors, isSubmitting } = props.form.formState
  const placeholder = t(`form.${direction}Placeholder`)
  const submitLabel = t(isSubmitting ? 'form.submitting' : 'form.submit')

  useEffect(() => {
    if (submitted) heading.current?.focus()
  }, [submitted])
  useEffect(() => {
    setDraft(null)
  }, [direction])

  function fieldError(name: keyof BusinessInquiry): string | undefined {
    const message = errors[name]?.message
    if (!message) return undefined
    if (message === 'email') return t('form.invalidEmail')
    if (message === 'tooLong') return t('form.tooLong')
    return t('form.required')
  }

  async function onSubmit(values: BusinessInquiry): Promise<void> {
    setError(false)
    if (!props.submitInquiry) {
      setDraft({ ...values })
      return
    }
    try {
      await props.submitInquiry(values)
      setSubmitted(true)
    } catch {
      setError(true)
    }
  }

  if (draft) {
    return (
      <MailPreview
        inquiry={draft}
        onEdit={() => {
          setDraft(null)
          requestAnimationFrame(() => props.form.setFocus('name'))
        }}
      />
    )
  }

  if (submitted) {
    return (
      <div className='business-success' role='status'>
        <span className='business-icon-well'>
          <CircleCheck aria-hidden='true' />
        </span>
        <h2 ref={heading} tabIndex={-1}>
          {t('success.title')}
        </h2>
        <p>{t('success.text')}</p>
        <button
          className='business-primary'
          type='button'
          onClick={() => {
            props.form.reset()
            setSubmitted(false)
            requestAnimationFrame(() => props.form.setFocus('name'))
          }}
        >
          {t('success.again')}
        </button>
      </div>
    )
  }

  return (
    <>
      <div className='business-form-heading'>
        <span className='business-status'>
          <span aria-hidden='true' />
          {t('form.status')}
        </span>
        <h2 id='business-form-title'>{t('form.title')}</h2>
      </div>
      <form
        onSubmit={props.form.handleSubmit(onSubmit)}
        noValidate
        aria-labelledby='business-form-title'
      >
        <fieldset disabled={isSubmitting}>
          <legend className='business-sr-only'>{t('form.direction')}</legend>
          <div className='business-options'>
            {COOPERATION_OPTIONS.map((option) => (
              <label className='business-option' key={option.value}>
                <input
                  type='radio'
                  value={option.value}
                  {...props.form.register('cooperation')}
                />
                <span className='business-option-face'>
                  <option.icon size={34} strokeWidth={1.7} aria-hidden='true' />
                  <span>{t(option.labelKey)}</span>
                  {direction === option.value && (
                    <span className='business-selected-mark'>
                      <Check size={12} aria-hidden='true' />
                    </span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className='business-fields' disabled={isSubmitting}>
          <legend className='business-sr-only'>{t('form.requiredHint')}</legend>
          <div className='business-field'>
            <label htmlFor='business-name'>
              {t('form.name')} <span aria-hidden='true'>*</span>
            </label>
            <input
              id='business-name'
              autoComplete='name'
              required
              maxLength={80}
              placeholder={t('form.namePlaceholder')}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'business-name-error' : undefined}
              {...props.form.register('name')}
            />
            {errors.name && (
              <p id='business-name-error' className='business-error'>
                {fieldError('name')}
              </p>
            )}
          </div>
          <div className='business-field'>
            <label htmlFor='business-email'>
              {t('form.email')} <span aria-hidden='true'>*</span>
            </label>
            <input
              id='business-email'
              type='email'
              autoComplete='email'
              required
              maxLength={254}
              placeholder={t('form.emailPlaceholder')}
              aria-invalid={!!errors.email}
              aria-describedby={
                errors.email ? 'business-email-error' : undefined
              }
              {...props.form.register('email')}
            />
            {errors.email && (
              <p id='business-email-error' className='business-error'>
                {fieldError('email')}
              </p>
            )}
          </div>
          <div className='business-field'>
            <label htmlFor='business-contact'>{t('form.contact')}</label>
            <input
              id='business-contact'
              maxLength={160}
              placeholder={t('form.contactPlaceholder')}
              aria-invalid={!!errors.contact}
              aria-describedby={
                errors.contact ? 'business-contact-error' : undefined
              }
              {...props.form.register('contact')}
            />
            {errors.contact && (
              <p id='business-contact-error' className='business-error'>
                {fieldError('contact')}
              </p>
            )}
          </div>
          <div className='business-field business-field-wide'>
            <label htmlFor='business-description'>
              {t('form.description')} <span aria-hidden='true'>*</span>
            </label>
            <textarea
              id='business-description'
              rows={3}
              maxLength={2000}
              required
              placeholder={placeholder}
              aria-invalid={!!errors.description}
              aria-describedby={
                errors.description ? 'business-description-error' : undefined
              }
              {...props.form.register('description')}
            />
            {errors.description && (
              <p id='business-description-error' className='business-error'>
                {fieldError('description')}
              </p>
            )}
          </div>
        </fieldset>
        <details className='business-optional'>
          <summary>
            <Plus size={16} aria-hidden='true' />
            {t('form.optional')}
            <ChevronDown size={16} aria-hidden='true' />
          </summary>
          <fieldset className='business-fields' disabled={isSubmitting}>
            <legend className='business-sr-only'>{t('form.optional')}</legend>
            <div className='business-field'>
              <label htmlFor='business-company'>{t('form.company')}</label>
              <input
                id='business-company'
                autoComplete='organization'
                maxLength={120}
                placeholder={t('form.companyPlaceholder')}
                aria-invalid={!!errors.company}
                aria-describedby={
                  errors.company ? 'business-company-error' : undefined
                }
                {...props.form.register('company')}
              />
              {errors.company && (
                <p id='business-company-error' className='business-error'>
                  {fieldError('company')}
                </p>
              )}
            </div>
          </fieldset>
        </details>
        {error && (
          <p className='business-submit-error' role='alert'>
            {t('form.failed')}
          </p>
        )}
        <button
          type='submit'
          className='business-primary'
          disabled={isSubmitting}
          aria-describedby={
            props.submitInquiry ? undefined : 'business-draft-hint'
          }
        >
          {submitLabel}
          {isSubmitting ? (
            <LoaderCircle
              className='business-spinner'
              size={18}
              aria-hidden='true'
            />
          ) : (
            <ArrowUpRight size={18} aria-hidden='true' />
          )}
        </button>
        {!props.submitInquiry && (
          <p id='business-draft-hint' className='business-sr-only'>
            {t('form.draftingHint')}
          </p>
        )}
        <p className='business-form-note'>
          <Info size={16} aria-hidden='true' />
          {t('form.credentials')}
        </p>
      </form>
    </>
  )
}
