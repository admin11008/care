import React, { useEffect, useState } from 'react';
import {
  APPS_SCRIPT_CODE,
  DEFAULT_DRIVE_FOLDER_NAME,
  DEFAULT_DRIVE_OWNER_EMAIL,
  fetchDriveConfig,
  saveDriveConfig,
  testDriveConnection,
} from '../services/googleDriveService';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HardDrive,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';

interface DriveSettingsPanelProps {
  uid: string;
}

export const DriveSettingsPanel: React.FC<DriveSettingsPanelProps> = ({ uid }) => {
  const [webAppUrl, setWebAppUrl] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [folderName, setFolderName] = useState(DEFAULT_DRIVE_FOLDER_NAME);
  const [ownerEmail, setOwnerEmail] = useState(DEFAULT_DRIVE_OWNER_EMAIL);
  const [folderUrl, setFolderUrl] = useState('');
  const [folderId, setFolderId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    fetchDriveConfig()
      .then((cfg) => {
        if (cfg) {
          setWebAppUrl(cfg.webAppUrl || '');
          setSecretKey(cfg.secretKey || '');
          setFolderName(cfg.folderName || DEFAULT_DRIVE_FOLDER_NAME);
          setOwnerEmail(cfg.ownerEmail || DEFAULT_DRIVE_OWNER_EMAIL);
          setFolderUrl(cfg.folderUrl || '');
          setFolderId(cfg.folderId || '');
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setStatus({ kind: 'err', text: 'Could not copy automatically. Select & copy the code box below.' });
    }
  };

  const handleSaveAndTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    setBusy(true);
    try {
      const url = webAppUrl.trim();
      let nextFolderId = folderId;
      let nextFolderUrl = folderUrl;

      if (url) {
        const ping = await testDriveConnection({
          webAppUrl: url,
          secretKey: secretKey.trim(),
          folderName: folderName.trim() || DEFAULT_DRIVE_FOLDER_NAME,
        });
        if (!ping.ok) {
          setStatus({ kind: 'err', text: ping.error || 'Connection test failed.' });
          return;
        }
        nextFolderId = ping.folderId || nextFolderId;
        nextFolderUrl = ping.folderUrl || nextFolderUrl;
        setFolderId(nextFolderId);
        setFolderUrl(nextFolderUrl);
      }

      await saveDriveConfig(
        {
          webAppUrl: url,
          secretKey: secretKey.trim(),
          folderName: folderName.trim() || DEFAULT_DRIVE_FOLDER_NAME,
          ownerEmail: ownerEmail.trim() || DEFAULT_DRIVE_OWNER_EMAIL,
          folderId: nextFolderId || undefined,
          folderUrl: nextFolderUrl || undefined,
        },
        uid
      );

      setStatus({
        kind: 'ok',
        text: url
          ? `Connected! All uploads will save in Google Drive folder "${folderName}" (${ownerEmail}) with Member Name.`
          : 'Drive settings saved.',
      });
    } catch (err) {
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save Google Drive config.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="care-card rounded-3xl p-8 text-center text-xs font-bold text-slate-600 flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-violet-600" />
        Loading Google Drive settings...
      </div>
    );
  }

  const isConnected = Boolean(webAppUrl.trim() && folderUrl);

  return (
    <div className="space-y-4">
      {/* Status Header */}
      <div className="care-card rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-sky-600 text-white flex items-center justify-center shadow-md shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-indigo-950">Google Drive Storage</h3>
            <p className="text-xs font-semibold text-slate-600">
              All Member photos &amp; future Care uploads save directly to{' '}
              <strong className="text-violet-700">{ownerEmail}</strong> →{' '}
              <strong className="text-emerald-700">{folderName}</strong>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isConnected ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-100 border-2 border-emerald-500 text-emerald-900 text-xs font-extrabold">
              <CheckCircle2 className="w-4 h-4" />
              Connected
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 border-2 border-amber-500 text-amber-900 text-xs font-extrabold">
              <AlertTriangle className="w-4 h-4" />
              Setup Needed
            </span>
          )}
          {folderUrl && (
            <a
              href={folderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-400 text-sky-900 text-xs font-extrabold inline-flex items-center gap-1"
            >
              Open Folder
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Config Form */}
      <form onSubmit={handleSaveAndTest} className="care-card rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] font-extrabold text-indigo-950 uppercase">
              Target Gmail Account
            </label>
            <input
              type="email"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="admin11008@gmail.com"
              className="mt-1 w-full px-3 py-2 rounded-xl bg-white border-2 border-purple-200 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label className="text-[11px] font-extrabold text-indigo-950 uppercase">
              Google Drive Folder Name
            </label>
            <input
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="Care (App)"
              className="mt-1 w-full px-3 py-2 rounded-xl bg-white border-2 border-purple-200 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
            />
          </div>
        </div>

        <div>
          <label className="text-[11px] font-extrabold text-indigo-950 uppercase">
            Apps Script Web App URL (ends with /exec) *
          </label>
          <input
            type="url"
            value={webAppUrl}
            onChange={(e) => setWebAppUrl(e.target.value)}
            placeholder="https://script.google.com/macros/s/AKfycb.../exec"
            className="mt-1 w-full px-3 py-2 rounded-xl bg-white border-2 border-purple-200 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
          />
        </div>

        <div>
          <label className="text-[11px] font-extrabold text-indigo-950 uppercase flex items-center gap-1">
            <KeyRound className="w-3.5 h-3.5 text-amber-600" />
            Secret Key (Optional — must match script&apos;s SECRET_KEY)
          </label>
          <input
            type="password"
            value={secretKey}
            onChange={(e) => setSecretKey(e.target.value)}
            placeholder="Leave empty if SECRET_KEY is empty in script"
            className="mt-1 w-full px-3 py-2 rounded-xl bg-white border-2 border-purple-200 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
          />
        </div>

        {status && (
          <div
            className={`rounded-2xl px-3.5 py-2.5 text-xs font-extrabold border-2 ${
              status.kind === 'ok'
                ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                : 'bg-rose-50 border-rose-400 text-rose-800'
            }`}
          >
            {status.text}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={busy}
            className="care-btn-primary px-5 py-2.5 rounded-xl text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            {busy ? 'Testing & Saving...' : 'Save & Test Connection'}
          </button>
          <span className="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Leaders can upload directly without logging into {ownerEmail}
          </span>
        </div>
      </form>

      {/* One-time 1-minute Setup Guide */}
      <div className="care-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-extrabold text-indigo-950">
            One-Time Setup (1 Minute — in {ownerEmail})
          </h4>
          <button
            type="button"
            onClick={handleCopyScript}
            className="px-3.5 py-2 rounded-xl bg-indigo-950 hover:bg-indigo-900 text-amber-200 border border-amber-400 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied Script!' : 'Copy Apps Script Code'}
          </button>
        </div>

        <ol className="list-decimal list-inside space-y-1.5 text-xs font-semibold text-slate-700">
          <li>
            Sign in to{' '}
            <a
              href="https://script.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-700 font-extrabold underline"
            >
              script.google.com
            </a>{' '}
            using <strong>{ownerEmail}</strong> and click <strong>New project</strong>.
          </li>
          <li>
            Delete existing code, paste the copied script above, and click <strong>Save</strong>.
          </li>
          <li>
            Click <strong>Deploy → New deployment → Web app</strong>, set{' '}
            <strong>Execute as: Me</strong> and <strong>Who has access: Anyone</strong>, then authorize.
          </li>
          <li>
            Copy the generated <strong>Web app URL</strong> (ending with <code>/exec</code>), paste it above, and click <strong>Save &amp; Test Connection</strong>!
          </li>
        </ol>

        <pre className="rounded-2xl bg-slate-950 text-emerald-200 p-3 text-[10px] leading-relaxed overflow-x-auto max-h-48 care-scroll border border-amber-400/40">
          {APPS_SCRIPT_CODE}
        </pre>
      </div>
    </div>
  );
};
