// Evolution materials.
import materialsJson from '../16.0.0/materials.json'
import type { MaterialData, MaterialsFile } from '../types'

export const materialsData = materialsJson as unknown as MaterialsFile
export const materials: MaterialData[] = materialsData.materials
export const materialById: ReadonlyMap<string, MaterialData> = new Map(
  materials.map((m) => [m.id, m]),
)
