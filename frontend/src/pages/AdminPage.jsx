// src/pages/AdminPage.jsx
import { useEffect } from 'react';
import StoreAccessManager from '../components/admin/StoreAccessManager.jsx';

export default function AdminPage() {
  useEffect(() => {
    document.title = 'Store access – MarketHub Admin';
  }, []);

  return (
    <>
      <section className="page-head">
        <div className="container">
          <h1>Store access management</h1>
          <p>
            Assign merchants to the stores they can manage. A merchant can only reach stores they’re explicitly
            assigned to. (Frontend preview with mock data; the backend will enforce permissions.)
          </p>
        </div>
      </section>
      <section className="section">
        <div className="container">
          <StoreAccessManager />
        </div>
      </section>
    </>
  );
}