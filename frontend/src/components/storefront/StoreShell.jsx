// src/components/storefront/StoreShell.jsx
import StoreHeader from './StoreHeader.jsx';
import StoreFooter from './StoreFooter.jsx';

/** Shared themed layout for every page that belongs to a single store. */
export default function StoreShell({ store, children }) {
  const theme = {
    '--sf-accent': store.accent,
    '--sf-accent-soft': store.accentSoft,
  };

  return (
    <div className="storefront" style={theme}>
      <StoreHeader store={store} />
      <main>{children}</main>
      <StoreFooter store={store} />
    </div>
  );
}