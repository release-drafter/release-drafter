export const redactToken = (value: string, token: string): string =>
  token ? value.split(token).join('[REDACTED]') : value

export const decodeBase64Content = (content: string): string =>
  Buffer.from(content.replace(/\s/gu, ''), 'base64').toString('utf8')
