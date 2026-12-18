// src/components/common/StoreCard.jsx
import { Link } from 'react-router-dom';
import Rating from './Rating.jsx';
import Thumb from './Thumb.jsx';
import { pluralize } from '../../utils/format.js';

export default function StoreCard({ store }) {
  return (
    <Link to={`/store/${store.slug}`} className="store-card">
      <div className="store-card__banner">
        <Thumb src={store.banner} label={store.name} />
      </div>

      <div className="store-card__body">
        <Thumb
          className="store-card__logo"
          src={store.logo}
          alt={`${store.name} logo`}
          label={store.name}
        />

        <h3>{store.name}</h3>

        {store.tagline && (
          <p className="store-card__tagline">{store.tagline}</p>
        )}

        <div className="store-card__meta">
          <Rating value={store.rating} count={store.reviews} />
          {typeof store.productCount === 'number' && (
            <span>{pluralize(store.productCount, 'product')}</span>
          )}
        </div>

        <span className="store-card__cta">Visit store →</span>
      </div>
    </Link>
  );
}
