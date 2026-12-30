import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Send, Loader2, AlertCircle, FileText, Trash2, ArrowLeft, BookOpen, Sparkles, ArrowUpRight } from 'lucide-react';
import { VoiceInput } from '../components/VoiceInput';
import { conversationService } from '../services/conversation.service';
import type { Conversation, Message, MessageSource } from '../types';

function SourceTag({ source }: { source: MessageSource }) {
  return <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-brand-100 bg-brand-50 px-2.5 py-1.5 text-xs font-medium text-brand-700 dark:border-brand-900 dark:bg-brand-900/30 dark:text-brand-200">
    <BookOpen size={13} className="shrink-0"/><span className="break-words">{source.documentTitle} · Page {source.pageNumber}</span>
  </span>;
}

function ChatMessage({ message }: { message: Message }) {
  const isUser = message.role === 'USER';
  return <article className={'flex items-start gap-3 '+ (isUser ? 'flex-row-reverse' : '')}>
    <div className={'grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-semibold '+(isUser ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300')}>{isUser ? 'You' : <Sparkles size={18}/>}</div>
    <div className={'flex min-w-0 max-w-[88%] flex-col gap-1.5 '+(isUser ? 'items-end' : 'items-start')}>
      <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">{isUser ? 'You' : 'DocuMind'}</span>
      <div className={'max-w-full whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-sm leading-[1.75] '+(isUser ? 'rounded-tr-sm bg-brand-600 text-white' : 'rounded-tl-sm border border-gray-200 bg-white text-gray-800 dark:border-gray-800 dark:bg-[#181c27] dark:text-gray-100')}>{message.content}</div>
      {!isUser && message.sources && message.sources.length > 0 && <div className="w-full rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-[#181c27]">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-gray-600 dark:text-gray-400"><BookOpen size={13}/> Source pages</p>
        <div className="flex flex-wrap gap-1.5">{message.sources.map((source, i) => <SourceTag key={i} source={source}/>)}</div>
      </div>}
      <span className="text-[11px] text-gray-500 dark:text-gray-400">{new Date(message.createdAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</span>
    </div>
  </article>;
}

export function ChatPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const navigate = useNavigate();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [error, setError] = useState('');

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const fetchData = useCallback(async () => {
    if (!conversationId) return;
    const [conv, msgs] = await Promise.all([
      conversationService.get(conversationId),
      conversationService.getMessages(conversationId),
    ]);
    setConversation(conv);
    setMessages(msgs);
  }, [conversationId]);

  useEffect(() => {
    setLoading(true);
    setError('');
    fetchData().catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [fetchData]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || sending || voiceBusy || !conversationId) return;
    const content = input.trim();
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    setSending(true);
    setError('');

    // Optimistically show the user message
    const tempUserMsg: Message = {
      id: `temp-${Date.now()}`,
      conversationId,
      role: 'USER',
      content,
      sources: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      const assistantMsg = await conversationService.sendMessage(conversationId, content);
      // Replace temp message + add assistant response
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempUserMsg.id);
        // The user message was persisted – get it from the response or keep the temp
        return [...withoutTemp, tempUserMsg, assistantMsg];
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send message.');
      setMessages((prev) => prev.filter((m) => m.id !== tempUserMsg.id));
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleDelete = async () => {
    if (!conversationId) return;
    if (!window.confirm('Delete this conversation?')) return;
    try {
      await conversationService.delete(conversationId);
      navigate('/dashboard');
    } catch {
      setError('Failed to delete conversation.');
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
      </div>
    );
  }

  return (
    <div className="chat-shell">
      <header className="flex items-center gap-3 border-b border-gray-200 bg-white px-3 py-4 sm:px-7 dark:border-gray-800 dark:bg-[#181c27]">
        <button onClick={() => navigate(conversation?.documentId ? '/documents/' + conversation.documentId : '/documents')} className="icon-button" aria-label="Back to document"><ArrowLeft size={19}/></button>
        <span className="file-icon hidden sm:grid"><FileText size={19}/></span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold">{conversation?.title ?? 'Chat'}</h1>
          {conversation?.document && <Link to={'/documents/'+conversation.document.id} className="mt-1 flex items-center gap-1 truncate text-xs text-gray-500 hover:text-brand-600 dark:text-gray-400 dark:hover:text-brand-300">{conversation.document.title}<ArrowUpRight size={12} className="shrink-0"/></Link>}
        </div>
        <button onClick={handleDelete} disabled={!conversation} className="icon-button hover:text-red-600 dark:hover:text-red-400 disabled:opacity-40" aria-label="Delete conversation" title="Delete conversation"><Trash2 size={18}/></button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-6 sm:px-7 sm:py-8">
        <div className="mx-auto flex min-h-full max-w-[800px] flex-col gap-6">
          {error && <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400"><AlertCircle size={17} className="shrink-0"/>{error}</div>}
          {messages.length === 0 && conversation ? <div className="flex flex-1 flex-col items-center justify-center py-7 text-center">
            <div className="mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300"><Sparkles size={28}/></div>
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Ask about your document</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-gray-500 dark:text-gray-400">Start with a question or choose one of these prompts.</p>
            <div className="mt-6 grid w-full max-w-lg gap-2 sm:grid-cols-2">
              {['Summarize this document','What are the main findings?','Explain the methodology','What are the key takeaways?'].map(prompt => <button key={prompt} className="flex items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white p-3 text-left text-sm font-medium hover:border-brand-300 hover:bg-brand-50 dark:border-gray-700 dark:bg-[#181c27] dark:hover:bg-brand-900/20" onClick={() => {setInput(prompt);textareaRef.current?.focus();}}>{prompt}<ArrowUpRight size={15} className="shrink-0 text-brand-500"/></button>)}
            </div>
          </div> : messages.map(msg => <ChatMessage key={msg.id} message={msg}/>)}
          {sending && <div role="status" className="flex items-center gap-3 text-sm text-gray-500 dark:text-gray-400"><span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40"><Loader2 size={18} className="animate-spin"/></span>Searching document and preparing an answer…</div>}
          <div ref={bottomRef}/>
        </div>
      </div>
      <div className="shrink-0 border-t border-gray-200 bg-[#f7f8fc] px-3 pb-3 pt-3 dark:border-gray-800 dark:bg-[#10121a] sm:px-7">
        <VoiceInput key={conversationId} disabled={sending || !conversation} onBusy={setVoiceBusy}
          onTranscript={text => { setInput(previous => previous.trim() ? previous.trimEnd() + ' ' + text : text); textareaRef.current?.focus(); }}/>
        <div className="mx-auto flex max-w-[800px] items-end gap-2 rounded-2xl border border-gray-200 bg-white p-2 shadow-sm focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-200 dark:border-gray-700 dark:bg-[#181c27] dark:focus-within:ring-brand-900">
          <textarea ref={textareaRef} rows={1} value={input} onChange={e => {setInput(e.target.value);e.target.style.height='auto';e.target.style.height=Math.min(e.target.scrollHeight,160)+'px';}} onKeyDown={handleKeyDown} placeholder="Ask a question about this PDF…" aria-label="Your question" disabled={sending || !conversation} className="min-h-[42px] flex-1 resize-none border-0 bg-transparent px-3 py-2.5 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus-visible:outline-none dark:text-gray-100"/>
          <button onClick={handleSend} disabled={!input.trim() || sending || voiceBusy || !conversation} className="btn-primary h-10 w-10 shrink-0 p-0" aria-label="Send message">{sending ? <Loader2 size={18} className="animate-spin"/> : <Send size={18}/>}</button>
        </div>
        <p className="mt-2 text-center text-xs text-gray-500 dark:text-gray-400">Verify important answers using the source pages. <span className="hidden sm:inline">Enter to send · Shift+Enter for a new line</span></p>
      </div>
    </div>
  );
}
