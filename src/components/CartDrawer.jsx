import { Link } from 'react-router'
import useModal from '../hooks/useModal.js'
import { usd } from '../lib/format.js'
import { useCatalog } from '../store/CatalogContext.jsx'
import { shippingFor, useStore } from '../store/StoreContext.jsx'
import { CloseIcon, MinusIcon, PlusIcon } from './Icons.jsx'
import { thumb } from './Photo.jsx'
import { productLink } from './ProductCard.jsx'

export function Quantity({ value, max, onChange, label }) {
  return (
    <div className="qty" role="group" aria-label={label}>
      <button type="button" aria-label="One fewer" onClick={() => onChange(value - 1)}>
        <MinusIcon size={16} />
      </button>
      <span aria-live="polite">{value}</span>
      <button type="button" aria-label="One more" disabled={value >= max} onClick={() => onChange(value + 1)}>
        <PlusIcon size={16} />
      </button>
    </div>
  )
}

export function CartLine({ line }) {
  const { setQty } = useStore()
  const { product, variant } = line
  return (
    <li className="line">
      <Link to={productLink(product, variant)} className="line__photo" tabIndex={-1} aria-hidden="true">
        <img src={thumb(line.image)} alt="" width="96" height="96" />
      </Link>
      <div className="line__text">
        <Link to={productLink(product, variant)}>{product.title}</Link>
        {variant.name && <span className="soft">{variant.name}</span>}
        {line.soldOut && <span className="problem">Sold out. Please remove it.</span>}
        {line.over && <span className="problem">Only {line.max} left. Please lower the quantity.</span>}
      </div>
      <span className="line__price">{usd(line.price * line.qty)}</span>
      <div className="line__foot">
        <Quantity value={line.qty} max={line.max} label={`Quantity of ${product.title}`} onChange={(n) => setQty(line.variantId, n)} />
        <button type="button" className="link" onClick={() => setQty(line.variantId, 0)}>
          Remove
        </button>
      </div>
    </li>
  )
}

export default function CartDrawer() {
  const { lines, subtotal, count, closeCart } = useStore()
  const { settings } = useCatalog()
  const ref = useModal(closeCart)
  const shipping = shippingFor(subtotal, settings)
  const away = shipping && settings.freeFrom ? settings.freeFrom - subtotal : 0

  return (
    <div className="overlay overlay--right" onClick={(e) => e.target === e.currentTarget && closeCart()}>
      <div className="drawer drawer--cart" role="dialog" aria-modal="true" aria-label="Your cart" ref={ref}>
        <div className="drawer__head">
          <h2>Your cart{count > 0 && <span className="soft"> ({count})</span>}</h2>
          <button type="button" className="icon-btn" aria-label="Close cart" onClick={closeCart}>
            <CloseIcon />
          </button>
        </div>
        {lines.length ? (
          <>
            <ul className="drawer__body lines">
              {lines.map((l) => (
                <CartLine key={l.variantId} line={l} />
              ))}
            </ul>
            <div className="drawer__foot">
              {away > 0 && <p className="soft">Add {usd(away)} more for free shipping.</p>}
              <p className="drawer__total">
                <span>Subtotal</span>
                <span>{usd(subtotal)}</span>
              </p>
              <p className="soft">{shipping ? `Shipping ${usd(shipping)}. ` : 'Free US shipping. '}Codes are added at checkout.</p>
              <Link to="/checkout" className="btn btn--wide">
                Checkout
              </Link>
            </div>
          </>
        ) : (
          <div className="drawer__body empty">
            <h3>Your cart is empty</h3>
            <p>Pick a brass design, then the glass you like.</p>
            <Link to="/shop" className="btn">
              See all lighting
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
