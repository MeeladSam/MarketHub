// src/components/homepage/MerchantCta.jsx
import { Link } from 'react-router-dom';

const perks = [
  { icon: '🏬', title: 'Your own storefront', text: 'A branded store page with your own look and catalog.' },
  { icon: '🔒', title: 'Separate store data', text: 'Your products and customers stay yours, never mixed with others.' },
  { icon: '🚀', title: 'Instant reach', text: 'Get discovered by shoppers browsing the whole marketplace.' },
];

export default function MerchantCta() {
  return (
    <section className="section section--gray">
      <div className="container">
        <div className="cta">
          <div className="cta__copy">
            <span className="eyebrow eyebrow--light">For merchants</span>
            <h2>Manage your store on MarketHub</h2>
            <p>Review inventory, update products and manage orders with your merchant account.</p>
            <Link to="/products" className="btn btn--lg cta__btn">
              Merchant dashboard
            </Link>
          </div>
          <ul className="cta__perks">
            {perks.map((perk) => (
              <li key={perk.title}>
                <span aria-hidden="true">{perk.icon}</span>
                <div>
                  <h3>{perk.title}</h3>
                  <p>{perk.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
