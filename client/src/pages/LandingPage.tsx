import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CheckCircle2, FileText, MessageSquare, Sparkles, UploadCloud } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function LandingPage() {
  const { isAuthenticated } = useAuth();
  const primary = isAuthenticated ? '/dashboard' : '/register';
  const features = [
    { icon: UploadCloud, title: 'Your PDF library', description: 'Upload and manage documents in one place. Track when each PDF is ready to explore.' },
    { icon: MessageSquare, title: 'Ask naturally', description: 'Get answers grounded in relevant passages retrieved from your document.' },
    { icon: BookOpen, title: 'Trace every source', description: 'See page-level references so you can check the evidence for yourself.' },
  ];
  return <div className="bg-white dark:bg-gray-950">
    <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] lg:gap-14">
      <div>
        <h1 className="text-[44px] font-semibold leading-[1.08] tracking-[-.045em] text-gray-900 dark:text-white sm:text-6xl">Your documents.<br/><span className="text-brand-600 dark:text-brand-400">Answers with evidence.</span></h1>
        <p className="mt-6 max-w-lg text-base leading-relaxed text-gray-600 dark:text-gray-400 sm:text-lg">Turn PDFs into conversations. Ask questions, generate summaries, and verify answers with exact page citations.</p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link to={primary} className="btn-primary px-5 py-3 text-base">{isAuthenticated ? 'Open workspace' : 'Get started'} <ArrowRight size={18}/></Link>
          {!isAuthenticated && <Link to="/login" className="btn-secondary px-5 py-3 text-base">Sign in</Link>}
        </div>
        <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-sm text-gray-500 dark:text-gray-400">
          <span className="flex items-center gap-1.5"><CheckCircle2 size={16} className="text-emerald-600"/> Page citations</span><span className="flex items-center gap-1.5"><CheckCircle2 size={16} className="text-emerald-600"/> Document summaries</span>
        </div>
      </div>

      <div className="rounded-[28px] border border-indigo-100 bg-[#f4f3ff] p-3 sm:p-6 dark:border-gray-800 dark:bg-gray-900">
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl shadow-indigo-950/5 dark:border-gray-700 dark:bg-[#181c27]">
          <div className="flex items-center justify-between gap-2 border-b p-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5"><span className="file-icon"><FileText size={19}/></span><div className="min-w-0"><p className="truncate text-sm font-semibold">Research notes.pdf</p><p className="text-xs text-gray-500">Example conversation</p></div></div>
            <span className="hidden rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 sm:inline dark:bg-emerald-900/30 dark:text-emerald-300">Ready</span>
          </div>
          <div className="space-y-5 p-4 sm:p-6">
            <div className="ml-auto max-w-[88%] rounded-xl rounded-tr-sm bg-brand-600 px-4 py-3 text-sm leading-relaxed text-white">What are the main findings?</div>
            <div className="flex items-start gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300"><Sparkles size={17}/></span>
              <div className="min-w-0"><p className="mb-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400">DocuMind</p><div className="rounded-xl rounded-tl-sm bg-gray-50 p-3.5 text-sm leading-relaxed text-gray-700 dark:bg-gray-800 dark:text-gray-200">The example study found that combining retrieval with language generation improved the relevance of document answers. The evaluation compares performance across multiple retrieval settings.</div>
                <div className="mt-2 flex flex-wrap gap-2"><span className="inline-flex items-center gap-1 rounded-md border border-brand-100 bg-brand-50 px-2 py-1 text-xs font-medium text-brand-700 dark:border-brand-900 dark:bg-brand-900/30 dark:text-brand-300"><BookOpen size={12}/> Page 3</span><span className="inline-flex items-center gap-1 rounded-md border border-brand-100 bg-brand-50 px-2 py-1 text-xs font-medium text-brand-700 dark:border-brand-900 dark:bg-brand-900/30 dark:text-brand-300"><BookOpen size={12}/> Page 5</span></div>
              </div>
            </div>
          </div>
          <div className="m-4 flex items-center justify-between rounded-xl border bg-gray-50 p-3 text-xs text-gray-400 dark:bg-gray-900"><span>Ask a question about your PDF…</span><span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white"><ArrowRight size={16}/></span></div>
        </div>
      </div>
    </section>
    <section className="border-t bg-[#f7f8fc] px-5 py-14 dark:border-gray-800 dark:bg-[#10121a] sm:px-8">
      <div className="mx-auto grid max-w-7xl gap-6 sm:grid-cols-3">
        {features.map(({icon: Icon,title,description}) => <div key={title} className="card p-6"><div className="file-icon mb-4"><Icon size={22}/></div><h2 className="section-title">{title}</h2><p className="mt-2 text-sm leading-relaxed text-gray-500 dark:text-gray-400">{description}</p></div>)}
      </div>
    </section>
    <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-gray-500 dark:text-gray-400 sm:px-8"><span>© {new Date().getFullYear()} DocuMind</span><span>Built with React, Express and Gemini</span></footer>
  </div>;
}
