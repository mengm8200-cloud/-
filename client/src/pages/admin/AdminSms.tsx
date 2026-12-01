import { useState } from 'react';
import { api, errorMessage } from '../../api';
import { ErrorState, PageLoading, Spinner, toast } from '../../components/Feedback';
import { NavBar } from '../../components/Layout';
import { useAsync } from '../../hooks';
import type { SmsLogItem } from '../../types';
import { cx, formatTime } from '../../utils';

const STATUS_TEXT: Record<SmsLogItem['status'], string> = { sent: '已发送', failed: '失败', skipped: '未发送' };
const KIND_TEXT: Record<SmsLogItem['kind'], string> = { proof_submitted: '新付款待确认', test: '测试短信' };

export default function AdminSms() {
  const { data: sms, setData, error, reload } = useAsync(() => api.admin.smsStatus(), []);
  const [sending, setSending] = useState(false);

  if (!sms) {
    return (
      <div className="page">
        <NavBar title="短信通知" />
        {error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />}
      </div>
    );
  }

  const sendTest = async () => {
    setSending(true);
    try {
      const next = await api.admin.smsTest();
      setData(next);
      const latest = next.logs.filter((l) => l.kind === 'test').slice(0, next.recipients.length);
      const failed = latest.filter((l) => l.status !== 'sent');
      if (!failed.length) toast(sms.provider === 'console' ? '开发模式：短信内容已打印到服务器日志' : '测试短信已发送，请查收', 'success');
      else toast(`发送失败：${failed[0].error ?? '未知原因'}`, 'error');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSending(false);
    }
  };

  const enabled = sms.valid && sms.provider !== 'console';

  return (
    <div className="page admin-sms">
      <NavBar title="短信通知" />

      <section className="card">
        <div className="section-head">
          <h2 className="section-title">通知状态</h2>
          <span className={cx('pill', enabled ? 'pill--success' : 'pill--muted')}>
            {enabled ? '已开启' : sms.provider === 'console' && sms.valid ? '开发模式' : '未开启'}
          </span>
        </div>
        <p className="admin-sms__desc">买家提交付款截图后，系统会给下方手机号发短信，提醒你在 24 小时内确认收款。</p>
        <div className="cells cells--compact admin-sms__cells">
          <div className="cell">
            <span className="cell__label">短信服务</span>
            <span className="cell__value cell__value--right cell__value--wrap">{sms.label}</span>
          </div>
          <div className="cell cell--top">
            <span className="cell__label">接收号码</span>
            <span className="cell__value cell__value--right cell__value--wrap">
              {sms.recipients.length ? sms.recipients.join('、') : '无'}
              <br />
              <small className="text-muted">{sms.recipientsFromEnv ? '来自 SMS_NOTIFY_PHONES 配置' : '默认发给所有管理员账号的手机号'}</small>
            </span>
          </div>
        </div>

        {sms.missing.length > 0 && (
          <div className="notice notice--warning admin-sms__notice">
            短信配置不完整，请在服务器的 .env 文件中补充：{sms.missing.join('、')}，然后重启服务。
          </div>
        )}
        {!sms.provider && (
          <div className="notice notice--warning admin-sms__notice">
            尚未开启短信通知。请在阿里云或腾讯云开通短信服务、申请签名和模板后，在服务器的 .env 文件中填写配置并重启服务（步骤见 README「短信通知」）。
          </div>
        )}

        <button className="btn btn--outline-primary btn--block" disabled={!sms.valid || sending} onClick={sendTest}>
          {sending ? <Spinner size={16} /> : null} 发送测试短信
        </button>
      </section>

      <section className="card">
        <h2 className="section-title">最近发送记录</h2>
        {sms.logs.length === 0 ? (
          <p className="text-muted admin-sms__empty">暂无记录</p>
        ) : (
          <ul className="sms-logs">
            {sms.logs.map((log) => (
              <li key={log.id} className="sms-logs__item">
                <div className="sms-logs__row">
                  <span>
                    {KIND_TEXT[log.kind] ?? log.kind} → {log.phone}
                  </span>
                  <span className={cx('sms-logs__status', `is-${log.status}`)}>{STATUS_TEXT[log.status]}</span>
                </div>
                <div className="sms-logs__meta">
                  {formatTime(log.createdAt)}
                  {log.error && <span className="sms-logs__error">{log.error}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
