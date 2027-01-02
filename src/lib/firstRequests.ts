// What index.html asks the database for before the app's code has arrived. Used
// by scripts/startup-plugin.ts while building, so nothing else may import it.

/** The tables each page shows, in step with the useUser* hooks it calls. */
export const PAGE_TABLES: Record<string, string[]> = {
  '/': ['cats', 'talents', 'stages', 'materials'],
  '/collection': ['cats', 'talents'],
  '/talents': ['cats', 'talents'],
  '/optimizer': ['cats', 'talents', 'stages'],
  '/materials': ['cats', 'materials'],
  '/combos': ['cats'],
  '/stages': ['stages', 'cats'],
  '/seed': ['cats'],
  '/plan': ['cats'],
  '/tiers': ['cats'],
  '/friends': [],
}

/**
 * The first request supabase-js makes for each table. A different address only
 * means the rows are fetched twice, and firstRequests.test.ts fails.
 */
const ROWS: Record<string, string> = {
  cats: 'user_cats?select=cat_id%2Cowned%2Cform%2Clevel%2Cplus_level&order=cat_id.asc&offset=0&limit=1000',
  talents: 'user_talents?select=cat_id%2Ctalent_id%2Clevel&order=cat_id.asc%2Ctalent_id.asc&offset=0&limit=1000',
  stages: 'user_stage_progress?select=stage_id%2Ccleared%2Cstars&order=stage_id.asc&offset=0&limit=1000',
  materials: 'user_materials?select=material_id%2Cquantity&order=material_id.asc&offset=0&limit=1000',
}

export const firstRequests = (path: string): string[] => PAGE_TABLES[path].map((t) => ROWS[t])
