/**
 * Checks the name and avatar shown for each kind of signed-in user.
 *   Run: node scripts/run-ts.mjs scripts/verify-identity.ts
 *
 * The Discord shape follows Supabase Auth's internal/api/provider/discord.go.
 */
import { isDeepStrictEqual } from 'node:util'
import { getIdentity, type Identity } from '../src/lib/identity'

const pic = 'https://cdn.discordapp.com/avatars/1/abc.png'
const discord = { full_name: 'catlord_99', name: 'catlord_99#0', avatar_url: pic, picture: pic }

const cases: [string, Parameters<typeof getIdentity>[0], Identity][] = [
  [
    'Discord with a display name',
    { email: 'a@b.c', user_metadata: { ...discord, custom_claims: { global_name: 'The Cat Lord' } } },
    { name: 'The Cat Lord', shortName: 'The Cat Lord', avatarUrl: pic },
  ],
  [
    'Discord without a display name',
    { email: 'a@b.c', user_metadata: { ...discord, custom_claims: { global_name: '' } } },
    { name: 'catlord_99', shortName: 'catlord_99', avatarUrl: pic },
  ],
  [
    'Google',
    { email: 'a@b.c', user_metadata: { full_name: 'Ada Lovelace', picture: 'https://g/p' } },
    { name: 'Ada Lovelace', shortName: 'Ada', avatarUrl: 'https://g/p' },
  ],
  [
    'email only',
    { email: 'a@b.c', user_metadata: {} },
    { name: 'a@b.c', shortName: 'Commander', avatarUrl: null },
  ],
  ['no user', undefined, { name: 'Commander', shortName: 'Commander', avatarUrl: null }],
]

let failed = 0
for (const [label, user, want] of cases) {
  const got = getIdentity(user)
  const ok = isDeepStrictEqual(got, want)
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `: got ${JSON.stringify(got)}`}`)
}
if (failed) process.exit(1)
