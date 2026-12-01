import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { api, type ProductSort } from '../api';
import { confirmDialog, Empty } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { LoadMore, NavBar } from '../components/Layout';
import { ProductGrid } from '../components/Product';
import { SortBar } from '../components/SortBar';
import { useAsync, useInfinite } from '../hooks';
import { storage } from '../utils';

const HISTORY_KEY = 'mall.searchHistory';
const MAX_HISTORY = 10;

export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const sort = (params.get('sort') as ProductSort | null) ?? 'default';
  const showResults = !!q || params.has('sort');

  const [input, setInput] = useState(q);
  const [history, setHistory] = useState<string[]>(() => storage.getJson(HISTORY_KEY, []));
  const { data: hot } = useAsync(() => api.hotKeywords(), []);

  useEffect(() => setInput(q), [q]);

  const search = (keyword: string) => {
    const word = keyword.trim();
    if (!word) return;
    const nextHistory = [word, ...history.filter((h) => h !== word)].slice(0, MAX_HISTORY);
    setHistory(nextHistory);
    storage.setJson(HISTORY_KEY, nextHistory);
    setParams({ q: word }, { replace: showResults });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    search(input);
  };

  const clearHistory = async () => {
    if (!(await confirmDialog({ title: '清空搜索历史？', confirmText: '清空', danger: true }))) return;
    setHistory([]);
    storage.remove(HISTORY_KEY);
  };

  return (
    <div className="search-page">
      <NavBar
        title={
          <form className="search-form" onSubmit={onSubmit} role="search">
            <Icon name="search" size={16} />
            <input
              type="search"
              enterKeyHint="search"
              value={input}
              autoFocus={!showResults}
              placeholder="搜索商品名称、分类"
              maxLength={50}
              onChange={(e) => setInput(e.target.value)}
            />
          </form>
        }
        right={
          <button className="navbar__text-btn" onClick={() => search(input)}>
            搜索
          </button>
        }
      />

      {showResults ? (
        <SearchResults key={`${q}|${sort}`} q={q} sort={sort} onSort={(s) => setParams(q ? { q, sort: s } : { sort: s }, { replace: true })} />
      ) : (
        <div className="search-page__suggest">
          {history.length > 0 && (
            <section>
              <div className="section-head">
                <h2 className="section-title">搜索历史</h2>
                <button className="icon-btn" onClick={clearHistory} aria-label="清空搜索历史">
                  <Icon name="trash" size={18} />
                </button>
              </div>
              <div className="chips">
                {history.map((h) => (
                  <button key={h} className="chip" onClick={() => search(h)}>
                    {h}
                  </button>
                ))}
              </div>
            </section>
          )}
          {hot && (
            <section>
              <div className="section-head">
                <h2 className="section-title">
                  <Icon name="fire" size={16} filled className="text-primary" /> 热门搜索
                </h2>
              </div>
              <div className="chips">
                {hot.map((h, i) => (
                  <button key={h} className={i < 3 ? 'chip chip--hot' : 'chip'} onClick={() => search(h)}>
                    {h}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function SearchResults({ q, sort, onSort }: { q: string; sort: ProductSort; onSort: (s: ProductSort) => void }) {
  const fetchPage = useCallback((page: number) => api.products({ q, sort, page, pageSize: 10 }), [q, sort]);
  const list = useInfinite(`search:${q}:${sort}`, fetchPage);
  return (
    <>
      <div className="sticky-sort">
        <SortBar value={sort} onChange={onSort} />
      </div>
      <div className="search-page__results">
        <ProductGrid products={list.items} />
        <LoadMore
          hasMore={list.hasMore}
          loading={list.loading}
          error={list.error}
          onLoad={list.loadMore}
          isEmpty={list.loaded && list.items.length === 0}
          empty={<Empty icon="🔍" title={`没有找到“${q}”相关的商品`} desc="换个关键词试试吧" />}
        />
      </div>
    </>
  );
}
