import { useEffect, useRef, useState } from 'react';
import { getHistoryPage } from '../services/reviewService';

const empty = { rows: [], included: null, total: 0, matching: 0, nextPage: null, status: 'loading', error: '', loadingMore: false, moreError: '' };

export function usePaginatedHistory(filters, { limit = 12, include = '' } = {}) {
  const [refresh, setRefresh] = useState(0);
  const key = JSON.stringify([filters, limit, include, refresh]);
  const [state, setState] = useState(empty);
  const request = useRef(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const [criteria, size, selected] = JSON.parse(key);
    request.current = controller;
    // Debounce text changes so typing doesn't send a request per keystroke.
    const timer = setTimeout(async () => {
      try {
        const response = await getHistoryPage(criteria, 1, size, selected, controller.signal);
        if (active) setState({ ...empty, key, status: 'ready', rows: response.data, included: response.included,
          total: response.total, matching: response.matching, nextPage: response.nextPage });
      } catch (error) {
        if (active) setState({ ...empty, key, status: 'error', error: error.message });
      } finally {
        if (request.current === controller) request.current = null;
      }
    }, criteria.query ? 250 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
      // Also cancel an outstanding "show more" request on filter changes.
      request.current?.abort();
      request.current = null;
    };
  }, [key]);

  const current = state.key === key ? state : empty;

  async function loadMore() {
    if (!current.nextPage || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState(old => ({ ...old, loadingMore: true, moreError: '' }));
    try {
      const response = await getHistoryPage(filters, current.nextPage, limit, '', controller.signal);
      if (controller.signal.aborted) return;
      setState(old => {
        if (old.key !== key) return old;
        // Concurrent additions can shift offset pages; never show an ID twice.
        const rows = [...new Map([...old.rows, ...response.data].map(row => [row._id, row])).values()];
        return { ...old, rows, total: response.total, matching: response.matching,
          nextPage: response.nextPage, loadingMore: false };
      });
    } catch (error) {
      if (!controller.signal.aborted) setState(old => old.key === key ? { ...old, loadingMore: false, moreError: error.message } : old);
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  return { ...current, loadMore, reload: () => setRefresh(old => old + 1) };
}
