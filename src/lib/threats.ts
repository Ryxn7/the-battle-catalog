// Separate from optimizer.ts so the Stages tab can read the checkpoints without
// downloading the talent data the optimizer needs.

/**
 * Where each threat first becomes something you actually face. A gated resist
 * stays held until the user marks the matching sub-chapter cleared (Stages
 * tab). Checkpoints are conservative "you've reached this content" markers.
 */
export const THREAT_CHECKPOINTS: Record<string, { stageId: string; label: string }> = {
  freeze: { stageId: 'main_3000', label: 'Empire of Cats Ch. 1' },
  slow: { stageId: 'main_3000', label: 'Empire of Cats Ch. 1' },
  toxic: { stageId: 'main_3003', label: 'Into the Future Ch. 1' },
  relic: { stageId: 'main_3006', label: 'Cats of the Cosmos Ch. 1' },
  curse: { stageId: 'main_3006', label: 'Cats of the Cosmos Ch. 1' },
  surge: { stageId: 'ul_13000', label: 'Uncanny Legends' },
}
