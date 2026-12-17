// src/components/admin/StoreAccessTable.jsx
import { useState } from 'react';
import { stores as seed } from '../../data/stores.js';
import { categories } from '../../data/categories.js';
import { getCategoryName, getProductCount } from '../../utils/data.js';

/** UI-only preview: toggles local state, no backend. */
export default function StoreAccessTable() {
  const [rows, setRows] = useState(() => seed.map((s) => ({ ...s })));

  const toggle = (id) =>
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: r.status === 'active' ? 'suspended' : 'active' } : r))
    );

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Store</th>
            <th>Category</th>
            <th>Products</th>
            <th>Status</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <div className="table__store">
                  <img src={r.logo} alt="" />
                  <div>
                    <strong>{r.name}</strong>
                    <span>/store/{r.slug}</span>
                  </div>
                </div>
              </td>
              <td>{getCategoryName(r.category, categories)}</td>
              <td>{getProductCount(r.id)}</td>
              <td>
                <span className={`status status--${r.status}`}>{r.status}</span>
              </td>
              <td className="table__action">
                <button className="btn btn--ghost btn--sm" onClick={() => toggle(r.id)}>
                  {r.status === 'active' ? 'Suspend' : 'Activate'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}