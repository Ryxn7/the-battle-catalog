import { expect, it } from 'vitest'
import { getIdentity } from './identity'

// The Discord shape follows Supabase Auth's internal/api/provider/discord.go.
const pic = 'https://cdn.discordapp.com/avatars/1/abc.png'
const discord = (globalName: string) => ({
  email: 'a@b.c',
  user_metadata: {
    full_name: 'catlord_99',
    name: 'catlord_99#0',
    avatar_url: pic,
    custom_claims: { global_name: globalName },
  },
})

it('uses the whole display name a Discord user chose', () => {
  expect(getIdentity(discord('The Cat Lord'))).toEqual({
    name: 'The Cat Lord',
    shortName: 'The Cat Lord',
    avatarUrl: pic,
  })
})

it('falls back to the Discord username', () => {
  expect(getIdentity(discord(''))).toMatchObject({ name: 'catlord_99', shortName: 'catlord_99' })
})

it('greets Google users by first name', () => {
  const user = { email: 'a@b.c', user_metadata: { full_name: 'Ada Lovelace', picture: 'https://g/p' } }
  expect(getIdentity(user)).toEqual({ name: 'Ada Lovelace', shortName: 'Ada', avatarUrl: 'https://g/p' })
})

it('copes with no name, picture or user', () => {
  const user = { email: 'a@b.c', user_metadata: {} }
  expect(getIdentity(user)).toEqual({ name: 'a@b.c', shortName: 'Commander', avatarUrl: null })
  expect(getIdentity(undefined).name).toBe('Commander')
})
