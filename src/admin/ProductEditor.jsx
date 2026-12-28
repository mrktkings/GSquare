import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import Field from '../components/Field.jsx'
import { ChevronIcon, CloseIcon, ExternalIcon, PlusIcon, TrashIcon } from '../components/Icons.jsx'
import { thumb } from '../components/Photo.jsx'
import { CATEGORIES, GLASS_FAMILIES, ROOMS } from '../data/catalog.js'
import useLoad from '../hooks/useLoad.js'
import { backend, run } from '../lib/backend.js'
import { plural } from '../lib/format.js'
import { isTaken, slugify, toCents, toCount, toDollars } from './money.js'
import Photos from './Photos.jsx'
import { shopChanged } from './shopChanged.js'
import { Confirm, Dialog, Head, LoadError, Loading, Panel, Switch, useToast } from './ui.jsx'

const newOption = (more) => ({ id: crypto.randomUUID(), name: '', glass: null, price: '', stock: '', images: [], ...more })
const BLANK = {
  title: '', slug: '', category: 'wall-sconces', rooms: [], lights: '', price: '', compare_at: '', description: '',
  specs: [['Material', 'Solid brass, glass shade'], ['Finish', 'Antique brass'], ['Width', ''], ['Height', ''], ['Bulb', '']],
  option_label: 'Glass', images: [], is_new: true, featured: false, active: true, options: [],
}
const toForm = (p) => ({
  ...p,
  lights: p.lights == null ? '' : String(p.lights),
  price: toDollars(p.price),
  compare_at: toDollars(p.compare_at),
  description: p.description || '',
  options: [...p.options].sort((a, b) => a.position - b.position).map((v) => ({ ...v, name: v.name || '', price: toDollars(v.price), stock: v.stock == null ? '' : String(v.stock) })),
})

// Every problem worth fixing before saving, by field.
function check(f) {
  const out = {}
  const price = toCents(f.price)
  const was = toCents(f.compare_at)
  if (!f.title.trim()) out.title = 'Give the product a name.'
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug)) out.slug = 'Use lowercase letters, numbers and dashes only.'
  if (Number.isNaN(price) || price === 0) out.price = 'Enter a price like 1475 or 1475.50, or leave it empty.'
  if (Number.isNaN(was) || (was != null && !(was > price))) out.compare_at = 'This must be higher than the price, or empty.'
  if (f.lights && !(toCount(f.lights) >= 1 && toCount(f.lights) <= 60)) out.lights = 'Enter a number from 1 to 60.'
  if (f.options.some((v) => Number.isNaN(toCents(v.price)) || toCents(v.price) === 0 || Number.isNaN(toCount(v.stock)))) out.options = 'Check the prices and stock below: numbers only.'
  else if (f.options.length > 1 && f.options.some((v) => !v.name.trim())) out.options = 'Every option needs a name.'
  else if (new Set(f.options.map((v) => v.name.trim().toLowerCase())).size !== f.options.length) out.options = 'Two options have the same name.'
  else if (!f.options.some((v) => v.images.length) && !f.images.length) out.options = 'Add at least one photo.'
  return out
}

async function save(id, f) {
  const row = {
    title: f.title.trim(), slug: f.slug, category: f.category, rooms: f.rooms, lights: toCount(f.lights), price: toCents(f.price), compare_at: toCents(f.compare_at),
    description: f.description.trim() || null, specs: f.specs.map(([a, b]) => [a.trim(), b.trim()]).filter(([a, b]) => a && b), option_label: f.option_label.trim() || 'Glass',
    images: f.images, is_new: f.is_new, featured: f.featured, active: f.active,
  }
  const saved = id ? await run(backend.from('products').update(row).eq('id', id).select('id').single()) : await run(backend.from('products').insert(row).select('id').single())
  // A product with nothing to choose still has one option, without a name, to hold its stock.
  const options = (f.options.length ? f.options : [newOption()]).map((v, position) => ({
    id: v.id, product_id: saved.id, name: v.name.trim() || null, glass: v.glass, price: toCents(v.price), stock: toCount(v.stock), images: v.images, position,
  }))
  try {
    if (id) {
      const had = await run(backend.from('product_variants').select('id').eq('product_id', id))
      const gone = had.map((v) => v.id).filter((v) => !options.some((o) => o.id === v))
      if (gone.length) await run(backend.from('product_variants').delete().in('id', gone))
    }
    await run(backend.from('product_variants').upsert(options))
  } catch (err) {
    // A new product whose options didn't save would be an empty page in the shop.
    if (!id) await backend.from('products').delete().eq('id', saved.id)
    throw err
  }
  return saved.id
}

export default function ProductEditor() {
  const { id } = useParams()
  const { data, error, reload } = useLoad(async () => {
    const [glasses, product] = await Promise.all([
      run(backend.from('glasses').select('*').order('position')),
      id ? run(backend.from('products').select('*, options:product_variants(id, name, glass, price, stock, images, position)').eq('id', id).single()) : null,
    ])
    return { glasses, form: product ? toForm(product) : BLANK }
  }, [id])
  if (!data) return error ? <LoadError onRetry={reload} /> : <Loading />
  return <Editor key={data.form.updated_at ?? 'new'} id={id} start={data.form} glasses={data.glasses} onSaved={reload} />
}

function Editor({ id, start, glasses, onSaved }) {
  const navigate = useNavigate()
  const [f, setForm] = useState(start)
  const [slugTouched, setSlugTouched] = useState(!!id)
  const [problems, setProblems] = useState({})
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [toast, say] = useToast(useLocation().state?.say)
  const changed = useMemo(() => JSON.stringify(f) !== JSON.stringify(start), [f, start])
  const set = (key) => (value) => setForm((now) => ({ ...now, [key]: typeof value === 'function' ? value(now[key]) : value }))
  const type = (key) => (e) => set(key)(e.target.value)

  // Once something was wrong, each change checks again, so a fixed field stops complaining.
  useEffect(() => setProblems((now) => (Object.keys(now).length ? check(f) : now)), [f])

  // Closing the tab with changes asks first.
  useEffect(() => {
    if (!changed) return
    const ask = (e) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [changed])

  const submit = async (e) => {
    e.preventDefault()
    const found = check(f)
    setProblems(found)
    const first = Object.keys(found)[0]
    if (first) return requestAnimationFrame(() => document.querySelector('.editor [aria-invalid="true"], .editor .problem')?.scrollIntoView({ block: 'center' }))
    setBusy(true)
    try {
      const saved = await save(id, f)
      shopChanged({ productId: saved })
      const done = f.active ? 'Saved. It’s in the shop now.' : 'Saved. It’s hidden from the shop.'
      if (id) {
        say(done)
        onSaved()
      } else navigate(`/admin/products/${saved}`, { replace: true, state: { say: done } })
    } catch (err) {
      console.error(err)
      setProblems(isTaken(err) ? { slug: 'Another product already uses this web address or option name.' } : { form: 'That didn’t save. Please try again.' })
    }
    setBusy(false)
  }

  const chosen = f.options.length
  return (
    <form className="editor" onSubmit={submit} noValidate>
      <Head title={id ? start.title : 'New product'} back={{ to: '/admin/products', label: 'Products' }}>
        {id && start.active && (
          <a href={`/products/${start.slug}`} target="_blank" rel="noreferrer" className="btn btn--line">
            See it in the shop <ExternalIcon size={18} />
          </a>
        )}
      </Head>

      <div className="split">
        <div className="split__main">
          <Panel title="About it">
            <div className="form">
              <Field
                label="Name"
                value={f.title}
                maxLength={120}
                problem={problems.title}
                onChange={(e) => setForm((now) => ({ ...now, title: e.target.value, ...(!slugTouched && { slug: slugify(e.target.value) }) }))}
              />
              <Field label="Description" as="textarea" rows={4} value={f.description} onChange={type('description')} hint="Two or three sentences: what it looks like and where it suits." />
              <div className="pairs">
                <Field label="Category" as="select" value={f.category} onChange={type('category')}>
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </Field>
                <Field label="Number of lights" inputMode="numeric" value={f.lights} onChange={type('lights')} problem={problems.lights} />
              </div>
              <fieldset className="field">
                <legend>Rooms it suits</legend>
                <div className="chips">
                  {ROOMS.map((r) => (
                    <label key={r.id} className="tick">
                      <input type="checkbox" checked={f.rooms.includes(r.id)} onChange={(e) => set('rooms')((now) => (e.target.checked ? [...now, r.id] : now.filter((x) => x !== r.id)))} />
                      <span>{r.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </Panel>

          <Options f={f} set={set} glasses={glasses} problem={problems.options} />

          <Panel title="Details" note="The table on the product’s page. Rows without an answer aren’t shown.">
            <ul className="specrows">
              {f.specs.map(([a, b], i) => (
                <li key={i}>
                  <input aria-label={`Detail ${i + 1}`} placeholder="Width" value={a} maxLength={60} onChange={(e) => set('specs')((now) => now.map((s, j) => (j === i ? [e.target.value, s[1]] : s)))} />
                  <input aria-label={`${a || `Detail ${i + 1}`}: answer`} placeholder={/width|height|depth|length|size/i.test(a) ? '28 in' : ''} value={b} maxLength={300} onChange={(e) => set('specs')((now) => now.map((s, j) => (j === i ? [s[0], e.target.value] : s)))} />
                  <button type="button" className="icon-btn" aria-label={`Remove ${a || 'this row'}`} onClick={() => set('specs')((now) => now.filter((_, j) => j !== i))}>
                    <CloseIcon size={18} />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn--line btn--small" onClick={() => set('specs')((now) => [...now, ['', '']])}>
              <PlusIcon size={18} /> Add a row
            </button>
          </Panel>
        </div>

        <div className="split__side">
          <Panel title="Price">
            <div className="form">
              <Field label="Price in dollars" inputMode="decimal" placeholder="On request" value={f.price} onChange={type('price')} problem={problems.price} hint="Empty means “Price on request”: shoppers send a request instead of buying." />
              <Field label="Old price, crossed out" inputMode="decimal" value={f.compare_at} onChange={type('compare_at')} problem={problems.compare_at} optional />
            </div>
          </Panel>
          <Panel title="Where it shows">
            <div className="switches">
              <Switch checked={f.active} onChange={set('active')} label="In the shop" />
              <Switch checked={f.featured} onChange={set('featured')} label="On the home page" />
              <Switch checked={f.is_new} onChange={set('is_new')} label="Marked as new" />
            </div>
          </Panel>
          <Panel title="Web address">
            <Field label="/products/" value={f.slug} maxLength={80} problem={problems.slug} hint={id ? 'Changing it breaks links people have already shared.' : undefined} onChange={(e) => { setSlugTouched(true); set('slug')(e.target.value.toLowerCase()) }} />
          </Panel>
          {id && (
            <button type="button" className="link link--bad" onClick={() => setRemoving(true)}>
              Delete this product
            </button>
          )}
        </div>
      </div>

      {(changed || busy || problems.form) && (
        <div className="savebar">
          <p role={problems.form ? 'alert' : undefined} className={problems.form ? 'problem' : ''}>
            {problems.form || (Object.values(problems).some(Boolean) ? 'Some fields need fixing.' : `${plural(chosen || 1, 'option')}, changes not saved`)}
          </p>
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => { setForm(start); setProblems({}) }}>
            Undo
          </button>
          <button type="submit" className="btn btn--brass" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}
      {removing && (
        <Confirm
          title={`Delete ${start.title}?`}
          action="Delete it"
          onClose={() => setRemoving(false)}
          onConfirm={async () => {
            await run(backend.from('products').delete().eq('id', id))
            shopChanged({ productId: Number(id) })
            navigate('/admin/products', { replace: true, state: { say: `${start.title} deleted` } })
          }}
        >
          <p>This can’t be undone. Past orders keep their own copy of what was bought. To take it out of the shop for now, switch “In the shop” off instead.</p>
        </Confirm>
      )}
      {toast}
    </form>
  )
}

function Options({ f, set, glasses, problem }) {
  const [open, setOpen] = useState(null)
  const [picking, setPicking] = useState(false)
  const byId = new Map(glasses.map((g) => [g.id, g]))
  const isGlass = f.option_label.trim().toLowerCase() === 'glass'
  const single = f.options.length === 1 && !f.options[0].name && !f.options[0].glass
  const edit = (id, values) => set('options')((now) => now.map((v) => (v.id === id ? { ...v, ...(typeof values === 'function' ? values(v) : values) } : v)))
  const move = (i, by) =>
    set('options')((now) => {
      const next = [...now]
      ;[next[i], next[i + by]] = [next[i + by], next[i]]
      return next
    })

  return (
    <Panel
      title={isGlass ? 'Glass, photos and stock' : `${f.option_label || 'Options'}, photos and stock`}
      note="The first one is what shoppers see first. Leave stock empty if it’s made to order."
      action={
        <button type="button" className="btn btn--line btn--small" onClick={() => (isGlass ? setPicking(true) : set('options')((now) => [...now, newOption()]))}>
          <PlusIcon size={18} /> Add {isGlass ? 'a glass' : 'an option'}
        </button>
      }
    >
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {f.options.length > 0 && (
        <ul className="options-list">
          {f.options.map((v, i) => {
            const g = byId.get(v.glass)
            const isOpen = open === v.id
            return (
              <li key={v.id} className={isOpen ? 'is-open' : ''}>
                <div className="optrow">
                  <button type="button" className="optrow__open" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : v.id)}>
                    <img src={g?.swatch || (v.images[0] ? thumb(v.images[0]) : '/media/brand/logo.png')} alt="" width="44" height="44" className={g ? 'is-round' : ''} />
                    <span className="row__main">
                      <strong>{v.name || (single ? 'One version' : 'New option')}</strong>
                      <small>{v.images.length ? plural(v.images.length, 'photo') : 'No photos'}</small>
                    </span>
                    <ChevronIcon size={20} />
                  </button>
                  <label className="mini">
                    <span>Stock</span>
                    <input inputMode="numeric" placeholder="Any" aria-label={`Stock of ${v.name || 'this option'}`} value={v.stock} onChange={(e) => edit(v.id, { stock: e.target.value })} />
                  </label>
                  <label className="mini mini--price">
                    <span>Own price</span>
                    <input inputMode="decimal" placeholder={f.price ? `$${f.price}` : 'Same'} aria-label={`Own price of ${v.name || 'this option'}`} value={v.price} onChange={(e) => edit(v.id, { price: e.target.value })} />
                  </label>
                </div>
                {isOpen && (
                  <div className="optmore">
                    {!g && !single && <Field label="Name" value={v.name} maxLength={60} onChange={(e) => edit(v.id, { name: e.target.value })} />}
                    <Photos images={v.images} label={v.name || f.title} onChange={(fn) => edit(v.id, (now) => ({ images: fn(now.images) }))} />
                    <div className="buttons">
                      <button type="button" className="btn btn--line btn--small" disabled={!i} onClick={() => move(i, -1)}>
                        Move up
                      </button>
                      <button type="button" className="btn btn--line btn--small" disabled={i === f.options.length - 1} onClick={() => move(i, 1)}>
                        Move down
                      </button>
                      <button type="button" className="link link--bad" onClick={() => set('options')((now) => now.filter((x) => x.id !== v.id))}>
                        <TrashIcon size={18} /> Remove
                      </button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {!f.options.length && <p className="soft">Add the first {isGlass ? 'glass' : 'option'}, then its photos.</p>}
      <details className="more">
        <summary>Shoppers choose something other than glass</summary>
        <Field label="What they choose" value={f.option_label} maxLength={30} onChange={(e) => set('option_label')(e.target.value)} hint="Glass, Finish, Size…" />
      </details>
      {picking && (
        <Dialog title="Add a glass" wide onClose={() => setPicking(false)}>
          {GLASS_FAMILIES.map((fam) => {
            const list = glasses.filter((g) => g.family === fam.id && !f.options.some((v) => v.glass === g.id))
            if (!list.length) return null
            return (
              <div key={fam.id} className="picker">
                <h3>{fam.label}</h3>
                <ul>
                  {list.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => {
                          const v = newOption({ name: g.name, glass: g.id })
                          set('options')((now) => [...(now.length === 1 && !now[0].name && !now[0].images.length ? [] : now), v])
                          setOpen(v.id)
                          setPicking(false)
                        }}
                      >
                        <img src={g.swatch} alt="" width="72" height="72" loading="lazy" />
                        {g.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </Dialog>
      )}
    </Panel>
  )
}
