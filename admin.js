const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let data, toastTimer;

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3800); }

async function api(action, body = new FormData()) {
  let res, json;
  try {
    res = await fetch('api.php?action=' + action, { method: 'POST', body, headers: { 'X-Wedding': '1' } });
    json = await res.json();
  } catch { throw new Error('Сервер не отвечает. Проверьте, что на хостинге включён PHP.'); }
  if (!res.ok) { if (res.status === 401 && action !== 'login') start(); throw new Error(json.error); }
  return json;
}
const fd = obj => { const f = new FormData(); Object.entries(obj).forEach(([k, v]) => f.append(k, v)); return f; };

async function run(action, body, ok) {
  try { await api(action, body); toast(ok); await load(); return true; }
  catch (e) { toast(e.message); return false; }
}
function button(text, fn) { const b = el('button', 'link', text); b.type = 'button'; b.onclick = fn; return b; }

/* Уменьшаем фото с телефона перед отправкой */
async function shrink(file) {
  try {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = el('canvas'); c.width = img.width * k; c.height = img.height * k;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
  } catch { return file; }
}
async function formWithPhoto(formEl) {
  const f = new FormData(formEl), file = f.get('photo');
  if (file && file.size) f.set('photo', await shrink(file), 'photo.jpg'); else f.delete('photo');
  return f;
}

async function load() {
  data = await api('admin');
  const counts = data.drinks.map(d => data.answers.filter(a => a.drinks.includes(d.id)).length);
  const max = Math.max(1, ...counts);
  $('#total').textContent = 'Гостей ответило: ' + data.answers.length;
  $('#counts').replaceChildren(...data.drinks.map((d, i) => {
    const row = el('div', 'row'), g = el('div', 'grow'), bar = el('div', 'bar');
    bar.style.width = counts[i] / max * 100 + '%';
    g.append(el('div', '', d.name), bar);
    row.append(g, el('span', 'count', counts[i]), button('Убрать', () => confirm(`Убрать «${d.name}» из списка?`) && run('drink_delete', fd({ id: d.id }), 'Напиток убран')));
    return row;
  }));
  const names = Object.fromEntries(data.drinks.map(d => [d.id, d.name]));
  $('#answers').replaceChildren(...data.answers.map(a => {
    const row = el('div', 'row');
    row.append(el('div', 'grow', `${a.name}: ${a.drinks.map(id => names[id]).join(', ')}`), button('Удалить', () => confirm(`Удалить ответ «${a.name}»?`) && run('answer_delete', fd({ id: a.id }), 'Ответ удалён')));
    return row;
  }));
  renderGifts();
}

function renderGifts() {
  $('#giftRows').replaceChildren(...data.gifts.map(g => {
    const row = el('div', 'row'), info = el('div', 'grow');
    if (g.photo) { const i = el('img'); i.src = g.photo; i.alt = ''; row.append(i); }
    info.append(el('div', '', g.title));
    if (g.price) info.append(el('small', '', 'Примерная стоимость: ' + g.price));
    info.append(el('small', '', !g.reserved ? 'Свободен' : $('#names').checked ? 'Забронировал(а): ' + g.reserved.name : 'Забронирован'));
    row.append(info, button('Изменить', () => {
      const f = $('#giftForm'); f.reset();
      ['id', 'title', 'note', 'price', 'link'].forEach(k => f.elements[k].value = g[k] || '');
      f.elements.remove_photo.checked = false;
      $('#giftPreview').hidden = !g.photo; $('#giftPreview').src = g.photo || '';
      $('#giftRemoveWrap').hidden = !g.photo;
      $('#giftHead').textContent = 'Изменить подарок';
      f.scrollIntoView({ behavior: 'smooth' });
    }));
    if (g.reserved) row.append(button('Снять бронь', () => confirm('Снять бронь с этого подарка?') && run('gift_release', fd({ id: g.id }), 'Бронь снята')));
    row.append(button('Удалить', () => confirm(`Удалить «${g.title}»?`) && run('gift_delete', fd({ id: g.id }), 'Подарок удалён')));
    return row;
  }));
}

function fillSettings() {
  for (const [k, v] of Object.entries(data.settings)) { const field = $('#settings').elements[k]; if (k !== 'photo' && field) field.value = v; }
}

async function start() {
  try {
    const s = await api('status');
    $('#login').hidden = s.loggedIn; $('#panel').hidden = !s.loggedIn;
    $('#loginLabel').textContent = s.hasPassword ? 'Пароль' : 'Придумайте пароль (от 8 символов) и сохраните его';
    $('#setupKeyWrap').hidden = s.hasPassword;
    if (s.loggedIn) { await load(); fillSettings(); }
  } catch (e) { toast(e.message); }
}

$('#login').onsubmit = async e => {
  e.preventDefault();
  try { await api('login', fd({ password: $('#password').value, setup_key: $('#setupKey').value })); $('#password').value = ''; $('#setupKey').value = ''; start(); }
  catch (err) { toast(err.message); }
};
$('#logout').onclick = async () => { await api('logout'); start(); };
$('#refresh').onclick = () => load().then(() => toast('Данные обновлены')).catch(e => toast(e.message));
$('#names').onchange = renderGifts;
$('#drinkAdd').onsubmit = async e => { e.preventDefault(); if (await run('drink_add', new FormData(e.target), 'Напиток добавлен')) e.target.reset(); };
$('#giftForm').onreset = e => {
  $('#giftHead').textContent = 'Добавить подарок'; e.target.elements.id.value = '';
  $('#giftPreview').hidden = true; $('#giftPreview').removeAttribute('src');
  $('#giftRemoveWrap').hidden = true;
};
$('#giftForm').onsubmit = async e => {
  e.preventDefault();
  const f = e.target, b = f.querySelector('.btn'); b.disabled = true;
  if (await run('gift_save', await formWithPhoto(f), 'Подарок сохранён')) f.reset();
  b.disabled = false;
};
$('#settings').onsubmit = async e => {
  e.preventDefault();
  if (await run('settings', await formWithPhoto(e.target), 'Приглашение сохранено')) e.target.elements.photo.value = '';
};
start();

$('#exportAnswers').onclick = () => {
  const names = Object.fromEntries(data.drinks.map(d => [d.id, d.name]));
  const rows = [['Имя гостя', 'Выбранный напиток'], ...data.answers.map(a => [a.name, a.drinks.map(id => names[id] || '').filter(Boolean).join('; ')])];
  const csv = '\uFEFF' + rows.map(row => row.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = el('a'); a.href = url; a.download = 'otvety-gostey.csv'; a.click(); URL.revokeObjectURL(url);
};
