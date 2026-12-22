import { LogOut, User } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { supabase, translateErrorIT } from '../lib/supabase';
import type { UserProfile } from '../types';
import { AppearanceSettings } from './AppearanceSettings';
import { Avatar } from './Icon';
import { Modal } from './Modal';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  isGuest: boolean;
  hasPersonalGroup?: boolean;
  onCreatePersonalGroup?: () => Promise<void>;
  onOpenPersonalGroup?: () => void;
  onUpdateName: (newName: string) => Promise<void>;
  onSignOut: () => void;
  onOpenAccount: () => void;
  onToast: (msg: string, isError?: boolean) => void;
}

export function ProfileModal({
  open,
  onClose,
  profile,
  isGuest,
  hasPersonalGroup = false,
  onCreatePersonalGroup,
  onOpenPersonalGroup,
  onUpdateName,
  onSignOut,
  onOpenAccount,
  onToast,
}: ProfileModalProps) {
  const [creatingPersonal, setCreatingPersonal] = useState(false);
  const [name, setName] = useState(profile.displayName);
  const [savingName, setSavingName] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(profile.displayName);
      setNewPassword('');
      setConfirmPassword('');
      setPwdError(null);
    }
  }, [open, profile.displayName]);

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSavingName(true);
    try {
      await onUpdateName(name.trim());
      onToast('Nome aggiornato');
    } catch (err) {
      onToast(translateErrorIT(err), true);
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    if (newPassword.length < 8) {
      setPwdError('La nuova password deve avere almeno 8 caratteri.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('Le due password non coincidono.');
      return;
    }
    setSavingPwd(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setPwdError(translateErrorIT(error));
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      onToast('Password aggiornata con successo');
    } catch (err) {
      setPwdError(translateErrorIT(err));
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <Modal
      open={open}
      title={isGuest ? 'Il tuo profilo su questo dispositivo' : 'Il tuo account'}
      onClose={onClose}
      footerBetween
      footer={
        <>
          {isGuest ? (
            <button type="button" className="btn btn-primary" onClick={onOpenAccount}>Accedi o crea account</button>
          ) : (
            <button type="button" className="btn btn-danger" onClick={onSignOut}><LogOut size={15} /> Esci</button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Chiudi
          </button>
        </>
      }
    >
      <div className="form-stack">
        <div
          className="card-subtle"
          style={{ display: 'flex', alignItems: 'center', gap: 12 }}
        >
          <Avatar name={profile.displayName} seed={profile.id} size={42} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 650, fontSize: 15 }}>{profile.displayName}</div>
            <div
              className="text-secondary"
              style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {isGuest ? 'Senza account' : profile.email}
            </div>
          </div>
        </div>

        <AppearanceSettings />

        {(onCreatePersonalGroup || onOpenPersonalGroup) && (
          <div className="card-subtle" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 650, fontSize: 14 }}>
              <User size={16} />
              <span>Gruppo personale</span>
            </div>
            <p className="text-secondary" style={{ fontSize: 13, margin: 0 }}>
              {hasPersonalGroup
                ? 'Il tuo gruppo con te stesso raccoglie le spese importate da Fideuram e, in sola lettura, le tue quote dagli altri gruppi.'
                : 'Crea un gruppo con te stesso per importare l’Excel di Fideuram e vedere automaticamente le tue quote dagli altri gruppi.'}
            </p>
            <div>
              {hasPersonalGroup && onOpenPersonalGroup ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    onClose();
                    onOpenPersonalGroup();
                  }}
                >
                  Apri gruppo personale
                </button>
              ) : onCreatePersonalGroup ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={creatingPersonal}
                  onClick={async () => {
                    setCreatingPersonal(true);
                    try {
                      await onCreatePersonalGroup();
                      onClose();
                    } catch (err) {
                      onToast(translateErrorIT(err), true);
                    } finally {
                      setCreatingPersonal(false);
                    }
                  }}
                >
                  {creatingPersonal ? 'Creazione…' : 'Crea gruppo personale'}
                </button>
              ) : null}
            </div>
          </div>
        )}

        {isGuest && <p className="field-hint">Questo browser ricorda i tuoi gruppi. Collegali a un account prima di cambiare dispositivo o cancellare i dati del sito.</p>}
        <form className="form-stack" onSubmit={handleSaveName}>
          <label className="field">
            <span className="field-label">Il tuo nome predefinito</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="input"
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingName || name.trim() === profile.displayName || !name.trim()}
              >
                {savingName ? 'Salvo…' : 'Salva'}
              </button>
            </div>
          </label>
        </form>

        {!isGuest && (
          <>
            <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '2px 0' }} />
            <form className="form-stack" onSubmit={handleChangePassword}>
              <div style={{ fontSize: 14, fontWeight: 650 }}>Cambia password</div>
              {pwdError && <div className="alert alert-error">{pwdError}</div>}
              <div className="form-row">
                <label className="field">
                  <span className="field-label">Nuova password</span>
                  <input
                    type="password"
                    className="input"
                    placeholder="Min. 8 caratteri"
                    autoComplete="new-password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Conferma</span>
                  <input
                    type="password"
                    className="input"
                    placeholder="Ripeti password"
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </label>
              </div>
              <div>
                <button
                  type="submit"
                  className="btn btn-secondary"
                  disabled={savingPwd || !newPassword}
                >
                  {savingPwd ? 'Aggiornamento…' : 'Aggiorna password'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </Modal>
  );
}
