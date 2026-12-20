// src/pages/NotFoundPage.jsx
import { Link } from 'react-router-dom';

export default function NotFoundPage({ standalone = false }) {
  return (
    <section className={`notfound ${standalone ? 'notfound--standalone' : ''}`}>
      <div className="container">
        <span className="notfound__code">404</span>
        <h1>We couldn’t find that page</h1>
        <p>The store or page you’re looking for may have moved or is no longer available.</p>
        <Link to="/stores" className="btn btn--primary btn--lg">
          Browse stores
        </Link>
      </div>
    </section>
  );
}
