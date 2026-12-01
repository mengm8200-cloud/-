import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from './api';
import type { Page } from './types';

/** 加载一次性数据。deps 变化时重新加载，并忽略过期请求的结果。 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const result = await fn();
      if (id === seq.current) setData(result);
    } catch (err) {
      if (id === seq.current) setError(errorMessage(err));
    } finally {
      if (id === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, setData, error, loading, reload: load };
}

interface InfiniteState<T> {
  key: string;
  items: T[];
  page: number;
  hasMore: boolean;
}

/** 返回上一页时恢复列表（配合 ScrollRestoration 恢复滚动位置） */
const infiniteCache = new Map<string, InfiniteState<unknown>>();

const initialState = <T,>(key: string, cache: boolean): InfiniteState<T> =>
  (cache ? (infiniteCache.get(key) as InfiniteState<T> | undefined) : undefined) ?? {
    key,
    items: [],
    page: 0,
    hasMore: true,
  };

/**
 * 分页加载列表：key 变化时切换到新列表（有缓存则直接恢复），
 * loadMore 由 <LoadMore> 触底时调用。
 */
export function useInfinite<T>(
  key: string,
  fetchPage: (page: number) => Promise<Page<T>>,
  { cache = true }: { cache?: boolean } = {},
) {
  const [state, setState] = useState<InfiniteState<T>>(() => initialState<T>(key, cache));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // key 变化时在渲染阶段同步切换，避免先用旧列表渲染一帧
  let current = state;
  if (state.key !== key) {
    current = initialState<T>(key, cache);
    setState(current);
    setError(null);
    setLoading(false);
  }

  const stateRef = useRef(current);
  stateRef.current = current;
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const inflight = useRef<string | null>(null);
  /** reset 时递增，丢弃 reset 之前发出的请求结果 */
  const generation = useRef(0);

  const cacheRef = useRef(cache);
  cacheRef.current = cache;

  const commit = useCallback((next: InfiniteState<T>) => {
    if (cacheRef.current) infiniteCache.set(next.key, next);
    if (stateRef.current.key === next.key) stateRef.current = next;
    setState((prev) => (prev.key === next.key ? next : prev));
  }, []);

  const loadMore = useCallback(async () => {
    const s = stateRef.current;
    if (!s.hasMore || inflight.current === s.key) return;
    inflight.current = s.key;
    const gen = generation.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRef.current(s.page + 1);
      if (gen !== generation.current) return;
      commit({ key: s.key, items: [...s.items, ...res.items], page: res.page, hasMore: res.hasMore });
    } catch (err) {
      if (gen === generation.current && stateRef.current.key === s.key) setError(errorMessage(err));
    } finally {
      if (gen === generation.current) {
        if (inflight.current === s.key) inflight.current = null;
        if (stateRef.current.key === s.key) setLoading(false);
      }
    }
  }, [commit]);

  const reset = useCallback(() => {
    const k = stateRef.current.key;
    infiniteCache.delete(k);
    generation.current++;
    inflight.current = null;
    setLoading(false);
    const empty: InfiniteState<T> = { key: k, items: [], page: 0, hasMore: true };
    stateRef.current = empty;
    setState(empty);
    setError(null);
  }, []);

  const updateItems = useCallback(
    (fn: (items: T[]) => T[]) => commit({ ...stateRef.current, items: fn(stateRef.current.items) }),
    [commit],
  );

  return {
    items: current.items,
    hasMore: current.hasMore,
    loaded: current.page > 0,
    loading,
    error,
    loadMore,
    reset,
    updateItems,
  };
}

/** 每秒刷新的倒计时，返回剩余毫秒数 */
export function useCountdown(deadline: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  return deadline ? Math.max(0, new Date(deadline).getTime() - now) : 0;
}
