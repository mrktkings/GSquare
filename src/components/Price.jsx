import { usd } from '../lib/format.js'

// `item` is a product or one of its options: { price, was }. No price means it's sold by quote.
export default function Price({ item, from = false }) {
  if (item.price == null) return <span className="price price--quote">Price on request</span>
  return (
    <span className="price">
      {from && <span className="price__from">From </span>}
      <span className={item.was ? 'price__now is-sale' : 'price__now'}>{usd(item.price)}</span>
      {item.was && (
        <s className="price__was">
          <span className="sr-only">Before: </span>
          {usd(item.was)}
        </s>
      )}
    </span>
  )
}
