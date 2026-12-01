import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { setupNativeApp } from './native';
import { router } from './router';
import { AuthProvider } from './store/auth';
import { CartProvider } from './store/cart';
import './styles.css';

void setupNativeApp();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <CartProvider>
        <RouterProvider router={router} />
      </CartProvider>
    </AuthProvider>
  </StrictMode>,
);
