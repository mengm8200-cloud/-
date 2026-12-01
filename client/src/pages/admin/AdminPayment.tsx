import { useRef, useState } from 'react';
import { api, assetUrl, errorMessage } from '../../api';
import { confirmDialog, ErrorState, PageLoading, Spinner, toast } from '../../components/Feedback';
import { Icon } from '../../components/Icon';
import { ZoomImage } from '../../components/Images';
import { NavBar } from '../../components/Layout';
import { useAsync } from '../../hooks';
import type { PaymentMethodInfo } from '../../types';
import { prepareImage } from '../../utils';

export default function AdminPayment() {
  const { data: methods, setData, error, reload } = useAsync(() => api.admin.paymentSettings(), []);

  return (
    <div className="page admin-payment">
      <NavBar title="收款码设置" />
      <p className="notice">
        上传你的微信 / 支付宝收款码，买家付款时会看到并扫码支付。请上传清晰的原图，上传后可用另一部手机扫码测试。
      </p>
      {!methods ? (
        error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />
      ) : (
        methods.map((m) => <QrCodeCard key={m.method} info={m} onChange={setData} />)
      )}
    </div>
  );
}

function QrCodeCard({ info, onChange }: { info: PaymentMethodInfo; onChange: (list: PaymentMethodInfo[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      // 收款码保持清晰：尽量原图上传，过大时才缩放
      const image = await prepareImage(file, { maxBytes: 3 * 1024 * 1024, maxSide: 2000 });
      onChange(await api.admin.uploadQrCode(info.method, image));
      toast('收款码已更新', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const remove = async () => {
    const ok = await confirmDialog({
      title: `删除${info.name}收款码？`,
      message: '删除后买家将无法使用该方式付款',
      confirmText: '删除',
      danger: true,
    });
    if (!ok) return;
    try {
      onChange(await api.admin.deleteQrCode(info.method));
      toast('已删除');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <section className="card qr-setting">
      <div className="section-head">
        <h2 className="section-title">{info.name}</h2>
        <span className={info.qrcodeUrl ? 'pill pill--success' : 'pill pill--muted'}>{info.qrcodeUrl ? '已开启' : '未设置'}</span>
      </div>
      <div className="qr-setting__body">
        {info.qrcodeUrl ? (
          <ZoomImage className="qr-setting__image" src={assetUrl(info.qrcodeUrl)} alt={`${info.name}收款码`} />
        ) : (
          <div className="qr-setting__image qr-setting__image--empty">
            <Icon name="wallet" size={28} />
            暂未上传
          </div>
        )}
        <div className="qr-setting__actions">
          <button className="btn btn--primary btn--sm" onClick={() => inputRef.current?.click()} disabled={busy}>
            {busy ? <Spinner size={14} /> : <Icon name="plus" size={16} />} {info.qrcodeUrl ? '更换收款码' : '上传收款码'}
          </button>
          {info.qrcodeUrl && (
            <button className="btn btn--outline btn--sm" onClick={remove} disabled={busy}>
              删除
            </button>
          )}
        </div>
      </div>
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={(e) => void upload(e.target.files?.[0])} />
    </section>
  );
}
