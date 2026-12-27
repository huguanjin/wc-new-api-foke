import { Layers3, ShoppingCart, UsersRound } from 'lucide-react'

export const BUSINESS_EMAIL = 'rakablankson197@gmail.com'

export const COOPERATION_OPTIONS = [
  { value: 'supplier', labelKey: 'form.supplier', icon: Layers3 },
  { value: 'purchase', labelKey: 'form.purchase', icon: ShoppingCart },
  { value: 'partnership', labelKey: 'form.partnership', icon: UsersRound },
] as const
