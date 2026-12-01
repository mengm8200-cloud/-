import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api';
import { ErrorState, PageLoading } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Price, ProductImage, Recommend } from '../components/Product';
import { useAsync } from '../hooks';
import type { Banner, HomeData } from '../types';

/** 首页数据缓存：返回首页时先展示旧数据，避免白屏与滚动位置丢失 */
let homeCache: HomeData | undefined;

export default function Home() {
  const navigate = useNavigate();
  const { data, error, reload } = useAsync(async () => {
    homeCache = await api.home();
    return homeCache;
  }, []);
  const home = data ?? homeCache;

  return (
    <div className="home">
      <header className="home__header">
        <div className="home__brand">
          <span className="home__logo">🛍️</span>
          <span>拾光商城</span>
          <span className="home__slogan">好物优选 · 品质生活</span>
        </div>
        <button className="search-entry" onClick={() => navigate('/search')}>
          <Icon name="search" size={18} />
          <span>搜索商品，如“羽绒服”</span>
        </button>
      </header>

      {!home ? (
        error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />
      ) : (
        <>
          <BannerCarousel banners={home.banners} />

          <nav className="category-grid card">
            {home.categories.map((c) => (
              <Link key={c.id} to={`/category?id=${c.id}`} className="category-grid__item">
                <span className="category-grid__icon">{c.icon}</span>
                <span>{c.name}</span>
              </Link>
            ))}
          </nav>

          <div className="promises">
            <span><Icon name="shield" size={14} /> 正品保障</span>
            <span><Icon name="truck" size={14} /> 满 99 包邮</span>
            <span><Icon name="history" size={14} /> 7 天无理由</span>
            <span><Icon name="service" size={14} /> 极速售后</span>
          </div>

          <section className="card hot">
            <div className="section-head">
              <h2 className="section-title">
                <Icon name="fire" size={18} filled className="text-primary" /> 热销榜单
              </h2>
              <Link to="/search?sort=sales" className="section-more">
                查看全部 <Icon name="right" size={14} />
              </Link>
            </div>
            <div className="hot__list">
              {home.hot.map((p, i) => (
                <Link key={p.id} to={`/product/${p.id}`} className="hot__item">
                  <div className="hot__cover">
                    <ProductImage src={p.image} alt={p.title} />
                    <span className={`hot__rank hot__rank--${Math.min(i + 1, 4)}`}>{i + 1}</span>
                  </div>
                  <div className="hot__title">{p.title}</div>
                  <Price value={p.price} size="sm" />
                </Link>
              ))}
            </div>
          </section>

          <section className="card new-arrivals">
            <div className="section-head">
              <h2 className="section-title">
                <Icon name="gift" size={18} className="text-primary" /> 新品首发
              </h2>
              <Link to="/search?sort=new" className="section-more">
                更多新品 <Icon name="right" size={14} />
              </Link>
            </div>
            <div className="new-arrivals__grid">
              {home.newArrivals.slice(0, 3).map((p) => (
                <Link key={p.id} to={`/product/${p.id}`} className="new-arrivals__item">
                  <ProductImage src={p.image} alt={p.title} />
                  <div className="new-arrivals__title">{p.title}</div>
                  <Price value={p.price} size="sm" />
                </Link>
              ))}
            </div>
          </section>

          <Recommend cacheKey="home" />
        </>
      )}
    </div>
  );
}

function BannerCarousel({ banners }: { banners: Banner[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const paused = useRef(false);

  // 自动轮播
  useEffect(() => {
    if (banners.length < 2) return;
    const timer = setInterval(() => {
      const track = trackRef.current;
      if (!track || paused.current) return;
      const next = (Math.round(track.scrollLeft / track.clientWidth) + 1) % banners.length;
      track.scrollTo({ left: next * track.clientWidth, behavior: 'smooth' });
    }, 4000);
    return () => clearInterval(timer);
  }, [banners.length]);

  return (
    <div className="banner">
      <div
        className="banner__track"
        ref={trackRef}
        onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        onTouchStart={() => (paused.current = true)}
        onTouchEnd={() => (paused.current = false)}
        onMouseEnter={() => (paused.current = true)}
        onMouseLeave={() => (paused.current = false)}
      >
        {banners.map((b) => (
          <Link
            key={b.id}
            to={b.productId ? `/product/${b.productId}` : '/search'}
            className="banner__item"
            style={{ background: `linear-gradient(120deg, ${b.colors[0]}, ${b.colors[1]})` }}
          >
            <div className="banner__text">
              <div className="banner__title">{b.title}</div>
              <div className="banner__subtitle">{b.subtitle}</div>
              <span className="banner__cta">立即抢购</span>
            </div>
            <span className="banner__emoji">{b.emoji}</span>
          </Link>
        ))}
      </div>
      <div className="banner__dots">
        {banners.map((b, i) => (
          <span key={b.id} className={i === index ? 'is-active' : ''} />
        ))}
      </div>
    </div>
  );
}
