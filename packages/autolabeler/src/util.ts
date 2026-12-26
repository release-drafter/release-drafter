export type Logger = {
  warning(message: string): void
}

export const noopLogger: Logger = {
  warning() {},
}
