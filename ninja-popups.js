/* Ninja Popups for Blogger — runtime MVP 0.1.0
 * Self-host this file over HTTPS. Configuration is supplied by window.NINJA_POPUPS_CONFIG.
 */
(function (window, document) {
  'use strict';
  var cfg = window.NINJA_POPUPS_CONFIG;
  if (!cfg || cfg.schemaVersion !== 1 || cfg.status !== 'active') return;
  if (document.getElementById('npb-root')) return;

  var campaignId = String(cfg.campaignId || 'default');
  var trigger = cfg.trigger || { type: 'delay', value: 5, frequency: 'session', device: 'all' };
  var integrations = cfg.integrations || {};
  var endpoint = /^https:\/\//i.test(integrations.apiEndpoint || '') ? integrations.apiEndpoint : '';
  var closed = false, opened = false, timer = null, exitBound = false;
  var storagePrefix = 'npb_' + campaignId + '_';

  function safeStore(type, key, value) {
    try { window[type].setItem(storagePrefix + key, value); return true; } catch (e) { return false; }
  }
  function readStore(type, key) {
    try { return window[type].getItem(storagePrefix + key); } catch (e) { return null; }
  }
  function allowedNow() {
    var now = Date.now();
    if (trigger.startAt && now < new Date(trigger.startAt).getTime()) return false;
    if (trigger.endAt && now > new Date(trigger.endAt).getTime()) return false;
    var device = trigger.device || 'all';
    var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    if (device === 'desktop' && mobile) return false;
    if (device === 'mobile' && !mobile) return false;
    var urls = trigger.urls || [];
    if (urls.length && !urls.some(function (u) { return u && location.href.indexOf(u) !== -1; })) return false;
    var freq = trigger.frequency || 'session';
    if (freq === 'session' && readStore('sessionStorage', 'shown')) return false;
    if (freq === 'day') {
      var last = Number(readStore('localStorage', 'shownAt') || 0);
      if (last && now - last < 86400000) return false;
    }
    return true;
  }
  function chooseVariant() {
    if (!cfg.ab || !cfg.ab.enabled) return 'A';
    var saved = readStore('localStorage', 'variant');
    if (saved === 'A' || saved === 'B') return saved;
    var ratio = Math.max(1, Math.min(99, Number(cfg.ab.ratio) || 50));
    var v = Math.random() * 100 < ratio ? 'A' : 'B';
    safeStore('localStorage', 'variant', v);
    return v;
  }
  var variant = chooseVariant();
  var content = variant === 'B' && Array.isArray(cfg.contentB) ? cfg.contentB : (cfg.content || []);

  function sendEvent(eventName, extra) {
    if (!endpoint) return;
    var body = Object.assign({ event: eventName, campaignId: campaignId, variant: variant,
      page: location.href, referrer: document.referrer || '', timestamp: new Date().toISOString() }, extra || {});
    var headers = { 'Content-Type': 'application/json' };
    if (integrations.publicToken) headers.Authorization = 'Bearer ' + integrations.publicToken;
    try {
      fetch(endpoint, { method: 'POST', mode: 'cors', credentials: 'omit', headers: headers,
        body: JSON.stringify(body), keepalive: true }).catch(function () {});
    } catch (e) {}
  }
  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function elementFor(node) {
    var type = node.type, text = node.text || '', el;
    if (type === 'heading') { el = document.createElement('h2'); el.textContent = text; }
    else if (type === 'text') { el = document.createElement('p'); el.textContent = text; }
    else if (type === 'image') { el = document.createElement('img'); el.src = text; el.alt = 'Imagem da campanha'; el.loading = 'lazy'; }
    else if (type === 'divider') { el = document.createElement('hr'); }
    else if (type === 'name' || type === 'email') {
      el = document.createElement('input'); el.type = type === 'email' ? 'email' : 'text';
      el.name = type; el.placeholder = text || (type === 'email' ? 'Seu e-mail' : 'Seu nome');
      el.required = type === 'email';
    } else if (type === 'whatsapp') {
      el = document.createElement('button'); el.type = 'button'; el.className = 'npb-cta npb-whatsapp';
      el.textContent = text || 'Falar pelo WhatsApp';
      el.addEventListener('click', openWhatsApp);
    } else {
      el = document.createElement('button'); el.type = 'submit'; el.className = 'npb-cta'; el.textContent = text || 'Enviar';
    }
    return el;
  }
  function openWhatsApp() {
    var number = String(integrations.whatsappNumber || '').replace(/\D/g, '');
    if (!number) { window.alert('O WhatsApp ainda não foi configurado.'); return; }
    var msg = encodeURIComponent(integrations.whatsappMessage || 'Olá! Tenho interesse.');
    sendEvent('whatsapp_click');
    window.open('https://wa.me/' + number + '?text=' + msg, '_blank', 'noopener');
  }
  function closePopup() {
    if (closed) return;
    closed = true;
    var root = document.getElementById('npb-root');
    if (root) root.remove();
    document.removeEventListener('keydown', onKey);
  }
  function onKey(e) { if (e.key === 'Escape') closePopup(); }
  function submitLead(form) {
    sendEvent('click');
    var data = { name: form.elements.name ? form.elements.name.value.trim() : '',
      email: form.elements.email ? form.elements.email.value.trim() : '',
      consent: !!(form.elements.consent && form.elements.consent.checked),
      campaignId: campaignId, variant: variant, page: location.href };
    if (!data.consent) { window.alert('É necessário aceitar a política de privacidade para continuar.'); return; }
    if (endpoint) {
      var submit = form.querySelector('button[type="submit"]');
      if (submit) { submit.disabled = true; submit.textContent = 'Enviando…'; }
      fetch(endpoint, { method: 'POST', mode: 'cors', credentials: 'omit', headers: Object.assign({ 'Content-Type': 'application/json' }, integrations.publicToken ? { Authorization: 'Bearer ' + integrations.publicToken } : {}), body: JSON.stringify(Object.assign({ event: 'lead' }, data)) })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); window.alert('Inscrição recebida. Obrigado!'); closePopup(); })
        .catch(function () { window.alert('Não foi possível enviar agora. Tente novamente mais tarde.'); if (submit) { submit.disabled = false; submit.textContent = 'Enviar'; } });
    } else if (integrations.emailTo) {
      var subject = encodeURIComponent('Novo contato — ' + (cfg.name || 'Ninja Popups'));
      var body = encodeURIComponent('Nome: ' + data.name + '\nE-mail: ' + data.email + '\nPágina: ' + data.page + '\nConsentimento: sim');
      window.location.href = 'mailto:' + encodeURIComponent(integrations.emailTo) + '?subject=' + subject + '&body=' + body;
      closePopup();
    } else {
      window.alert('Formulário demonstrativo: configure um endpoint HTTPS ou e-mail no painel para receber contatos.');
    }
  }
  function openPopup() {
    if (opened || closed || !allowedNow()) return;
    opened = true;
    safeStore('sessionStorage', 'shown', '1');
    safeStore('localStorage', 'shownAt', String(Date.now()));
    var root = document.createElement('div'); root.id = 'npb-root';
    root.innerHTML = '<div class="npb-backdrop"><section class="npb-dialog" role="dialog" aria-modal="true" aria-label="' + escapeHTML(cfg.name || 'Oferta') + '"><button class="npb-close" type="button" aria-label="Fechar">×</button><form class="npb-form"></form></section></div>';
    var style = document.createElement('style'); style.textContent = '#npb-root{position:fixed;inset:0;z-index:2147483000;font-family:Arial,sans-serif}#npb-root *{box-sizing:border-box}#npb-root .npb-backdrop{position:absolute;inset:0;background:rgba(0,0,0,.68);display:flex;align-items:center;justify-content:center;padding:16px}#npb-root .npb-dialog{position:relative;width:min(460px,100%);max-height:92vh;overflow:auto;background:#fff;border-radius:15px;padding:28px 24px 22px;box-shadow:0 20px 65px #0005;color:#17251c}#npb-root .npb-close{position:absolute;right:10px;top:8px;border:0;background:transparent;font-size:27px;cursor:pointer;color:#59665e}#npb-root h2{font-size:25px;line-height:1.2;margin:8px 22px 12px 0}#npb-root p{font-size:15px;line-height:1.5;color:#58665d}#npb-root img{max-width:100%;height:auto;border-radius:8px}#npb-root input{display:block;width:100%;padding:12px;margin:9px 0;border:1px solid #d7e0d9;border-radius:8px;font:inherit}#npb-root .npb-cta{display:inline-block;padding:12px 18px;margin-top:10px;border:0;border-radius:8px;background:#35bf76;color:#07391e;font-weight:700;cursor:pointer}#npb-root .npb-cta:disabled{opacity:.6;cursor:wait}#npb-root .npb-consent{display:flex;gap:8px;align-items:flex-start;font-size:12px;color:#58665d;margin-top:12px}#npb-root .npb-consent input{width:auto;margin:2px 0}#npb-root .npb-consent a{color:#167444}';
    root.appendChild(style); document.body.appendChild(root);
    var form = root.querySelector('.npb-form');
    content.forEach(function (n) { form.appendChild(elementFor(n)); });
    var consent = document.createElement('label'); consent.className = 'npb-consent';
    consent.innerHTML = '<input type="checkbox" name="consent" required><span>Concordo com o uso dos meus dados para receber o contato solicitado e li a política de privacidade do site.</span>';
    form.appendChild(consent);
    var close = root.querySelector('.npb-close'); close.addEventListener('click', closePopup);
    root.querySelector('.npb-backdrop').addEventListener('click', function (e) { if (e.target.classList.contains('npb-backdrop')) closePopup(); });
    form.addEventListener('submit', function (e) { e.preventDefault(); submitLead(form); });
    document.addEventListener('keydown', onKey);
    sendEvent('impression');
    var first = form.querySelector('input'); if (first) setTimeout(function () { try { first.focus(); } catch (e) {} }, 100);
  }
  function schedule() {
    if (!allowedNow()) return;
    var type = trigger.type || 'delay', value = Math.max(0, Number(trigger.value) || 0);
    if (type === 'delay') timer = setTimeout(openPopup, value * 1000);
    else if (type === 'scroll') {
      var fired = false; window.addEventListener('scroll', function () {
        if (fired) return; var doc = document.documentElement;
        var max = doc.scrollHeight - window.innerHeight;
        var pct = max > 0 ? window.scrollY / max * 100 : 0;
        if (pct >= value) { fired = true; openPopup(); }
      }, { passive: true });
    } else if (type === 'exit') {
      if (!/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
        exitBound = true; document.addEventListener('mouseout', function (e) {
          if (e.clientY <= 0 && !e.relatedTarget && !e.toElement) openPopup();
        });
      }
    }
  }
  window.NinjaPopups = window.NinjaPopups || {};
  window.NinjaPopups.open = function (id) { if (!id || id === campaignId) openPopup(); };
  window.NinjaPopups.close = closePopup;
  schedule();
})(window, document);
