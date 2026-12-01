import { useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api, type ProductSort } from '../api';
import { Empty, ErrorState, PageLoading } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { LoadMore } from '../components/Layout';
import { ProductRow } from '../components/Product';
import { SortBar } from '../components/SortBar';
import { useAsync, useInfinite } from '../hooks';
import { cx } from '../utils';

export default function Category() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: categories, error, reload } = useAsync(() => api.categories(), []);
  const activeId = Number(params.get('id')) || categories?.[0]?.id;
  const sort = (params.get('sort') as ProductSort | null) ?? 'default';

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => next.set(k, v));
    setParams(next, { replace: true });
  };

  return (
    <div className="category-page">
      <header className="category-page__header">
        <button className="search-entry search-entry--gray" onClick={() => navigate('/search')}>
          <Icon name="search" size={18} />
          <span>搜索商品</span>
        </button>
      </header>
      {!categories ? (
        error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />
      ) : (
        <div className="category-page__body">
          <aside className="category-page__aside">
            {categories.map((c) => (
              <button
                key={c.id}
                className={cx('category-page__tab', c.id === activeId && 'is-active')}
                onClick={() => update({ id: String(c.id), sort: 'default' })}
              >
                {c.name}
              </button>
            ))}
          </aside>
          <section className="category-page__content">
            {activeId && (
              <CategoryProducts key={`${activeId}-${sort}`} categoryId={activeId} sort={sort} onSort={(s) => update({ sort: s })} />
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function CategoryProducts({
  categoryId,
  sort,
  onSort,
}: {
  categoryId: number;
  sort: ProductSort;
  onSort: (sort: ProductSort) => void;
}) {
  const fetchPage = useCallback(
    (page: number) => api.products({ categoryId, sort, page, pageSize: 10 }),
    [categoryId, sort],
  );
  const list = useInfinite(`category:${categoryId}:${sort}`, fetchPage);
  return (
    <>
      <SortBar value={sort} onChange={onSort} />
      <div className="category-page__list">
        {list.items.map((p) => (
          <ProductRow key={p.id} product={p} />
        ))}
        <LoadMore
          hasMore={list.hasMore}
          loading={list.loading}
          error={list.error}
          onLoad={list.loadMore}
          isEmpty={list.loaded && list.items.length === 0}
          empty={<Empty icon="🛒" title="该分类暂无商品" />}
        />
      </div>
    </>
  );
}
