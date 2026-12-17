// src/components/admin/AccessStats.jsx
import { ACCESS_STATUS, MERCHANT_STATUS } from '../../services/access/accessTypes.js';

const isActive = (grant) => grant.status === ACCESS_STATUS.ACTIVE;

export default function AccessStats({ storeAccess, merchantAccess }) {
  const activeAssignments = storeAccess.reduce((sum, { grants }) => sum + grants.filter(isActive).length, 0);
  const unassignedMerchants = merchantAccess.filter(
    ({ merchant, grants }) => merchant.status === MERCHANT_STATUS.ACTIVE && !grants.some(isActive)
  ).length;

  const stats = [
    { label: 'Stores', value: storeAccess.length },
    { label: 'Merchants', value: merchantAccess.length },
    { label: 'Active assignments', value: activeAssignments },
    { label: 'Merchants without a store', value: unassignedMerchants },
  ];

  return (
    <dl className="access-stats">
      {stats.map((stat) => (
        <div key={stat.label} className="access-stat">
          <dt>{stat.label}</dt>
          <dd>{stat.value}</dd>
        </div>
      ))}
    </dl>
  );
}