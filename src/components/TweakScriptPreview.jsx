import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from './ui';

export default function TweakScriptPreview({ tweakId }) {
  const { t } = useTranslation();
  const codeId = useId();
  const [result, setResult] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [request, setRequest] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setExpanded(false);
    Promise.resolve().then(() => window.desktopApi?.getTweakScriptSource?.({ id: tweakId }))
      .then((response) => {
        if (!cancelled) setResult(response?.ok && typeof response.content === 'string'
          ? response : { ok: false });
      })
      .catch(() => { if (!cancelled) setResult({ ok: false }); });
    return () => { cancelled = true; };
  }, [tweakId, request]);

  const lines = result?.ok ? result.content.replace(/^\uFEFF/, '').split(/\r?\n/) : [];
  return (
    <div className="mt-4 min-w-0 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-3 py-2">
        <p className="text-xs font-semibold text-[var(--text-secondary)]">{t('tweaks.technical.scriptTitle')}</p>
        {result?.ok && lines.length > 5 ? (
          <Button variant="ghost" size="sm" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} aria-controls={codeId}
            leftIcon={expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}>
            {t(`tweaks.technical.${expanded ? 'collapseScript' : 'expandScript'}`)}
          </Button>
        ) : null}
      </div>
      {result?.ok ? (
        <pre id={codeId} className="max-h-96 overflow-auto p-3 font-mono text-xs leading-5 text-[var(--text-secondary)]" tabIndex={0} aria-label={result.fileName}>
          <code>{(expanded ? lines : lines.slice(0, 5)).join('\n')}</code>
        </pre>
      ) : (
        <div className="p-3 text-xs text-[var(--text-muted)]" role="status">
          <p>{t(`tweaks.technical.${result ? 'scriptUnavailable' : 'scriptLoading'}`)}</p>
          {result ? <Button variant="secondary" size="sm" className="mt-2" onClick={() => setRequest((value) => value + 1)}>{t('tweaks.stateCheck.retry')}</Button> : null}
        </div>
      )}
    </div>
  );
}
