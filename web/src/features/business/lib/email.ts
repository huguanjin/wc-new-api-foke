import { BUSINESS_EMAIL } from '../constants'
import type { BusinessInquiry } from '../types'

export function createBusinessMailto(subject: string, body: string): string {
  return `mailto:${BUSINESS_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

/** Labels are supplied by the view so drafts follow the selected language. */
export function createInquiryBody(
  inquiry: BusinessInquiry,
  labels: Record<keyof BusinessInquiry, string>,
  cooperationLabel: string
): string {
  const values = { ...inquiry, cooperation: cooperationLabel }
  return (Object.keys(labels) as (keyof BusinessInquiry)[])
    .filter((key) => values[key])
    .map((key) => `${labels[key]}: ${values[key]}`)
    .join('\n\n')
}
