import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import './inventory.css';
import { AuthContext } from '../../context/auth-context';

const API = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

export default function InventoryPage(props) {
  const { user } = useContext(AuthContext);
  const accountId = String(user?.id ?? '');

  if (!/^[1-9][0-9]*$/.test(accountId)) {
    return <p role="alert">Account identity unavailable.</p>;
  }

  const storageKey = JSON.stringify([
    'markethub:inventory-adjustment:v1',
    API, accountId, String(props.storeId)
  ]);

  return <InventorySession
    key={storageKey}
    {...props}
    storageKey={storageKey}
  />;
}

function InventorySession({ token, storeId, storageKey }) {
  const [restored] = useState(() => {
    try {
      return {
        request: JSON.parse(sessionStorage.getItem(storageKey)),
        error: ''
      };
    } catch {
      return {
        request: null,
        error: 'Pending adjustment storage is unavailable.'
      };
    }
  });
  const [cursors, setCursors] = useState([]);
  const before = cursors.at(-1);
  const api = API + '/api/stores/' + storeId + '/products';
  const listUrl = before ? api + '?before=' + before : api;
  const authorization = 'Bearer ' + token;
  const [products, setProducts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedProduct, setSelectedProduct] =
    useState(restored.request?.product ?? null);
  const [quantityChange, setQuantityChange] =
    useState(restored.request?.quantityChange ?? '');
  const [reason, setReason] =
    useState(restored.request?.reason ?? '');
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef(null);
  const adjustmentRequest = useRef(restored.request);
  const [adjustmentPending, setAdjustmentPending] =
    useState(Boolean(restored.request));
  const adjustmentInFlight = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (loading || !selectedProduct || !dialog) return;

    if (!dialog.open) dialog.showModal();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
    };
  }, [selectedProduct, loading]);

  const loadData = useCallback(async (signal) => {
    const [inventoryResponse, summaryResponse, movementsResponse] = await Promise.all([
      fetch(listUrl, { signal, headers: { Authorization: authorization } }),
      fetch(api + "/summary", { signal, headers: { Authorization: authorization } }),
      fetch(api + "/movements" , { signal, headers: { Authorization: authorization } })
    ]);

    const inventory = await inventoryResponse.json();
    const history = await movementsResponse.json();

    if (!inventoryResponse.ok || !inventory.success) {
      throw new Error(inventory.message || 'Failed to load inventory');
    }

    if (!movementsResponse.ok || !history.success) {
      throw new Error(history.message || 'Failed to load stock history');
    }

    const totals = await summaryResponse.json();
    if (!summaryResponse.ok || !totals.success) throw new Error('Inventory totals unavailable');
    return { products: inventory.data, summary: totals.data, movements: history.data };
  }, [api, authorization, listUrl]);

  useEffect(() => {
    const controller = new AbortController();

    loadData(controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setProducts(result.products);
        setSummary(result.summary);
        setMovements(result.movements);
        setError('');
      })
      .catch(err => {
        if (err.name !== 'AbortError') setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [loadData]);

  async function handleAdjustment(event) {
    event.preventDefault();
    if (adjustmentInFlight.current || !selectedProduct) return;

    const delta = Number(quantityChange);

    if (!Number.isSafeInteger(delta) ||
        delta === 0 ||
        Math.abs(delta) > 2147483647 ||
        !reason.trim() ||
        reason.trim().length > 255) {
      setError('Enter a valid non-zero quantity and movement reason.');
      return;
    }

    const payload = JSON.stringify({
      quantityChange: Number(quantityChange),
      reason: reason.trim()
    });

    const fingerprint = JSON.stringify([
      storeId, selectedProduct.id, payload
    ]);

    if (adjustmentRequest.current &&
        adjustmentRequest.current.fingerprint !== fingerprint) {
      setError('Retry the original adjustment before changing its details.');
      return;
    }

    if (!adjustmentRequest.current) {
      const request = {
        fingerprint,
        key: crypto.randomUUID(),
        product: {
          id: selectedProduct.id,
          title: selectedProduct.title,
          stock_qty: selectedProduct.stock_qty
        },
        quantityChange,
        reason: reason.trim()
      };

      try {
        sessionStorage.setItem(storageKey, JSON.stringify(request));
      } catch {
        setError('Cannot safely save the adjustment. No request was sent.');
        return;
      }

      adjustmentRequest.current = request;
      setAdjustmentPending(true);
    }

    adjustmentInFlight.current = true;

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const response = await fetch(api + '/' + selectedProduct.id + '/stock', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authorization,
          'Idempotency-Key': adjustmentRequest.current.key
        },
        body: payload
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        if ([400, 404, 409].includes(response.status) &&
            result.code === 'ADJUSTMENT_REJECTED') {
          sessionStorage.removeItem(storageKey);
          adjustmentRequest.current = null;
          setAdjustmentPending(false);
          throw new Error(result.message || 'Adjustment rejected');
        }

        throw new Error(
          (result.message || 'Failed to adjust stock') +
          '. The original request is retained for safe retry.'
        );
      }

      sessionStorage.removeItem(storageKey);
      adjustmentRequest.current = null;
      setAdjustmentPending(false);

      setSelectedProduct(null);
      setQuantityChange('');
      setReason('');
      setSuccess('Stock updated successfully!');

      try {
        const result = await loadData();
        setProducts(result.products);
        setSummary(result.summary);
        setMovements(result.movements);
      } catch (refreshError) {
        setError(`Stock updated, but refresh failed: ${refreshError.message}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      adjustmentInFlight.current = false;
      setSaving(false);
    }
  }

  const filteredProducts = products.filter(product => {
    const term = search.trim().toLowerCase();

    const matchesSearch =
      product.title.toLowerCase().includes(term) ||
      product.sku.toLowerCase().includes(term);

    const matchesFilter =
      filter === 'all' ||
      (filter === 'low' && product.stock_qty > 0 && product.stock_qty <= 10) ||
      (filter === 'out' && product.stock_qty === 0) ||
      (filter === 'healthy' && product.stock_qty > 10);

    return matchesSearch && matchesFilter;
  });

  if (loading) return <p>Loading inventory...</p>;

  return (
    <main className="inventory-page">
      <h1>Inventory Management</h1>
      <p>Monitor stock levels and track inventory changes.</p>

      {restored.error && <p role="alert">{restored.error}</p>}

      {adjustmentPending && (
        <p role="status">
          A pending adjustment is retained for this account and store.
          Retry the original request to avoid duplicate stock changes.
        </p>
      )}

      {error && !selectedProduct && <p role="alert" className="inventory-error">{error}</p>}
      {success && <p role="status" className="inventory-success">{success}</p>}

      {summary && (
        <div className="inventory-stats">
          <div><span>Total Products</span><strong>{summary.totalProducts}</strong></div>
          <div><span>Total Units</span><strong>{summary.totalUnits}</strong></div>
          <div><span>Low Stock</span><strong>{summary.lowStock}</strong></div>
          <div><span>Out of Stock</span><strong>{summary.outOfStock}</strong></div>
        </div>
      )}

      <nav className="stock-pages" aria-label="Product pages">
        <button type="button" disabled={cursors.length === 0 || loading || saving}
          onClick={() => setCursors(previous => previous.slice(0, -1))}>Newer products</button>
        <button type="button" disabled={products.length < 50 || loading || saving}
          onClick={() => setCursors(previous => [...previous, products.at(-1).id])}>Older products</button>
      </nav>
      <div className="inventory-filters">
        <input
          placeholder="Search this page by name or SKU"
          value={search}
          onChange={event => setSearch(event.target.value)}
        />

        <select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All Products</option>
          <option value="healthy">In Stock</option>
          <option value="low">Low Stock</option>
          <option value="out">Out of Stock</option>
        </select>
      </div>

      <div className="inventory-table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Category</th>
              <th>Quantity</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>
            {filteredProducts.map(product => {
              const status =
                product.stock_qty === 0 ? 'Out of Stock' :
                product.stock_qty <= 10 ? 'Low Stock' : 'In Stock';

              return (
                <tr key={product.id}>
                  <td>{product.title}</td>
                  <td>{product.sku}</td>
                  <td>{product.category}</td>
                  <td>{product.stock_qty}</td>
                  <td>{status}</td>
                  <td>
                    <button disabled={!product.is_active || saving || adjustmentPending || Boolean(restored.error)} onClick={() => {
                      setError('');
                      setSuccess('');
                      setSelectedProduct(product);
                      setQuantityChange('');
                      setReason('');
                    }}>
                      Adjust Stock
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {filteredProducts.length === 0 && <p>No matching products found.</p>}

      {selectedProduct && (
        <dialog
          ref={dialogRef}
          className="inventory-modal"
          aria-labelledby="adjust-stock-title"
          onCancel={event => {
            event.preventDefault();
            if (!saving && !adjustmentRequest.current) {
              setSelectedProduct(null);
              setError('');
            }
          }}
        >
        <form className="inventory-form" onSubmit={handleAdjustment}>
          <h2 id="adjust-stock-title">Adjust Stock</h2>
          <strong>{selectedProduct.title}</strong>
          <p>
            {adjustmentPending ? 'Quantity before original request: ' : 'Current quantity: '}
            {selectedProduct.stock_qty}
          </p>

          <label>
            Quantity Change
            <input
              type="number"
              value={quantityChange}
              disabled={saving || adjustmentPending}
              onChange={event => setQuantityChange(event.target.value)}
              placeholder="Example: 10 or -5"
              min="-2147483647"
              max="2147483647"
              step="1"
              required
            />
          </label>

          <label>
            Reason
            <input
              value={reason}
              disabled={saving || adjustmentPending}
              onChange={event => setReason(event.target.value)}
              maxLength={255}
              placeholder="Example: New shipment"
              required
            />
          </label>

          {error && (
            <p role="alert" className="inventory-error">{error}</p>
          )}

          <div className="inventory-form-actions">
            <button type="submit" disabled={saving}>
              {saving ? 'Saving...' : adjustmentPending ? 'Retry Adjustment' : 'Save Adjustment'}
            </button>
            <button
              type="button"
              disabled={saving || adjustmentPending}
              onClick={() => {
                setSelectedProduct(null);
                setError('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
        </dialog>
      )}

      <h2>Recent Stock Movements</h2>

      <div className="inventory-table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Type</th>
              <th>Change</th>
              <th>Before</th>
              <th>After</th>
              <th>Reason</th>
              <th>Date</th>
            </tr>
          </thead>

          <tbody>
            {movements.map(movement => (
              <tr key={movement.id}>
                <td>{movement.product_title}</td>
                <td>{movement.movement_type}</td>
                <td>{movement.quantity_change}</td>
                <td>{movement.quantity_before}</td>
                <td>{movement.quantity_after}</td>
                <td>{movement.reason}</td>
                <td>{new Date(movement.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {movements.length === 0 && <p>No stock movements recorded yet.</p>}
    </main>
  );
}
