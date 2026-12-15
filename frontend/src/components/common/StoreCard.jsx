// src/components/common/StoreCard.jsx
import { Link } from 'react-router-dom';
import Rating from './Rating.jsx';
import { categories } from '../../data/categories.js';
import { getCategoryName, getProductCount } from '../../utils/data.js';

export default function StoreCard({ store }) {
  return (
    <Link to={`/store/${store.slug}`} className="store-card">
      <div className="store-card__banner">
        <img src={store.banner} alt="" loading="lazy" />
        <span className="store-card__cat">{getCategoryName(store.category, categories)}</span>
      </div>
      <div className="store-card__body">
        <img className="store-card__logo" src={store.logo} alt={`${store.name} logo`} loading="lazy" />
        <h3>{store.name}</h3>
        <p className="store-card__tagline">{store.tagline}</p>
        <div className="store-card__meta">
          <Rating value={store.rating} count={store.reviews} />
          <span>{getProductCount(store.id)} products</span>
        </div>
        <span className="store-card__cta">Visit store →</span>
      </div>
    </Link>
  );
}