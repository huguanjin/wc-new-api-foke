import { z } from 'zod'

export const businessSchema = z.object({
  cooperation: z.enum(['supplier', 'purchase', 'partnership']),
  name: z.string().trim().min(1, 'required').max(80, 'tooLong'),
  email: z
    .string()
    .trim()
    .min(1, 'required')
    .max(254, 'tooLong')
    .pipe(z.email('email')),
  description: z.string().trim().min(1, 'required').max(2000, 'tooLong'),
  company: z.string().trim().max(120, 'tooLong'),
  contact: z.string().trim().max(160, 'tooLong'),
})

const recipientEmailSchema = z.email()

export const emailNotificationFormSchema = z
  .object({
    enabled: z.boolean(),
    recipients: z.string().transform((text) => {
      const seen = new Set<string>()
      return text
        .split(/[\r\n,;，；]/)
        .map((address) => address.trim())
        .filter((address) => {
          const key = address.toLowerCase()
          if (!address || seen.has(key)) return false
          seen.add(key)
          return true
        })
    }),
  })
  .superRefine((config, context) => {
    let message: string | undefined
    if (config.enabled && config.recipients.length === 0) {
      message = 'required'
    } else if (config.recipients.length > 20) {
      message = 'maxRecipients'
    } else if (config.recipients.some((address) => address.length > 254)) {
      message = 'tooLong'
    } else if (
      config.recipients.some(
        (address) => !recipientEmailSchema.safeParse(address).success
      )
    ) {
      message = 'invalidEmail'
    }
    if (message) {
      context.addIssue({ code: 'custom', path: ['recipients'], message })
    }
  })

export type EmailNotificationFormValues = z.input<
  typeof emailNotificationFormSchema
>
export type EmailNotificationConfig = z.infer<
  typeof emailNotificationFormSchema
>
