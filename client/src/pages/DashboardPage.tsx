import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, BookOpen, CheckCircle2, FileText, MessageSquare, Plus, AlertCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { documentService } from '../services/document.service';
import { conversationService } from '../services/conversation.service';
import { DocumentStatus } from '../components/DocumentStatus';
import type { Document, Conversation } from '../types';

function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(1) + ' MB' : (bytes / 1024).toFixed(1) + ' KB';
}

export function DashboardPage() {
  const { user } = useAuth();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([documentService.list(), conversationService.list()])
      .then(([docs, convs]) => {setDocuments(docs); setConversations(convs);})
      .catch(e => setError(e.message)).finally(() => setLoading(false));
  }, []);

  const ready = documents.filter(d => d.status === 'PROCESSED').length;
  const stats = [
    { label: 'Total documents', value: documents.length, icon: FileText, style: 'bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300' },
    { label: 'Ready to chat', value: ready, icon: CheckCircle2, style: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300' },
    { label: 'Conversations', value: conversations.length, icon: MessageSquare, style: 'bg-violet-50 text-violet-600 dark:bg-violet-900/30 dark:text-violet-300' },
  ];

  return <div className="page-shell animate-fade-in">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="page-title">Welcome back, {user?.name.split(' ')[0] || 'there'}</h1><p className="page-description">Manage your documents and pick up where you left off.</p></div>
      <Link to="/documents#upload" className="btn-primary"><Plus size={17}/> Upload PDF</Link>
    </div>
    {error && <div role="alert" className="mb-5 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300"><AlertCircle size={18}/>{error}</div>}

    <section className="relative mb-6 overflow-hidden rounded-2xl bg-[#252457] px-6 py-7 text-white sm:p-8">
      <div className="relative z-10 max-w-lg">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Find answers in your PDFs.</h2>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-indigo-100/80">Ask a question, get a grounded answer, and see exactly which pages support it.</p>
        <Link to={conversations[0] ? '/chat/' + conversations[0].id : '/documents'} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-brand-800 hover:bg-indigo-50">{conversations[0] ? 'Continue last chat' : 'Explore documents'}<ArrowRight size={16}/></Link>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute -right-5 -top-9 hidden h-64 w-64 rotate-12 rounded-[48px] border border-indigo-300/20 bg-indigo-400/10 sm:block"/>
      <BookOpen aria-hidden="true" className="pointer-events-none absolute right-12 top-1/2 hidden h-28 w-28 -translate-y-1/2 rotate-[-12deg] text-indigo-200/30 md:block" strokeWidth={.9}/>
    </section>

    <div className="mb-8 grid gap-4 sm:grid-cols-3" aria-busy={loading}>
      {stats.map(({label,value,icon: Icon,style}) => <div key={label} className="card flex items-center gap-4 p-5">
        <div className={'grid h-12 w-12 shrink-0 place-items-center rounded-xl ' + style}><Icon size={22}/></div>
        <div className="min-w-0"><p className="text-sm text-gray-500 dark:text-gray-400">{label}</p><p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{loading ? '—' : error ? '—' : value}</p></div>
      </div>)}
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <section className="card min-w-0 p-0 overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b border-gray-100 p-5 dark:border-gray-800"><h2 className="section-title">Recent documents</h2><Link to="/documents" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline dark:text-brand-300">View all <ArrowUpRight size={14}/></Link></div>
        {loading ? <p role="status" className="p-6 text-sm text-gray-500">Loading documents…</p> : error ? <p className="p-6 text-sm text-gray-500">Could not load documents.</p> : documents.length === 0 ? <div className="p-8 text-center"><FileText className="mx-auto mb-3 text-gray-400" size={28}/><p className="text-sm text-gray-500">No documents yet.</p><Link to="/documents#upload" className="mt-3 inline-block text-sm font-semibold text-brand-600 dark:text-brand-300">Upload your first PDF</Link></div> :
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">{documents.slice(0,5).map(doc => <li key={doc.id}><Link to={'/documents/'+doc.id} className="flex items-center gap-3 p-4 hover:bg-gray-50 dark:hover:bg-gray-800/60 sm:px-5">
          <div className="file-icon"><FileText size={20}/></div><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{doc.title}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{formatBytes(doc.fileSize)}{doc.pageCount != null ? ' · '+doc.pageCount+' pages' : ''}</p></div><DocumentStatus status={doc.status}/><ArrowUpRight size={15} className="hidden shrink-0 text-gray-400 sm:block"/>
        </Link></li>)}</ul>}
      </section>
      <section className="card min-w-0 p-0 overflow-hidden">
        <div className="flex items-center justify-between border-b border-gray-100 p-5 dark:border-gray-800"><h2 className="section-title">Recent conversations</h2><MessageSquare size={17} className="text-gray-400"/></div>
        {loading ? <p role="status" className="p-6 text-sm text-gray-500">Loading conversations…</p> : error ? <p className="p-6 text-sm text-gray-500">Could not load conversations.</p> : conversations.length === 0 ? <div className="p-8 text-center"><MessageSquare className="mx-auto mb-3 text-gray-400" size={28}/><p className="text-sm text-gray-500">Open a document to start a conversation.</p></div> :
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">{conversations.slice(0,5).map(conv => <li key={conv.id}><Link to={'/chat/'+conv.id} className="flex items-center gap-3 p-4 hover:bg-gray-50 dark:hover:bg-gray-800/60 sm:px-5">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-900/30 dark:text-violet-300"><MessageSquare size={18}/></div><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{conv.title}</p><p className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400">{conv.document?.title}</p></div><ArrowRight size={16} className="shrink-0 text-gray-400"/>
        </Link></li>)}</ul>}
      </section>
    </div>
  </div>;
}
