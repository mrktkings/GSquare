import { Link } from 'react-router'
import ProductCard from '../components/ProductCard.jsx'
import usePageTitle from '../hooks/usePageTitle.js'
import { useAccount } from '../store/AccountContext.jsx'
import { useStore } from '../store/StoreContext.jsx'

export default function Wishlist() {
  usePageTitle('Wishlist')
  const { wishlist } = useStore()
  const { customer } = useAccount()
  return (
    <div className="wrap shop">
      <div className="page-head">
        <h1>Wishlist</h1>
        {wishlist.length > 0 && !customer && (
          <p>
            <Link to="/account">Log in</Link> to see it on your other devices.
          </p>
        )}
      </div>
      {wishlist.length ? (
        <div className="grid">
          {wishlist.map(({ product, variant }) => (
            <ProductCard key={variant.id} product={product} only={variant} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <h2>Nothing saved yet</h2>
          <p>Press the heart on any light to keep it here.</p>
          <Link to="/shop" className="btn">
            See all lighting
          </Link>
        </div>
      )}
    </div>
  )
}
