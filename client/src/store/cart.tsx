import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../api';
import { useAuth } from './auth';

interface CartState {
  /** 购物车商品总件数（用于角标） */
  count: number;
  setCount: (count: number) => void;
  refresh: () => Promise<void>;
  add: (skuId: number, quantity: number) => Promise<void>;
}

const CartContext = createContext<CartState | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!user) {
      setCount(0);
      return;
    }
    try {
      setCount((await api.cartCount()).count);
    } catch {
      /* 角标获取失败不影响使用 */
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const add = useCallback(async (skuId: number, quantity: number) => {
    const res = await api.addToCart(skuId, quantity);
    setCount(res.count);
  }, []);

  const value = useMemo(() => ({ count, setCount, refresh, add }), [count, refresh, add]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart 必须在 CartProvider 内使用');
  return ctx;
}
