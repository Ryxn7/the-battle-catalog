/** Made by scripts/data-plugin.ts. */
declare module 'virtual:strategy' {
  import type { StrategyStage } from './types'
  /** Stages per part. */
  export const PART: number
  export const parts: Record<string, (() => Promise<{ default: StrategyStage[] }>)[]>
}
