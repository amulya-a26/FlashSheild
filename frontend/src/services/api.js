import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '';

const apiClient = axios.create({
  baseURL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `buy-${crypto.randomUUID()}`;
  }
  return `buy-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function extractApiError(error) {
  if (!error.response) {
    return {
      isNetworkError: true,
      status: 0,
      message: 'Backend server is unreachable. Please ensure Express is running on port 5000.',
    };
  }
  return {
    isNetworkError: false,
    status: error.response.status,
    message: error.response.data?.message || `Request failed with status ${error.response.status}`,
    data: error.response.data,
  };
}

export async function fetchHealth() {
  const res = await apiClient.get('/api/health');
  return res.data;
}

export async function fetchProducts() {
  const res = await apiClient.get('/api/products');
  return res.data.products;
}

export async function fetchConfig() {
  const res = await apiClient.get('/api/config');
  return res.data.config;
}

export async function updateConfig(payload) {
  const res = await apiClient.put('/api/config', payload);
  return res.data;
}

export async function activatePolicy(payload) {
  const res = await apiClient.post('/api/policy/activate', payload);
  return res.data;
}

/**
 * Sends a real Storefront purchase request.
 * The backend determines the globally active algorithm from MySQL; customer requests never pass an algorithm.
 * Each new purchase sends a unique Idempotency-Key header so duplicate retries never create duplicate purchases.
 */
export async function sendPurchaseRequest({ clientId, productId, idempotencyKey }) {
  const key = idempotencyKey || generateIdempotencyKey();
  try {
    const res = await apiClient.post(
      '/api/purchase',
      { clientId, productId },
      { headers: { 'Idempotency-Key': key } }
    );
    return { ...res.data, idempotencyKey: key };
  } catch (error) {
    if (error.response && error.response.status === 429) {
      return { ...error.response.data, idempotencyKey: key };
    }
    throw error;
  }
}

/**
 * Executes an isolated independent algorithm test without modifying the global Storefront policy.
 */
export async function sendIndependentTest(algorithm, payload) {
  try {
    const res = await apiClient.post(`/api/test/${encodeURIComponent(algorithm)}`, payload);
    return res.data;
  } catch (error) {
    if (error.response && error.response.status === 429) {
      return error.response.data;
    }
    throw error;
  }
}

export async function fetchAlgorithmState(algorithm, { clientId, scope = 'test' } = {}) {
  const params = { scope };
  if (clientId) params.clientId = clientId;
  const res = await apiClient.get(`/api/algorithms/${encodeURIComponent(algorithm)}/state`, {
    params,
  });
  return res.data;
}

export async function runSimulation(payload) {
  const res = await apiClient.post('/api/simulate', payload);
  return res.data;
}

export async function fetchDashboard() {
  const res = await apiClient.get('/api/dashboard');
  return res.data;
}

export async function fetchSlidingWindowState(clientId, scope) {
  const params = {};
  if (clientId) params.clientId = clientId;
  if (scope) params.scope = scope;
  const res = await apiClient.get('/api/sliding-window-state', { params });
  return res.data;
}

export async function fetchLogs(filters = {}) {
  const res = await apiClient.get('/api/logs', { params: filters });
  return res.data;
}

export async function fetchBenchmarks() {
  const res = await apiClient.get('/api/benchmarks');
  return res.data;
}

export async function resetBackendState() {
  const res = await apiClient.post('/api/reset');
  return res.data;
}
