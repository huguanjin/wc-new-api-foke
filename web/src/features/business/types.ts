export type Cooperation = 'supplier' | 'purchase' | 'partnership'

export type BusinessInquiry = {
  cooperation: Cooperation
  name: string
  email: string
  description: string
  company: string
  contact: string
}

export type BusinessProps = {
  /** Resolve only after the existing backend has actually accepted the inquiry. */
  submitInquiry?: (inquiry: BusinessInquiry) => Promise<void>
}
