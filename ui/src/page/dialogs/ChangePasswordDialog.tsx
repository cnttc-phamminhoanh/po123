import { useEffect, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { changePassword } from '../../lib/auth';
import { useT } from '../../i18n';
import { storageErrorText } from '../utils/error';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../ui/dialog';

interface ChangePasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ChangePasswordDialog = ({
  open,
  onOpenChange,
}: ChangePasswordDialogProps) => {
  const t = useT();
  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (!open) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
      setBusy(false);
    }
  }, [open]);

  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const tooShort = newPassword.length > 0 && newPassword.length < 8;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || mismatch || newPassword.length < 8) return;
    setBusy(true);
    setError('');
    try {
      await changePassword(currentPassword, newPassword);
      toast.success(t('passwordChanged'));
      onOpenChange(false);
    } catch (reason) {
      setError(storageErrorText(reason, t('passwordChangeFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="po-dialog po-dialog--login"
        showCloseButton={false}
      >
        <DialogTitle asChild>
          <div className="po-dialog-head">
            <h2>{t('changePassword')}</h2>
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
          {t('changePasswordHint')}
        </DialogDescription>

        <form className="login-form" onSubmit={handleSubmit}>
          <label className="login-field">
            <span>{t('currentPassword')}</span>
            <input
              className="login-input"
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              autoFocus
              required
            />
          </label>
          <label className="login-field">
            <span>{t('newPassword')}</span>
            <input
              className="login-input"
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          <label className="login-field">
            <span>{t('confirmPassword')}</span>
            <input
              className="login-input"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          <p className="login-hint">{t('changePasswordHint')}</p>
          {tooShort ? (
            <p className="login-error" role="alert">
              {t('passwordTooShort')}
            </p>
          ) : null}
          {mismatch ? (
            <p className="login-error" role="alert">
              {t('passwordMismatch')}
            </p>
          ) : null}
          {error ? (
            <p className="login-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="login-actions">
            <button
              type="button"
              className="po-btn"
              onClick={() => onOpenChange(false)}
              disabled={busy}
            >
              {t('close')}
            </button>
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
      </DialogContent>
    </Dialog>
  );
};

export default ChangePasswordDialog;
