// src/components/homepage/Hero.jsx
import { useNavigate, Link } from 'react-router-dom';
import SearchBar from '../common/SearchBar.jsx';
import { img } from '../../utils/data.js';

const stats = [
  { value: '6+', label: 'Independent stores' },
  { value: '24+', label: 'Curated products' },
  { value: '4.8★', label: 'Average rating' },
];

export default function Hero() {
  const navigate = useNavigate();

  return (
    <section className="hero">
      <div className="container hero__inner">
        <div className="hero__copy">
          <span className="pill">Discover independent brands</span>
          <h1>
            One marketplace.
            <br />
            <span>Hundreds of stories.</span>
          </h1>
          <p>
            Browse standalone stores, each with its own products and personality, all in one trusted place.
          </p>

          <SearchBar
            className="hero__search"
            placeholder="Try “headphones”, “linen” or “notebook”"
            onSearch={(q) => navigate(q ? `/stores?q=${encodeURIComponent(q)}` : '/stores')}
          />

          <div className="hero__actions">
            <Link to="/stores" className="btn btn--primary btn--lg">
              Explore stores
            </Link>
            <Link to="/stores?category=fashion" className="btn btn--ghost btn--lg">
              Shop fashion
            </Link>
          </div>

          <ul className="hero__stats">
            {stats.map((s) => (
              <li key={s.label}>
                <strong>{s.value}</strong>
                <span>{s.label}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="hero__visual" aria-hidden="true">
          <img className="hero__img hero__img--a" src={img('hero-a', 500, 640)} alt="" />
          <img className="hero__img hero__img--b" src={img('hero-b', 400, 400)} alt="" />
          <img className="hero__img hero__img--c" src={img('hero-c', 400, 300)} alt="" />
        </div>
      </div>
    </section>
  );
}