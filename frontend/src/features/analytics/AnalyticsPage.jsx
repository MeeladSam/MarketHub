import API from '../../services/apiOrigin.js'
import { useEffect, useMemo, useState } from 'react';
import './analytics.css';





const initialEnd = new Date().toISOString().slice(0, 10);
const initialStart = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);

const statusColors = {
  pending: '#f59e0b',
  paid: '#2563eb',
  fulfilled: '#7c3aed',
  shipped: '#0891b2',
  delivered: '#16a34a',
  cancelled: '#ef4444',
  refunded: '#64748b'
};

function formatNumber(value) {
  return Number(value || 0).toLocaleString('en-US');
}

function formatMoney(value, currency = 'ILS') {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2
  }).format(Number(value || 0));
}

function SalesChart({ trend, currency }) {
  const points = trend
    .map(item => ({
      ...item,
      revenue: Number(item.revenue || 0),
      time: Date.parse(String(item.date).slice(0, 10))
    }))
    .filter(item =>
      Number.isFinite(item.time) &&
      Number.isFinite(item.revenue)
    )
    .sort((a, b) => a.time - b.time);

  if (!points.length) {
    return (
      <div className="analytics-empty">
        No sales data for this period.
      </div>
    );
  }

  const peak = Math.max(0, ...points.map(p => p.revenue));
  const scale = peak > 0 ? peak : 1;
  const first = points[0].time;
  const last = points[points.length - 1].time;
  const day = 86400000;
  const days = Math.max(1, Math.round((last - first) / day) + 1);

  const left = 105;
  const right = 865;
  const top = 28;
  const bottom = 205;
  const plotWidth = right - left;
  const barWidth = Math.min(28, plotWidth / days * 0.65);

  const position = point =>
    left + ((point.time - first) / day + 0.5) / days * plotWidth;

  return (
    <div className="analytics-chart">
      <svg
        viewBox="0 0 900 250"
        role="img"
        aria-label="Reported daily revenue chart"
      >
        {[0, 1, 2, 3, 4].map(i => {
          const y = bottom - i / 4 * (bottom - top);
          return (
            <g key={i}>
              <line
                x1={left}
                x2={right}
                y1={y}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray="5 5"
              />
              <text
                x={left - 10}
                y={y + 4}
                textAnchor="end"
                fill="#64748b"
                fontSize="14"
              >
                {formatMoney(scale * i / 4, currency)}
              </text>
            </g>
          );
        })}

        {points.map((point, index) => {
          const height = Math.max(
            0,
            point.revenue / scale * (bottom - top)
          );

          return (
            <rect
              key={index}
              x={position(point) - barWidth / 2}
              y={bottom - height}
              width={barWidth}
              height={height}
              rx="3"
              fill="#2563eb"
            >
              <title>
                {`${point.date}: ${formatMoney(point.revenue, currency)}`}
              </title>
            </rect>
          );
        })}

        {first === last ? (
          <text
            x={(left + right) / 2}
            y="232"
            textAnchor="middle"
            fill="#64748b"
            fontSize="14"
          >
            {String(points[0].date).slice(0, 10)}
          </text>
        ) : (
          <>
            <text x={left} y="232" fill="#64748b" fontSize="14">
              {String(points[0].date).slice(0, 10)}
            </text>
            <text
              x={right}
              y="232"
              textAnchor="end"
              fill="#64748b"
              fontSize="14"
            >
              {String(points[points.length - 1].date).slice(0, 10)}
            </text>
          </>
        )}
      </svg>

      <div className="analytics-chart-note">
        Peak daily revenue: {formatMoney(peak, currency)}
        {' · '}Reported revenue dates
      </div>
    </div>
  );
}

export default function AnalyticsPage({ token, storeId }) {
  const [startDate, setStartDate] = useState(initialStart);
  const [endDate, setEndDate] = useState(initialEnd);
  const [applied, setApplied] = useState({
    startDate: initialStart,
    endDate: initialEnd
  });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    async function loadDashboard() {
      setLoading(true);
      setError('');

      try {
        const params = new URLSearchParams({


          startDate: applied.startDate,
          endDate: applied.endDate
        });

        const response = await fetch(`${API}/api/stores/${storeId}/analytics/dashboard?${params}`, {
          signal: controller.signal, headers: { Authorization: `Bearer ${token}` }
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Failed to load analytics');
        }

        setData(result.data);
      } catch (err) {
        if (err.name !== 'AbortError') {
          setError(err.message);
          setData(null);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadDashboard();

    return () => controller.abort();
  }, [applied, token, storeId]);

  const overview = data?.overview || {};
  const currency = data?.currency || 'ILS';
  const trend = data?.trend || [];
  const topProducts = useMemo(() => data?.topProducts || [], [data]);
  const statuses = data?.statuses || [];

  const maximumUnits = useMemo(
    () => Math.max(...topProducts.map(p => Number(p.unitsSold)), 1),
    [topProducts]
  );

  function applyFilters(event) {
    event.preventDefault();

    if (startDate > endDate) {
      setError('Start date cannot be after end date.');
      return;
    }

    setApplied({ startDate, endDate });
  }

  return (
    <main className="analytics-page">
      <div className="analytics-container">
        <header className="analytics-header">
          <div>
            <span className="analytics-eyebrow">MARKETHUB / REPORTING</span>
            <h1>Sales Analytics</h1>
            <p>Track revenue, orders, product performance and sales trends.</p>
          </div>
          <span className="analytics-store">Store #{storeId}</span>
        </header>

        <form className="analytics-filters" onSubmit={applyFilters}>
          <label>
            Start Date
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              required
            />
          </label>
          <label>
            End Date
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              required
            />
          </label>
          <button type="submit" disabled={loading}>
            {loading ? 'Loading...' : 'Apply Filters'}
          </button>
        </form>

        {error && <div className="analytics-error">{error}</div>}

        {loading && <div className="analytics-loading">Loading sales analytics...</div>}

        {!loading && data && (
          <>
            <section className="analytics-stats">
              <div className="analytics-stat">
                <span>Total Revenue</span>
                <strong>{formatMoney(overview.totalRevenue, currency)}</strong>
                <small>Revenue-eligible orders</small>
              </div>
              <div className="analytics-stat">
                <span>Total Orders</span>
                <strong>{formatNumber(overview.totalOrders)}</strong>
                <small>All order statuses</small>
              </div>
              <div className="analytics-stat">
                <span>Average Order Value</span>
                <strong>{formatMoney(overview.averageOrderValue, currency)}</strong>
                <small>Revenue-eligible orders only</small>
              </div>
              <div className="analytics-stat">
                <span>Revenue Orders</span>
                <strong>{formatNumber(overview.revenueOrders)}</strong>
                <small>Eligible captured payments</small>
              </div>
            </section>

            <section className="analytics-panel">
              <div className="analytics-panel-heading">
                <div>
                  <h2>Revenue Trend</h2>
                  <p>Daily sales during the selected period</p>
                </div>
              </div>
              <SalesChart trend={trend} currency={currency} />
            </section>

            <div className="analytics-columns">
              <section className="analytics-panel">
                <div className="analytics-panel-heading">
                  <div>
                    <h2>Top Selling Products</h2>
                    <p>Ranked by units sold</p>
                  </div>
                </div>

                {topProducts.length === 0 ? (
                  <div className="analytics-empty">No products found.</div>
                ) : (
                  <div className="analytics-product-list">
                    {topProducts.map((product, index) => (
                      <div className="analytics-product" key={product.id}>
                        <div className="analytics-product-top">
                          <span>
                            <b>{index + 1}.</b> {product.title}
                            <small>{product.sku}</small>
                          </span>
                          <strong>{formatNumber(product.unitsSold)} units</strong>
                        </div>
                        <div className="analytics-bar">
                          <div
                            style={{
                              width: `${Number(product.unitsSold) / maximumUnits * 100}%`
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="analytics-panel">
                <div className="analytics-panel-heading">
                  <div>
                    <h2>Order Status Breakdown</h2>
                    <p>Distribution across all orders</p>
                  </div>
                </div>

                {statuses.length === 0 ? (
                  <div className="analytics-empty">No orders found.</div>
                ) : (
                  <div className="analytics-status-list">
                    {statuses.map(item => {
                      const percent = Number(overview.totalOrders)
                        ? Number(item.total) / Number(overview.totalOrders) * 100
                        : 0;

                      return (
                        <div className="analytics-status" key={item.status}>
                          <div className="analytics-status-top">
                            <span>
                              <i style={{
                                background: statusColors[item.status] || '#64748b'
                              }} />
                              {item.status}
                            </span>
                            <strong>{formatNumber(item.total)} ({percent.toFixed(1)}%)</strong>
                          </div>
                          <div className="analytics-bar">
                            <div style={{
                              width: `${percent}%`,
                              background: statusColors[item.status] || '#64748b'
                            }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {data.events && <section className="analytics-panel">
              <h2>Store Events</h2>
              {data.events.length === 0 && <p>No events in this period.</p>}
              <div className="analytics-events">
                {data.events.map(row => (
                  <div className="analytics-event" key={row.eventType}>
                    <span>
                      {({
                        page_view: 'Page views',
                        search: 'Searches',
                        product_view: 'Product views',
                        add_to_cart: 'Add to cart',
                        checkout: 'Checkouts',
                        purchase: 'Purchases'
                      })[row.eventType] ||
                        String(row.eventType).replace(/_/g, ' ')}
                    </span>
                    <strong>{formatNumber(row.total)}</strong>
                  </div>
                ))}
              </div>
            </section>}
            <footer className="analytics-footer">
              Reporting period: {data.period.startDate} to {data.period.endDate}
              {' · '}Captured payments include mock cards and collected COD in the current store currency. Dates use order creation.
            </footer>
          </>
        )}
      </div>
    </main>
  );
}
