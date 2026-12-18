
import { useNavigate, Link } from 'react-router-dom';
import SearchBar from '../common/SearchBar.jsx';
import { img } from '../../utils/data.js';

export default function Hero({ storeCount, productCount }) {
  const navigate = useNavigate();

  const stats = [
    {
      value: storeCount == null ? '...' : storeCount.toLocaleString(),
      label: 'Independent stores',
    },
    {
      value: productCount == null ? '...' : productCount.toLocaleString(),
      label: 'Available products',
    },
  ];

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
            placeholder="Try headphones, linen or notebook"
            onSearch={(q) =>
              navigate(q ? `/stores?q=${encodeURIComponent(q)}` : '/stores')
            }
          />

          <div className="hero__actions">
            <Link to="/stores" className="btn btn--primary btn--lg">
              Explore stores
            </Link>
          </div>

          <ul className="hero__stats">
            {stats.map((stat) => (
              <li key={stat.label}>
                <strong>{stat.value}</strong>
                <span>{stat.label}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="hero__visual" aria-hidden="true">
          <img
            className="hero__img hero__img--a"
            src={img('hero-a', 500, 640)}
            alt=""
          />
          <img
            className="hero__img hero__img--b"
            src={img('hero-b', 400, 400)}
            alt=""
          />
          <img
            className="hero__img hero__img--c"
            src={img('hero-c', 400, 300)}
            alt=""
          />
        </div>
      </div>
    </section>
  );
}
