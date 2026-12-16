(() => {
  const host=location.hostname, path=location.pathname;
  if (location.protocol!=='https:' || window.top!==window || location.hash) return;
  function safeCampaign() {
    if (!location.search) return true;
    const seen = new Set();
    for (const [k,v] of new URLSearchParams(location.search)) {
      if (!/^(utm_(source|medium|campaign|content|term|id)|ref)$/.test(k) || seen.has(k)
          || !/^[\p{L}\p{N} ._~+&:-]{1,100}$/u.test(v) || /\d{9,}/.test(v)) return false;
      seen.add(k);
    }
    return seen.size>0;
  }
  if (!safeCampaign()) return;
  if (host!=='xn--80acbgye4ag1ak4a.xn--p1ai' || !/^\/articles\/[a-z0-9-]+\/?$/.test(path) || document.querySelector('#opt-settings,form,input[type=password],textarea')) return;
  const lang='ru';
  const [settingsText,question,details,deny,accept] = ({
   ru:['Настройки аналитики','Разрешить аналитику посещений?','Google Analytics 4 и Яндекс Метрика используют cookie для подсчёта просмотров. Они могут получать IP-адрес, адрес страницы с метками кампании и данные браузера. Выбор можно изменить внизу страницы.','Отказаться','Разрешить'],
   en:['Analytics settings','Allow visitor analytics?','Google Analytics 4 and Yandex Metrica use cookies to count page views and may receive your IP, page address with campaign tags and browser information. Change your choice at the bottom of the page.','Decline','Allow']
  })[lang] || [];
  if(!settingsText)return;
  const {ga,ym:id} = document.currentScript.dataset;
  if(!/^G-[A-Z0-9]{10}$/.test(ga)||!/^[1-9][0-9]{5,11}$/.test(id))return;
  const key = 'optional.analytics.v1.'+ga+'.'+id;
  let active = false, choice;
  try { choice = localStorage.getItem(key); } catch { return; }
  const settings = document.createElement('button');
  settings.id = 'opt-settings';
  settings.textContent = settingsText;
  const panel = document.createElement('aside');
  panel.id = 'opt-panel';
  panel.setAttribute('aria-label',settingsText);
  panel.innerHTML = '<strong>'+question+'</strong><p>'+details+'</p><a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google</a> · <a href="https://yandex.com/legal/confidential/" target="_blank" rel="noreferrer">Yandex</a><br>';
  (document.querySelector('footer') || document.body).append(settings);
  document.body.append(panel);
  settings.onclick = () => { panel.hidden = false; panel.querySelector('button').focus(); };
  function load(src) {
    const tag = document.createElement('script');
    tag.async = true;
    tag.referrerPolicy = 'no-referrer';
    tag.src = src;
    document.head.append(tag);
  }
  function start() {
    if (active || !safeCampaign() || location.hash) return;
    active = true;
    const url = location.origin + location.pathname + location.search;
    window.dataLayer = window.dataLayer || [];
    function gtag(){ window.dataLayer.push(arguments); }
    gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_personalization:'denied',ad_user_data:'denied'});
    gtag('js',new Date());
    gtag('config',ga,{page_location:url,page_referrer:'',allow_google_signals:false,allow_ad_personalization_signals:false});
    window.ym = function(){ (window.ym.a ||= []).push(arguments); };
    window.ym.l = Date.now();
    window.ym(+id,'init',{url,referrer:'',webvisor:false,clickmap:false,trackLinks:false,trackHash:false,accurateTrackBounce:false});
    load('https://www.googletagmanager.com/gtag/js?id='+ga);
    load('https://mc.yandex.ru/metrika/tag.js?id='+id);
  }
  function stop() {
    window['ga-disable-'+ga] = true;
    try { if (active) window.ym(+id,'destruct'); } catch {}
    for (const pair of document.cookie.split(';')) {
      const name = pair.split('=')[0].trim();
      if (/^(_ga($|_)|_ym_)/.test(name))
        for (const suffix of ['', '; Domain='+host])
          document.cookie = name+'=; Path=/; Max-Age=0'+suffix;
    }
    try {
      for (const k of Object.keys(localStorage)) {
        if (k==='_ym_uid'||k==='_ym_retryReqs'||k.startsWith('_ym'+id+'_')||k.startsWith('_ym'+id+':'))
          localStorage.removeItem(k);
      }
    } catch {}
    if (active) location.reload();
  }
  for (const [label,value] of [[deny,'no'],[accept,'yes']]) {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = () => {
      try { localStorage.setItem(key,value); } catch { if(value==='no')stop(); return; }
      panel.hidden = true;
      if (value==='yes') start(); else stop();
    };
    panel.append(button);
  }
  panel.hidden = ['yes','no'].includes(choice);
  if(choice==='yes') start();
  window.addEventListener('storage',e=>{ if ((e.key===key || !e.key) && e.newValue!=='yes') stop(); });
  window.addEventListener('pageshow',e=>{ if(e.persisted && active && localStorage.getItem(key)!=='yes') stop(); });
})();
