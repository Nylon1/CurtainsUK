// Invalid catalogue inputs remain 400; failed reads are recoverable service failures.
export function catalogueFailureStatus(cause: unknown): 400 | 503 {
  const code = cause instanceof Error ? cause.message : '';
  return ['FABRIC_REFERENCE_INVALID', 'RETAIL_PAGE_TOO_LARGE'].includes(code) ? 400 : 503;
}
