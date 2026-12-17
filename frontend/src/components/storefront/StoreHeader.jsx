// src/components/storefront/StoreHeader.jsx
import { Link } from 'react-router-dom';
import MiniCart from './MiniCart.jsx';
import Thumb from '../common/Thumb.jsx';

export default function StoreHeader({ store }) {
  const home = `/store/${store.slug}`;

  return (
    <header className="sf-header">
      <div className="sf-topbar">
        <div className="container sf-topbar__inner">
          <Link to="/stores">← Back to MarketHub</Link>
          {store.highlights[0] && <span>{store.highlights[0]}</span>}
        </div>
      </div>

      <div className="container sf-header__inner">
        <Link to={home} state={{ scrollTo: 'top' }} className="sf-brand">
          <Thumb src={store.logo} label={store.name} loading="eager" />
          <span>{store.name}</span>
        </Link>

        <nav className="sf-nav">
          <Link to={home} state={{ scrollTo: 'shop' }}>
            Shop
          </Link>
          <Link to={home} state={{ scrollTo: 'about' }}>
            About
          </Link>
          <a href="#contact">Contact</a>
        </nav>

        <MiniCart store={store} />
      </div>
    </header>
  );
}