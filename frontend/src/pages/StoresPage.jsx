// src/pages/StoresPage.jsx
import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import SearchBar from '../components/common/SearchBar.jsx';
import StoreFilters from '../components/search/StoreFilters.jsx';
import SearchResults from '../components/search/SearchResults.jsx';
import { searchStores, searchProducts } from '../utils/data.js';

export default function StoresPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const category = params.get('category') || 'all';
  const sort = params.get('sort') || 'featured';

  useEffect(() => {
    document.title = 'All stores – MarketHub';
  }, []);

  const update = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => {
      if (!v || v === 'all' || (k === 'sort' && v === 'featured')) next.delete(k);
      else next.set(k, v);
    });
    setParams(next);
  };

  const stores = useMemo(() => searchStores({ q, category, sort }), [q, category, sort]);
  const matchedProducts = useMemo(() => searchProducts(q, category), [q, category]);

  return (
    <>
      <section className="page-head">
        <div className="container">
          <h1>{q ? `Results for “${q}”` : 'Explore stores'}</h1>
          <p>Search every store on MarketHub or narrow things down by category.</p>
          <SearchBar
            defaultValue={q}
            placeholder="Search stores or products…"
            onSearch={(value) => update({ q: value })}
          />
        </div>
      </section>

      <section className="section">
        <div className="container">
          <StoreFilters
            category={category}
            sort={sort}
            resultCount={stores.length}
            onCategoryChange={(c) => update({ category: c })}
            onSortChange={(s) => update({ sort: s })}
          />
          <SearchResults stores={stores} matchedProducts={matchedProducts} query={q} />
        </div>
      </section>
    </>
  );
}