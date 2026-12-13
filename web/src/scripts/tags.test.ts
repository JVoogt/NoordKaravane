// The tag loader ships inline in <head> as its raw source, so the test runs that same text against a fake page.
import { describe, expect, it } from 'vitest';
import source from './tags.js?raw';

const IDS = { gtm: 'GTM-TEST', ga: 'G-TEST', pixel: '123' };
const SCRIPTS = [
  'https://www.googletagmanager.com/gtm.js?id=GTM-TEST',
  'https://www.googletagmanager.com/gtag/js?id=G-TEST',
  'https://connect.facebook.net/en_US/fbevents.js',
];

function page(readyState = 'loading') {
  const listeners: Record<string, Array<(e?: unknown) => void>> = {};
  const timers: Array<{ fn: () => void; ms: number }> = [];
  const loaded: string[] = [];
  const on = (type: string, fn: (e?: unknown) => void) => void (listeners[type] ??= []).push(fn);
  const window: any = { addEventListener: on, setTimeout: (fn: () => void, ms: number) => void timers.push({ fn, ms }), location: { pathname: '/find-us/' } };
  const document: any = {
    readyState,
    visibilityState: 'visible',
    addEventListener: on,
    createElement: () => ({}),
    head: { appendChild: (s: { src: string; async: boolean }) => void loaded.push(s.src) },
  };
  const fire = (type: string, e?: unknown) => (listeners[type] ?? []).forEach((fn) => fn(e));
  const click = (href: string, text: string) => fire('click', { target: { closest: () => ({ getAttribute: () => href, textContent: text }) } });
  const run = (maxMs: number) => {
    for (let i = 0; i < timers.length; i++) if (timers[i].ms <= maxMs) timers[i].fn();
  };
  new Function(`${source}\nreturn installTags;`)()(window, document, IDS);
  // dataLayer holds plain objects (events) and arguments objects (gtag calls).
  const layer = () => window.dataLayer.map((x: any) => (x.event ? x : Array.from(x)));
  const pixel = () => window.fbq.queue.map((x: any) => Array.from(x));
  return { window, document, loaded, fire, click, run, layer, pixel };
}

describe('tag loader', () => {
  it('requests no third-party script while the page renders, and queues the page view', () => {
    const p = page();
    expect(p.loaded).toEqual([]);
    expect(p.layer()[0].event).toBe('gtm.js');
    expect(p.layer()[1][0]).toBe('js');
    expect(p.layer()[2]).toEqual(['config', 'G-TEST']);
    expect(p.pixel()).toEqual([['init', '123'], ['track', 'PageView']]);
  });

  // No timer is run here: the longest wait after the load event is none, so a quick visit still counts.
  it('loads all three at the load event itself, without anyone touching the page', () => {
    const p = page();
    p.fire('load');
    expect(p.loaded).toEqual(SCRIPTS);
  });

  it('still loads after a bounded wait when the load event never fires', () => {
    const p = page();
    p.run(12000);
    expect(p.loaded).toEqual(SCRIPTS);
  });

  it('loads at once when the page has already loaded', () => {
    const p = page('complete');
    expect(p.loaded).toEqual(SCRIPTS);
  });

  it.each(['pointerdown', 'touchstart', 'keydown', 'wheel'])('loads at once on %s', (type) => {
    const p = page();
    p.fire(type);
    expect(p.loaded).toEqual(SCRIPTS);
  });

  it('loads when the page is hidden, but not when it is merely reported visible', () => {
    const p = page();
    p.fire('visibilitychange');
    expect(p.loaded).toEqual([]);
    p.document.visibilityState = 'hidden';
    p.fire('visibilitychange');
    expect(p.loaded).toEqual(SCRIPTS);
  });

  it('loads each script once however many triggers fire', () => {
    const p = page();
    p.fire('keydown');
    p.fire('pointerdown');
    p.fire('load');
    p.run(12000);
    expect(p.loaded).toEqual(SCRIPTS);
  });

  it('keeps a WhatsApp click made before the scripts arrive, once in each queue, and starts the load', () => {
    const p = page();
    p.click('https://wa.me/27833349357?text=Hi', '  Book on WhatsApp  ');
    const detail = { link_text: 'Book on WhatsApp', page_path: '/find-us/' };
    expect(p.layer().filter((x: any) => x.event === 'whatsapp_click')).toEqual([{ event: 'whatsapp_click', ...detail }]);
    expect(p.layer().filter((x: any) => x[0] === 'event')).toEqual([['event', 'whatsapp_click', detail]]);
    expect(p.pixel().filter((x: any) => x[1] === 'Contact')).toEqual([['track', 'Contact', { method: 'whatsapp' }]]);
    expect(p.loaded).toEqual(SCRIPTS);
  });

  it('records a phone click as phone_click and a phone Contact', () => {
    const p = page();
    p.click('tel:+27833349357', 'Call');
    expect(p.layer().filter((x: any) => x.event === 'phone_click')).toHaveLength(1);
    expect(p.pixel().at(-1)).toEqual(['track', 'Contact', { method: 'phone' }]);
  });

  it('records nothing for any other link', () => {
    const p = page();
    p.click('/find-us/', 'Find us');
    expect(p.layer()).toHaveLength(3);
    expect(p.pixel()).toHaveLength(2);
  });

  it('hands events to the real pixel once it has taken over', () => {
    const p = page();
    const calls: unknown[][] = [];
    p.window.fbq.callMethod = (...args: unknown[]) => void calls.push(args);
    p.click('tel:+27833349357', 'Call');
    expect(calls).toEqual([['track', 'Contact', { method: 'phone' }]]);
  });
});
