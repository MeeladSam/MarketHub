// src/components/storefront/StoreInfoCard.jsx
import { Link } from 'react-router-dom';
import Rating from '../common/Rating.jsx';
import { getProductCount } from '../../utils/data.js';

export default function StoreInfoCard({ store }) {
  return (
    <section className="sf-storecard" aria-label={`About ${store.name}`}>
      <img src={store.logo} alt={`${store.name} logo`} />
      <div className="sf-storecard__body">
        <span className="sf-eyebrow">Sold by</span>
        <h2>{store.name}</h2>
        <p>{store.tagline}</p>
        <div className="sf-storecard__meta">
          <Rating value={store.rating} count={store.reviews} />
          <span>{store.location}</span>
          <span>Since {store.since}</span>
          <span>{getProductCount(store.id)} products</span>
        </div>
      </div>
      <Link to={`/store/${store.slug}`} state={{ scrollTo: 'top' }} className="btn btn--primary">
        Visit store
      </Link>
    </section>
  );
}