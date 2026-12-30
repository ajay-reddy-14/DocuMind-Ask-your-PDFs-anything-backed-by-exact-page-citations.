import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { UploadCloud, FileText, Trash2, ArrowUpRight, AlertCircle, Loader2, X, Search } from 'lucide-react';
import { documentService } from '../services/document.service';
import type { Document } from '../types';
import { DocumentStatus } from '../components/DocumentStatus';

const MAX_SIZE_MB = 20;

function formatBytes(b: number) {
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

export function DocumentsPage() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<HTMLDivElement>(null);
  const uploading = useRef(false);
  const { hash } = useLocation();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Document['status'] | 'ALL'>('ALL');
  const filtered = documents.filter(doc =>
    (status === 'ALL' || doc.status === status) &&
    [doc.title, doc.originalFileName].some(value => value.toLowerCase().includes(query.trim().toLowerCase()))
  );

  useEffect(() => {
    if (hash === '#upload') uploadRef.current?.scrollIntoView({block: 'start'});
  }, [hash]);

  const fetchDocuments = useCallback(() => {
    return documentService.list().then(setDocuments).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    setLoading(true);
    fetchDocuments().finally(() => setLoading(false));
  }, [fetchDocuments]);

  // Poll for status updates on pending/processing documents
  useEffect(() => {
    const hasInProgress = documents.some(
      (d) => d.status === 'PENDING' || d.status === 'PROCESSING'
    );
    if (!hasInProgress) return;
    const timer = setInterval(() => fetchDocuments(), 3000);
    return () => clearInterval(timer);
  }, [documents, fetchDocuments]);

  const handleFile = async (file: File) => {
    if (uploading.current) return;
    setUploadError('');
    if (file.type !== 'application/pdf') {
      setUploadError('Only PDF files are allowed.');
      return;
    }
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      setUploadError(`File is too large. Maximum size is ${MAX_SIZE_MB} MB.`);
      return;
    }
    uploading.current = true;
    setUploadProgress(0);
    try {
      const doc = await documentService.upload(file, (pct) => setUploadProgress(pct));
      setDocuments((prev) => [doc, ...prev]);
      setUploadProgress(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
      setUploadProgress(null);
    } finally {
      uploading.current = false;
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this document? This will also delete all associated conversations.')) return;
    setDeletingId(id);
    try {
      await documentService.delete(id);
      setDocuments((prev) => prev.filter((d) => d.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="page-shell animate-fade-in">
      <div className="mb-7">
        <h1 className="page-title">Document library</h1>
        <p className="page-description">Upload, organize, and explore your PDFs.</p>
      </div>

      {error && (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-400">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />{error}
          <button aria-label="Dismiss error" onClick={() => setError('')} className="ml-auto"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div ref={uploadRef} id="upload" onDragEnter={() => setIsDragging(true)} onDragOver={e => {e.preventDefault(); setIsDragging(true);}} onDragLeave={() => setIsDragging(false)} onDrop={handleDrop}
        className={'mb-7 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-9 text-center scroll-mt-24 transition-colors ' + (isDragging ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20' : 'border-gray-300 bg-white dark:border-gray-700 dark:bg-[#181c27]')}>
        <input ref={fileInputRef} type="file" accept="application/pdf" className="hidden" onChange={handleInputChange} disabled={uploadProgress !== null}/>
        <div className="mb-4 grid h-12 w-12 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300"><UploadCloud size={24}/></div>
        <h2 className="text-base font-semibold">Drag and drop your PDF</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">PDF only, up to {MAX_SIZE_MB} MB</p>
        <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploadProgress !== null} className="btn-primary mt-4">{uploadProgress !== null ? 'Uploading…' : 'Choose a PDF'}</button>
        {uploadProgress !== null && <div className="mt-4 w-full max-w-xs">
          <div className="mb-1 flex justify-between text-xs text-gray-500"><span>Uploading…</span><span>{uploadProgress}%</span></div>
          <div role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress} className="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"><div className="h-full rounded-full bg-brand-600 transition-all" style={{width: uploadProgress + '%'}}/></div>
        </div>}
        {uploadError && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{uploadError}</p>}
      </div>

      <section className="card p-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-5 sm:px-6 dark:border-gray-800">
          <div><h2 className="section-title">Your PDFs</h2><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{loading ? 'Loading…' : documents.length + (documents.length === 1 ? ' document' : ' documents')}</p></div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <div className="relative min-w-[160px] flex-1"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/><input aria-label="Search documents" placeholder="Search PDFs…" value={query} onChange={e => setQuery(e.target.value)} className="input h-10 pl-9"/></div>
            <select aria-label="Filter by status" className="input h-10 w-auto max-w-full" value={status} onChange={e => setStatus(e.target.value as typeof status)}>
              <option value="ALL">All statuses</option><option value="PROCESSED">Ready</option><option value="PROCESSING">Processing</option><option value="PENDING">Queued</option><option value="FAILED">Failed</option>
            </select>
          </div>
        </div>
        {loading ? <div role="status" className="flex h-40 items-center justify-center gap-2 text-sm text-gray-500"><Loader2 className="h-5 w-5 animate-spin text-brand-600"/> Loading documents…</div> :
          filtered.length === 0 ? <div className="p-10 text-center"><FileText className="mx-auto mb-3 text-gray-400" size={32}/><p className="font-semibold">{documents.length === 0 ? 'No documents yet' : 'No matching documents'}</p><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{documents.length === 0 ? 'Choose a PDF above to get started.' : 'Try a different search or status.'}</p>{documents.length > 0 && <button onClick={() => {setQuery('');setStatus('ALL');}} className="btn-secondary mt-4">Clear filters</button>}</div> :
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {filtered.map(doc => <li key={doc.id} className="flex flex-wrap items-center gap-3 p-4 sm:flex-nowrap sm:px-6 sm:py-5 hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors">
              <Link to={'/documents/'+doc.id} className="flex min-w-0 flex-1 items-center gap-3">
                <div className="file-icon"><FileText size={21}/></div>
                <div className="min-w-0"><p className="truncate text-sm font-semibold">{doc.title}</p><p className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400">{formatBytes(doc.fileSize)}{doc.pageCount != null ? ' · '+doc.pageCount+' pages' : ''} · {new Date(doc.createdAt).toLocaleDateString()}</p></div>
              </Link>
              <div className="ml-auto flex shrink-0 items-center gap-2"><DocumentStatus status={doc.status}/>
                <Link aria-label={'View '+doc.title} title="View document" to={'/documents/'+doc.id} className="icon-button"><ArrowUpRight size={17}/></Link>
                <button aria-label={'Delete '+doc.title} title="Delete document" onClick={() => handleDelete(doc.id)} disabled={deletingId === doc.id} className="icon-button hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50">{deletingId === doc.id ? <Loader2 size={17} className="animate-spin"/> : <Trash2 size={17}/>}</button>
              </div>
            </li>)}
          </ul>}
      </section>
    </div>
  );
}
