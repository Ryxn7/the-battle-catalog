import type { Tab } from '../lib/tabs'
import { PageHeader, PageStack, EmptyState } from '../components/ui'

export default function Placeholder({ tab }: { tab: Tab }) {
  return (
    <PageStack>
      <PageHeader title={tab.label} lead={tab.blurb} />
      <EmptyState>Coming soon. This tab is next in the build order.</EmptyState>
    </PageStack>
  )
}
