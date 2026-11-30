import DOMPurify from 'dompurify';
import { type ReactNode, type SyntheticEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { Mail } from '../../shared/types';
import { api } from '../lib/api';
import { type MailPreview, previewText, trimHtmlPreview } from '../lib/mailPreview';

function mailDocument(html: string, preview?: MailPreview) {
  const root = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    FORBID_TAGS: ['area', 'base', 'form', 'input', 'link', 'meta', 'select', 'template', 'textarea'],
    FORBID_ATTR: ['accesskey', 'attributionsrc', 'autofocus', 'download', 'ping', 'referrerpolicy', 'target'],
  });
  const head = root.querySelector('head');
  const body = root.querySelector('body');
  if (!head || !body?.hasChildNodes()) return null;

  for (const link of root.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href') || '';
    if (/^(https?:\/\/|mailto:)/i.test(href)) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    } else {
      link.removeAttribute('href');
    }
  }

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
  if (preview) trimHtmlPreview(body, preview);
  return `<!doctype html>${root.outerHTML}`;
}

function HtmlMail({ document, className, sender }: { document: string; className: string; sender: string }) {
  const observer = useRef<ResizeObserver>(null);
  useEffect(() => () => observer.current?.disconnect(), []);

  const measure = ({ currentTarget: frame }: SyntheticEvent<HTMLIFrameElement>) => {
    observer.current?.disconnect();
    const page = frame.contentDocument;
    if (!page?.body) return;
    const body = page.body;
    const update = () => {
      const scrollbar = page.documentElement.scrollWidth > page.documentElement.clientWidth ? 16 : 0;
      const height = Math.ceil(Math.max(body.scrollHeight, body.getBoundingClientRect().bottom)) + scrollbar;
      frame.style.height = `${Math.min(8000, Math.max(24, height))}px`;
    };
    update();
    observer.current = new ResizeObserver(update);
    observer.current.observe(body);
    observer.current.observe(page.documentElement);
  };

  return (
    <iframe
      className={`html-mail ${className}`}
      title={`Email from ${sender}`}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      srcDoc={document}
      onLoad={measure}
    />
  );
}

type MailBodyProps = {
  message: Mail;
  className?: string;
  plain?: (body: string) => ReactNode;
  preview?: MailPreview;
  defer?: boolean;
};

type TextMailProps = Pick<MailBodyProps, 'className' | 'plain' | 'preview'> & { body: string };

function TextMail({ body, className = '', plain, preview }: TextMailProps) {
  const text = preview ? previewText(body, preview) : body;
  return plain ? plain(text) : <p className={`mail-body ${className}`}>{text}</p>;
}

function OriginalBody({ message, className = '', plain, defer, preview }: MailBodyProps) {
  const [html, setHtml] = useState<string | null>();
  const placeholder = useRef<HTMLDivElement>(null);
  const { accountId, id } = message;
  useEffect(() => {
    let active = true;
    const load = () => {
      const path = `/accounts/${encodeURIComponent(accountId)}/messages/${encodeURIComponent(id)}/html`;
      void api<{ html: string | null }>(path)
        .then((result) => {
          if (active) setHtml(result.html);
        })
        .catch(() => {
          if (active) setHtml(null);
        });
    };
    let observer: IntersectionObserver | undefined;
    if (defer && placeholder.current) {
      observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer?.disconnect();
          load();
        },
        { root: placeholder.current.closest('.thread-scroll'), rootMargin: '240px 0px' },
      );
      observer.observe(placeholder.current);
    } else {
      load();
    }
    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [accountId, id, defer]);
  const document = useMemo(() => (html ? mailDocument(html, preview) : null), [html, preview]);
  if (document) return <HtmlMail document={document} className={className} sender={message.from} />;
  if (html === undefined) {
    const loadingBody = (
      <TextMail body={message.snippet || message.subject} plain={plain} className={className} />
    );
    return defer ? <div ref={placeholder}>{loadingBody}</div> : loadingBody;
  }
  return <TextMail body={message.body} className={className} plain={plain} preview={preview} />;
}

export function MailBody({ message, className = '', plain, defer, preview }: MailBodyProps) {
  if (message.bodyFormat === 'text' || (!message.bodyFormat && message.accountId === 'demo')) {
    return <TextMail body={message.body} className={className} plain={plain} preview={preview} />;
  }
  return (
    <OriginalBody
      key={`${message.accountId}/${message.id}`}
      message={message}
      className={className}
      plain={plain}
      defer={defer}
      preview={preview}
    />
  );
}
