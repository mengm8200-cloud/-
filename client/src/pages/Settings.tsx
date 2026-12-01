import { useNavigate } from 'react-router';
import { api, errorMessage } from '../api';
import { confirmDialog, promptDialog, toast } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { NavBar } from '../components/Layout';
import { useAuth } from '../store/auth';
import { formatTime, maskPhone } from '../utils';

export default function Settings() {
  const navigate = useNavigate();
  const { user, setUser, logout } = useAuth();
  if (!user) return null;

  const editNickname = async () => {
    const value = await promptDialog({
      title: '修改昵称',
      input: { defaultValue: user.nickname, placeholder: '1-20 个字', maxLength: 20 },
    });
    if (!value || value === user.nickname) return;
    try {
      setUser(await api.updateMe(value));
      toast('昵称已更新', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const onLogout = async () => {
    if (!(await confirmDialog({ title: '确定退出登录吗？', confirmText: '退出' }))) return;
    logout();
    navigate('/mine', { replace: true });
  };

  return (
    <div className="page settings">
      <NavBar title="设置" />
      <section className="card cells">
        <div className="cell">
          <span className="cell__label cell__label--grow">头像</span>
          <span className="avatar avatar--sm">{user.nickname.slice(0, 1)}</span>
        </div>
        <button className="cell" onClick={editNickname}>
          <span className="cell__label cell__label--grow">昵称</span>
          <span className="cell__value cell__value--right">{user.nickname}</span>
          <Icon name="right" size={16} className="cell__arrow" />
        </button>
        <div className="cell">
          <span className="cell__label cell__label--grow">手机号</span>
          <span className="cell__value cell__value--right">{maskPhone(user.phone)}</span>
        </div>
        <div className="cell">
          <span className="cell__label cell__label--grow">注册时间</span>
          <span className="cell__value cell__value--right">{formatTime(user.createdAt).slice(0, 10)}</span>
        </div>
      </section>
      <section className="card cells">
        <div className="cell">
          <span className="cell__label cell__label--grow">当前版本</span>
          <span className="cell__value cell__value--right">v1.0.0</span>
        </div>
      </section>
      <button className="btn btn--block btn--lg settings__logout" onClick={onLogout}>
        退出登录
      </button>
    </div>
  );
}
