import React, { useMemo, useState } from 'react';
import ProductCard from '../components/ProductCard';
import { AlertCircleIcon, CheckCircleIcon, RefreshIcon, SearchIcon } from '../components/Icons';

export default function ProductsPage({
  products,
  clientId,
  onClientIdChange,
  onBuyNow,
  onReplayPurchase,
  buyingProductId,
  lastPurchaseResult,
}) {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState('featured');

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category)));
    return ['All', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const list = products.filter((p) => {
      const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
      const q = searchTerm.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });

    if (sortBy === 'price-asc') {
      return [...list].sort((a, b) => a.flashPrice - b.flashPrice);
    }
    if (sortBy === 'price-desc') {
      return [...list].sort((a, b) => b.flashPrice - a.flashPrice);
    }
    if (sortBy === 'discount') {
      return [...list].sort((a, b) => b.discountPercent - a.discountPercent);
    }
    return list;
  }, [products, selectedCategory, searchTerm, sortBy]);

  return (
    <div>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h1 className="panel-title" style={{ fontSize: '1.3rem' }}>
              Flash Sale Product Catalog
            </h1>
            <p className="panel-subtitle">
              Browse all discounted items. Clicking Buy Now sends an idempotent request to{' '}
              <code>POST /api/purchase</code> enforced by the active global policy.
            </p>
          </div>
          <span className="badge badge-algo">{filteredProducts.length} items shown</span>
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="prod-search">Search Catalog</label>
            <div style={{ position: 'relative' }}>
              <input
                id="prod-search"
                type="text"
                className="input"
                style={{ width: '100%', paddingLeft: '2.15rem' }}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Headphones, SSD, charger..."
              />
              <span
                style={{
                  position: 'absolute',
                  left: '0.68rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--muted)',
                  display: 'inline-flex',
                }}
              >
                <SearchIcon size={15} />
              </span>
            </div>
          </div>

          <div className="field">
            <label htmlFor="prod-sort">Sort Order</label>
            <select id="prod-sort" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="featured">Featured Deals</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="discount">Highest Discount</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="prod-client">Customer Client ID</label>
            <input
              id="prod-client"
              type="text"
              value={clientId}
              onChange={(e) => onClientIdChange(e.target.value)}
            />
          </div>
        </div>

        <div className="filter-pills" style={{ marginTop: '1rem' }}>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`filter-pill ${selectedCategory === cat ? 'active' : ''}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {lastPurchaseResult && (
        <div
          className={`alert ${lastPurchaseResult.allowed ? 'alert-success' : 'alert-danger'}`}
          role="status"
        >
          <div style={{ marginTop: '2px', flexShrink: 0 }}>
            {lastPurchaseResult.allowed ? (
              <CheckCircleIcon size={18} />
            ) : (
              <AlertCircleIcon size={18} />
            )}
          </div>
          <div
            style={{
              flex: 1,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div>
              <strong>
                {lastPurchaseResult.allowed ? 'HTTP 200' : 'HTTP 429'}: {lastPurchaseResult.message}
              </strong>{' '}
              <span style={{ fontSize: '0.86rem' }}>
                ({lastPurchaseResult.product?.name} · Algorithm: {lastPurchaseResult.algorithm} ·
                Remaining quota: {lastPurchaseResult.remaining})
              </span>
            </div>
            {lastPurchaseResult.idempotencyKey && onReplayPurchase && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem' }}
                onClick={onReplayPurchase}
                disabled={Boolean(buyingProductId)}
              >
                <RefreshIcon size={13} />
                <span>Replay Same Key</span>
              </button>
            )}
          </div>
        </div>
      )}

      {filteredProducts.length === 0 ? (
        <div className="panel" style={{ textAlign: 'center', color: 'var(--muted)' }}>
          No products match your search or category filter.
        </div>
      ) : (
        <div className="grid-products">
          {filteredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onBuyNow={onBuyNow}
              isBuying={buyingProductId === product.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}
