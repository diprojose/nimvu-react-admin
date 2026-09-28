import axios from 'axios';

/**
 * URL del backend.
 *
 * En los builds la define `VITE_API_URL` desde `.env.production`, así el admin
 * publicado apunta a Render sin tener que descomentar una línea antes de
 * desplegar (antes la URL de Render vivía comentada aquí y el build subía
 * apuntando a localhost, donde no hay backend que responder). Una variable
 * definida en el panel de Vercel gana sobre el archivo, por si hay que apuntar
 * a otro backend sin tocar el repo.
 *
 * Sin la variable —el caso de `npm run dev`— sigue usando el backend local. Se
 * usa 127.0.0.1 (IPv4) en vez de 'localhost': en Windows 'localhost' resuelve
 * primero a IPv6 (::1) y puede chocar con otro dev server en el mismo puerto.
 */
const baseURL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:3001';

const api = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add interceptors if needed (e.g. for auth token)
// Add interceptors if needed (e.g. for user auth token)
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  // If data is FormData, let browser set Content-Type with boundary
  if (config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      console.error('Unauthorized access. Redirecting to login...');
      // Optional: Clear token and redirect
      // localStorage.removeItem('token');
      // window.location.href = '/login'; 
    }
    return Promise.reject(error);
  }
);

export default api;
