export type ErrorCode = 'file' | 'decode' | 'download' | 'memory' | 'engine'

export class AppError extends Error {
  readonly code: ErrorCode
  constructor(code: ErrorCode, cause?: unknown) {
    super(cause instanceof Error ? cause.message : String(cause ?? code))
    this.name = 'AppError'
    this.code = code
  }
}

export const ERROR_TEXT: Record<ErrorCode, { title: string; body: string; retry: boolean }> = {
  file: {
    title: 'That file isn’t a JPG, PNG or WebP',
    body: 'Save the photo as one of those formats, then try again.',
    retry: false,
  },
  decode: {
    title: 'That photo couldn’t be opened',
    body: 'The file may be damaged, or too large for this device. Try another copy or a smaller version.',
    retry: false,
  },
  download: {
    title: 'The model didn’t finish downloading',
    body: 'Check your connection, then try again. Your photo is still here.',
    retry: true,
  },
  memory: {
    title: 'This device ran out of memory',
    body: 'Close other tabs and apps, then try again. A smaller photo or a computer may also help.',
    retry: true,
  },
  engine: {
    title: 'The photo couldn’t be colorized',
    body: 'Something went wrong while running the model. Try again, or update your browser if it keeps happening.',
    retry: true,
  },
}

/** Browsers report running out of memory in many different ways. */
export function isMemoryError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error)
  return /out of memory|bad_alloc|allocation failed|failed to allocate|could not allocate|invalid array length|memory access out of bounds|memory\.grow/i.test(
    text,
  )
}

export function toAppError(error: unknown, fallback: ErrorCode): AppError {
  if (error instanceof AppError) return error
  return new AppError(isMemoryError(error) ? 'memory' : fallback, error)
}
