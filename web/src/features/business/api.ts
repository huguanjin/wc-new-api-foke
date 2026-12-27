import { isAxiosError } from 'axios'

import { api } from '@/lib/api'

import type { EmailNotificationConfig } from './lib/schema'

type EmailNotificationResponse =
  | { success: true; data: EmailNotificationConfig }
  | { success: false; message?: string }

const emailNotificationUrl = '/api/business-inquiries/email-notification'

export async function getEmailNotification(
  signal: AbortSignal
): Promise<EmailNotificationConfig> {
  try {
    const response = await api.get<EmailNotificationResponse>(
      emailNotificationUrl,
      { signal, disableDuplicate: true }
    )
    if (!response.data.success) throw new Error(response.data.message)
    return response.data.data
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 500) {
      // 可恢复的设置加载错误留在当前页面处理，不触发全局 /500 跳转。
      throw new Error('Failed to load email notification settings.', {
        cause: error,
      })
    }
    throw error
  }
}

export async function updateEmailNotification(
  config: EmailNotificationConfig
): Promise<EmailNotificationConfig> {
  const response = await api.put<EmailNotificationResponse>(
    emailNotificationUrl,
    config
  )
  if (!response.data.success) throw new Error(response.data.message)
  return response.data.data
}
