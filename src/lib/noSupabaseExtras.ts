/**
 * Stands in for the parts of supabase-js this site doesn't use: live updates,
 * file storage and edge functions. supabase-js always includes them, which was
 * about a fifth of the code every visitor downloads. vite.config.ts swaps them
 * out. To use one, take its name out of the list there.
 */
export class RealtimeClient {
  setAuth() {}
}

export class StorageClient {
  constructor() {}
}

export class FunctionsClient {
  constructor() {
    throw new Error('Edge functions are left out of this build, see noSupabaseExtras.ts')
  }
}

export class StorageApiError extends Error {}
export class FunctionsError extends Error {}
export class FunctionsFetchError extends Error {}
export class FunctionsHttpError extends Error {}
export class FunctionsRelayError extends Error {}
export const FunctionRegion = {}
