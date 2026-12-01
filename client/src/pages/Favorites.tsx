import { Link } from 'react-router';
import { api, errorMessage } from '../api';
import { Empty, ErrorState, PageLoading, toast } from '../components/Feedback';
import { NavBar } from '../components/Layout';
import { ProductRow } from '../components/Product';
import { useAsync } from '../hooks';

export default function Favorites() {
  const { data: list, setData, error, reload } = useAsync(() => api.favorites(), []);

  const remove = async (productId: number) => {
    if (!list) return;
    setData(list.filter((p) => p.id !== productId));
    try {
      await api.removeFavorite(productId);
      toast('已取消收藏');
    } catch (err) {
      setData(list);
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <div className="page favorites">
      <NavBar title={`我的收藏${list?.length ? `（${list.length}）` : ''}`} />
      {!list ? (
        error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />
      ) : list.length === 0 ? (
        <Empty
          icon="💝"
          title="还没有收藏的商品"
          desc="在商品详情页点击“收藏”即可添加"
          action={
            <Link to="/" className="btn btn--outline btn--sm">
              去逛逛
            </Link>
          }
        />
      ) : (
        <div className="card favorites__list">
          {list.map((p) => (
            <ProductRow
              key={p.id}
              product={p}
              extra={
                <button
                  className="btn btn--xs btn--outline"
                  onClick={(e) => {
                    e.preventDefault();
                    void remove(p.id);
                  }}
                >
                  取消收藏
                </button>
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
