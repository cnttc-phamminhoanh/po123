import { useEffect, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { changePassword, updateProfile } from '../../lib/auth';
import type { AuthUser } from '../../lib/auth';
import { useT } from '../../i18n';
import { storageErrorText } from '../utils/error';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../ui/dialog';

interface MyAccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: AuthUser | null;
  onUpdated: (user: AuthUser) => void;
}

const MyAccountDialog = ({
  open,
  onOpenChange,
  user,
  onUpdated,
}: MyAccountDialogProps) => {
  const t = useT();
  const [displayName, setDisplayName] = useState<string>('');
  const [nameBusy, setNameBusy] = useState<boolean>(false);
  const [nameError, setNameError] = useState<string>('');

  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const isExternal = Boolean(user && !user.empNo);
  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const tooShort = newPassword.length > 0 && newPassword.length < 8;

  useEffect(() => {
    if (!open) {
      setDisplayName('');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
      setNameError('');
      setBusy(false);
      setNameBusy(false);
    }
  }, [open]);

  useEffect(() => {
    setDisplayName(user?.empName ?? '');
    setNameError('');
  }, [user?.empName, open]);

  const handleSaveName = async () => {
    if (nameBusy || displayName.trim().length < 2) return;
    setNameBusy(true);
    setNameError('');
    try {
      const result = await updateProfile(displayName.trim());
      onUpdated(result.user);
      toast.success(t('nameSaved'));
    } catch (reason) {
      setNameError(storageErrorText(reason, t('nameSaveFailed')));
    } finally {
      setNameBusy(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || mismatch || newPassword.length < 8) return;
    setBusy(true);
    setError('');
    try {
      await changePassword(currentPassword, newPassword);
      toast.success(t('passwordChanged'));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (reason) {
      setError(storageErrorText(reason, t('passwordChangeFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="po-dialog po-dialog--account"
        showCloseButton={false}
      >
        <DialogTitle asChild>
          <div className="po-dialog-head">
            <h2>{t('myAccount')}</h2>
            <button
              type="button"
              className="po-dialog-x"
              aria-label={t('close')}
              onClick={() => onOpenChange(false)}
            >
              ×
            </button>
          </div>
        </DialogTitle>
        <DialogDescription className="sr-only">
          {t('myAccountHint')}
        </DialogDescription>

        <div className="account-body">
          <div className="account-identity">
            <div className="account-name">{user?.empName || user?.username || '-'}</div>
            <div className="account-sub">
              {user?.empNo ? `${user.empNo} · ` : `${user?.username ?? ''} · `}
              {isExternal ? t('externalUser') : t('roleUser')}
            </div>
          </div>

          {isExternal ? (
            <section className="account-card">
              <div className="account-card-title">{t('userNameLabel')}</div>
              <div className="account-row">
                <input
                  className="login-input"
                  placeholder={t('userNameExample')}
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  autoComplete="off"
                  maxLength={100}
                />
                <button
                  type="button"
                  className="po-btn"
                  disabled={
                    nameBusy ||
                    displayName.trim().length < 2 ||
                    displayName.trim() === (user?.empName ?? '')
                  }
                  onClick={() => void handleSaveName()}
                >
                  {nameBusy ? <Loader2 size={14} className="upload-spin" /> : null}
                  {t('saveName')}
                </button>
              </div>
              <p className="user-create-hint">{t('myNameHint')}</p>
              {nameError ? (
                <p className="login-error" role="alert">
                  {nameError}
                </p>
              ) : null}
            </section>
          ) : (
            <section className="account-card">
              <div className="account-card-title">{t('userNameLabel')}</div>
              <p className="user-create-hint">{t('employeeNameLocked')}</p>
            </section>
          )}

          <form className="account-card" onSubmit={handleSubmit}>
            <div className="account-card-title">{t('changePassword')}</div>
            <label className="user-field">
              <span className="user-field-label">{t('currentPassword')}</span>
              <input
                className="login-input"
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
            <div className="account-grid">
              <label className="user-field">
                <span className="user-field-label">{t('newPassword')}</span>
                <input
                  className="login-input"
                  type="password"
                  placeholder={t('passwordMinHint')}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
                <span
                  className={
                    tooShort
                      ? 'user-field-note user-field-note--error'
                      : 'user-field-note'
                  }
                >
                  {tooShort ? t('passwordMinError') : t('passwordMinHint')}
                </span>
              </label>
              <label className="user-field">
                <span className="user-field-label">{t('confirmPassword')}</span>
                <input
                  className="login-input"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
                {mismatch ? (
                  <span className="user-field-note user-field-note--error">
                    {t('passwordMismatch')}
                  </span>
                ) : null}
              </label>
            </div>
            <p className="user-create-hint">{t('changePasswordHint')}</p>
            {error ? (
              <p className="login-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="login-actions">
              <button
                type="submit"
                className="po-btn po-btn--primary"
                disabled={
                  busy ||
                  !currentPassword ||
                  newPassword.length < 8 ||
                  mismatch ||
                  !confirmPassword
                }
              >
                {busy ? <Loader2 size={14} className="upload-spin" /> : null}
                {t('savePassword')}
              </button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default MyAccountDialog;
