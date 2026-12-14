export const translate = (key, fallback) => window.skyblog4I18n?.[key] || fallback
export const formatMessage = (message, values = {}) => Object.entries(values)
  .reduce((result, [key, value]) => result.replaceAll(`{${key}}`, String(value)), message)
