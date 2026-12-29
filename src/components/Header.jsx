import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import { GLASS_FAMILIES, ROOMS } from '../data/catalog.js'
import useModal from '../hooks/useModal.js'
import { useAccount } from '../store/AccountContext.jsx'
import { photoOf, useCatalog } from '../store/CatalogContext.jsx'
import { useStore } from '../store/StoreContext.jsx'
import { findPairings } from '../lib/search.js'
import { CartIcon, ChevronIcon, CloseIcon, HeartIcon, MenuIcon, PersonIcon, SearchIcon } from './Icons.jsx'
import { thumb } from './Photo.jsx'
import Price from './Price.jsx'
import { productLink } from './ProductCard.jsx'

export default function Header({ home }) {
  const { settings } = useCatalog()
  const { count, openCart, wishlist } = useStore()
  const { customer } = useAccount()
  const { pathname, search } = useLocation()
  const [open, setOpen] = useState(null) // 'lights' | 'glass' | 'rooms'
  const [drawer, setDrawer] = useState(false)
  const bar = useRef(null)

  useEffect(() => {
    setOpen(null)
    setDrawer(false)
  }, [pathname, search])

  // The open menu closes on Escape, or when the pointer or focus goes elsewhere.
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(null)
    const onOutside = (e) => !bar.current?.contains(e.target) && setOpen(null)
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('focusin', onOutside)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('focusin', onOutside)
    }
  }, [open])

  const menu = (id, label) => (
    <button type="button" className={`nav__link${open === id ? ' is-open' : ''}`} aria-expanded={open === id} aria-controls={`menu-${id}`} onClick={() => setOpen(open === id ? null : id)}>
      {label}
      <ChevronIcon size={16} />
    </button>
  )

  return (
    <>
      {settings.announcement && (
        <p className="announce">
          {settings.announcementLink ? <Link to={settings.announcementLink}>{settings.announcement}</Link> : settings.announcement}
        </p>
      )}
      <header className={`header${home ? ' header--home' : ''}`} ref={bar}>
        <div className="header__row wrap">
          <button type="button" className="icon-btn header__menu" aria-label="Open menu" onClick={() => setDrawer(true)}>
            <MenuIcon />
          </button>
          <Link to="/" className="header__logo" aria-label="G Square Home Decor, home">
            <img src="/media/brand/logo.png" alt="" width="492" height="189" />
          </Link>
          <nav className="nav" aria-label="Main">
            {menu('lights', 'Lighting')}
            {menu('glass', 'Glass')}
            {menu('rooms', 'Rooms')}
            {settings.sale && (
              <NavLink to="/shop/sale" className="nav__link nav__link--sale">
                Sale
              </NavLink>
            )}
            <NavLink to="/custom" className="nav__link">
              Custom and trade
            </NavLink>
            <NavLink to="/craftsmanship" className="nav__link">
              Craftsmanship
            </NavLink>
          </nav>
          <Search />
          <div className="header__icons">
            <Link to="/account" className={`header__account${customer ? ' is-in' : ''}`} aria-label={customer ? 'Your account' : 'Log in'}>
              <PersonIcon />
              <span>{customer ? 'Account' : 'Log in'}</span>
            </Link>
            <Link to="/wishlist" className="icon-btn" aria-label={`Wishlist, ${wishlist.length} saved`}>
              <HeartIcon />
              {wishlist.length > 0 && <span className="badge">{wishlist.length}</span>}
            </Link>
            <button type="button" className="icon-btn" aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`} onClick={openCart}>
              <CartIcon />
              {count > 0 && <span className="badge badge--on">{count}</span>}
            </button>
          </div>
        </div>
        {open && <Mega which={open} />}
      </header>
      {drawer && <Drawer onClose={() => setDrawer(false)} />}
    </>
  )
}

function Mega({ which }) {
  const { products, categories, glasses } = useCatalog()
  return (
    <div className="mega" id={`menu-${which}`}>
      <div className="wrap">
        {which === 'lights' && (
          <div className="mega__lights">
            <ul className="mega__list">
              <li>
                <Link to="/shop">All lighting</Link>
              </li>
              {categories.map((c) => (
                <li key={c.id}>
                  <Link to={`/shop/${c.id}`}>{c.label}</Link>
                  {c.id === 'wall-sconces' && (
                    <ul>
                      <li>
                        <Link to="/shop/wall-sconces?lights=1">Single</Link>
                      </li>
                      <li>
                        <Link to="/shop/wall-sconces?lights=2">Double</Link>
                      </li>
                    </ul>
                  )}
                </li>
              ))}
              <li>
                <Link to="/size-guide">Size and height guide</Link>
              </li>
            </ul>
            <ul className="mega__designs">
              {products.slice(0, 12).map((p) => (
                <li key={p.id}>
                  <Link to={`/products/${p.slug}`}>
                    <img src={thumb(photoOf(p, p.variants[0]))} alt="" width="120" height="120" />
                    {p.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {which === 'glass' && (
          <div className="mega__glass">
            {GLASS_FAMILIES.map((f) => {
              const list = glasses.filter((g) => g.family === f.id)
              if (!list.length) return null
              return (
                <div key={f.id} className={f.id === 'mosaic' ? 'mega__family mega__family--wide' : 'mega__family'}>
                  <Link to={`/shop?glass=${f.id}`} className="mega__title">
                    {f.label}
                  </Link>
                  <ul>
                    {list.map((g) => (
                      <li key={g.id}>
                        <Link to={`/glass/${g.id}`}>
                          {g.swatch && <img src={g.swatch} alt="" width="40" height="40" />}
                          {g.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        )}
        {which === 'rooms' && (
          <ul className="mega__rooms">
            {ROOMS.map((r) => (
              <li key={r.id}>
                <Link to={`/rooms/${r.id}`}>
                  <img src={thumb(r.image)} alt="" width="280" height="280" />
                  {r.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

// In the header; on a phone it's at the top of the menu instead, with what it finds below it.
function Search({ onSearching }) {
  const { products, glassById } = useCatalog()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const found = text.trim().length > 1 ? findPairings(products, glassById, text).slice(0, 6) : []

  const searching = open && text.trim().length > 1
  useEffect(() => onSearching?.(searching), [searching, onSearching])

  useEffect(() => {
    setOpen(false)
    if (pathname !== '/shop' || !new URLSearchParams(search).has('q')) setText('')
    else setText(new URLSearchParams(search).get('q'))
  }, [pathname, search])

  return (
    <form
      className={`search${searching ? ' is-searching' : ''}`}
      role="search"
      ref={box}
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) navigate(`/shop?q=${encodeURIComponent(text.trim())}`)
        setOpen(false)
        e.currentTarget.querySelector('input').blur()
      }}
      onBlur={(e) => !onSearching && !box.current.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => !onSearching && e.key === 'Escape' && setOpen(false)}
    >
      <div className="search__field">
        <SearchIcon size={20} />
        <input
          type="search"
          aria-label="Search lights and glass"
          placeholder="Search lights and glass"
          value={text}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setText(e.target.value)
            setOpen(true)
          }}
        />
        {text && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setText('')
              box.current.querySelector('input').focus()
            }}
          >
            <CloseIcon size={18} />
          </button>
        )}
      </div>
      {searching && (
        <div className="search__found">
          {found.length ? (
            <ul>
              {found.map(({ product, variant }) => (
                <li key={variant.id}>
                  <Link to={productLink(product, variant)}>
                    <img src={thumb(photoOf(product, variant))} alt="" width="56" height="56" />
                    <span>
                      {product.title}
                      {variant.name && <small>{variant.name}</small>}
                    </span>
                    <Price item={variant} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>Nothing matches “{text.trim()}”. Try amber, or bedroom.</p>
          )}
        </div>
      )}
    </form>
  )
}

function Drawer({ onClose }) {
  const { categories, glasses, settings } = useCatalog()
  const { customer } = useAccount()
  const ref = useModal(onClose)
  const [searching, setSearching] = useState(false)
  return (
    <div className="overlay overlay--left" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="drawer drawer--menu" role="dialog" aria-modal="true" aria-label="Menu" ref={ref}>
        <div className="drawer__head">
          <img src="/media/brand/logo.png" alt="G Square Home Decor" width="492" height="189" />
          <button type="button" className="icon-btn" aria-label="Close menu" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <Search onSearching={setSearching} />
        <nav className="drawer__body" aria-label="Menu" hidden={searching}>
          <Link to="/account" className="drawer__account">
            <PersonIcon />
            <span>
              {customer ? 'Your account' : 'Log in or sign up'}
              {customer && <small>{customer.email}</small>}
            </span>
          </Link>
          <ul className="drawer__big">
            <li>
              <Link to="/shop">All lighting</Link>
            </li>
            {categories.map((c) => (
              <li key={c.id}>
                <Link to={`/shop/${c.id}`}>{c.label}</Link>
              </li>
            ))}
            {settings.sale && (
              <li>
                <Link to="/shop/sale">Sale</Link>
              </li>
            )}
          </ul>
          <h2>
            <Link to="/glass">Glass</Link>
          </h2>
          <ul className="drawer__swatches">
            {GLASS_FAMILIES.map((f) => {
              const g = glasses.find((x) => x.family === f.id)
              return (
                g && (
                  <li key={f.id}>
                    <Link to={`/shop?glass=${f.id}`}>
                      {g.swatch && <img src={g.swatch} alt="" width="48" height="48" />}
                      {f.id === 'clear' ? 'Clear' : f.id === 'white' ? 'White' : f.label}
                    </Link>
                  </li>
                )
              )
            })}
          </ul>
          <h2>Rooms</h2>
          <ul className="drawer__rooms">
            {ROOMS.map((r) => (
              <li key={r.id}>
                <Link to={`/rooms/${r.id}`}>
                  <img src={thumb(r.image)} alt="" width="96" height="120" loading="lazy" />
                  {r.label}
                </Link>
              </li>
            ))}
          </ul>
          <ul className="drawer__cols">
            {[
              ['/custom', 'Custom and trade'],
              ['/size-guide', 'Size guide'],
              ['/about', 'About'],
              ['/faq', 'Questions'],
              ['/contact', 'Contact'],
              ['/track', 'Track an order'],
            ].map(([to, label]) => (
              <li key={to}>
                <Link to={to}>{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  )
}
