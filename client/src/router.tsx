import type { ReactNode } from 'react';
import { createBrowserRouter, Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { DialogHost, Empty, PageLoading, ToastHost } from './components/Feedback';
import { TabBar } from './components/Layout';
import AddressEdit from './pages/AddressEdit';
import AdminHome from './pages/admin/AdminHome';
import AdminOrder from './pages/admin/AdminOrder';
import AdminPayment from './pages/admin/AdminPayment';
import AdminSms from './pages/admin/AdminSms';
import Addresses from './pages/Addresses';
import Cart from './pages/Cart';
import Category from './pages/Category';
import Checkout from './pages/Checkout';
import Favorites from './pages/Favorites';
import Home from './pages/Home';
import Login from './pages/Login';
import Mine from './pages/Mine';
import OrderDetail from './pages/OrderDetail';
import Orders from './pages/Orders';
import Pay from './pages/Pay';
import PayResult from './pages/PayResult';
import ProductDetail from './pages/ProductDetail';
import Search from './pages/Search';
import Settings from './pages/Settings';
import { useAuth } from './store/auth';

function Root() {
  return (
    <div className="app">
      <Outlet />
      <ToastHost />
      <DialogHost />
      <ScrollRestoration />
    </div>
  );
}

/** 带底部标签栏的一级页面 */
function TabLayout() {
  return (
    <>
      <main className="tab-page">
        <Outlet />
      </main>
      <TabBar />
    </>
  );
}

/** 需要登录的页面：未登录跳转登录页，登录后回到原页面 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, restoring } = useAuth();
  const location = useLocation();
  if (restoring) return <PageLoading />;
  if (!user) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  return children;
}

/** 仅管理员可访问 */
function RequireAdmin({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user && user.role !== 'admin') {
    return <Empty icon="🔒" title="没有访问权限" desc="该页面仅管理员可用" />;
  }
  return <RequireAuth>{children}</RequireAuth>;
}

const auth = (node: ReactNode) => <RequireAuth>{node}</RequireAuth>;
const admin = (node: ReactNode) => <RequireAdmin>{node}</RequireAdmin>;

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      {
        element: <TabLayout />,
        children: [
          { path: '/', element: <Home /> },
          { path: '/category', element: <Category /> },
          { path: '/cart', element: <Cart /> },
          { path: '/mine', element: <Mine /> },
        ],
      },
      { path: '/search', element: <Search /> },
      { path: '/product/:id', element: <ProductDetail /> },
      { path: '/login', element: <Login /> },
      { path: '/checkout', element: auth(<Checkout />) },
      { path: '/pay/:id', element: auth(<Pay />) },
      { path: '/pay/:id/result', element: auth(<PayResult />) },
      { path: '/orders', element: auth(<Orders />) },
      { path: '/orders/:id', element: auth(<OrderDetail />) },
      { path: '/addresses', element: auth(<Addresses />) },
      { path: '/addresses/new', element: auth(<AddressEdit />) },
      { path: '/addresses/:id/edit', element: auth(<AddressEdit />) },
      { path: '/favorites', element: auth(<Favorites />) },
      { path: '/settings', element: auth(<Settings />) },
      { path: '/admin', element: admin(<AdminHome />) },
      { path: '/admin/orders/:id', element: admin(<AdminOrder />) },
      { path: '/admin/payment', element: admin(<AdminPayment />) },
      { path: '/admin/sms', element: admin(<AdminSms />) },
      {
        path: '*',
        element: (
          <Empty
            icon="🧭"
            title="页面走丢了"
            desc="你访问的页面不存在"
            action={
              <a className="btn btn--primary btn--sm" href="/">
                回到首页
              </a>
            }
          />
        ),
      },
    ],
  },
]);
