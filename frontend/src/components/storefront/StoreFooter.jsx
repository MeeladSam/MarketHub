// src/components/storefront/StoreFooter.jsx
import { Link } from 'react-router-dom';

export default function StoreFooter({ store }) {
  return (
    <footer className="sf-footer">
      <div className="container sf-footer__inner">
        <div>
          <strong>{store.name}</strong>
          {store.tagline && <p>{store.tagline}</p>}
        </div>
        <div>
          <h4>Marketplace</h4>
          <ul>
            <li><Link to={`/store/${store.slug}`} state={{ scrollTo: 'shop' }}>Shop this store</Link></li>
            <li><Link to="/stores">All stores</Link></li>
          </ul>
        </div>
        {store.location && (
          <div>
            <h4>Visit</h4>
            <p>{store.location}</p>
          </div>
        )}
      </div>
      <div className="sf-footer__bottom">
        <div className="container">
          <span>
            © {new Date().getFullYear()} {store.name}
          </span>
          <span>
            Sold on <Link to="/">MarketHub</Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
