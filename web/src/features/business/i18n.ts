import { useTranslation } from 'react-i18next'

import i18n from '@/i18n/config'

const zh = {
  home: '首页',
  creationCenter: '创作中心',
  eyebrow: '全球模型资源合作',
  titleFirst: '有官方模型资源？',
  titleSecond: '聊聊合作。',
  intro: '对接模型资源、采购需求与合作机会，让你的能力被更多开发者看见。',
  benefitResources: '模型与 API 资源对接',
  benefitPurchase: '企业采购需求沟通',
  benefitFlexible: '灵活探讨合作方式',
  emailLabel: '合作联系邮箱：',
  form: {
    status: '开始一次合作对话',
    title: '先告诉我们，你想怎么合作？',
    intro: '简单介绍资源或需求，让下一次沟通更有方向。',
    direction: '合作方向',
    supplier: '我有模型资源',
    purchase: '我想采购 API',
    partnership: '其他合作',
    name: '联系人',
    namePlaceholder: '请输入联系人姓名',
    email: '联系邮箱',
    emailPlaceholder: '请输入联系邮箱',
    description: '资源或需求简介',
    supplierPlaceholder: '例如：可提供的模型、资源类型，或你需要的 API 能力',
    purchasePlaceholder: '例如：所需模型、预估用量，以及你的应用场景。',
    partnershipPlaceholder: '简单说说你的合作想法，以及你希望我们一起做什么。',
    optional: '补充公司信息（选填）',
    company: '公司或组织',
    companyPlaceholder: '公司或组织名称',
    contact: '其他联系方式（选填）',
    contactPlaceholder: 'Telegram @用户名 / 微信 / 电话等',
    submit: '提交意向，探讨合作',
    draft: '生成合作邮件',
    draftingHint: '填写后生成邮件草稿，确认后通过你的邮箱发送。',
    submitting: '正在提交…',
    requiredHint: '标有 * 的为必填项',
    credentials: '请勿填写 API key 等敏感凭证。',
    required: '请填写此项',
    invalidEmail: '请填写有效的邮箱地址',
    tooLong: '内容过长，请精简后重试',
    failed: '暂时无法提交，请重试，或通过下方邮箱联系我们。',
  },
  services: {
    title: '让合适的资源，遇见合适的机会。',
    purchaseTitle: 'API 采购',
    purchaseText:
      '面向企业与开发团队，提供模型 API 的选型沟通、资源对接与采购合作，帮助你高效接入所需能力。',
    supplierTitle: '成为供应商',
    supplierText:
      '如果你拥有模型、算力或相关 API 资源，可接入 WebChannel，与更多开发者和企业建立合作。',
    partnershipTitle: '战略合作',
    partnershipText:
      '围绕模型资源、生态共建与行业应用等方向，开展更深入、长期的合作探讨。',
    action: '聊聊这个方向',
  },
  process: {
    title: '合作流程：',
    firstTitle: '提交意向',
    firstText: '填写合作需求与资源信息',
    secondTitle: '邮件沟通',
    secondText: '我们将通过邮件与您进一步沟通需求',
    thirdTitle: '确认合作方案',
    thirdText: '结合双方情况，明确合作方式与下一步',
  },
  draft: {
    title: '合作邮件已准备好',
    description: '这封邮件还未发送。确认后打开邮件客户端，完成发送。',
    recipient: '收件人',
    subject: 'WebChannel 商务合作 · {{direction}}',
    direction: '合作方向',
    open: '打开邮件客户端',
    copy: '复制邮件内容',
    copied: '已复制邮件内容',
    copyFailed: '复制失败，请手动选择并复制下方内容。',
    edit: '返回修改',
    fallback: '没有配置邮件客户端？复制内容后，发送到上面的邮箱即可。',
  },
  success: {
    title: '合作意向已提交',
    text: '感谢你的介绍。请留意联系邮箱，我们将通过邮件继续沟通。',
    again: '再填写一份',
  },
}

const en = {
  home: 'Home',
  creationCenter: 'Creation Center',
  eyebrow: 'GLOBAL MODEL PARTNERSHIPS',
  titleFirst: 'Have official model resources?',
  titleSecond: 'Let’s work together.',
  intro:
    'Connect model resources with business needs and explore opportunities to reach more developers.',
  benefitResources: 'Model & API resources',
  benefitPurchase: 'Enterprise procurement',
  benefitFlexible: 'Flexible partnerships',
  emailLabel: 'Prefer to email us?',
  form: {
    status: 'Start a conversation',
    title: 'How would you like to work together?',
    intro:
      'Introduce your resources or needs to give our conversation a starting point.',
    direction: 'Partnership direction',
    supplier: 'I have resources',
    purchase: 'I need APIs',
    partnership: 'Other partnerships',
    name: 'Contact name',
    namePlaceholder: 'What should we call you?',
    email: 'Contact email',
    emailPlaceholder: 'Where can we reach you?',
    description: 'Resources or requirements',
    supplierPlaceholder:
      'Models, resource types, and how you would like to collaborate.',
    purchasePlaceholder: 'Models, estimated usage, and your use case.',
    partnershipPlaceholder:
      'Tell us about your idea and what you would like to explore together.',
    optional: 'Add company details (optional)',
    company: 'Company or organization',
    companyPlaceholder: 'Company name',
    contact: 'Other contact (optional)',
    contactPlaceholder: 'Telegram @username, WeChat, phone, etc.',
    submit: 'Submit your interest',
    draft: 'Prepare a partnership email',
    draftingHint: 'Review a draft, then send it from your email account.',
    submitting: 'Submitting…',
    requiredHint: '* Required fields',
    credentials: 'Please do not include API keys or other credentials.',
    required: 'Please complete this field',
    invalidEmail: 'Enter a valid email address',
    tooLong: 'Please shorten this entry',
    failed: 'Unable to submit. Please retry or contact us by email.',
  },
  services: {
    title: 'The right resources. The right opportunities.',
    purchaseTitle: 'API procurement',
    purchaseText:
      'Discuss models, usage, and integration needs to find an API solution for your business.',
    supplierTitle: 'Become a supplier',
    supplierText:
      'Have models, compute, or API resources? Introduce your capabilities and explore a partnership.',
    partnershipTitle: 'Strategic partnerships',
    partnershipText:
      'Explore deeper collaboration across products, technology, distribution, and ecosystems.',
    action: 'Explore this direction',
  },
  process: {
    title: 'What happens next?',
    firstTitle: 'Introduce your needs',
    firstText: 'Tell us about your resources or requirements.',
    secondTitle: 'Connect by email',
    secondText: 'Discuss the direction and details together.',
    thirdTitle: 'Define a plan',
    thirdText: 'Agree on potential next steps.',
  },
  draft: {
    title: 'Your partnership email is ready',
    description:
      'It has not been sent. Review it, then open your email app to send it.',
    recipient: 'To',
    subject: 'WebChannel partnership · {{direction}}',
    direction: 'Partnership direction',
    open: 'Open email app',
    copy: 'Copy email content',
    copied: 'Email content copied',
    copyFailed: 'Unable to copy. Please select and copy the text below.',
    edit: 'Back to editing',
    fallback:
      'No email app configured? Copy the content and send it to the address above.',
  },
  success: {
    title: 'Your inquiry has been submitted',
    text: 'Thanks for introducing yourself. Please look out for an email to continue the conversation.',
    again: 'Send another inquiry',
  },
}

i18n.addResourceBundle('zhCN', 'business', zh, true, false)
i18n.addResourceBundle('en', 'business', en, true, false)

export function useBusinessTranslation() {
  return useTranslation('business')
}
