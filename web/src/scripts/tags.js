// Third-party tags (GTM, GA4, Meta pixel), inlined in <head> by Base.astro as this file's raw text.
// The queues (dataLayer, gtag, fbq) exist at once, so nothing is lost; the three scripts are only requested after the
// page has rendered: at the load event, or sooner on an interaction or contact click. No wait after load: a quick visit
// that never touches the page must still count its page view and keep the ad attribution.
function installTags(window, document, ids) {
  var loaded = false;
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
  if (ids.ga) {
    gtag('js', new Date());
    gtag('config', ids.ga);
  }
  if (ids.pixel && !window.fbq) {
    // Meta's standard pixel stub; fbevents.js takes over the queue when it arrives.
    var n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
    if (!window._fbq) window._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    window.fbq('init', ids.pixel);
    window.fbq('track', 'PageView');
  }

  function add(src) {
    var s = document.createElement('script');
    s.async = true;
    s.src = src;
    document.head.appendChild(s);
  }
  function load() {
    if (loaded) return;
    loaded = true;
    if (ids.gtm) add('https://www.googletagmanager.com/gtm.js?id=' + ids.gtm);
    if (ids.ga) add('https://www.googletagmanager.com/gtag/js?id=' + ids.ga);
    if (ids.pixel) add('https://connect.facebook.net/en_US/fbevents.js');
  }

  // Contact clicks are the site's conversions: push one dataLayer event per WhatsApp or phone click.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    var kind = href.indexOf('wa.me/') > -1 ? 'whatsapp_click' : href.indexOf('tel:') === 0 ? 'phone_click' : null;
    if (!kind) return;
    var text = (a.textContent || '').trim().slice(0, 60);
    window.dataLayer.push({ event: kind, link_text: text, page_path: window.location.pathname });
    if (ids.ga) gtag('event', kind, { link_text: text, page_path: window.location.pathname });
    if (ids.pixel && window.fbq) window.fbq('track', 'Contact', { method: kind === 'whatsapp_click' ? 'whatsapp' : 'phone' });
    load();
  }, true);

  ['pointerdown', 'touchstart', 'keydown', 'wheel'].forEach(function (type) {
    window.addEventListener(type, load, { capture: true, passive: true, once: true });
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') load();
  });
  if (document.readyState === 'complete') load();
  else window.addEventListener('load', load);
  // A stuck image or frame must not hold the page view back for ever.
  window.setTimeout(load, 12000);
}
