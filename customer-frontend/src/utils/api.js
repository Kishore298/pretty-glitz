import axios from 'axios';
import { LS_CUSTOMER_TOKEN, LS_CUSTOMER_INFO } from '../config/constants';

const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:5000/api',
});

// Always attach valid customer JWT if present in localStorage
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(LS_CUSTOMER_TOKEN);
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Gracefully clear expired/invalid customer tokens without disrupting guest browsing
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401 && !error.config?.url?.includes('/customer/auth/')) {
      const hadToken = Boolean(localStorage.getItem(LS_CUSTOMER_TOKEN));
      if (hadToken) {
        localStorage.removeItem(LS_CUSTOMER_TOKEN);
        localStorage.removeItem(LS_CUSTOMER_INFO);
        delete api.defaults.headers.common['Authorization'];
      }
    }
    return Promise.reject(error);
  }
);

export default api;
