import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useRef } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useAuthStore } from '@/stores/auth-store'

import { getEmailNotification, updateEmailNotification } from '../api'
import {
  emailNotificationFormSchema,
  type EmailNotificationConfig,
  type EmailNotificationFormValues,
} from '../lib/schema'

type EmailNotificationSettingsProps = { adminId: number | undefined }

type EmailNotificationFormProps = EmailNotificationSettingsProps & {
  config: EmailNotificationConfig
}

function EmailNotificationForm(props: EmailNotificationFormProps) {
  const { t } = useTranslation()
  const id = useId()
  const saving = useRef(false)
  const queryClient = useQueryClient()
  const form = useForm<
    EmailNotificationFormValues,
    unknown,
    EmailNotificationConfig
  >({
    resolver: zodResolver(emailNotificationFormSchema),
    defaultValues: {
      enabled: props.config.enabled,
      recipients: props.config.recipients.join('\n'),
    },
  })
  const save = useMutation({
    mutationFn: updateEmailNotification,
    gcTime: 0,
    retry: false,
    onError: () => {
      form.setError('root.server', { type: 'server' })
    },
    onSettled: () => {
      saving.current = false
    },
  })
  const recipientMessages: Record<string, string> = {
    required: t('Add at least one recipient to enable email notifications.'),
    maxRecipients: t('Enter no more than 20 recipient email addresses.'),
    tooLong: t('Each recipient email address must be 254 characters or fewer.'),
    invalidEmail: t('Enter valid email addresses without display names.'),
  }
  const recipientError = form.formState.errors.recipients?.message

  function onSubmit(config: EmailNotificationConfig): void {
    if (saving.current) return
    saving.current = true
    form.clearErrors('root')
    save.mutate(config, {
      onSuccess: (savedConfig) => {
        if (useAuthStore.getState().auth.user?.id !== props.adminId) return
        queryClient.setQueryData(
          ['business-inquiries', props.adminId, 'email-notification'],
          savedConfig
        )
        form.reset({
          enabled: savedConfig.enabled,
          recipients: savedConfig.recipients.join('\n'),
        })
      },
    })
  }

  return (
    <form
      className='space-y-4'
      aria-label={t('Business inquiry email notifications')}
      aria-busy={save.isPending}
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
    >
      <Controller
        control={form.control}
        name='enabled'
        render={({ field }) => (
          <div className='flex items-center justify-between gap-4'>
            <Label id={`${id}-enabled-label`} htmlFor={`${id}-enabled`}>
              {t('Enable email notifications')}
            </Label>
            <Switch
              id={`${id}-enabled`}
              aria-labelledby={`${id}-enabled-label`}
              checked={field.value}
              onCheckedChange={field.onChange}
              onBlur={field.onBlur}
              ref={field.ref}
              disabled={save.isPending}
            />
          </div>
        )}
      />
      <div className='space-y-2'>
        <Label htmlFor={`${id}-recipients`}>
          {t('Recipient email addresses')}
        </Label>
        <Textarea
          id={`${id}-recipients`}
          rows={4}
          autoComplete='off'
          spellCheck={false}
          placeholder={t('Enter recipient email addresses')}
          aria-invalid={!!recipientError}
          aria-describedby={`${id}-hint${recipientError ? ` ${id}-error` : ''}`}
          disabled={save.isPending}
          {...form.register('recipients')}
        />
        <p id={`${id}-hint`} className='text-muted-foreground text-sm'>
          {t(
            'Up to 20 email addresses, one per line. Commas and semicolons (including Chinese punctuation) are also accepted. Duplicate addresses are merged ignoring case.'
          )}
        </p>
        {recipientError && (
          <p
            id={`${id}-error`}
            className='text-destructive text-sm'
            role='alert'
          >
            {recipientMessages[recipientError]}
          </p>
        )}
      </div>
      {form.formState.errors.root?.server && (
        <p role='alert' className='text-destructive text-sm'>
          {t('Failed to save email notification settings. Please try again.')}
        </p>
      )}
      {save.isSuccess && (
        <p role='status' className='text-sm'>
          {t('Email notification settings saved.')}
        </p>
      )}
      <Button type='submit' disabled={save.isPending}>
        {save.isPending ? t('Saving...') : t('Save notification settings')}
      </Button>
    </form>
  )
}

export function EmailNotificationSettings(
  props: EmailNotificationSettingsProps
) {
  const { t } = useTranslation()
  const titleId = useId()
  const query = useQuery({
    queryKey: ['business-inquiries', props.adminId, 'email-notification'],
    queryFn: ({ signal }) => getEmailNotification(signal),
    enabled: props.adminId !== undefined,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })

  return (
    <section
      aria-labelledby={titleId}
      className='bg-card space-y-4 rounded-xl border p-5'
    >
      <div className='space-y-2'>
        <h2 id={titleId} className='font-semibold'>
          {t('Business inquiry email notifications')}
        </h2>
        <p className='text-muted-foreground text-sm'>
          {t(
            'This configuration is shared by all site administrators. A super administrator must configure system SMTP first.'
          )}
        </p>
        <p className='text-muted-foreground text-sm'>
          {t(
            'After an inquiry is saved, notifications are sent asynchronously to each recipient using system SMTP. Failures are logged only and are not retried automatically.'
          )}
        </p>
      </div>
      {query.isPending && <p role='status'>{t('Loading')}</p>}
      {query.isError && (
        <div className='space-y-2'>
          <p role='alert' className='text-destructive text-sm'>
            {t('Failed to load email notification settings.')}
          </p>
          <Button
            type='button'
            variant='outline'
            disabled={query.isFetching}
            onClick={() => query.refetch()}
          >
            {t('Retry')}
          </Button>
        </div>
      )}
      {query.isSuccess && (
        <EmailNotificationForm
          key={props.adminId}
          adminId={props.adminId}
          config={query.data}
        />
      )}
    </section>
  )
}
