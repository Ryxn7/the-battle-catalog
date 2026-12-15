import { memo } from 'react'
import { catById, catIconUrl, FORM_LABEL } from '../data/loader'
import { comboTier, TIER_META, type ComboStatus, type SlotStatus } from '../lib/combos'
import { Badge } from './ui'
import { CatGlyph } from './icons'

/**
 * Slot state reads off the icon's own ring: green owned, amber wrong form, grey
 * missing, plus desaturation, so it survives a colour-blind read and a glance.
 */
const ring: Record<SlotStatus, string> = {
  have: 'ring-emerald-500/60',
  wrongForm: 'ring-amber-500/70',
  missing: 'ring-white/10',
}

function CatSlot({ catId, form, status }: { catId: number; form: number; status: SlotStatus }) {
  const cat = catById.get(catId)
  const formName = cat?.forms[form]?.name ?? `Cat ${catId}`
  const icon = cat?.forms[form]?.icon
  const reason =
    status === 'have'
      ? formName
      : status === 'wrongForm'
        ? `${formName}: needs ${FORM_LABEL[form]} form`
        : `${formName}: not owned`
  return (
    <div className="flex w-12 flex-col items-center gap-1" title={reason}>
      {icon ? (
        <img
          src={catIconUrl(icon, 96)}
          alt=""
          loading="lazy"
          className={`sprite h-9 w-9 rounded-lg bg-zinc-800 object-contain ring-1 ${ring[status]} ${
            status === 'have' ? '' : 'opacity-45 grayscale'
          }`}
        />
      ) : (
        <div
          className={`grid h-9 w-9 place-items-center rounded-lg bg-zinc-800 text-zinc-700 ring-1 ${ring[status]}`}
        >
          <CatGlyph size={18} />
        </div>
      )}
      <span className="w-full truncate text-center text-[11px] leading-tight text-zinc-500">
        {formName}
      </span>
      {/* What's wrong with a slot is in the hover title on desktop; touch gets
          it written out, wrapping to two short lines in the 48px column. */}
      {status !== 'have' && (
        <span className="w-full break-words text-center text-[11px] leading-tight text-zinc-400 sm:hidden">
          {status === 'wrongForm' ? `needs ${FORM_LABEL[form]}` : 'not owned'}
        </span>
      )}
    </div>
  )
}

function ComboCard({ status }: { status: ComboStatus }) {
  const { combo, slots, formable, missingCount } = status
  const meta = TIER_META[comboTier(combo)]
  return (
    <div
      className={`cv-auto rounded-xl p-3.5 ring-1 transition-colors ${
        formable ? 'bg-zinc-900 ring-emerald-500/25' : 'bg-zinc-900 ring-white/5'
      }`}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-semibold text-zinc-100" title={combo.name}>
            {combo.name}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <Badge tone={meta.tone}>{meta.label}</Badge>
            <p className="truncate text-xs text-zinc-400">
              {combo.buff} <span className="text-zinc-600">({combo.size})</span>
            </p>
          </div>
        </div>
        {formable ? (
          <Badge tone="success">Ready</Badge>
        ) : (
          <Badge>{missingCount} missing</Badge>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {slots.map((s, i) => (
          <CatSlot key={i} catId={s.catId} form={s.form} status={s.status} />
        ))}
      </div>
    </div>
  )
}

export default memo(ComboCard)
