// src/components/homepage/CategoryGrid.jsx
import { Link } from 'react-router-dom';
import SectionHeader from '../common/SectionHeader.jsx';
import { categories } from '../../data/categories.js';

export default function CategoryGrid() {
  return (
    <section className="section">
      <div className="container">
        <SectionHeader
          eyebrow="Browse"
          title="Shop by category"
          subtitle="Find stores that specialize in what you love."
        />
        <div className="category-grid">
          {categories.map((c) => (
            <Link key={c.id} to={`/stores?category=${c.id}`} className="category-tile">
              <img src={c.image} alt="" loading="lazy" />
              <div className="category-tile__label">
                <span aria-hidden="true">{c.icon}</span>
                {c.name}
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}