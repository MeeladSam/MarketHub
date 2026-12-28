// src/components/storefront/StoreHeader.jsx
import { Link } from 'react-router-dom';
import { AuthContext } from '../../context/auth-context.js';
import { useContext } from 'react';
import MiniCart from './MiniCart.jsx';
import Thumb from '../common/Thumb.jsx';

export default function StoreHeader({ store }) {
  const { user } = useContext(AuthContext);
  const home = `/store/${store.slug}`;

  return (
    <header className="sf-header">
      <div className="sf-topbar">
        <div className="container sf-topbar__inner">
          <Link to="/stores">← Back to MarketHub</Link>
          <Link to={user ? '/profile?storeId=' + store.id : '/login'} state={{ returnTo: home }}>
            {user ? 'My account' : 'Login'}
          </Link>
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
          <Link to="/stores">All stores</Link>
        </nav>

        {(!user || user.role === 'customer') && <MiniCart store={store} />}
      </div>
    </header>
  );
}
