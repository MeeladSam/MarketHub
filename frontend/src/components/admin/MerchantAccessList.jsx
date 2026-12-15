// src/components/admin/MerchantAccessList.jsx
import AccessRow from './AccessRow.jsx';
import { MERCHANT_STATUS } from '../../services/access/accessTypes.js';
import { pluralize } from '../../utils/format.js';

/** Merchants and the stores each one can access. items: output of filterMerchantAccess(). */
export default function MerchantAccessList({ items, onGrant, onRevoke }) {
  return (
    <div className="access-cards">
      {items.map(({ merchant, grants, activeCount }) => {
        const suspended = merchant.status === MERCHANT_STATUS.SUSPENDED;

        return (
          <article key={merchant.id} className="access-card" aria-label={`${merchant.name} access`}>
            <header className="access-card__head">
              <img className="access-card__avatar" src={merchant.avatar} alt="" loading="lazy" />
              <div className="access-card__title">
                <h3>{merchant.name}</h3>
                <p>
                  {merchant.email} · {merchant.company}
                </p>
              </div>
              <span className={`status status--${merchant.status}`}>{merchant.status}</span>
              <span className="access-card__count">{pluralize(activeCount, 'store')}</span>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                disabled={suspended}
                title={suspended ? 'Suspended accounts can’t be granted new access' : undefined}
                onClick={() => onGrant({ merchantId: merchant.id })}
              >
                Grant store access
              </button>
            </header>

            {grants.length === 0 ? (
              <p className="access-card__empty">This merchant can’t access any stores yet.</p>
            ) : (
              <ul className="access-grants">
                {grants.map((grant) => (
                  <li key={grant.id}>
                    <AccessRow
                      image={grant.store.logo}
                      title={grant.store.name}
                      titleTo={`/store/${grant.store.slug}`}
                      subtitle={`${grant.store.location} · /store/${grant.store.slug}`}
                      grant={grant}
                      revokeLabel={`Revoke ${merchant.name}’s access to ${grant.store.name}`}
                      onRevoke={() => onRevoke({ grantId: grant.id, merchant, store: grant.store })}
                    />
                  </li>
                ))}
              </ul>
            )}
          </article>
        );
      })}
    </div>
  );
}