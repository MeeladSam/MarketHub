// src/components/common/Footer.jsx
import { Link } from 'react-router-dom';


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
          <h4>Marketplace</h4>
          <ul>
            <li><Link to="/stores">All stores</Link></li>
            <li><Link to="/profile">My account</Link></li>
          </ul>
        </div>
        <div>
          <h4>Workspace</h4>
          <ul>
            <li><Link to="/products">Merchant dashboard</Link></li>
            <li><Link to="/store-access">Store Access</Link></li>
          </ul>
        </div>
      </div>
      <div className="footer__bottom">
        <div className="container">© {new Date().getFullYear()} MarketHub. All rights reserved.</div>
      </div>
    </footer>
  );
}
