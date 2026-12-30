import { AlertCircle, Check, Clock, Loader2 } from 'lucide-react';
import type { Document } from '../types';

const statuses = {
  PROCESSED: { label: 'Ready', icon: Check, color: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' },
  PROCESSING: { label: 'Processing', icon: Loader2, color: 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' },
  PENDING: { label: 'Queued', icon: Clock, color: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' },
  FAILED: { label: 'Failed', icon: AlertCircle, color: 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300' },
} satisfies Record<Document['status'], { label: string; icon: typeof Check; color: string }>;

export function DocumentStatus({ status }: { status: Document['status'] }) {
  const {label, icon: Icon, color} = statuses[status];
  return <span className={'badge gap-1.5 whitespace-nowrap py-1 ' + color}><Icon size={13} className={status === 'PROCESSING' ? 'animate-spin' : ''}/>{label}</span>;
}
