// Teacher App API Service
// Uses Vite's proxy in development and the embedded server URL in production.

const DIRECT_SERVER_URL = 'http://localhost:3000';

function getBaseUrl() {
  if (typeof window === 'undefined') {
    return DIRECT_SERVER_URL;
  }

  return window.location.protocol === 'file:' ? DIRECT_SERVER_URL : '';
}

function createNetworkError(error) {
  const networkError = new Error('Server is not reachable yet');
  networkError.status = 0;
  networkError.isNetworkError = true;
  networkError.cause = error;
  return networkError;
}

let authToken = null;

/**
 * Set the auth token for subsequent requests
 */
export function setAuthToken(token) {
  authToken = token;
  if (token) {
    localStorage.setItem('teacher_token', token);
  } else {
    localStorage.removeItem('teacher_token');
  }
}

/**
 * Get stored auth token
 */
export function getAuthToken() {
  if (!authToken) {
    authToken = localStorage.getItem('teacher_token');
  }
  return authToken;
}

/**
 * Make an API request
 */
async function request(method, path, body = null) {
  const token = getAuthToken();
  
  const options = {
    method,
    headers: {},
  };

  if (token) {
    options.headers['Authorization'] = `Bearer ${token}`;
  }

  if (body && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${getBaseUrl()}${path}`, options);
  } catch (error) {
    throw createNetworkError(error);
  }
  
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login') {
      setAuthToken(null);
      window.dispatchEvent(new CustomEvent('nextquiz:auth-expired'));
    }

    const error = new Error(data.error || `HTTP ${response.status}`);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

/**
 * Upload a file (multipart)
 */
async function uploadFile(path, file, fieldName = 'file') {
  const token = getAuthToken();
  
  const formData = new FormData();
  formData.append(fieldName, file);

  const options = {
    method: 'POST',
    headers: {},
  };

  if (token) {
    options.headers['Authorization'] = `Bearer ${token}`;
  }

  options.body = formData;

  let response;
  try {
    response = await fetch(`${getBaseUrl()}${path}`, options);
  } catch (error) {
    throw createNetworkError(error);
  }
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401) {
      setAuthToken(null);
      window.dispatchEvent(new CustomEvent('nextquiz:auth-expired'));
    }

    const error = new Error(data.error || `HTTP ${response.status}`);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

// Convenience methods
const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  delete: (path) => request('DELETE', path),
  upload: uploadFile,
  setToken: setAuthToken,
  getToken: getAuthToken,
};

export default api;
