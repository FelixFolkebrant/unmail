import DOMPurify from 'dompurify';
import { type ReactNode, type SyntheticEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { Mail } from '../../shared/types';
import { api } from '../lib/api';
import { type MailPreview, previewText, trimHtmlPreview } from '../lib/mailPreview';
import { Button } from './ui';

function sanitizeMail(html: string) {
  const root = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    FORBID_TAGS: ['area', 'base', 'form', 'input', 'link', 'meta', 'select', 'template', 'textarea'],
    FORBID_ATTR: ['accesskey', 'attributionsrc', 'autofocus', 'download', 'ping', 'referrerpolicy', 'target'],
  });
  for (const link of root.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href') || '';
    if (/^(https?:\/\/|mailto:)/i.test(href)) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    } else {
      link.removeAttribute('href');
    }
  }
  return root;
}

function mailDocument(html: string, preview?: MailPreview, quotedHtml?: string | null) {
  const root = sanitizeMail(html);
  const head = root.querySelector('head');
  const body = root.querySelector('body');
  if (!head || !body?.hasChildNodes()) return null;

  const policy = root.ownerDocument.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content =
    "default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; base-uri 'none'; form-action 'none'";
  const referrer = root.ownerDocument.createElement('meta');
  referrer.name = 'referrer';
  referrer.content = 'no-referrer';
  const style = root.ownerDocument.createElement('style');
  style.textContent = `
    html { font: 15px/1.55 Arial, sans-serif; overflow-wrap: anywhere; }
    body { display: flow-root; margin: 0; }
    img, table { max-width: 100%; }
  `;
  head.prepend(policy, referrer, style);
  if (preview) {
    const original = quotedHtml ? sanitizeMail(quotedHtml).querySelector('body') : null;
    trimHtmlPreview(body, preview, original);
  }
  return `<!doctype html>${root.outerHTML}`;
}

function HtmlMail({
  document,
  className,
  sender,
  onOpenOverlay,
}: {
  document: string;
  className: string;
  sender: string;
  onOpenOverlay?: () => void;
}) {
  const observer = useRef<ResizeObserver>(null);
  const [tooWide, setTooWide] = useState(false);
  useEffect(() => () => observer.current?.disconnect(), []);

  const measure = ({ currentTarget: frame }: SyntheticEvent<HTMLIFrameElement>) => {
    observer.current?.disconnect();
    const page = frame.contentDocument;
    if (!page?.body) return;
    const body = page.body;
    const update = () => {
      const { scrollWidth, clientWidth } = page.documentElement;
      const overflows = scrollWidth > clientWidth;
      if (onOpenOverlay) setTooWide(overflows);
      const scrollbar = overflows ? 16 : 0;
      const height = Math.ceil(Math.max(body.scrollHeight, body.getBoundingClientRect().bottom)) + scrollbar;
      frame.style.height = `${Math.min(8000, Math.max(24, height))}px`;
    };
    update();
    observer.current = new ResizeObserver(update);
    observer.current.observe(body);
    observer.current.observe(page.documentElement);
  };

  const iframe = (
    <iframe
      className={`html-mail ${className}`}
      title={`Email from ${sender}`}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      srcDoc={document}
      onLoad={measure}
    />
  );
  if (!onOpenOverlay) return iframe;
  return (
    <div className={tooWide ? 'mail-fit too-wide' : 'mail-fit'}>
      {iframe}
      {tooWide && (
        <div className="mail-width-prompt">
          <span>This email is too wide for the reading pane.</span>
          <Button onClick={onOpenOverlay}>Open email in overlay</Button>
        </div>
      )}
    </div>
  );
}

type MailBodyProps = {
  message: Mail;
  originalHtml?: string | null;
  className?: string;
  plain?: (body: string) => ReactNode;
  preview?: MailPreview;
  defer?: boolean;
  onOpenOverlay?: () => void;
};

type TextMailProps = Pick<MailBodyProps, 'className' | 'plain' | 'preview'> & { body: string };

function TextMail({ body, className = '', plain, preview }: TextMailProps) {
  const text = preview ? previewText(body, preview) : body;
  return plain ? plain(text) : <p className={`mail-body ${className}`}>{text}</p>;
}

function OriginalBody({
  message,
  originalHtml,
  className = '',
  plain,
  defer,
  preview,
  onOpenOverlay,
}: MailBodyProps) {
  const [source, setSource] = useState<{
    html: string | null;
    quotedHtml: string | null;
    quotedId?: string;
  }>();
  const placeholder = useRef<HTMLDivElement>(null);
  const { accountId, id } = message;
  const quotedId = preview?.quotedHtmlId;
  useEffect(() => {
    if (originalHtml !== undefined) return;
    let active = true;
    const fetchHtml = (messageId: string) => {
      const path = `/accounts/${encodeURIComponent(accountId)}/messages/${encodeURIComponent(messageId)}/html`;
      return api<{ html: string | null }>(path)
        .then((result) => result.html)
        .catch(() => null);
    };
    const load = async () => {
      const [html, quotedHtml] = await Promise.all([fetchHtml(id), quotedId ? fetchHtml(quotedId) : null]);
      if (active) setSource({ html, quotedHtml, quotedId });
    };
    let observer: IntersectionObserver | undefined;
    if (defer && placeholder.current) {
      observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer?.disconnect();
          void load();
        },
        { root: placeholder.current.closest('.thread-scroll'), rootMargin: '240px 0px' },
      );
      observer.observe(placeholder.current);
    } else {
      void load();
    }
    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [accountId, id, quotedId, defer, originalHtml]);
  const html = originalHtml === undefined ? source?.html : originalHtml;
  const quotedHtml = source?.quotedId === quotedId ? source?.quotedHtml : null;
  const document = useMemo(
    () => (html ? mailDocument(html, preview, quotedHtml) : null),
    [html, preview, quotedHtml],
  );
  if (document) {
    return (
      <HtmlMail
        document={document}
        className={className}
        sender={message.from}
        onOpenOverlay={onOpenOverlay}
      />
    );
  }
  if (source === undefined && originalHtml === undefined) {
    const loadingBody = (
      <TextMail body={message.snippet || message.subject} plain={plain} className={className} />
    );
    return defer ? <div ref={placeholder}>{loadingBody}</div> : loadingBody;
  }
  return <TextMail body={message.body} className={className} plain={plain} preview={preview} />;
}

export function MailBody({
  message,
  originalHtml,
  className = '',
  plain,
  defer,
  preview,
  onOpenOverlay,
}: MailBodyProps) {
  if (message.bodyFormat === 'text' || (!message.bodyFormat && message.accountId === 'demo')) {
    return <TextMail body={message.body} className={className} plain={plain} preview={preview} />;
  }
  return (
    <OriginalBody
      key={`${message.accountId}/${message.id}`}
      message={message}
      originalHtml={originalHtml}
      className={className}
      plain={plain}
      defer={defer}
      preview={preview}
      onOpenOverlay={onOpenOverlay}
    />
  );
}
