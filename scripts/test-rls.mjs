// RLS isolation test: proves through the real client API (publishable key,
// same path the browser uses) that one user cannot read or write another
// user's rows, and that signed-out clients see nothing.
//
// Run with:  node --env-file=.env.local scripts/test-rls.mjs
//
// Users A and B are anonymous sign-ins: real authenticated users with real
// user ids and JWTs, no email/password. They are subject to the exact same
// RLS policies as OAuth users (auth.uid() = user_id), so this tests the real
// thing. Requires "Allow anonymous sign-ins" temporarily enabled under
// Authentication -> Sign In / Providers -> User Signups.

import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) {
  console.error('Missing env. Run with: node --env-file=.env.local scripts/test-rls.mjs')
  process.exit(1)
}

const TEST_CAT_ID = 424242 // deliberately outside any real cat id range
const FORGED_CAT_ID = 434343

const mk = () =>
  createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

let failures = 0
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `\n      ${detail}` : ''}`)
  if (!ok) failures++
}

async function signInAnon(client, label) {
  const { data, error } = await client.auth.signInAnonymously()
  if (error || !data.session) {
    console.error(`\nCould not create anonymous test user ${label}: ${error?.message ?? 'no session'}`)
    console.error('Enable "Allow anonymous sign-ins" under Authentication -> Sign In /')
    console.error('Providers -> User Signups, then rerun. (Turn it back off afterwards.)')
    process.exit(2)
  }
  return data.user
}

const clientA = mk()
const clientB = mk()
const clientAnon = mk() // never signs in

const userA = await signInAnon(clientA, 'A')
const userB = await signInAnon(clientB, 'B')
console.log(`\nUser A: ${userA.id}`)
console.log(`User B: ${userB.id}\n`)

// Clean slate in case of a previous partial run.
await clientA.from('user_cats').delete().in('cat_id', [TEST_CAT_ID, FORGED_CAT_ID])
await clientB.from('user_cats').delete().in('cat_id', [TEST_CAT_ID, FORGED_CAT_ID])
await clientA.from('user_materials').delete().eq('material_id', 'rls_test_material')

// --- 1. A writes a row; note the client never sends user_id (column default). ---
{
  const { error } = await clientA
    .from('user_cats')
    .insert({ cat_id: TEST_CAT_ID, owned: true, form: 1, level: 30 })
  check('A can insert own user_cats row', !error, error?.message)
}

// --- 2. A reads it back. ---
{
  const { data, error } = await clientA.from('user_cats').select().eq('cat_id', TEST_CAT_ID)
  check('A can read own row back', !error && data?.length === 1 && data[0].user_id === userA.id)
}

// --- 3. B, fully authenticated, sees none of A's rows. ---
{
  const { data, error } = await clientB.from('user_cats').select()
  check(
    "B's select over user_cats returns zero of A's rows",
    !error && data?.every((r) => r.user_id === userB.id) && !data.some((r) => r.cat_id === TEST_CAT_ID),
    `rows visible to B: ${data?.length}`
  )
}

// --- 4. B tries to forge an insert under A's user_id. This must FAIL loudly. ---
{
  const { error } = await clientB
    .from('user_cats')
    .insert({ user_id: userA.id, cat_id: FORGED_CAT_ID })
  check(
    "B inserting a row with A's user_id is rejected by RLS",
    Boolean(error),
    error ? `rejected with: [${error.code}] ${error.message}` : 'UNEXPECTEDLY SUCCEEDED'
  )
}

// --- 5. B tries to update A's row. Policy filters it to nothing. ---
{
  const { data, error } = await clientB
    .from('user_cats')
    .update({ level: 99 })
    .eq('user_id', userA.id)
    .select()
  check(
    "B's update targeting A's rows affects zero rows",
    !error && data?.length === 0,
    `rows updated: ${data?.length ?? 'error: ' + error?.message}`
  )
  const { data: recheck } = await clientA.from('user_cats').select().eq('cat_id', TEST_CAT_ID)
  check("A's row is untouched after B's update attempt", recheck?.[0]?.level === 30)
}

// --- 6. B tries to delete A's row. Same: filtered to nothing. ---
{
  const { data, error } = await clientB
    .from('user_cats')
    .delete()
    .eq('user_id', userA.id)
    .select()
  const { data: recheck } = await clientA.from('user_cats').select().eq('cat_id', TEST_CAT_ID)
  check(
    "B's delete targeting A's rows removes nothing",
    !error && data?.length === 0 && recheck?.length === 1
  )
}

// --- 7. profiles: B sees only their own profile. ---
{
  const { data, error } = await clientB.from('profiles').select()
  check(
    'B can see only their own profile row',
    !error && data?.length === 1 && data[0].id === userB.id,
    `profiles visible to B: ${data?.map((r) => r.id).join(', ')}`
  )
}

// --- 8. profiles: client-side insert is impossible (no insert policy exists). ---
{
  const { error } = await clientB
    .from('profiles')
    .insert({ id: userB.id, display_name: 'forged' })
  check(
    'Client-side profile insert is rejected (creation is trigger-only)',
    Boolean(error),
    error ? `rejected with: [${error.code}] ${error.message}` : 'UNEXPECTEDLY SUCCEEDED'
  )
}

// --- 9. Spot-check a second table from the shared policy block. ---
{
  const { error } = await clientA
    .from('user_materials')
    .insert({ material_id: 'rls_test_material', quantity: 3 })
  const { data } = await clientB
    .from('user_materials')
    .select()
    .eq('material_id', 'rls_test_material')
  check("user_materials isolates the same way (B sees none of A's rows)", !error && data?.length === 0)
}

// --- 10. Signed-out client: reads come back empty, writes are rejected. ---
{
  const { data, error } = await clientAnon.from('user_cats').select()
  check('Signed-out select returns no rows', !error && data?.length === 0)
  const { error: insErr } = await clientAnon.from('user_cats').insert({ cat_id: 555555 })
  check(
    'Signed-out insert is rejected',
    Boolean(insErr),
    insErr ? `rejected with: [${insErr.code}] ${insErr.message}` : 'UNEXPECTEDLY SUCCEEDED'
  )
}

// --- Cleanup (each user can only clean their own rows — itself an RLS demo). ---
await clientA.from('user_cats').delete().eq('cat_id', TEST_CAT_ID)
await clientA.from('user_materials').delete().eq('material_id', 'rls_test_material')

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`)
console.log('Two anonymous users were created in Authentication -> Users (no email).')
console.log('Delete them there whenever you like, and turn "Allow anonymous sign-ins"')
console.log('back off now that the test is done — the app itself only uses Google OAuth.')
process.exit(failures === 0 ? 0 : 1)
