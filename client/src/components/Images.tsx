import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { errorMessage, fetchBlob } from '../api';
import { cx, prepareImage } from '../utils';
import { Spinner, toast } from './Feedback';
import { Icon } from './Icon';

/** 全屏查看图片，点击任意位置关闭 */
export function ImageViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="image-viewer" role="dialog" aria-modal="true" aria-label={alt} onClick={onClose}>
      <img src={src} alt={alt} />
      <span className="image-viewer__hint">点击任意位置关闭</span>
    </div>,
    document.body,
  );
}

/** 可点击放大的图片 */
export function ZoomImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <img className={cx('zoom-image', className)} src={src} alt={alt} onClick={() => setOpen(true)} />
      {open && <ImageViewer src={src} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}

/** 需要登录才能访问的图片（支付截图）：带 token 加载，点击放大 */
export function AuthImage({ path, alt, className }: { path: string; alt: string; className?: string }) {
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | undefined;
    setUrl(undefined);
    setError(false);
    fetchBlob(path)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  if (url) return <ZoomImage src={url} alt={alt} className={className} />;
  return (
    <span className={cx('zoom-image zoom-image--placeholder', className)}>
      {error ? '图片加载失败' : <Spinner size={18} />}
    </span>
  );
}

/** 选择一张图片（选中后转为 data URL），带预览与删除 */
export function ImagePicker({
  value,
  onChange,
  label = '上传图片',
  hint,
  maxSide,
}: {
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  label?: string;
  hint?: string;
  maxSide?: number;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setLoading(true);
    try {
      onChange(await prepareImage(file, { maxSide }));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setLoading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="image-picker">
      {value ? (
        <div className="image-picker__preview">
          <ZoomImage src={value} alt="已选择的图片" />
          <button type="button" className="image-picker__remove" onClick={() => onChange(null)} aria-label="删除图片">
            <Icon name="close" size={14} strokeWidth={2.4} />
          </button>
        </div>
      ) : (
        <button type="button" className="image-picker__add" onClick={() => inputRef.current?.click()} disabled={loading}>
          {loading ? <Spinner size={22} /> : <Icon name="plus" size={28} strokeWidth={1.6} />}
          <span>{loading ? '处理中…' : label}</span>
        </button>
      )}
      {hint && <p className="image-picker__hint">{hint}</p>}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
    </div>
  );
}
