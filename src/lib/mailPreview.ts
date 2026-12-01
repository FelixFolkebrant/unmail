import type { Mail } from '../../shared/types';

const quotePrefix = /^[\t ]*(?:>[\t ]*)+/;
const replyAttribution = /^(?:On .+\d.+\bwrote\s*:|(?:Den\s+)?\d{1,2}\s+.+\bskrev\s+.+:)$/iu;
const forwardedMessage =
  /(?:^|\n)[\t >-]*(?:Begin forwarded message|Forwarded message|Vidarebefordrat meddelande)\b/i;
const outlookHeader =
  /^[\t ]*(?:From|Från):[^\n]+\n\s*(?:Sent|Skickat):[^\n]+\n\s*(?:To|Till):[^\n]+\n(?:\s*(?:Cc|Kopia):[^\n]+\n)?\s*(?:Subject|Ämne):[^\n]+\n/gim;
const forwardedSubject = /^(?:(?:re|sv):\s*)*(?:fwd?|vb):/i;
const signOff =
  /^(?:best(?: regards| wishes)?|(?:kind|warm) regards|regards|sincerely|mvh|(?:med )?vänliga? hälsning(?:ar)?|bästa hälsningar)[ ,]*$/i;
const signatureSeparator = /^-- \r?$/gm;
const clientSignature = '.gmail_signature, [data-smartmail="gmail_signature"], div[id="Signature" i]';

function normalizeQuote(text: string) {
  // Compare the words as clients reformat prefixes, separators and autolinks
  // when converting a reply between HTML and plain text.
  return text
    .normalize()
    .replace(/\r\n?/g, '\n')
    .replace(/^[\t ]*(?:>[\t ]*)+/gm, '')
    .replace(/^[\t ]*(?:_{5,}|-{5,})[\t ]*$(?=\s*(?:From|Från):|\s*\*(?:From|Från):\*)/gim, '')
    .replace(/\*((?:From|Från|Sent|Skickat|To|Till|Cc|Kopia|Subject|Ämne):)\*/gi, '$1')
    .replace(/^[\t ]*\*([^*\n]+)\*[\t ]*$/gm, '$1')
    .replace(/([\w.+%-]+@[\w.-]+)(>?)\s*<mailto:\1>/gi, '$1$2')
    .replace(/(\bwww\.[\w.-]+)\s*<https?:\/\/\1\/?>/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function indexMessageCopies(messages: readonly Mail[]) {
  const threads = new Map<string, Map<string, Mail>>();
  for (const message of messages) {
    const thread = `${message.accountId}/${message.threadId}`;
    const copies = threads.get(thread) ?? new Map<string, Mail>();
    const text = normalizeQuote(message.body);
    const previous = copies.get(text);
    if (!previous || Date.parse(message.receivedAt) < Date.parse(previous.receivedAt))
      copies.set(text, message);
    threads.set(thread, copies);
  }
  return (message: Mail, quote: string) => {
    const text = normalizeQuote(quote);
    const firstCopy = threads.get(`${message.accountId}/${message.threadId}`)?.get(text);
    if (text.length >= 20 && firstCopy && Date.parse(firstCopy.receivedAt) < Date.parse(message.receivedAt))
      return firstCopy;
  };
}

type FindEarlierCopy = (quote: string) => Mail | undefined;
export type MailPreview = {
  findEarlierCopy: FindEarlierCopy;
  quotedHtmlId?: string;
  isRepeatedSignature: (footer: string) => boolean;
};

function attributionStart(text: string) {
  const end = text.trimEnd().length;
  let start = end;
  // Reply headers can wrap the sender's name and address onto separate lines.
  for (let line = 0; line < 4 && start > 0; line++) {
    start = text.lastIndexOf('\n', start - 1) + 1;
    const header = text.slice(start, end).trim();
    if (replyAttribution.test(header.replace(/\s+/g, ' ')) && !/\n[^\S\n]*\n/.test(header)) return start;
    if (start <= 1) break;
    start--;
  }
  return null;
}

function withoutAttribution(text: string) {
  const trimmed = text.trimStart();
  let end = trimmed.indexOf('\n');
  for (let line = 0; line < 4 && end >= 0; line++) {
    const header = trimmed.slice(0, end);
    if (replyAttribution.test(header.replace(/\s+/g, ' ').trim())) return trimmed.slice(end + 1);
    if (/^[\t ]*\r?\n/.test(trimmed.slice(end + 1))) break;
    end = trimmed.indexOf('\n', end + 1);
  }
  return text;
}

function prefixedQuote(text: string, findEarlierCopy: FindEarlierCopy) {
  const lines = Array.from(text.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g), ({ 0: line, index }) => ({
    text: line.trimEnd(),
    start: index,
  }));
  let start = -1;
  for (const line of lines.reverse()) {
    if (!line.text.trim()) continue;
    if (!quotePrefix.test(line.text)) break;
    start = line.start;
  }
  if (start < 0) return null;

  const prefix = text.slice(0, start);
  const header = attributionStart(prefix);
  // Apple Mail can include the attribution in the first quoted lines.
  const quote = text.slice(start).replace(/^[\t ]*(?:>[\t ]*)+/gm, '');
  const withoutHeader = withoutAttribution(quote);

  const boundary = header ?? start;
  if (!text.slice(0, boundary).trim() || (header === null && withoutHeader === quote)) return null;
  const original = findEarlierCopy(quote) ?? findEarlierCopy(withoutHeader);
  return original ? { start: boundary, original } : null;
}

function textQuote(text: string, findEarlierCopy: FindEarlierCopy) {
  if (forwardedMessage.test(text)) return null;
  const prefixed = prefixedQuote(text, findEarlierCopy);
  if (prefixed) return prefixed;
  for (const header of text.matchAll(outlookHeader)) {
    const prefix = text.slice(0, header.index);
    const separator = prefix.match(/(?:^|\n)[\t ]*(?:_{5,}|-{5,})\s*$/);
    const start = separator?.index ?? header.index;
    if (!text.slice(0, start).trim()) continue;
    const original = findEarlierCopy(text.slice(header.index + header[0].length));
    if (original) return { start, original };
  }
  return null;
}

function safeSignatureBoundary(text: string, start: number) {
  const footer = text.slice(start);
  const lines = footer.split(/\r?\n/).filter((line) => line.trim());
  return (
    Boolean(text.slice(0, start).trim()) &&
    lines.length > 1 &&
    lines.length <= 20 &&
    footer.length <= 1600 &&
    !forwardedMessage.test(text) &&
    text.search(outlookHeader) < 0 &&
    !lines.some(
      (line) =>
        quotePrefix.test(line) ||
        replyAttribution.test(line.trim()) ||
        /^p\.?\s*(?:p\.?\s*)?s\.?(?:\s|:|$)/i.test(line.trim()),
    )
  );
}

function repeatedSignatureStart(text: string) {
  const start = Array.from(text.matchAll(/^[^\r\n]+/gm)).findLast(([line]) =>
    signOff.test(line.replace(/\s+/g, ' ').trim()),
  )?.index;
  if (start === undefined || !safeSignatureBoundary(text, start)) return null;
  return start;
}

export function indexMailPreviews(messages: readonly Mail[]) {
  const matchesEarlier = indexMessageCopies(messages);
  const signatures = new Map<string, Map<string, number>>();
  const senderKey = (message: Mail) => `${message.accountId}/${message.fromEmail.trim().toLowerCase()}`;
  for (const message of messages) {
    if (forwardedSubject.test(message.subject)) continue;
    const reply = withoutQuotedHistory(message.body, (quote) => matchesEarlier(message, quote));
    const start = repeatedSignatureStart(reply);
    if (start === null) continue;
    const footer = reply.slice(start);
    const address = message.fromEmail.trim().toLowerCase();
    const emails = footer.match(/[\w.+%-]+@[\w.-]+\.[a-z]{2,}/gi);
    if (!emails?.some((email) => email.toLowerCase() === address)) continue;
    const key = senderKey(message);
    const copies = signatures.get(key) ?? new Map<string, number>();
    const normalized = normalizeQuote(footer);
    copies.set(normalized, (copies.get(normalized) ?? 0) + 1);
    signatures.set(key, copies);
  }
  return (message: Mail): MailPreview | undefined => {
    if (forwardedSubject.test(message.subject)) return undefined;
    const findEarlierCopy: FindEarlierCopy = (quote) => matchesEarlier(message, quote);
    const quoted =
      message.bodyFormat === 'text' ? undefined : textQuote(message.body, findEarlierCopy)?.original;
    return {
      findEarlierCopy,
      quotedHtmlId: quoted?.bodyFormat === 'text' ? undefined : quoted?.id,
      isRepeatedSignature: (footer) =>
        (signatures.get(senderKey(message))?.get(normalizeQuote(footer)) ?? 0) >= 2,
    };
  };
}

function withoutQuotedHistory(text: string, findEarlierCopy: FindEarlierCopy) {
  const quote = textQuote(text, findEarlierCopy);
  return quote ? text.slice(0, quote.start).trimEnd() : text;
}

function signatureStart(text: string, preview: MailPreview) {
  const separator = Array.from(text.matchAll(signatureSeparator)).at(-1)?.index;
  if (separator !== undefined && safeSignatureBoundary(text, separator)) return separator;
  const signoff = repeatedSignatureStart(text);
  return signoff !== null && preview.isRepeatedSignature(text.slice(signoff)) ? signoff : null;
}

export function previewText(text: string, preview: MailPreview) {
  const reply = withoutQuotedHistory(text, preview.findEarlierCopy);
  const start = signatureStart(reply, preview);
  return start === null ? reply : reply.slice(0, start).trimEnd();
}

const mailBlock =
  'address, article, aside, blockquote, div, dl, dt, dd, footer, h1, h2, h3, h4, h5, h6, header, hr, li, ol, p, pre, section, table, td, th, tr, ul';
const clientQuote = '.gmail_quote, .gmail_quote_container, blockquote[type="cite"], [id="yahoo_quoted"]';

// Keep text offsets tied to the sanitized DOM so escaped > lines and HTML quotes
// can be folded without reconstructing any of the sender's markup.
function readMail(body: HTMLElement) {
  let text = '';
  const segments: { node: Text; start: number }[] = [];
  const quotes: { node: Element; start: number; end: number }[] = [];
  const breakLine = () => {
    if (!text.endsWith('\n')) text += '\n';
  };
  const read = (node: Node) => {
    if (node instanceof Text) {
      segments.push({ node, start: text.length });
      text += node.data;
      return;
    }
    if (!(node instanceof Element) || node.matches('style, script, template')) return;
    if (node.matches('br')) {
      text += '\n';
      return;
    }
    const block = node.matches(mailBlock);
    if (block) breakLine();
    const start = text.length;
    for (const child of node.childNodes) read(child);
    if (node.matches(clientQuote)) quotes.push({ node, start, end: text.length });
    if (block) breakLine();
  };
  for (const node of body.childNodes) read(node);
  return { text, segments, quotes };
}

function hasUnverifiedMarkup(fragment: DocumentFragment) {
  if (fragment.querySelector('img, svg, picture, audio, video, object, embed, iframe, table, style'))
    return true;
  return Array.from(fragment.querySelectorAll('a[href]')).some((link) => {
    const label = link.textContent.trim();
    const href = link.getAttribute('href') || '';
    if (href === label || href === `mailto:${label}`) return false;
    if (/^www\.[\w.-]+$/i.test(label)) {
      const target = href.replace(/^https?:\/\//i, '').replace(/\/$/, '');
      if (target === label) return false;
    }
    return true;
  });
}

function comparableHtml(root: Element) {
  const range = root.ownerDocument.createRange();
  range.selectNodeContents(root);
  const content = range.cloneContents();
  for (const node of content.childNodes) {
    if (node instanceof Text && !node.data.trim()) node.remove();
  }
  // Gmail reserializes inline CSS and can remove its signature marker when quoting.
  for (const element of content.querySelectorAll<HTMLElement>('[style]')) {
    element.setAttribute('style', element.style.cssText);
  }
  for (const signature of content.querySelectorAll('[data-smartmail="gmail_signature"]')) {
    signature.removeAttribute('data-smartmail');
  }
  return content;
}

function foldHtmlQuote(body: HTMLElement, findEarlierCopy: FindEarlierCopy, original?: HTMLElement | null) {
  const { text, segments, quotes } = readMail(body);
  if (forwardedMessage.test(text)) return false;
  const range = body.ownerDocument.createRange();
  range.selectNodeContents(body);
  const startAtText = (offset: number) => {
    const segment = segments.find(({ node, start }) => offset < start + node.length);
    if (!segment) return false;
    const outlook = segment.node.parentElement?.closest('[id$="divRplyFwdMsg"]');
    if (outlook?.previousElementSibling?.matches('hr')) range.setStartBefore(outlook.previousElementSibling);
    else range.setStart(segment.node, Math.max(0, offset - segment.start));
    return true;
  };
  const fold = () => {
    if (hasUnverifiedMarkup(range.cloneContents())) return false;
    range.deleteContents();
    return true;
  };

  for (const { node, start, end } of quotes.reverse()) {
    const prefix = text.slice(0, start);
    const header = attributionStart(prefix);
    if (!text.slice(0, header ?? start).trim() || text.slice(end).trim()) continue;
    const quote = text.slice(start, end);
    range.setStartBefore(node);
    if (header !== null) startAtText(header);
    if ((findEarlierCopy(quote) || findEarlierCopy(withoutAttribution(quote))) && fold()) return true;
    if (!original || header === null || !node.matches('blockquote.gmail_quote')) continue;
    if (!comparableHtml(node).isEqualNode(comparableHtml(original))) continue;
    const attribution = range.cloneRange();
    attribution.setEndBefore(node);
    if (hasUnverifiedMarkup(attribution.cloneContents())) continue;
    range.setEndAfter(node);
    range.deleteContents();
    return true;
  }

  const quote = textQuote(text, findEarlierCopy);
  return quote !== null && startAtText(quote.start) && fold();
}

export function trimHtmlPreview(body: HTMLElement, preview: MailPreview, original?: HTMLElement | null) {
  foldHtmlQuote(body, preview.findEarlierCopy, original);
  const signature = body.querySelector(clientSignature);
  if (
    signature &&
    !signature.closest(`blockquote, ${clientQuote}`) &&
    !signature.querySelector(clientQuote)
  ) {
    const range = body.ownerDocument.createRange();
    range.selectNodeContents(body);
    range.setEndBefore(signature);
    if (range.toString().trim()) {
      const previous = signature.previousElementSibling;
      const prefix = previous?.matches('br') ? previous.previousElementSibling : previous;
      if (prefix?.matches('.gmail_signature_prefix') && prefix.textContent.trim() === '--') prefix.remove();
      signature.remove();
      return;
    }
  }

  const { text, segments } = readMail(body);
  const start = signatureStart(text, preview);
  if (start === null) return;
  const segment = segments.find(({ node, start: offset }) => start < offset + node.length);
  if (!segment) return;
  const range = body.ownerDocument.createRange();
  range.selectNodeContents(body);
  range.setStart(segment.node, Math.max(0, start - segment.start));
  if (!hasUnverifiedMarkup(range.cloneContents())) range.deleteContents();
}
