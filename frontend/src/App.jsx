import React, { useEffect, useState } from 'react';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import HomePage from './pages/HomePage';
import ProductsPage from './pages/ProductsPage';
import SimulatorPage from './pages/SimulatorPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import FixedWindowPage from './pages/FixedWindowPage';
import SlidingWindowPage from './pages/SlidingWindowPage';
import TokenBucketPage from './pages/TokenBucketPage';
import LogsPage from './pages/LogsPage';
import ComparisonPage from './pages/ComparisonPage';
import { AlertCircleIcon } from './components/Icons';
import {
  extractApiError,
  fetchConfig,
  fetchHealth,
  fetchProducts,
  sendPurchaseRequest,
} from './services/api';

export default function App() {
  const [activePage, setActivePage] = useState('home');
  const [products, setProducts] = useState([]);
  const [activeConfig, setActiveConfig] = useState(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [databaseInfo, setDatabaseInfo] = useState(null);
  const [clientId, setClientId] = useState('shopper-1');
  const [buyingProductId, setBuyingProductId] = useState(null);
  const [lastPurchaseResult, setLastPurchaseResult] = useState(null);
  const [errorBanner, setErrorBanner] = useState('');

  async function refreshCoreData() {
    try {
      const [health, productList, config] = await Promise.all([
        fetchHealth(),
        fetchProducts(),
        fetchConfig(),
      ]);
      setBackendOnline(true);
      setDatabaseInfo(health.database || null);
      setProducts(productList);
      setActiveConfig(config);
      setErrorBanner('');
    } catch (err) {
      setBackendOnline(false);
      setDatabaseInfo(null);
      setErrorBanner(extractApiError(err).message);
    }
  }

  useEffect(() => {
    refreshCoreData();
  }, []);

  async function handleBuyNow(product, explicitIdempotencyKey) {
    const cleanClient = clientId.trim();
    if (!cleanClient) {
      setErrorBanner('Please enter a non-empty Client ID before clicking Buy Now.');
      return;
    }

    setBuyingProductId(product.id);
    setErrorBanner('');
    try {
      const outcome = await sendPurchaseRequest({
        clientId: cleanClient,
        productId: product.id,
        idempotencyKey: explicitIdempotencyKey,
      });
      setLastPurchaseResult({
        ...outcome,
        wasReplayAttempt: Boolean(explicitIdempotencyKey),
      });
      await refreshCoreData();
    } catch (err) {
      setErrorBanner(extractApiError(err).message);
    } finally {
      setBuyingProductId(null);
    }
  }

  async function handleReplayLastPurchase() {
    if (!lastPurchaseResult?.product?.id || !lastPurchaseResult?.idempotencyKey) {
      return;
    }
    const targetProduct =
      products.find((p) => p.id === lastPurchaseResult.product.id) || lastPurchaseResult.product;
    await handleBuyNow(targetProduct, lastPurchaseResult.idempotencyKey);
  }

  return (
    <div className="app-shell">
      <Navbar
        activePage={activePage}
        onNavigate={setActivePage}
        backendOnline={backendOnline}
        databaseInfo={databaseInfo}
        activeConfig={activeConfig}
      />

      <main className="main-content">
        {errorBanner && (
          <div className="alert alert-danger" role="alert">
            <AlertCircleIcon size={18} />
            <span>{errorBanner}</span>
          </div>
        )}

        {activePage === 'home' && (
          <HomePage
            products={products}
            clientId={clientId}
            onClientIdChange={setClientId}
            activeConfig={activeConfig}
            databaseInfo={databaseInfo}
            onBuyNow={(product) => handleBuyNow(product)}
            onReplayPurchase={handleReplayLastPurchase}
            buyingProductId={buyingProductId}
            lastPurchaseResult={lastPurchaseResult}
            onNavigate={setActivePage}
          />
        )}

        {activePage === 'products' && (
          <ProductsPage
            products={products}
            clientId={clientId}
            onClientIdChange={setClientId}
            onBuyNow={(product) => handleBuyNow(product)}
            onReplayPurchase={handleReplayLastPurchase}
            buyingProductId={buyingProductId}
            lastPurchaseResult={lastPurchaseResult}
          />
        )}

        {activePage === 'simulator' && (
          <SimulatorPage
            products={products}
            activeConfig={activeConfig}
            onDataChanged={refreshCoreData}
            activePage={activePage}
            onNavigate={setActivePage}
          />
        )}

        {activePage === 'admin' && (
          <AdminDashboardPage
            onDataChanged={refreshCoreData}
            activePage={activePage}
            onNavigate={setActivePage}
          />
        )}

        {activePage === 'fixed-window' && (
          <FixedWindowPage
            defaultClientId={clientId}
            activeConfig={activeConfig}
            onDataChanged={refreshCoreData}
            activePage={activePage}
            onNavigate={setActivePage}
          />
        )}

        {activePage === 'sliding-window' && (
          <SlidingWindowPage
            defaultClientId={clientId}
            activeConfig={activeConfig}
            onDataChanged={refreshCoreData}
            activePage={activePage}
            onNavigate={setActivePage}
          />
        )}

        {activePage === 'token-bucket' && (
          <TokenBucketPage
            defaultClientId={clientId}
            activeConfig={activeConfig}
            onDataChanged={refreshCoreData}
            activePage={activePage}
            onNavigate={setActivePage}
          />
        )}

        {activePage === 'logs' && (
          <LogsPage
            activeConfig={activeConfig}
            activePage={activePage}
            onNavigate={setActivePage}
          />
        )}

        {activePage === 'comparison' && (
          <ComparisonPage
            activeConfig={activeConfig}
            activePage={activePage}
            onNavigate={setActivePage}
          />
        )}
      </main>

      <Footer
        onNavigate={setActivePage}
        backendOnline={backendOnline}
        databaseInfo={databaseInfo}
      />
    </div>
  );
}
