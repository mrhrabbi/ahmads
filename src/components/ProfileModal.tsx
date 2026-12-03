import type { User } from 'firebase/auth';
import { Camera, Trash2, Upload, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { updateOwnProfile } from '../services/warehouseService';
import { BLUEPRINT_LIMITS, formatDisplayLoginId, type Language, type TeamRole } from '../types';
import { compressAvatarFile, sanitizePhotoUrl } from '../utils/avatar';
import { UserAvatar } from './UserAvatar';

interface ProfileModalProps {
  lang: Language;
  user: User;
  currentName: string;
  currentPhotoURL: string;
  role: TeamRole;
  allowedEmails: string[];
  onClose: () => void;
  onSaved: (updated: { displayName: string; photoURL: string }) => void;
}

export function ProfileModal({
  lang,
  user,
  currentName,
  currentPhotoURL,
  role,
  allowedEmails,
  onClose,
  onSaved,
}: ProfileModalProps) {
  const isMs = lang === 'ms';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState(currentName);
  const [photoURL, setPhotoURL] = useState(() => sanitizePhotoUrl(currentPhotoURL));
  const [busy, setBusy] = useState(false);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setProcessingPhoto(true);
    try {
      const compressed = await compressAvatarFile(file);
      setPhotoURL(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process image.');
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await updateOwnProfile({
        user,
        displayName,
        photoURL,
        role,
        allowedEmails,
      });
      onSaved(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setBusy(false);
    }
  };

  const loginId = formatDisplayLoginId(user.email || '');

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl max-w-md w-full p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {isMs ? 'Kemas Kini Profil' : 'Update Profile'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">{loginId}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-900"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-4 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
            <UserAvatar
              name={displayName || loginId}
              photoURL={photoURL}
              size="lg"
              online
              showStatusDot
            />

            <div className="flex-1 min-w-0 space-y-2">
              <p className="text-xs font-medium text-slate-700">
                {isMs ? 'Foto Profil (dipapar kepada pasukan)' : 'Profile Photo (visible to team)'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={processingPhoto || busy}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg disabled:opacity-50"
                >
                  {processingPhoto ? (
                    <span>{isMs ? 'Memproses...' : 'Processing...'}</span>
                  ) : (
                    <>
                      {photoURL ? <Camera className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>
                        {photoURL
                          ? isMs
                            ? 'Tukar Foto'
                            : 'Change Photo'
                          : isMs
                            ? 'Muat Naik Foto'
                            : 'Upload Photo'}
                      </span>
                    </>
                  )}
                </button>

                {photoURL && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPhotoURL('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isMs ? 'Buang' : 'Remove'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-display-name"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              {isMs ? 'Nama Paparan' : 'Display Name'}
            </label>
            <input
              id="profile-display-name"
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.userNameMax}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={isMs ? 'Nama penuh...' : 'Full name...'}
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {errorMsg && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-lg">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
            >
              {isMs ? 'Batal' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={busy || processingPhoto}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {busy
                ? isMs
                  ? 'Menyimpan...'
                  : 'Saving...'
                : isMs
                  ? 'Simpan Profil'
                  : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
