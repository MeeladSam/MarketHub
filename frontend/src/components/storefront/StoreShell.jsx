// src/components/storefront/StoreShell.jsx
import { AuthContext } from '../../context/auth-context.js';
import { useContext } from 'react';
import CartProvider from '../../context/StoreCartProvider.jsx';
import StoreHeader from './StoreHeader.jsx';
import StoreFooter from './StoreFooter.jsx';

/** Shared themed layout for every page of a single store. Missing brand colors keep the CSS defaults. */
export default function StoreShell({ store, children }) {
  const { user } = useContext(AuthContext);
  const theme = {};
  if (store.accent) theme['--sf-accent'] = store.accent;
  if (store.accentSoft) theme['--sf-accent-soft'] = store.accentSoft;

  return (
    <CartProvider key={store.id + ":" + user?.id} store={store}>
    <div className="storefront" style={theme}>
      <StoreHeader store={store} />
      <main>{children}</main>
      <StoreFooter store={store} />
    </div>
    </CartProvider>
  );
}
