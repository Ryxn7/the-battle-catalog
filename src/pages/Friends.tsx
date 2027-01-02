import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import CollectionView from '../components/CollectionView'
import FriendCodePanel from '../components/FriendCodePanel'
import {
  EmptyState,
  GhostButton,
  LoadFailed,
  LoadingState,
  PageHeader,
  PageStack,
  Row,
  RowList,
  SectionHeading,
  SyncError,
} from '../components/ui'
import { useFriends } from '../hooks/useFriends'
import { useUserShare } from '../hooks/useUserShare'
import { useAuth } from '../lib/auth'
import { DEMO_USER } from '../lib/demo'
import { loadFriendCollection, type Friend } from '../lib/friends'
import type { SharedCollection } from '../lib/sharing'

const nameOf = (friend: { name: string }) => friend.name.trim() || 'No name'

/** One friend's cats. A view of this tab rather than a tab of its own, so Back returns to the list. */
function FriendCollection({ id }: { id: string }) {
  const { session } = useAuth()
  const userId = session?.user.id ?? DEMO_USER
  const [state, setState] = useState<{ shared?: SharedCollection | null; failed?: boolean }>({})
  const load = useCallback(() => {
    let current = true
    setState({})
    loadFriendCollection(userId, id).then(
      (shared) => current && setState({ shared }),
      () => current && setState({ failed: true }),
    )
    return () => {
      current = false
    }
  }, [userId, id])
  useEffect(load, [load])
  // The list may have been scrolled, and the address change keeps the same tab.
  // In braces: newer browsers answer with a promise, which React would take for a cleanup.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [id])

  const { shared, failed } = state
  const back = (
    <Link
      to="/friends"
      className="inline-flex rounded-lg bg-zinc-800 px-2.5 py-1.5 text-[13px] font-medium text-zinc-300 transition hover:bg-zinc-700 hover:text-zinc-100 touch:py-2.5"
    >
      All friends
    </Link>
  )
  return (
    <PageStack>
      <PageHeader title={shared ? `${nameOf(shared)}’s collection` : 'Friend’s collection'} actions={back} />
      {failed ? (
        <SyncError message="This collection didn’t load. Check your connection." onRetry={load} />
      ) : shared === undefined ? (
        <LoadingState>Loading&hellip;</LoadingState>
      ) : shared === null ? (
        <EmptyState>You two aren&rsquo;t friends here right now, so there&rsquo;s nothing to show.</EmptyState>
      ) : (
        <CollectionView shared={shared} />
      )}
    </PageStack>
  )
}

function Entry({ friend, children }: { friend: Friend; children: ReactNode }) {
  return (
    <Row className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
      <span className="min-w-0 truncate text-sm font-medium text-zinc-100">{nameOf(friend)}</span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </Row>
  )
}

export default function Friends() {
  const list = useFriends()
  const share = useUserShare()
  const [params] = useSearchParams()
  const [removing, setRemoving] = useState<string | null>(null)
  const seeing = params.get('see')

  if (seeing) return <FriendCollection id={seeing} />

  const sources = [...list.sources, share]
  if (sources.some((s) => s.loadError)) return <LoadFailed title="Friends" sources={sources} />
  if (list.loading || share.loading) return <LoadingState>Loading&hellip;</LoadingState>

  const header = (
    <PageHeader title="Friends" lead="Swap friend codes with other players and look through each other’s cats." />
  )
  if (!list.available || !share.available) {
    return (
      <PageStack>
        {header}
        <EmptyState>Friends isn&rsquo;t switched on yet. Check back soon.</EmptyState>
      </PageStack>
    )
  }

  const { friends, accept, remove } = list
  const withStatus = (status: Friend['status']) => friends.filter((f) => f.status === status)
  const received = withStatus('received')
  const accepted = withStatus('friend')
  const sent = withStatus('sent')

  return (
    <PageStack>
      {header}
      <FriendCodePanel friends={list} />

      {received.length > 0 && (
        <section>
          <SectionHeading meta={received.length}>Requests for you</SectionHeading>
          <RowList>
            {received.map((f) => (
              <Entry key={f.id} friend={f}>
                <GhostButton onClick={() => accept(f.id)} aria-label={`Accept ${nameOf(f)}`} className="touch:py-2.5">
                  Accept
                </GhostButton>
                <GhostButton onClick={() => remove(f.id)} aria-label={`Decline ${nameOf(f)}`} className="touch:py-2.5">
                  Decline
                </GhostButton>
              </Entry>
            ))}
          </RowList>
        </section>
      )}

      <section>
        <SectionHeading meta={accepted.length || undefined}>Your friends</SectionHeading>
        {accepted.length === 0 ? (
          <EmptyState compact>
            No friends yet. Send someone your code, or type in theirs.
          </EmptyState>
        ) : (
          <RowList>
            {accepted.map((f) => (
              <Entry key={f.id} friend={f}>
                {removing === f.id ? (
                  <>
                    <span className="text-[13px] text-zinc-400">You’ll stop seeing each other’s cats.</span>
                    <GhostButton onClick={() => remove(f.id)} className="touch:py-2.5">
                      Yes, remove
                    </GhostButton>
                    <GhostButton onClick={() => setRemoving(null)} className="touch:py-2.5">
                      Keep
                    </GhostButton>
                  </>
                ) : (
                  <>
                    <Link
                      to={`/friends?see=${f.id}`}
                      aria-label={`See ${nameOf(f)}’s cats`}
                      className="inline-flex rounded-lg bg-zinc-100 px-2.5 py-1.5 text-[13px] font-semibold text-zinc-900 transition hover:bg-white touch:py-2.5"
                    >
                      See cats
                    </Link>
                    <GhostButton
                      onClick={() => setRemoving(f.id)}
                      aria-label={`Remove ${nameOf(f)}`}
                      className="touch:py-2.5"
                    >
                      Remove
                    </GhostButton>
                  </>
                )}
              </Entry>
            ))}
          </RowList>
        )}
      </section>

      {sent.length > 0 && (
        <section>
          <SectionHeading meta={sent.length}>Waiting for an answer</SectionHeading>
          <RowList>
            {sent.map((f) => (
              <Entry key={f.id} friend={f}>
                <GhostButton
                  onClick={() => remove(f.id)}
                  aria-label={`Take back the request to ${nameOf(f)}`}
                  className="touch:py-2.5"
                >
                  Take back
                </GhostButton>
              </Entry>
            ))}
          </RowList>
        </section>
      )}
    </PageStack>
  )
}
