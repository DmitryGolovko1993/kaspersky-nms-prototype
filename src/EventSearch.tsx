import { useLayoutEffect, useRef, useState } from 'react';
import { Search } from '@kaspersky/hexa-ui/search';
import type { EventFilters } from '../shared/types';

export interface EventSearchProps {
  filters: EventFilters;
  runId: string;
  resetToken: number;
  onChange: (query: string) => void;
  onDraftChange?: (hasDraft: boolean) => void;
}

export function EventSearch({ filters, runId, resetToken, onChange, onDraftChange }: EventSearchProps) {
  const canonical = filters.endpointSearch || '';
  const [draft, setDraft] = useState(canonical);
  const draftRef = useRef(draft);
  const canonicalRef = useRef(canonical);
  const callbackRef = useRef(onChange);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitted = useRef(new Set<string>());
  const previous = useRef({ canonical, runId, resetToken });
  canonicalRef.current = canonical;
  callbackRef.current = onChange;

  function cancelTimer() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }
  function updateDraft(value: string) {
    draftRef.current = value;
    setDraft(value);
  }
  function commit(value: string) {
    cancelTimer();
    const query = value.trim();
    if (query === canonicalRef.current.trim()) return;
    submitted.current.add(query);
    callbackRef.current(query);
  }
  function schedule(value: string) {
    updateDraft(value);
    cancelTimer();
    if (value.trim() === canonicalRef.current.trim()) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      commit(draftRef.current);
    }, 300);
  }
  function clear() {
    updateDraft('');
    commit('');
  }

  // Invalidate pending work synchronously when the owning context is replaced.
  // Acknowledging our own submitted query must not overwrite newer typing.
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { canonical, runId, resetToken };
    if (before.runId !== runId || before.resetToken !== resetToken) {
      cancelTimer();
      submitted.current.clear();
      updateDraft(canonical);
    } else if (before.canonical !== canonical && !submitted.current.delete(canonical)) {
      cancelTimer();
      submitted.current.clear();
      updateDraft(canonical);
    }
  }, [canonical, runId, resetToken]);
  useLayoutEffect(() => () => cancelTimer(), []);
  useLayoutEffect(() => { onDraftChange?.(draft.length > 0); }, [draft, onDraftChange]);

  return <Search
    className="event-endpoint-search"
    aria-label="Поиск по IP-адресу источника или назначения"
    placeholder="IP источника или назначения"
    title="Поиск по части IP-адреса источника или назначения. Enter — найти, Esc — очистить."
    autoComplete="off"
    maxLength={100}
    value={draft}
    onChange={schedule}
    onClearClick={clear}
    onPressEnter={event => {
      if (event.nativeEvent.isComposing) return;
      event.preventDefault();
      updateDraft(event.currentTarget.value);
      commit(event.currentTarget.value);
    }}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); clear(); }
    }}
  />;
}
