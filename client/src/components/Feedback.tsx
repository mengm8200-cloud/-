import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '../utils';
import { Icon } from './Icon';

/* ---------------- Toast ---------------- */

type ToastType = 'info' | 'success' | 'error';
interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

let showToast: ((t: ToastItem) => void) | null = null;
let toastSeq = 0;

/** 轻提示，可在任意位置调用 */
export function toast(message: string, type: ToastType = 'info') {
  showToast?.({ id: ++toastSeq, message, type });
}

export function ToastHost() {
  const [item, setItem] = useState<ToastItem | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    showToast = (t) => {
      clearTimeout(timer);
      setItem(t);
      timer = setTimeout(() => setItem(null), 2000);
    };
    return () => {
      showToast = null;
      clearTimeout(timer);
    };
  }, []);
  if (!item) return null;
  return (
    <div className="toast" role="status" aria-live="polite" key={item.id}>
      {item.type !== 'info' && <Icon name={item.type === 'success' ? 'done' : 'close'} size={28} />}
      <span>{item.message}</span>
    </div>
  );
}

/* ---------------- Dialog ---------------- */

interface DialogOptions {
  title?: string;
  message?: ReactNode;
  confirmText?: string;
  /** 传 null 则不显示取消按钮 */
  cancelText?: string | null;
  danger?: boolean;
  input?: { defaultValue?: string; placeholder?: string; maxLength?: number };
}

interface DialogRequest extends DialogOptions {
  resolve: (value: string | boolean | null) => void;
}

let openDialog: ((req: DialogRequest) => void) | null = null;

export function confirmDialog(options: DialogOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (!openDialog) return resolve(window.confirm(String(options.message ?? options.title ?? '')));
    openDialog({ ...options, resolve: (v) => resolve(v === true) });
  });
}

export function promptDialog(options: DialogOptions & { input: NonNullable<DialogOptions['input']> }) {
  return new Promise<string | null>((resolve) => {
    if (!openDialog) return resolve(window.prompt(options.title ?? '', options.input.defaultValue));
    openDialog({ ...options, resolve: (v) => resolve(typeof v === 'string' ? v : null) });
  });
}

export function DialogHost() {
  const [req, setReq] = useState<DialogRequest | null>(null);
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    openDialog = (r) => {
      setValue(r.input?.defaultValue ?? '');
      setReq(r);
    };
    return () => {
      openDialog = null;
    };
  }, []);

  useEffect(() => {
    if (req?.input) inputRef.current?.focus();
    if (!req) return;
    // Esc / 安卓返回键关闭对话框
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      req.resolve(req.input ? null : false);
      setReq(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [req]);

  if (!req) return null;
  const close = (result: string | boolean | null) => {
    req.resolve(result);
    setReq(null);
  };
  const confirm = () => close(req.input ? value.trim() : true);

  return (
    <div className="mask mask--center" onClick={() => close(null)}>
      <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {req.title && <div className="dialog__title">{req.title}</div>}
        {req.message && <div className="dialog__message">{req.message}</div>}
        {req.input && (
          <input
            ref={inputRef}
            className="dialog__input"
            value={value}
            placeholder={req.input.placeholder}
            maxLength={req.input.maxLength}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && confirm()}
          />
        )}
        <div className="dialog__actions">
          {req.cancelText !== null && (
            <button className="dialog__btn" onClick={() => close(req.input ? null : false)}>
              {req.cancelText ?? '取消'}
            </button>
          )}
          <button className={cx('dialog__btn dialog__btn--primary', req.danger && 'is-danger')} onClick={confirm}>
            {req.confirmText ?? '确定'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 状态占位 ---------------- */

export function Spinner({ size = 24 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-label="加载中" />;
}

export function PageLoading() {
  return (
    <div className="page-loading">
      <Spinner size={30} />
    </div>
  );
}

export function Empty({ icon = '📭', title, desc, action }: { icon?: string; title: string; desc?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty__icon">{icon}</div>
      <div className="empty__title">{title}</div>
      {desc && <div className="empty__desc">{desc}</div>}
      {action && <div className="empty__action">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Empty
      icon="😵"
      title="加载失败"
      desc={message}
      action={
        onRetry && (
          <button className="btn btn--outline btn--sm" onClick={onRetry}>
            重新加载
          </button>
        )
      }
    />
  );
}
