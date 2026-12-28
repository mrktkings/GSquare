import { useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { PlusIcon, SearchIcon } from '../components/Icons.jsx'
import { thumb } from '../components/Photo.jsx'
import { CATEGORIES } from '../data/catalog.js'
import useLoad from '../hooks/useLoad.js'
import { backend, run, sendAsAdmin } from '../lib/backend.js'
import { plural, usd } from '../lib/format.js'
import { inSale, saleFromRow, salePrice } from '../lib/sale.js'
import { toCents, toDollars } from './money.js'
import { shopChanged } from './shopChanged.js'
import { Head, LoadError, Loading, Switch, Tabs, useToast } from './ui.jsx'

const SHOW = [
  { id: 'live', label: 'In the shop', fits: (p) => p.active },
  { id: 'unpriced', label: 'No price', fits: (p) => p.active && p.price == null },
  { id: 'hidden', label: 'Hidden', fits: (p) => !p.active },
  { id: 'all', label: 'All', fits: () => true },
]

// What to say about stock: [text, tone, more]. Options without a count are made to order.
function stockOf(p) {
  const counted = p.options.filter((v) => v.stock != null)
  const out = counted.filter((v) => !v.stock).length
  const total = counted.reduce((n, v) => n + v.stock, 0)
  if (!counted.length) return ['Made to order']
  if (out === p.options.length) return ['Sold out', 'bad']
  const more = counted.length < p.options.length ? 'The rest made to order' : null
  if (out) return [`${out} sold out`, 'warn', total ? `${plural(total, 'piece')} of the others` : more]
  return [`${plural(total, 'piece')} in stock`, null, more]
}

export default function Products() {
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [toast, say] = useToast(useLocation().state?.say)
  const { data, error, reload } = useLoad(async () => {
    const [products, settings] = await Promise.all([
      run(backend.from('products').select('id, slug, title, category, price, images, active, featured, is_new, options:product_variants(id, name, price, images, stock, position)').order('category').order('id')),
      run(backend.from('settings').select('sale_enabled, sale_percent, sale_scope, sale_collections, sale_products').single()),
    ])
    for (const p of products) p.options.sort((a, b) => a.position - b.position)
    return { products, sale: saleFromRow(settings) }
  }, [])

  const show = SHOW.find((s) => s.id === params.get('show')) ?? SHOW[0]
  const q = search.trim().toLowerCase()
  const list = (data?.products ?? []).filter((p) => (q ? `${p.title} ${p.options.map((v) => v.name).join(' ')}`.toLowerCase().includes(q) : show.fits(p)))
  const unpriced = data?.products.filter(SHOW[1].fits).length

  const change = async (p, values, message) => {
    try {
      await run(backend.from('products').update(values).eq('id', p.id))
      say(message)
      shopChanged({ productId: p.id })
    } catch (err) {
      console.error(err)
      say('That didn’t save. Please try again.')
    }
    reload()
  }

  return (
    <>
      <Head title="Products">
        <label className="find">
          <SearchIcon size={19} />
          <span className="sr-only">Search products</span>
          <input type="search" placeholder="Name or glass" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <Link to="/admin/products/new" className="btn">
          <PlusIcon size={19} /> Add a product
        </Link>
      </Head>
      <Tabs label="Products to show" options={SHOW.map((s) => ({ ...s, count: data?.products.filter(s.fits).length }))} value={q ? null : show.id} onChange={(id) => { setSearch(''); setParams(id === 'live' ? {} : { show: id }) }} />
      {unpriced > 0 && !q && (
        <p className="notice">
          <strong>{plural(unpriced, 'product has', 'products have')} no price.</strong> Shoppers see “Price on request” and can only send a request. Type a price below to put one on sale.
        </p>
      )}
      {error && <LoadError onRetry={reload} />}
      {!data ? (
        !error && <Loading />
      ) : list.length ? (
        CATEGORIES.filter((c) => list.some((p) => p.category === c.id)).map((c) => (
          <section key={c.id} className="group" aria-labelledby={`cat-${c.id}`}>
            <h2 id={`cat-${c.id}`}>{c.label}</h2>
            <ul className="rows panel panel--list">
              {list
                .filter((p) => p.category === c.id)
                .map((p) => {
                  const [stock, tone, more] = stockOf(p)
                  const own = p.options.filter((v) => v.price != null).length
                  const photo = p.options[0]?.images[0] ?? p.images[0]
                  return (
                    <li key={p.id} className={`row row--product${p.active ? '' : ' is-off'}`}>
                      <Link to={`/admin/products/${p.id}`} className="row__open">
                        {photo ? <img src={thumb(photo)} alt="" width="64" height="64" loading="lazy" /> : <span className="photo-none" />}
                        <span className="row__main">
                          <strong>{p.title}</strong>
                          <small>
                            {p.options.length > 1 ? plural(p.options.length, 'option') : 'One version'}
                            {p.featured && ', on the home page'}
                            {p.is_new && ', new'}
                          </small>
                        </span>
                      </Link>
                      <span className="row__status">
                        <span className={tone ? `status status--${tone}` : 'soft'}>{stock}</span>
                        {more && <small className="soft">{more}</small>}
                      </span>
                      <span className="row__price">
                        <PriceBox product={p} onSave={(price) => change(p, { price }, price == null ? `${p.title}: price on request` : `${p.title}: ${usd(price)}`)} />
                        {own > 0 && <small className="soft">{plural(own, 'option has', 'options have')} its own price</small>}
                        {p.price != null && inSale(p, data.sale) && <small className="is-sale">{usd(salePrice(p.price, p, data.sale))} in the sale</small>}
                      </span>
                      <Switch checked={p.active} hideLabel label={`Show ${p.title} in the shop`} onChange={(active) => change(p, { active }, active ? `${p.title} is in the shop` : `${p.title} is hidden`)} />
                    </li>
                  )
                })}
            </ul>
          </section>
        ))
      ) : (
        <p className="panel soft">{q ? 'No products match that search.' : show.id === 'unpriced' ? 'Every product in the shop has a price.' : 'Nothing here.'}</p>
      )}
      {data && <Meta say={say} />}
      {toast}
    </>
  )
}

// Each product goes to Meta by itself when it's saved. This sends them all: the first time it's
// connected, or to see why Meta refused one.
function Meta({ say }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const sendAll = async () => {
    setBusy(true)
    setProblem('')
    try {
      const { problems } = await sendAsAdmin('shop-changed', {})
      if (problems?.length) setProblem(problems.join(' '))
      else say('All products sent to Meta')
    } catch (err) {
      setProblem(err.message)
    }
    setBusy(false)
  }
  return (
    <div className="meta">
      <p className="soft">
        Products also go to your Facebook and Instagram catalogue whenever you save one.{' '}
        <button type="button" className="link" disabled={busy} onClick={sendAll}>
          {busy ? 'Sending…' : 'Send them all now'}
        </button>
      </p>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  )
}

// The price, changed right in the list: Enter or leaving the box saves it.
function PriceBox({ product, onSave }) {
  const saved = toDollars(product.price)
  const [text, setText] = useState(saved)
  const [last, setLast] = useState(saved)
  if (last !== saved) {
    setLast(saved)
    setText(saved)
  }
  const cents = toCents(text)
  const wrong = Number.isNaN(cents) || cents === 0
  const save = () => {
    if (wrong || cents === product.price) return
    onSave(cents)
  }
  return (
    <span className={`dollars${wrong ? ' is-wrong' : ''}`}>
      <span aria-hidden="true">$</span>
      <input
        inputMode="decimal"
        aria-label={`Price of ${product.title} in dollars`}
        aria-invalid={wrong || undefined}
        placeholder="On request"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setText(saved)
        }}
      />
    </span>
  )
}
