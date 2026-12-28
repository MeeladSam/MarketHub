// src/components/storefront/StoreInfoCard.jsx
import { Link } from 'react-router-dom';
import Rating from '../common/Rating.jsx';
import Thumb from '../common/Thumb.jsx';
import { pluralize } from '../../utils/format.js';

export default function StoreInfoCard({ store }) {
  return (
    <section className="sf-storecard" aria-label={`About ${store.name}`}>
      <Thumb src={store.logo} alt={`${store.name} logo`} label={store.name} />
      <div className="sf-storecard__body">
        <span className="sf-eyebrow">Sold by</span>
        <h2>{store.name}</h2>
        {store.tagline && <p>{store.tagline}</p>}
        <div className="sf-storecard__meta">
          <Rating value={store.rating} count={store.reviews} />
          {store.location && <span>{store.location}</span>}
          {store.since && <span>Since {store.since}</span>}
          {typeof store.productCount === 'number' && <span>{pluralize(store.productCount, 'product')}</span>}
        </div>
      </div>
      <Link to={`/store/${store.slug}`} state={{ scrollTo: 'top' }} className="btn btn--primary">
        Visit store
      </Link>
    </section>
  );
}
