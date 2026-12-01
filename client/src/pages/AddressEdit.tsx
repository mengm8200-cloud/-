import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { api, errorMessage } from '../api';
import { confirmDialog, PageLoading, toast } from '../components/Feedback';
import { BottomBar, NavBar } from '../components/Layout';
import type { AddressInput } from '../types';
import { cx } from '../utils';
import { CHECKOUT_ADDRESS_KEY } from './Checkout';

const EMPTY: AddressInput = { name: '', phone: '', region: '', detail: '', isDefault: false };

export default function AddressEdit() {
  const params = useParams();
  const id = params.id ? Number(params.id) : undefined;
  const [search] = useSearchParams();
  // checkout：从结算页直接新增；select：从结算页的地址选择列表新增
  const from = search.get('from');
  const navigate = useNavigate();
  const [form, setForm] = useState<AddressInput>(EMPTY);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    api
      .address(id)
      .then(({ id: _id, ...rest }) => setForm(rest))
      .catch((err) => {
        toast(errorMessage(err), 'error');
        navigate(-1);
      })
      .finally(() => setLoading(false));
  }, [id, navigate]);

  const set = <K extends keyof AddressInput>(key: K, value: AddressInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return toast('请填写收货人');
    if (!/^1\d{10}$/.test(form.phone)) return toast('请输入 11 位手机号');
    if (form.region.trim().length < 2) return toast('请填写所在地区');
    if (form.detail.trim().length < 2) return toast('请填写详细地址');
    setSaving(true);
    try {
      const saved = id ? await api.updateAddress(id, form) : await api.createAddress(form);
      toast('已保存', 'success');
      if (!id && from) {
        // 新增后直接回到结算页并选中该地址
        try {
          sessionStorage.setItem(CHECKOUT_ADDRESS_KEY, String(saved.id));
        } catch {
          /* ignore */
        }
        navigate(from === 'select' ? -2 : -1);
      } else {
        navigate(-1);
      }
    } catch (err) {
      toast(errorMessage(err), 'error');
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!id || !(await confirmDialog({ title: '删除该地址？', confirmText: '删除', danger: true }))) return;
    try {
      await api.deleteAddress(id);
      toast('已删除');
      navigate(-1);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  if (loading) {
    return (
      <div className="page">
        <NavBar title="编辑地址" />
        <PageLoading />
      </div>
    );
  }

  return (
    <form className="page address-edit" onSubmit={submit}>
      <NavBar
        title={id ? '编辑地址' : '新增地址'}
        right={
          id ? (
            <button type="button" className="navbar__text-btn" onClick={remove}>
              删除
            </button>
          ) : undefined
        }
      />
      <section className="card form">
        <label className="field">
          <span className="field__label">收货人</span>
          <input placeholder="姓名" maxLength={20} value={form.name} onChange={(e) => set('name', e.target.value)} />
        </label>
        <label className="field">
          <span className="field__label">手机号</span>
          <input
            type="tel"
            inputMode="numeric"
            placeholder="11 位手机号"
            maxLength={11}
            value={form.phone}
            onChange={(e) => set('phone', e.target.value.replace(/\D/g, ''))}
          />
        </label>
        <label className="field">
          <span className="field__label">所在地区</span>
          <input
            placeholder="省 市 区，如：浙江省 杭州市 西湖区"
            maxLength={50}
            value={form.region}
            onChange={(e) => set('region', e.target.value)}
          />
        </label>
        <label className="field field--top">
          <span className="field__label">详细地址</span>
          <textarea
            placeholder="街道、楼牌号等"
            rows={3}
            maxLength={100}
            value={form.detail}
            onChange={(e) => set('detail', e.target.value)}
          />
        </label>
      </section>
      <section className="card form">
        <div className="field field--switch">
          <span className="field__label">设为默认地址</span>
          <button
            type="button"
            role="switch"
            aria-checked={form.isDefault}
            className={cx('switch', form.isDefault && 'is-on')}
            onClick={() => set('isDefault', !form.isDefault)}
          />
        </div>
      </section>
      <BottomBar>
        <button className="btn btn--primary btn--block btn--lg" disabled={saving}>
          {saving ? '保存中…' : '保存'}
        </button>
      </BottomBar>
    </form>
  );
}
