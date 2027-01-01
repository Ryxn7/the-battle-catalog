import { useMemo, useState } from 'react'
import {
  cats,
  catIconUrl,
  evolutionFor,
  materialById,
  materialIconFile,
  materials,
  materialsData,
  RARITY_CSS_VAR,
  wikiFileUrl,
} from '../data/loader'
import type { CatData, MaterialData, RecipeItem } from '../data/types'
import Growing from '../components/Growing'
import { useUserCats } from '../hooks/useUserCats'
import { useUserMaterials } from '../hooks/useUserMaterials'
import NumberInput, { MAX_COUNT } from '../components/NumberInput'
import { Minus, Plus } from '../components/icons'
import {
  Badge,
  CatThumb,
  EmptyState,
  Explainer,
  Footnote,
  LoadFailed,
  LoadingState,
  PageHeader,
  PageStack,
  Panel,
  Row,
  SectionHeading,
  SubHeading,
} from '../components/ui'

/** Real wiki item icon, falling back to a colored dot (e.g. catseyes have no clean icon). */
function MaterialIcon({ material, size = 22 }: { material: MaterialData; size?: number }) {
  const file = materialIconFile(material.id)
  const [failed, setFailed] = useState(false)
  if (!file || failed) {
    return (
      <span
        className="shrink-0 rounded-full"
        style={{ height: size * 0.6, width: size * 0.6, backgroundColor: material.color }}
      />
    )
  }
  return (
    <img
      src={wikiFileUrl(file, 48)}
      alt={material.name}
      loading="lazy"
      style={{ height: size, width: size }}
      className="sprite shrink-0 object-contain"
      onError={() => setFailed(true)}
    />
  )
}

// Preserve catalog order while splitting into display groups.
const groups: { group: string; items: MaterialData[] }[] = []
for (const m of materials) {
  let g = groups.find((x) => x.group === m.group)
  if (!g) {
    g = { group: m.group, items: [] }
    groups.push(g)
  }
  g.items.push(m)
}

function Step({
  onClick,
  disabled,
  label,
  children,
}: {
  onClick: () => void
  disabled?: boolean
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-zinc-300 transition hover:bg-white/[0.12] hover:text-zinc-100 disabled:opacity-25 disabled:hover:bg-white/[0.06] touch:h-9 touch:w-9"
    >
      {children}
    </button>
  )
}

function MaterialRow({
  material,
  qty,
  setQuantity,
}: {
  material: MaterialData
  qty: number
  setQuantity: (id: string, q: number) => void
}) {
  return (
    <Row className="flex items-center gap-2.5 px-3 py-2">
      <MaterialIcon material={material} />
      <span
        className={`min-w-0 flex-1 truncate text-[13px] ${qty > 0 ? 'text-zinc-200' : 'text-zinc-400'}`}
        title={material.name}
      >
        {material.name}
      </span>
      <div className="flex shrink-0 items-center gap-1">
        <Step
          onClick={() => setQuantity(material.id, Math.max(0, qty - 1))}
          disabled={qty <= 0}
          label={`Decrease ${material.name}`}
        >
          <Minus size={14} />
        </Step>
        <NumberInput
          value={qty}
          emptyAs={0}
          onChange={(n) => setQuantity(material.id, n)}
          className="w-14 rounded-lg bg-zinc-800 px-1.5 py-1 text-center text-sm tabular-nums text-zinc-100 transition focus:ring-zinc-600"
          aria-label={material.name}
        />
        <Step
          onClick={() => setQuantity(material.id, qty + 1)}
          disabled={qty >= MAX_COUNT}
          label={`Increase ${material.name}`}
        >
          <Plus size={14} />
        </Step>
      </div>
    </Row>
  )
}

export default function Materials() {
  const { rows, ...collection } = useUserCats()
  const { getQuantity, setQuantity, ...stock } = useUserMaterials()
  const [showEvolutions, setShowEvolutions] = useState(true)

  // Owned cats whose next material evolution (True or Ultra Form) has a known
  // recipe and hasn't been reached yet.
  const pending = useMemo(() => {
    const list: { cat: CatData; formIdx: number; label: string; recipe: RecipeItem[] }[] = []
    for (const cat of cats) {
      const row = rows.get(cat.id)
      if (!row?.owned) continue
      const evo = evolutionFor(cat.id)
      if (!evo) continue
      if (row.form < 2 && evo.trueForm && cat.forms.length > 2) {
        list.push({ cat, formIdx: 2, label: 'True Form', recipe: evo.trueForm })
      } else if (row.form >= 2 && row.form < 3 && evo.ultraForm && cat.forms.length > 3) {
        list.push({ cat, formIdx: 3, label: 'Ultra Form', recipe: evo.ultraForm })
      }
    }
    return list
  }, [rows])

  if (collection.loading || stock.loading) {
    return <LoadingState>Loading materials&hellip;</LoadingState>
  }
  if (stock.loadError || collection.loadError) {
    return <LoadFailed title="Materials" sources={[stock, collection]} />
  }

  // Resolve a recipe against current inventory: owned count + shortfall per item.
  const resolveRecipe = (recipe: RecipeItem[]) =>
    recipe.map((r) => {
      const owned = getQuantity(r.materialId)
      return {
        materialId: r.materialId,
        count: r.count,
        owned,
        short: Math.max(0, r.count - owned),
        mat: materialById.get(r.materialId),
      }
    })
  const readyCount = pending.filter((p) => resolveRecipe(p.recipe).every((it) => it.short === 0))
    .length

  return (
    <PageStack>
      <PageHeader
        title="Materials"
        lead="Your evolution stock, and exactly what each pending evolution is short by."
      />

      <Explainer summary="Count what you have here, and the pending evolutions below name the exact shortfall: “need 3 more Purple Catfruit”, not just “not enough”.">
        Track your evolution materials in one place. <span className="text-zinc-200">Catfruit</span>{' '}
        evolves True &amp; Ultra Forms, <span className="text-zinc-200">Catseyes</span> level cats
        past their normal cap, and <span className="text-zinc-200">Behemoth Stones</span> unlock
        Ultra Talents on Behemoth units. Recipes come from the game&rsquo;s own{' '}
        <span className="text-zinc-200">unitbuy.csv</span>, so the counts are the real ones.
      </Explainer>

      {/* Pending evolutions lead: this is the answer, the catalog below is the
          input. The old page put six groups of counters first and buried the
          conclusion at the bottom of the scroll. */}
      <section aria-labelledby="pending">
        <SectionHeading
          id="pending"
          meta={`${readyCount} ready · ${pending.length - readyCount} short on materials`}
          action={
            <button
              onClick={() => setShowEvolutions((v) => !v)}
              aria-expanded={showEvolutions}
              className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-400 ring-1 ring-inset ring-zinc-800 transition hover:text-zinc-100 hover:ring-zinc-600"
            >
              {showEvolutions ? 'Hide' : 'Show'}
            </button>
          }
        >
          Pending evolutions
        </SectionHeading>

        {showEvolutions &&
          (pending.length === 0 ? (
            <EmptyState>
              No pending evolutions among your owned cats. Mark cats and forms in the Collection tab.
            </EmptyState>
          ) : (
            <div className="space-y-6">
              {(['True Form', 'Ultra Form'] as const).map((label) => {
                const group = pending.filter((p) => p.label === label)
                if (group.length === 0) return null
                return (
                  <div key={label}>
                    <SubHeading meta={group.length}>{label}</SubHeading>
                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                      <Growing items={group} first={4} itemKey={(p) => p.cat.id}>
                      {(p) => {
                        const items = resolveRecipe(p.recipe)
                        const ready = items.every((it) => it.short === 0)
                        return (
                          <Panel padded={false} className="p-3">
                            <div className="mb-2 flex items-center gap-2.5">
                              <CatThumb
                                src={catIconUrl(p.cat.forms[p.formIdx].icon, 96)}
                                rarityColor={RARITY_CSS_VAR[p.cat.rarity]}
                                size={32}
                              />
                              <p
                                className="min-w-0 flex-1 truncate text-[13px] font-medium text-zinc-100"
                                title={p.cat.forms[p.formIdx].name}
                              >
                                {p.cat.forms[p.formIdx].name}
                              </p>
                              <Badge tone={ready ? 'success' : 'caution'}>
                                {ready ? 'Ready' : 'Short'}
                              </Badge>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {items.map((it) => (
                                <span
                                  key={it.materialId}
                                  className={`flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] ${
                                    it.short > 0
                                      ? 'bg-red-500/15 text-red-300'
                                      : 'bg-white/[0.06] text-zinc-400'
                                  }`}
                                  title={it.mat?.name}
                                >
                                  {it.mat && <MaterialIcon material={it.mat} size={14} />}
                                  {it.count}× {it.mat?.name ?? it.materialId}
                                  {it.short > 0 && (
                                    <span className="font-semibold">need {it.short}</span>
                                  )}
                                </span>
                              ))}
                            </div>
                          </Panel>
                        )
                      }}
                      </Growing>
                    </div>
                  </div>
                )
              })}
            </div>
          ))}
      </section>

      {/* The inventory itself. */}
      <section aria-labelledby="inventory" className="space-y-6">
        <SectionHeading id="inventory" meta={`${materials.length} items`}>
          Your stock
        </SectionHeading>
        <Growing items={groups} first={1} itemKey={({ group }) => group}>
          {({ group, items }) => (
            <div>
              <SubHeading meta={items.length}>{group}</SubHeading>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((m) => (
                  <MaterialRow
                    key={m.id}
                    material={m}
                    qty={getQuantity(m.id)}
                    setQuantity={setQuantity}
                  />
                ))}
              </div>
            </div>
          )}
        </Growing>
      </section>

      <Footnote>
        Materials catalog: {materials.length} items · {materialsData.source}. Evolution recipes from
        the game&rsquo;s own unitbuy.csv.
      </Footnote>
    </PageStack>
  )
}
