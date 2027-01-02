/**
 * True when the database does not have a table or function yet. Code can go live
 * before its migration has been run, so it has to cope.
 */
export const isMissingTable = (error: { code?: string }) =>
  error.code === 'PGRST205' || error.code === '42P01' || error.code === 'PGRST202'
