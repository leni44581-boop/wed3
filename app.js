(() => {
  const $ = s => document.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const store = {
    get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} }
  };
  let guest = store.get('guest');
  if (!/^[a-f0-9]{32}$/.test(guest)) {
    guest = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    store.set('guest', guest);
  }

  async function api(action, body) {
    if (window.DEMO_API) return window.DEMO_API(action, body);
    let res, data;
    try {
      res = await fetch('api.php?action=' + action, { method: body ? 'POST' : 'GET', body, headers: { 'X-Wedding': '1', 'X-Guest': guest } });
      data = await res.json();
    } catch { throw new Error('Нет связи с сайтом. Проверьте интернет и попробуйте ещё раз.'); }
    if (!res.ok) throw new Error(data.error || 'Не получилось. Попробуйте ещё раз.');
    return data;
  }
  const form = obj => { const f = new FormData(); for (const [k, v] of Object.entries(obj)) [].concat(v).forEach(x => f.append(Array.isArray(v) ? k + '[]' : k, x)); return f; };

  let toastTimer;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3800); }

  const placeholder = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><rect width="300" height="400" fill="#dbe3ef"/><g fill="none" stroke="#b8955a" stroke-width="5"><circle cx="125" cy="190" r="46"/><circle cx="178" cy="190" r="46"/></g><text x="150" y="290" text-anchor="middle" font-family="Georgia,serif" font-size="24" fill="#22304d">Здесь будет ваше фото</text></svg>');

  let state;
  function render() {
    const s = state.settings;
    document.querySelectorAll('[data-s]').forEach(e => e.textContent = s[e.dataset.s]);
    document.title = `${s.bride} и ${s.groom}: приглашение на свадьбу`;
    const couplePhoto = s.photo || 'uploads/couple.jpg';
    if ($('#photo').getAttribute('src') !== couplePhoto) $('#photo').src = couplePhoto;
    const rawDate = (s.date || '2027-07-24').slice(0, 10);
    const parts = rawDate.split('-').map(Number);
    const d = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date(rawDate);
    const longDate = isNaN(d) ? '' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', '');
    const shortDate = isNaN(d) ? '' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) + ', ' + d.toLocaleDateString('ru-RU', { weekday: 'long' });
    $('#heroDate').textContent = longDate ? longDate + ' года' : '';
    $('#detailDate').textContent = shortDate;
    $('#ceremonyTime').textContent = s.ceremony_time || '12:00';
    $('#venueName').textContent = s.venue_name || s.place || 'Место проведения';
    $('#venueTime').textContent = s.venue_time || '15:00';
    $('#registryAddress').textContent = s.registry_address || 'Адрес ЗАГСа будет добавлен';
    $('#venueAddress').textContent = s.venue_address || s.address || 'Адрес площадки будет добавлен';
    $('#registryMap').href = 'https://yandex.ru/maps/?text=' + encodeURIComponent(s.registry_address || '');
    $('#venueMap').href = 'https://yandex.ru/maps/?text=' + encodeURIComponent(s.venue_address || s.address || '');
    renderGifts();
    renderDrinks();
  }

  function renderGifts() {
    const cards = state.gifts.map(g => {
      const card = el('article', 'gift' + (g.taken && !g.mine ? ' busy' : ''));
      const pic = el('div', 'pic');
      if (g.photo) { const i = el('img'); i.src = g.photo; i.alt = g.title; i.loading = 'lazy'; pic.append(i); }
      else pic.textContent = g.title.charAt(0);
      card.append(pic, el('h3', '', g.title));
      if (g.note) card.append(el('p', '', g.note));
      if (g.price) card.append(el('div', 'gift-price', 'Примерная стоимость: ' + g.price));
      if (/^https?:\/\//i.test(g.link)) { const a = el('a', '', 'Посмотреть в магазине'); a.href = g.link; a.target = '_blank'; a.rel = 'noopener noreferrer'; card.append(a); }
      if (g.mine) {
        card.append(el('div', 'tag', 'Вы забронировали'));
        const b = el('button', 'link', 'Отменить бронь');
        b.onclick = () => act(b, 'unreserve', { id: g.id }, 'Бронь отменена');
        card.append(b);
      } else if (g.taken) card.append(el('div', 'tag', 'Уже забронировано'));
      else { const b = el('button', 'btn', 'Забронировать'); b.onclick = () => openReserve(g); card.append(b); }
      return card;
    });
    const money = el('article', 'gift money');
    money.append(el('div', 'pic', '₽'), el('h3', '', 'Деньги'), el('p', '', state.settings.money), el('div', 'tag', 'Можно дарить всем, бронь не нужна'));
    $('#gifts').replaceChildren(...cards, money);
  }

  async function act(button, action, data, ok) {
    button.disabled = true;
    try { await api(action, form(data)); toast(ok); }
    catch (e) { toast(e.message); }
    button.disabled = false;
    await load();
  }

  let chosen;
  function openReserve(g) {
    chosen = g;
    $('#reserveTitle').textContent = g.title;
    $('#reserveName').value = store.get('name');
    $('#reserveDialog').returnValue = '';
    $('#reserveDialog').showModal();
  }
  $('#reserveDialog').addEventListener('close', () => {
    if ($('#reserveDialog').returnValue !== 'ok') return;
    const name = $('#reserveName').value.trim();
    store.set('name', name);
    act($('#reserveForm .btn'), 'reserve', { id: chosen.id, name }, 'Забронировано');
  });

  let drinkKey = '';
  function renderDrinks() {
    const key = JSON.stringify(state.drinks);
    if (key !== drinkKey) {
      drinkKey = key;
      const last = state.answers.at(-1);
      $('#drinkList').replaceChildren(...state.drinks.map(d => {
        const l = el('label'), i = el('input');
        i.type = 'checkbox'; i.name = 'drinkPreference'; i.value = d.id;
        i.checked = last?.drinks?.includes(d.id) || false;
        l.append(i, el('span', '', d.name));
        return l;
      }));
      $('#drinkList').querySelectorAll('input').forEach(input => {
        input.addEventListener('change', () => {
          const abstain = state.drinks.find(d => /воздержусь/i.test(d.name));
          const selected = [...$('#drinkList').querySelectorAll('input:checked')];
          if (abstain && input.value === abstain.id && input.checked) {
            $('#drinkList').querySelectorAll('input').forEach(other => { if (other !== input) other.checked = false; });
          } else if (input.checked && abstain) {
            const abstainInput = $('#drinkList').querySelector(`input[value="${abstain.id}"]`);
            if (abstainInput) abstainInput.checked = false;
          }
          const checked = [...$('#drinkList').querySelectorAll('input:checked')];
          if (checked.length > 3) { input.checked = false; toast('Можно выбрать не больше трёх напитков'); }
        });
      });
      if (!$('#drinkName').value) $('#drinkName').value = last?.name || store.get('name');
    }
  }
  $('#drinkForm').addEventListener('submit', async e => {
    e.preventDefault();
    const drinks = [...document.querySelectorAll('#drinkList input:checked')].map(i => i.value);
    const name = $('#drinkName').value.trim();
    if (drinks.length < 1 || drinks.length > 3) return toast('Выберите от одного до трёх напитков');
    const button = e.target.querySelector('.btn');
    button.disabled = true;
    try {
      await api('answer', form({ name, drinks }));
      store.set('name', name);
      $('#drinkDone').textContent = `Ответ отправлен. Спасибо, ${name}!`;
    } catch (err) { toast(err.message); }
    button.disabled = false;
  });

  async function load() {
    try { state = await api('state'); render(); }
    catch (e) { toast(e.message); }
  }

  /* ---------- переходы между страницами ---------- */
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const route = () => ['wishlist', 'drinks'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  let current = 'home', moving = false, homeScroll = 0;

  function show(name) {
    if (current === 'home') homeScroll = scrollY;
    document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== name);
    current = name;
    $('#drinkDone').textContent = '';
    scrollTo(0, name === 'home' ? homeScroll : 0);
  }
  function bubbles(box) {
    for (let i = 0; i < 28; i++) {
      const b = el('em'), size = 6 + Math.random() * 18;
      b.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;animation-delay:${Math.random() * .6}s`;
      box.append(b);
    }
  }
  async function navigate() {
    if (moving) return;
    const next = route();
    if (next === current) return;
    moving = true;
    const kind = next === 'home' ? current : next;
    const fx = $(kind === 'wishlist' ? '#ribbon' : '#wine');
    if (calm.matches) show(next);
    else if (kind === 'wishlist') {
      fx.classList.add('run'); void fx.offsetWidth; fx.classList.add('cover');
      await wait(1150); show(next);
      fx.classList.remove('cover');
      await wait(700); fx.classList.remove('run');
    } else {
      fx.classList.add('run'); void fx.offsetWidth; fx.classList.add('cover'); bubbles(fx);
      await wait(950); show(next);
      fx.classList.add('leave'); fx.classList.remove('cover');
      await wait(850);
      fx.classList.remove('run', 'leave'); fx.querySelectorAll('em').forEach(b => b.remove());
    }
    moving = false;
    if (next !== 'home') load();
    if (route() !== current) navigate();
  }
  addEventListener('hashchange', navigate);

  load().then(() => { if (route() !== 'home') show(route()); });
  setInterval(() => { if (!document.hidden && current === 'wishlist') load(); }, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
})();
