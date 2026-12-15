// Намознома website: language switch + today's timetable from v1/bundle.json.
// No cookies, no storage, no third-party requests. Language lives in ?lang=.
(function () {
  'use strict';
  var LANGS = ['tg', 'ru', 'en'];
  var root = document.documentElement;

  function pickLang() {
    var q = new URLSearchParams(location.search).get('lang');
    if (LANGS.indexOf(q) >= 0) return q;
    var nav = (navigator.language || '').slice(0, 2).toLowerCase();
    return nav === 'ru' ? 'ru' : nav === 'en' ? 'en' : 'tg';
  }

  function setLang(lang, push) {
    root.setAttribute('data-lang', lang);
    root.setAttribute('lang', lang);
    document.querySelectorAll('.langs button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.set === lang));
    });
    document.querySelectorAll('a[data-keep-lang]').forEach(function (a) {
      if (!a.dataset.base) a.dataset.base = a.getAttribute('href');
      a.setAttribute('href', a.dataset.base + '?lang=' + lang);
    });
    var t = root.getAttribute('data-title-' + lang);
    if (t) document.title = t;
    if (push) {
      var u = new URL(location.href);
      u.searchParams.set('lang', lang);
      history.replaceState(null, '', u);
    }
    document.dispatchEvent(new CustomEvent('langchange'));
  }

  document.querySelectorAll('.langs button').forEach(function (b) {
    b.addEventListener('click', function () { setLang(b.dataset.set, true); });
  });
  setLang(pickLang(), false);

  // ---- Timetable (home page only) ----
  var panel = document.getElementById('today');
  if (!panel) return;

  var NAMES = {
    tg: ['Бомдод', 'Пешин', 'Аср', 'Шом', 'Хуфтан'],
    ru: ['Бомдод (Фаджр)', 'Пешин (Зухр)', 'Аср', 'Шом (Магриб)', 'Хуфтан (Иша)'],
    en: ['Bomdod (Fajr)', 'Peshin (Dhuhr)', 'Asr', 'Shom (Maghrib)', 'Khuftan (Isha)']
  };
  var TEXT = {
    tg: { source: 'Манбаъ', center: 'Маркази исломии ҶТ (shuroiulamo.tj)', updated: 'Навсозӣ', none: 'Барои имрӯз ҷадвал нест.', fail: 'Ҷадвал бор нашуд. Баъдтар кӯшиш кунед.' },
    ru: { source: 'Источник', center: 'Исламский центр РТ (shuroiulamo.tj)', updated: 'Обновлено', none: 'На сегодня расписания нет.', fail: 'Не удалось загрузить расписание. Попробуйте позже.' },
    en: { source: 'Source', center: 'Islamic Center of Tajikistan (shuroiulamo.tj)', updated: 'Updated', none: 'No timetable for today.', fail: 'Could not load the timetable. Please try later.' }
  };

  var select = panel.querySelector('select');
  var list = panel.querySelector('.rows');
  var dateEl = panel.querySelector('.date');
  var footEl = panel.querySelector('.panel-foot .live');
  var bundle = null;
  var failed = false;

  function lang() { return root.getAttribute('data-lang'); }

  // Today and "now" in Tajikistan, whatever the visitor's own time zone.
  function nowInDushanbe() {
    var parts = {};
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dushanbe', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date()).forEach(function (p) { parts[p.type] = p.value; });
    return {
      date: parts.year + '-' + parts.month + '-' + parts.day,
      minutes: Number(parts.hour) * 60 + Number(parts.minute)
    };
  }

  function toMin(hhmm) {
    if (!hhmm) return null;
    var p = String(hhmm).split(':');
    return Number(p[0]) * 60 + Number(p[1]);
  }
  function fmt(min) {
    if (min == null) return null;
    min = ((min % 1440) + 1440) % 1440;
    var h = Math.floor(min / 60), m = min % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }
  function shift(hhmm, off) { var m = toMin(hhmm); return m == null ? null : fmt(m + off); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Same rules as the app (lib/data/prayer_view.dart): a city's own timetable
  // first, otherwise Dushanbe's row shifted by the city's offset.
  function dayFor(cityId, date) {
    var month = date.slice(0, 7);
    var own = (bundle.overrides || {})[cityId + ':' + month];
    if (own) {
      for (var i = 0; i < own.length; i++) if (own[i].d === date) return { row: own[i], off: 0 };
    }
    var city = bundle.cities.filter(function (c) { return c.id === cityId; })[0];
    var days = (bundle.months || {})[month] || [];
    for (var j = 0; j < days.length; j++) {
      if (days[j].d === date) return { row: days[j], off: (city && city.offset_min) || 0 };
    }
    return null;
  }

  function fillCities() {
    var current = select.value || 'dushanbe';
    select.textContent = '';
    bundle.cities.slice().sort(function (a, b) { return a.sort - b.sort; }).forEach(function (c) {
      var o = el('option', null, lang() === 'tg' ? c.tj : c.ru);
      o.value = c.id;
      select.appendChild(o);
    });
    select.value = current;
    if (!select.value) select.value = 'dushanbe';
  }

  function render() {
    var L = lang(), T = TEXT[L];
    list.textContent = '';
    panel.classList.remove('skeleton');
    if (failed || !bundle) {
      footEl.textContent = failed ? T.fail : '';
      return;
    }
    fillCities();
    var now = nowInDushanbe();
    var p = now.date.split('-');
    dateEl.textContent = p[2] + '.' + p[1] + '.' + p[0];

    var found = dayFor(select.value, now.date);
    if (!found) { footEl.textContent = T.none; return; }
    var r = found.row, off = found.off, t = r.t || [], e = r.e || [];
    var starts = [t[0], t[2], t[3], t[4], t[5]].map(function (v) { return shift(v, off); });
    var ends = [0, 1, 2, 3, 4].map(function (i) {
      var v = e[i] != null ? e[i] : (i === 0 ? t[1] : null);
      return shift(v, off);
    });
    var next = -1;
    for (var i = 0; i < 5; i++) {
      if (starts[i] && toMin(starts[i]) > now.minutes) { next = i; break; }
    }
    NAMES[L].forEach(function (name, i) {
      var li = el('li', 'row' + (i === next ? ' next' : ''));
      var n = el('span', 'name');
      if (i === next) n.appendChild(el('span', 'dot'));
      n.appendChild(document.createTextNode(name));
      li.appendChild(n);
      li.appendChild(el('span', 'time', starts[i] || '—'));
      if (starts[i] && ends[i]) li.appendChild(el('span', 'range', starts[i] + '–' + ends[i]));
      list.appendChild(li);
    });

    var src = r.src ? r.src : T.center;
    var upd = '';
    if (bundle.updated_at) {
      var d = String(bundle.updated_at).slice(0, 10).split('-');
      upd = ' · ' + T.updated + ': ' + d[2] + '.' + d[1] + '.' + d[0];
    }
    footEl.textContent = T.source + ': ' + src + upd;
  }

  select.addEventListener('change', render);
  document.addEventListener('langchange', function () { if (bundle || failed) render(); });

  fetch('v1/bundle.json', { cache: 'no-cache' })
    .then(function (res) { if (!res.ok) throw new Error(res.status); return res.json(); })
    .catch(function () {
      // Local preview (file://): read the live mirror instead.
      return fetch('https://dkomproducts-maker.github.io/prayer-time-data/v1/bundle.json')
        .then(function (res) { if (!res.ok) throw new Error(res.status); return res.json(); });
    })
    .then(function (b) { bundle = b; render(); })
    .catch(function () { failed = true; render(); });

  // Move the "next" marker as the day goes on.
  setInterval(function () { if (bundle) render(); }, 60 * 1000);
})();
