// src/components/common/Footer.jsx
import { Link } from 'react-router-dom';
import { categories } from '../../data/categories.js';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__grid">
        <div>
          <Link to="/" className="logo">
            <span className="logo__mark">M</span>
            Market<strong>Hub</strong>
          </Link>
          <p className="footer__about">
            A marketplace of independent stores. Every shop runs its own storefront, catalog and customer
            experience.
          </p>
        </div>

        <div>
          <h4>Shop by category</h4>
          <ul>
            {categories.map((c) => (
              <li key={c.id}>
                <Link to={`/stores?category=${c.id}`}>{c.name}</Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4>MarketHub</h4>
          <ul>
            <li>
              <Link to="/stores">All stores</Link>
            </li>
            <li>
              <Link to="/admin">Admin console</Link>
            </li>
            <li>
              <a href="#top">Become a merchant</a>
            </li>
            <li>
              <a href="#top">Help center</a>
            </li>
          </ul>
        </div>
      </div>
      <div className="footer__bottom">
        <div className="container">© {new Date().getFullYear()} MarketHub. All rights reserved.</div>
      </div>
    </footer>
  );
}