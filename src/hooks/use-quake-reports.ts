'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FeltReport } from '@/lib/felt';

function merge(current: FeltReport[], incoming: FeltReport[]): FeltReport[] {
  const byId = new Map(current.map((r) => [r.id, r]));
  for (const r of incoming) byId.set(r.id, r);
  return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Reports and replies for one quake, kept live over the comment WebSocket.
 * Pass `initial` when the caller already has them; otherwise they are fetched.
 */
export function useQuakeReports(earthquakeId: string, initial?: FeltReport[]) {
  const [reports, setReports] = useState<FeltReport[]>(initial ?? []);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(initial ? 'ready' : 'loading');
  const loadedFor = useRef<string | null>(initial ? earthquakeId : null);

  const add = useCallback((report: FeltReport) => setReports((prev) => merge(prev, [report])), []);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch(`/api/comments?earthquakeId=${encodeURIComponent(earthquakeId)}`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { comments: FeltReport[] };
      setReports((prev) => merge(prev, data.comments));
      setStatus('ready');
    } catch {
      if (!signal?.aborted) setStatus((s) => (s === 'ready' ? s : 'error'));
    }
  }, [earthquakeId]);

  // Fresh data from the parent (page refresh or another quake selected).
  useEffect(() => {
    if (!initial) return;
    setReports((prev) => (loadedFor.current === earthquakeId ? merge(prev, initial) : initial));
    loadedFor.current = earthquakeId;
    setStatus('ready');
  }, [earthquakeId, initial]);

  const hasInitial = initial !== undefined;
  useEffect(() => {
    if (hasInitial) return;
    const controller = new AbortController();
    setReports([]);
    setStatus('loading');
    void load(controller.signal);
    return () => controller.abort();
  }, [hasInitial, load]);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let closed = false;

    const connect = () => {
      const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
      socket = new WebSocket(`${scheme}://${window.location.host}/api/ws/comments/${encodeURIComponent(earthquakeId)}`);
      socket.onopen = () => {
        // Pick up anything posted while disconnected.
        if (attempts > 0) void load();
        attempts = 0;
      };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data as string) as { type: string; comment?: FeltReport };
          if (message.type === 'created' && message.comment) add(message.comment);
        } catch {
          // Keep-alive replies are not JSON.
        }
      };
      socket.onclose = () => {
        if (closed || attempts >= 6) return;
        retry = setTimeout(connect, Math.min(60_000, 2000 * 2 ** attempts++));
      };
    };
    connect();

    return () => {
      closed = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, [earthquakeId, add, load]);

  const retry = useCallback(() => {
    setStatus('loading');
    void load();
  }, [load]);

  return { reports, status, add, retry };
}
