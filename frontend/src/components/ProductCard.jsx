import React from 'react';
import { CheckCircleIcon, ShoppingBagIcon } from './Icons';

export default function ProductCard({ product, onBuyNow, isBuying }) {
  return (
    <article className="product-card">
      <div className="product-stage">
        <span className="discount-tag">-{product.discountPercent}%</span>
        <span className="deal-tag">{product.badge}</span>
        <img src={product.image} alt={product.name} />
      </div>

      <div className="product-body">
        <span className="product-category">{product.category}</span>
        <h3 className="product-title">{product.name}</h3>
        <p className="product-desc">{product.description}</p>

        <div className="price-row">
          <span className="flash-price">₹{product.flashPrice.toLocaleString('en-IN')}</span>
          <span className="orig-price">₹{product.originalPrice.toLocaleString('en-IN')}</span>
        </div>

        <div className="availability-row">
          <span className="stock-ok">
            <CheckCircleIcon size={14} />
            <span>{product.stockAvailable} in stock</span>
          </span>
          <span>Queued: {product.acceptedOrders || 0}</span>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%', marginTop: '0.35rem' }}
          onClick={() => onBuyNow(product)}
          disabled={isBuying}
        >
          <ShoppingBagIcon size={15} />
          <span>{isBuying ? 'Processing Request...' : 'Buy Now'}</span>
        </button>
      </div>
    </article>
  );
}
