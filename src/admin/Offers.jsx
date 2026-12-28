import { useState } from 'react'
import Field from '../components/Field.jsx'
import { PlusIcon } from '../components/Icons.jsx'
import { thumb } from '../components/Photo.jsx'
import { CATEGORIES } from '../data/catalog.js'
import useLoad from '../hooks/useLoad.js'
import { backend, run } from '../lib/backend.js'
import { formatDate, plural, usd } from '../lib/format.js'
import { inSale, salePrice } from '../lib/sale.js'
import { isTaken, toCents, toCount, toDollars } from './money.js'
import { loadSettings, saveSettings } from './settings.js'
import { shopChanged } from './shopChanged.js'
import { Confirm, Dialog, Head, LoadError, Loading, Panel, Switch, useToast } from './ui.jsx'

const LINKS = [
  ['', 'Nowhere'],
  ['/shop', 'All lighting'],
  ['/shop/sale', 'The sale'],
  ...CATEGORIES.map((c) => [`/shop/${c.id}`, c.label]),
  ['/glass', 'Glass library'],
  ['/custom', 'Custom and trade'],
]

export default function Offers() {
  const [toast, say] = useToast()
  const { data, error, reload } = useLoad(async () => {
    const [settings, codes, products] = await Promise.all([
      loadSettings(),
      run(backend.from('promo_codes').select('*').order('created_at', { ascending: false })),
      run(backend.from('products').select('id, title, category, price, images, active, options:product_variants(images, position)').eq('active', true).order('id')),
    ])
    return { settings, codes, products }
  }, [])
  if (!data) return error ? <LoadError onRetry={reload} /> : <Loading />

  // `meta`: whether prices changed, so the Meta catalogue needs them too.
  const save = async (values, message, meta = false) => {
    await saveSettings(values)
    shopChanged(meta ? {} : { meta: false })
    say(message)
    reload()
  }

  return (
    <>
      <Head title="Offers" note="Changes show in the shop as soon as you save." />
      <div className="offers">
        <div>
          <Announcement key={`a${data.settings.updated_at}`} s={data.settings} onSave={save} />
          <Codes codes={data.codes} onChange={(m) => { say(m); reload() }} />
        </div>
        <div>
          <Sale key={`s${data.settings.updated_at}`} s={data.settings} products={data.products} onSave={save} />
          <Shipping key={`f${data.settings.updated_at}`} s={data.settings} onSave={save} />
        </div>
      </div>
      {toast}
    </>
  )
}

// A panel's form: keeps its own state, shows its save button once something changed.
function useForm(start, onSubmit) {
  const [f, setForm] = useState(start)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const changed = JSON.stringify(f) !== JSON.stringify(start)
  const submit = async (e) => {
    e?.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      await onSubmit(f)
    } catch (err) {
      if (!err.plain) console.error(err)
      setProblem(err.plain ? err.message : 'That didn’t save. Please try again.')
    }
    setBusy(false)
  }
  const footer = (
    <>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {(changed || busy) && (
        <div className="buttons">
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="btn btn--line" onClick={() => setForm(start)}>
            Undo
          </button>
        </div>
      )}
    </>
  )
  const set = (key) => (v) => {
    setProblem('')
    setForm((now) => ({ ...now, [key]: v?.target ? v.target.value : v }))
  }
  return { f, set, submit, footer }
}
const stop = (message) => {
  throw Object.assign(new Error(message), { plain: true })
}

function Announcement({ s, onSave }) {
  const { f, set, submit, footer } = useForm({ text: s.announcement, link: s.announcement_link }, (f) => onSave({ announcement: f.text.trim(), announcement_link: f.text.trim() ? f.link : '' }, f.text.trim() ? 'The bar is on' : 'The bar is off'))
  return (
    <Panel title="Bar at the top of the shop" note="Leave it empty for no bar.">
      <form className="form" onSubmit={submit}>
        <p className={`barpreview${f.text.trim() ? '' : ' is-empty'}`}>{f.text.trim() || 'No bar'}</p>
        <Field label="Message" value={f.text} maxLength={140} onChange={set('text')} />
        <Field label="Goes to" as="select" value={f.link} onChange={set('link')}>
          {!LINKS.some(([to]) => to === f.link) && <option value={f.link}>{f.link}</option>}
          {LINKS.map(([to, label]) => (
            <option key={to} value={to}>
              {label}
            </option>
          ))}
        </Field>
        {footer}
      </form>
    </Panel>
  )
}

function Sale({ s, products, onSave }) {
  const { f, set, submit, footer } = useForm(
    { on: s.sale_enabled, percent: String(s.sale_percent), scope: s.sale_scope, collections: s.sale_collections, products: s.sale_products },
    (f) => {
      const percent = toCount(f.percent)
      if (!(percent >= 1 && percent <= 90)) stop('Enter a percentage from 1 to 90.')
      if (f.on && f.scope === 'collections' && !f.collections.length) stop('Choose at least one category.')
      if (f.on && f.scope === 'products' && !f.products.length) stop('Choose at least one product.')
      return onSave({ sale_enabled: f.on, sale_percent: percent, sale_scope: f.scope, sale_collections: f.collections, sale_products: f.products }, f.on ? `The ${percent}% sale is on` : 'The sale is off', true)
    },
  )
  const sale = { percent: toCount(f.percent) || 0, scope: f.scope, collections: f.collections, products: f.products }
  const example = products.find((p) => p.price != null && inSale(p, sale))
  const flip = (key, id) => (e) => set(key)(e.target.checked ? [...f[key], id] : f[key].filter((x) => x !== id))

  return (
    <Panel title="Sale" note="Takes a percentage off, with the old price crossed out." action={<Switch checked={f.on} onChange={set('on')} label={f.on ? 'On' : 'Off'} />}>
      <form className="form" onSubmit={submit}>
        {f.on && (
          <>
            <Field label="Percent off" inputMode="numeric" className="field--short" value={f.percent} onChange={set('percent')} />
            <div className="seg" role="group" aria-label="What’s in the sale">
              {[
                ['all', 'Everything'],
                ['collections', 'Categories'],
                ['products', 'Products'],
              ].map(([id, label]) => (
                <button key={id} type="button" aria-pressed={f.scope === id} onClick={() => set('scope')(id)}>
                  {label}
                </button>
              ))}
            </div>
            {f.scope === 'collections' && (
              <div className="chips">
                {CATEGORIES.map((c) => (
                  <label key={c.id} className="tick">
                    <input type="checkbox" checked={f.collections.includes(c.id)} onChange={flip('collections', c.id)} />
                    <span>{c.label}</span>
                  </label>
                ))}
              </div>
            )}
            {f.scope === 'products' && (
              <ul className="salepick">
                {products.map((p) => (
                  <li key={p.id}>
                    <label>
                      <input type="checkbox" checked={f.products.includes(p.id)} onChange={flip('products', p.id)} />
                      <img src={thumb([...p.options].sort((a, b) => a.position - b.position)[0]?.images[0] ?? p.images[0])} alt="" width="44" height="44" loading="lazy" />
                      <span>
                        {p.title}
                        <small className="soft">{p.price == null ? 'No price yet' : usd(p.price)}</small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {example && sale.percent > 0 && (
              <p className="soft">
                For example, {example.title}: <s>{usd(example.price)}</s> <strong className="is-sale">{usd(salePrice(example.price, example, sale))}</strong>
              </p>
            )}
          </>
        )}
        {footer}
      </form>
    </Panel>
  )
}

function Codes({ codes, onChange }) {
  const [editing, setEditing] = useState(null)
  const says = (c) =>
    [
      c.min_subtotal && `on ${usd(c.min_subtotal)} or more`,
      c.ends_on && `until ${formatDate(c.ends_on)}`,
      `used ${plural(c.uses, 'time')}${c.max_uses ? ` of ${c.max_uses}` : ''}`,
    ]
      .filter(Boolean)
      .join(', ')
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  const state = (c) => (!c.active ? ['Off', 'quiet'] : c.ends_on && c.ends_on < today ? ['Ended', 'quiet'] : c.max_uses && c.uses >= c.max_uses ? ['Used up', 'quiet'] : ['On', 'good'])

  return (
    <Panel
      title="Discount codes"
      note="Shoppers type these at checkout. They work on top of a sale."
      action={
        <button type="button" className="btn btn--line btn--small" onClick={() => setEditing({ isNew: true, code: '', percent: 10, amount: null, min_subtotal: null, ends_on: null, max_uses: null, active: true })}>
          <PlusIcon size={18} /> New code
        </button>
      }
    >
      {codes.length ? (
        <ul className="rows">
          {codes.map((c) => {
            const [label, tone] = state(c)
            return (
              <li key={c.code}>
                <button type="button" className="row row--code" onClick={() => setEditing(c)}>
                  <span className="row__main">
                    <strong className="amono">{c.code}</strong>
                    <small>{says(c)}</small>
                  </span>
                  <strong>{c.percent ? `${c.percent}% off` : `${usd(c.amount)} off`}</strong>
                  <span className={`status status--${tone}`}>{label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="soft">No codes yet.</p>
      )}
      {editing && <CodeForm code={editing} onClose={() => setEditing(null)} onDone={(m) => { setEditing(null); onChange(m) }} />}
    </Panel>
  )
}

function CodeForm({ code, onClose, onDone }) {
  const [c, setCode] = useState({
    code: code.code, kind: code.amount ? 'amount' : 'percent', percent: code.percent ? String(code.percent) : '', amount: toDollars(code.amount), min: toDollars(code.min_subtotal),
    ends: code.ends_on || '', max: code.max_uses ? String(code.max_uses) : '', active: code.active,
  })
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(false)
  const set = (key) => (e) => setCode({ ...c, [key]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    const [percent, amount, min, max] = [toCount(c.percent), toCents(c.amount), toCents(c.min), toCount(c.max)]
    if (!/^[A-Z0-9]{3,20}$/.test(c.code)) return setProblem('The code needs 3 to 20 letters and numbers, no spaces.')
    if (c.kind === 'percent' && !(percent >= 1 && percent <= 90)) return setProblem('Enter a percentage from 1 to 90.')
    if (c.kind === 'amount' && !(amount > 0)) return setProblem('Enter the amount off in dollars.')
    if (Number.isNaN(min) || min === 0 || Number.isNaN(max) || max === 0) return setProblem('Check the smallest order and number of uses, or leave them empty.')
    setBusy(true)
    const row = { percent: c.kind === 'percent' ? percent : null, amount: c.kind === 'amount' ? amount : null, min_subtotal: min, ends_on: c.ends || null, max_uses: max, active: c.active }
    try {
      if (code.isNew) await run(backend.from('promo_codes').insert({ ...row, code: c.code }))
      else await run(backend.from('promo_codes').update(row).eq('code', code.code))
      onDone(`${c.code} saved`)
    } catch (err) {
      console.error(err)
      setProblem(isTaken(err) ? 'That code already exists.' : 'That didn’t save. Please try again.')
      setBusy(false)
    }
  }

  if (removing) {
    return (
      <Confirm title={`Delete ${code.code}?`} action="Delete it" onClose={() => setRemoving(false)} onConfirm={async () => { await run(backend.from('promo_codes').delete().eq('code', code.code)); onDone(`${code.code} deleted`) }}>
        <p>Nobody can use it again. Past orders keep their discount. To pause it, switch it off instead.</p>
      </Confirm>
    )
  }
  return (
    <Dialog title={code.isNew ? 'New discount code' : code.code} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        {code.isNew && <Field label="Code" value={c.code} maxLength={20} autoComplete="off" onChange={(e) => setCode({ ...c, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />}
        <div className="seg" role="group" aria-label="Kind of discount">
          <button type="button" aria-pressed={c.kind === 'percent'} onClick={() => setCode({ ...c, kind: 'percent' })}>
            Percent off
          </button>
          <button type="button" aria-pressed={c.kind === 'amount'} onClick={() => setCode({ ...c, kind: 'amount' })}>
            Dollars off
          </button>
        </div>
        <div className="pairs">
          {c.kind === 'percent' ? <Field label="Percent" inputMode="numeric" value={c.percent} onChange={set('percent')} /> : <Field label="Dollars" inputMode="decimal" value={c.amount} onChange={set('amount')} />}
          <Field label="Smallest order, in dollars" inputMode="decimal" value={c.min} onChange={set('min')} optional />
          <Field label="Last day" type="date" value={c.ends} onChange={set('ends')} optional />
          <Field label="Uses in all" inputMode="numeric" value={c.max} onChange={set('max')} optional />
        </div>
        <Switch checked={c.active} onChange={(active) => setCode({ ...c, active })} label="Works at checkout" />
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <div className="buttons">
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          {!code.isNew && (
            <button type="button" className="link link--bad" onClick={() => setRemoving(true)}>
              Delete
            </button>
          )}
        </div>
      </form>
    </Dialog>
  )
}

function Shipping({ s, onSave }) {
  const { f, set, submit, footer } = useForm({ fee: s.shipping_fee ? toDollars(s.shipping_fee) : '', from: toDollars(s.free_shipping_from) }, (f) => {
    const [fee, from] = [toCents(f.fee) ?? 0, toCents(f.from)]
    if (Number.isNaN(fee) || Number.isNaN(from) || from === 0) stop('Enter amounts like 45 or 45.50, or leave them empty.')
    return onSave({ shipping_fee: fee, free_shipping_from: fee ? from : null }, fee ? 'Shipping saved' : 'Shipping is free')
  })
  return (
    <Panel title="Shipping price" note="For every order in the United States. Empty means free.">
      <form className="form" onSubmit={submit}>
        <div className="pairs">
          <Field label="Price per order, in dollars" inputMode="decimal" placeholder="Free" value={f.fee} onChange={set('fee')} />
          {toCents(f.fee) > 0 && <Field label="Free on orders from" inputMode="decimal" placeholder="Never" value={f.from} onChange={set('from')} optional />}
        </div>
        {footer}
      </form>
    </Panel>
  )
}
