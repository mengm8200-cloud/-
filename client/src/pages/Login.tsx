import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { errorMessage } from '../api';
import { toast } from '../components/Feedback';
import { NavBar } from '../components/Layout';
import { useAuth } from '../store/auth';
import { cx } from '../utils';

const DEMO = { phone: '13800138000', password: '123456' };

/** 只允许站内跳转，防止开放重定向 */
function safeRedirect(value: string | null) {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : '/mine';
}

export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirect = safeRedirect(params.get('redirect'));
  const { user, login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user && !submitting) return <Navigate to={redirect} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^1\d{10}$/.test(phone)) return toast('请输入 11 位手机号');
    if (password.length < 6) return toast('密码至少 6 位');
    setSubmitting(true);
    try {
      if (mode === 'login') await login(phone, password);
      else await register(phone, password, nickname.trim() || undefined);
      toast(mode === 'login' ? '登录成功' : '注册成功', 'success');
      navigate(redirect, { replace: true });
    } catch (err) {
      toast(errorMessage(err), 'error');
      setSubmitting(false);
    }
  };

  return (
    <div className="page login">
      <NavBar transparent />
      <div className="login__hero">
        <img src="/icon.svg" alt="" className="login__logo" />
        <h1>欢迎来到拾光商城</h1>
        <p>好物优选 · 品质生活</p>
      </div>

      <form className="card login__form" onSubmit={submit}>
        <div className="login__tabs" role="tablist">
          {(['login', 'register'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className={cx('login__tab', mode === m && 'is-active')}
              onClick={() => setMode(m)}
            >
              {m === 'login' ? '密码登录' : '注册账号'}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="field__label">手机号</span>
          <input
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            maxLength={11}
            placeholder="请输入手机号"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
          />
        </label>
        <label className="field">
          <span className="field__label">密码</span>
          <input
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            maxLength={32}
            placeholder={mode === 'login' ? '请输入密码' : '设置 6-32 位密码'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {mode === 'register' && (
          <label className="field">
            <span className="field__label">昵称</span>
            <input maxLength={20} placeholder="选填" value={nickname} onChange={(e) => setNickname(e.target.value)} />
          </label>
        )}
        <button className="btn btn--primary btn--block btn--lg" disabled={submitting}>
          {submitting ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录'}
        </button>
        {mode === 'login' && (
          <button
            type="button"
            className="login__demo"
            onClick={() => {
              setPhone(DEMO.phone);
              setPassword(DEMO.password);
            }}
          >
            演示账号 {DEMO.phone} / {DEMO.password}，<u>点击填入</u>
          </button>
        )}
      </form>
    </div>
  );
}
