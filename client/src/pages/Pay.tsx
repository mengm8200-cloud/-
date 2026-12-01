import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { api, assetUrl, errorMessage } from '../api';
import { confirmDialog, Empty, ErrorState, PageLoading, Spinner, toast } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { ImagePicker, ZoomImage } from '../components/Images';
import { BottomBar, NavBar } from '../components/Layout';
import { Price } from '../components/Product';
import { useAsync, useCountdown } from '../hooks';
import { isApp } from '../native';
import type { PayMethod } from '../types';
import { cx, formatCountdown, PAY_APP_NAME, yuan } from '../utils';

export default function Pay() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data, error, reload } = useAsync(() => Promise.all([api.order(id), api.paymentMethods()]), [id]);
  const [order, methods] = data ?? [];
  const [method, setMethod] = useState<PayMethod>();
  const [image, setImage] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const remaining = useCountdown(order?.expiresAt);

  // 默认选中第一个可用的支付方式
  useEffect(() => {
    if (methods?.length && !methods.some((m) => m.method === method)) setMethod(methods[0].method);
  }, [methods, method]);

  // 倒计时结束：刷新订单（服务端会把它自动取消）
  const expired = order?.status === 'pending_payment' && remaining === 0;
  useEffect(() => {
    if (expired) void reload();
  }, [expired, reload]);

  if (!order || !methods) {
    return (
      <div className="page">
        <NavBar title="收银台" />
        {error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />}
      </div>
    );
  }
  if (order.status !== 'pending_payment') return <Navigate to={`/orders/${order.id}`} replace />;

  const current = methods.find((m) => m.method === method);

  const leave = async () => {
    const ok = await confirmDialog({
      title: '确定放弃付款吗？',
      message: `订单将为你保留 ${formatCountdown(remaining)}，超时后自动取消。如已付款，请上传截图后再离开。`,
      confirmText: '暂时离开',
      cancelText: '继续付款',
    });
    if (ok) navigate(`/orders/${order.id}`, { replace: true });
  };

  const submit = async () => {
    if (!current) return;
    if (!image) return toast('请先上传支付成功截图');
    if (!message.trim()) return toast('请填写给管理员的留言');
    setSubmitting(true);
    try {
      await api.submitPaymentProof(order.id, { method: current.method, image, message: message.trim() });
      navigate(`/pay/${order.id}/result`, { replace: true });
    } catch (err) {
      toast(errorMessage(err), 'error');
      setSubmitting(false);
      void reload();
    }
  };

  return (
    <div className="page pay">
      <NavBar title="收银台" onBack={leave} />
      <section className="pay__amount">
        <div className="pay__countdown">
          <Icon name="clock" size={14} /> 支付剩余时间 <b>{formatCountdown(remaining)}</b>
        </div>
        <Price value={order.totalAmount} size="xl" />
        <div className="pay__order-no">订单号：{order.orderNo}</div>
      </section>

      {order.rejectReason && (
        <div className="notice notice--danger">
          <b>上次提交的凭证未通过：</b>
          {order.rejectReason}。请核对后重新上传。
        </div>
      )}

      {!methods.length ? (
        <Empty icon="🧾" title="商家暂未设置收款码" desc="请联系客服，或稍后再试" />
      ) : (
        <>
          <section className="card pay-step">
            <h2 className="pay-step__title">
              <span className="pay-step__no">1</span> 扫码付款
            </h2>
            {methods.length > 1 && (
              <div className="segmented" role="tablist">
                {methods.map((m) => (
                  <button
                    key={m.method}
                    role="tab"
                    aria-selected={m.method === method}
                    className={cx('segmented__item', m.method === method && 'is-active')}
                    onClick={() => setMethod(m.method)}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            )}
            {current?.qrcodeUrl && (
              <div className="qrcode">
                <ZoomImage className="qrcode__image" src={assetUrl(current.qrcodeUrl)} alt={`${current.name}收款码`} />
                <p className="qrcode__amount">
                  请使用{PAY_APP_NAME[current.method]}扫码，付款 <b>¥{yuan(order.totalAmount)}</b>
                </p>
                {isApp ? (
                  // App 内无法直接下载图片：引导截屏后到微信 / 支付宝相册识别
                  <p className="qrcode__tip">
                    付款金额须与订单金额一致。用本机付款请先截屏，再打开{PAY_APP_NAME[current.method]}“扫一扫”，从相册选择截图识别。
                  </p>
                ) : (
                  <>
                    <p className="qrcode__tip">
                      付款金额须与订单金额一致。用本机付款可先保存收款码，再在{PAY_APP_NAME[current.method]}“扫一扫”中从相册识别。
                    </p>
                    <a className="btn btn--outline btn--sm" href={current.qrcodeUrl} download={`收款码-${current.name}.png`}>
                      保存收款码
                    </a>
                  </>
                )}
              </div>
            )}
          </section>

          <section className="card pay-step">
            <h2 className="pay-step__title">
              <span className="pay-step__no">2</span> 上传支付成功截图<small className="required">（必填）</small>
            </h2>
            <ImagePicker value={image} onChange={setImage} label="上传截图" hint="请上传显示付款金额、时间的支付成功页面截图" />
          </section>

          <section className="card pay-step">
            <h2 className="pay-step__title">
              <span className="pay-step__no">3</span> 给管理员留言<small className="required">（必填）</small>
            </h2>
            <textarea
              className="textarea"
              rows={3}
              maxLength={200}
              placeholder="如：付款人昵称、付款时间、转账备注等，方便管理员核对"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </section>

          <p className="pay__notice">提交后，管理员将在 24 小时内核对到账并确认，确认后即购买成功。</p>

          <BottomBar>
            <button
              className="btn btn--primary btn--block btn--lg"
              onClick={submit}
              disabled={submitting || !image || !message.trim()}
            >
              {submitting ? (
                <>
                  <Spinner size={18} /> 提交中…
                </>
              ) : !image ? (
                '请先上传支付截图'
              ) : !message.trim() ? (
                '请填写留言'
              ) : (
                '我已付款，提交凭证'
              )}
            </button>
          </BottomBar>
        </>
      )}
    </div>
  );
}
