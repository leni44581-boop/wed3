<?php
/* Сервер сайта. Все данные лежат в data/db.php, фото в uploads/. */
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const DB = __DIR__ . '/data/db.php';
const GUARD = "<?php exit; ?>\n";
// Одноразовый ключ первичной настройки. После установки пароля он больше не используется.
const INITIAL_SETUP_KEY = 'fPob8EZiUjHnCy3rYOCVLBy3U2Cbxsx8';

function out(array $d, int $code = 200): void { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }
function fail(string $msg, int $code = 400): void { out(['error' => $msg], $code); }
function str(string $k, int $max = 200): string {
    $v = $_POST[$k] ?? '';
    if (!is_string($v)) return '';
    $v = trim($v);
    preg_match('/^.{0,' . $max . '}/su', $v, $m);
    return $m[0] ?? '';
}
function newId(): string { return bin2hex(random_bytes(6)); }

function defaults(): array {
    return [
        'password' => '',
        'settings' => [
            'bride' => 'Елена', 'groom' => 'Алексей',
            'date' => '2027-07-24',
            'ceremony_time' => '12:00',
            'registry_address' => 'ул. Попова, 14, Белгород, Белгородская область, 308009',
            'venue_name' => 'Замок Ютарк',
            'venue_time' => '15:00',
            'venue_address' => 'Замок Ютарк, ул. Песчаная, 33, Белгород',
            'place' => 'Замок Ютарк', 'address' => 'Замок Ютарк, ул. Песчаная, 33, Белгород',
            'text' => 'С радостью приглашаем вас разделить с нами самый счастливый день!',
            'money' => 'Если не хочется выбирать подарок, мы будем рады вашему вниманию и присутствию.',
            'photo' => 'uploads/couple.jpg',
        ],
        'drinks' => array_map(fn($n) => ['id' => newId(), 'name' => $n],
            ['Шампанское', 'Вино красное', 'Вино белое', 'Коньяк', 'Водка', 'Виски', 'Ром', 'Текила', 'Мартини', 'Воздержусь от спиртного']),
        'gifts' => [],
        'answers' => [],
    ];
}

/* Чтение и запись под блокировкой: два гостя не смогут занять один подарок одновременно. */
function withDb(callable $fn) {
    $h = @fopen(DB, 'c+');
    if (!$h) fail('Нет прав на запись в папку data', 500);
    flock($h, LOCK_EX);
    $raw = stream_get_contents($h);
    if ($raw === '') { $db = defaults(); $before = ''; }
    else {
        $db = json_decode(substr($raw, strlen(GUARD)), true);
        if (!is_array($db)) fail('Файл данных повреждён', 500);
        $before = json_encode($db, JSON_UNESCAPED_UNICODE);
    }
    $result = $fn($db);
    $after = json_encode($db, JSON_UNESCAPED_UNICODE);
    if ($after !== $before) { rewind($h); ftruncate($h, 0); fwrite($h, GUARD . $after); fflush($h); }
    flock($h, LOCK_UN); fclose($h);
    return $result;
}

function savePhoto(): ?string {
    if (empty($_FILES['photo']) || $_FILES['photo']['error'] === UPLOAD_ERR_NO_FILE) return null;
    $f = $_FILES['photo'];
    if ($f['error'] !== UPLOAD_ERR_OK || $f['size'] > 8 * 1024 * 1024) fail('Не удалось загрузить фото: возможно, оно слишком большое');
    $info = @getimagesize($f['tmp_name']);
    $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$info['mime'] ?? ''] ?? null;
    if (!$ext) fail('Подойдут фото JPG, PNG или WEBP');
    $name = 'uploads/' . newId() . '.' . $ext;
    if (!move_uploaded_file($f['tmp_name'], __DIR__ . '/' . $name)) fail('Нет прав на запись в папку uploads', 500);
    return $name;
}
function dropPhoto(string $p): void { if (preg_match('#^uploads/[a-f0-9]+\.(jpg|png|webp)$#', $p)) @unlink(__DIR__ . '/' . $p); }
function link_(string $u): string { return preg_match('#^https?://#i', $u) ? $u : ''; }

$secure = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
session_set_cookie_params(['httponly' => true, 'samesite' => 'Strict', 'secure' => $secure]);
$action = is_string($_GET['action'] ?? null) ? $_GET['action'] : '';
if ($action !== 'state' && $_SERVER['REQUEST_METHOD'] !== 'POST') fail('Нужен POST', 405);
/* Свой заголовок не даёт чужим сайтам отправлять запросы от вашего имени. */
if ($action !== 'state' && ($_SERVER['HTTP_X_WEDDING'] ?? '') !== '1') fail('Запрос отклонён', 403);

$guest = $_SERVER['HTTP_X_GUEST'] ?? '';
if (!preg_match('/^[a-f0-9]{32}$/', $guest)) $guest = '';

/* ---------- гости ---------- */
if ($action === 'state') {
    out(withDb(function (array &$db) use ($guest) {
        return [
            'settings' => $db['settings'],
            'drinks' => $db['drinks'],
            'gifts' => array_map(fn($g) => [
                'id' => $g['id'], 'title' => $g['title'], 'note' => $g['note'], 'price' => $g['price'] ?? '', 'link' => $g['link'], 'photo' => $g['photo'],
                'taken' => $g['reserved'] !== null,
                'mine' => $guest !== '' && ($g['reserved']['guest'] ?? null) === $guest,
            ], $db['gifts']),
            'answers' => array_values(array_map(fn($a) => ['name' => $a['name'], 'drinks' => $a['drinks']],
                array_filter($db['answers'], fn($a) => $guest !== '' && $a['guest'] === $guest))),
        ];
    }));
}

if ($action === 'reserve' || $action === 'unreserve') {
    if ($guest === '') fail('Обновите страницу и попробуйте ещё раз');
    $id = str('id', 20); $name = str('name', 60);
    if ($action === 'reserve' && $name === '') fail('Напишите ваше имя');
    withDb(function (array &$db) use ($action, $id, $name, $guest) {
        foreach ($db['gifts'] as &$g) {
            if ($g['id'] !== $id) continue;
            if ($action === 'reserve') {
                if ($g['reserved'] !== null && $g['reserved']['guest'] !== $guest) fail('Этот подарок только что забронировал другой гость', 409);
                $g['reserved'] = ['guest' => $guest, 'name' => $name, 'at' => date('c')];
            } else {
                if (($g['reserved']['guest'] ?? null) !== $guest) fail('Отменить бронь может только тот, кто её сделал', 403);
                $g['reserved'] = null;
            }
            return;
        }
        fail('Такого подарка больше нет в списке', 404);
    });
    out(['ok' => true]);
}

if ($action === 'answer') {
    if ($guest === '') fail('Обновите страницу и попробуйте ещё раз');
    $name = str('name', 60);
    $picked = array_values(array_filter((array)($_POST['drinks'] ?? []), 'is_string'));
    if ($name === '') fail('Напишите ваше имя');
    withDb(function (array &$db) use ($name, $picked, $guest) {
        $picked = array_values(array_intersect(array_column($db['drinks'], 'id'), $picked));
        $abstainIds = array_column(array_filter($db['drinks'], fn($d) => preg_match('/воздержусь/i', $d['name'] ?? '') === 1), 'id');
        if (count($picked) < 1 || count($picked) > 3) fail('Можно выбрать от одного до трёх напитков');
        if (count(array_intersect($picked, $abstainIds)) > 0 && count($picked) !== 1) fail('Вариант «Воздержусь от спиртного» выбирается отдельно');
        $same = fn($s) => preg_match('/^' . preg_quote($name, '/') . '$/iu', $s) === 1;
        foreach ($db['answers'] as &$a) {
            if ($a['guest'] === $guest && $same($a['name'])) { $a['drinks'] = $picked; return; }
        }
        unset($a);
        if (count($db['answers']) >= 1000) fail('Список ответов переполнен');
        $db['answers'][] = ['id' => newId(), 'guest' => $guest, 'name' => $name, 'drinks' => $picked];
    });
    out(['ok' => true]);
}

/* ---------- молодожёны ---------- */
session_start();

if ($action === 'status') {
    out(['hasPassword' => withDb(fn(array &$db) => $db['password'] !== ''), 'loggedIn' => !empty($_SESSION['admin'])]);
}
if ($action === 'login') {
    $pass = str('password', 100);
    $ok = withDb(function (array &$db) use ($pass) {
        if ($db['password'] === '') {
            $setupKey = str('setup_key', 100);
            if (!hash_equals(INITIAL_SETUP_KEY, $setupKey)) fail('Неверный ключ первичной настройки', 403);
            if (strlen($pass) < 8) fail('Придумайте пароль не короче 8 символов');
            $db['password'] = password_hash($pass, PASSWORD_DEFAULT);
            return true;
        }
        return password_verify($pass, $db['password']);
    });
    if (!$ok) { sleep(2); fail('Неверный пароль', 401); }
    session_regenerate_id(true);
    $_SESSION['admin'] = true;
    out(['ok' => true]);
}
if (empty($_SESSION['admin'])) fail('Войдите заново', 401);

if ($action === 'logout') { $_SESSION = []; session_destroy(); out(['ok' => true]); }

if ($action === 'admin') {
    out(withDb(function (array &$db) {
        $d = $db; unset($d['password']);
        $d['answers'] = array_map(fn($a) => ['id' => $a['id'], 'name' => $a['name'], 'drinks' => $a['drinks']], $d['answers']);
        return $d;
    }));
}
if ($action === 'settings') {
    $photo = savePhoto();
    withDb(function (array &$db) use ($photo) {
        foreach (['bride' => 40, 'groom' => 40, 'date' => 20, 'ceremony_time' => 10, 'registry_address' => 200, 'venue_name' => 120, 'venue_time' => 10, 'venue_address' => 200, 'place' => 120, 'address' => 200, 'text' => 600, 'money' => 600] as $k => $max)
            if (isset($_POST[$k])) $db['settings'][$k] = str($k, $max);
        if ($photo) { dropPhoto($db['settings']['photo']); $db['settings']['photo'] = $photo; }
        elseif (($_POST['remove_photo'] ?? '') === '1') { dropPhoto($db['settings']['photo']); $db['settings']['photo'] = ''; }
    });
    out(['ok' => true]);
}
if ($action === 'gift_save') {
    $id = str('id', 20); $title = str('title', 120);
    if ($title === '') fail('Напишите название подарка');
    $photo = savePhoto();
    withDb(function (array &$db) use ($id, $title, $photo) {
        $fields = ['title' => $title, 'note' => str('note', 300), 'price' => str('price', 60), 'link' => link_(str('link', 1000))];
        if ($id === '') { $db['gifts'][] = ['id' => newId()] + $fields + ['photo' => $photo ?? '', 'reserved' => null]; return; }
        foreach ($db['gifts'] as &$g) if ($g['id'] === $id) {
            $g = array_merge($g, $fields);
            if ($photo) { dropPhoto($g['photo']); $g['photo'] = $photo; }
            elseif (($_POST['remove_photo'] ?? '') === '1') { dropPhoto($g['photo']); $g['photo'] = ''; }
            return;
        }
        fail('Подарок не найден', 404);
    });
    out(['ok' => true]);
}
if (in_array($action, ['gift_delete', 'gift_release', 'drink_add', 'drink_delete', 'answer_delete'], true)) {
    $id = str('id', 20);
    withDb(function (array &$db) use ($action, $id) {
        if ($action === 'gift_delete') {
            foreach ($db['gifts'] as $g) if ($g['id'] === $id) dropPhoto($g['photo']);
            $db['gifts'] = array_values(array_filter($db['gifts'], fn($g) => $g['id'] !== $id));
        } elseif ($action === 'gift_release') {
            foreach ($db['gifts'] as &$g) if ($g['id'] === $id) $g['reserved'] = null;
        } elseif ($action === 'drink_add') {
            $name = str('name', 60);
            if ($name === '') fail('Напишите название напитка');
            $db['drinks'][] = ['id' => newId(), 'name' => $name];
        } elseif ($action === 'drink_delete') {
            $db['drinks'] = array_values(array_filter($db['drinks'], fn($d) => $d['id'] !== $id));
            foreach ($db['answers'] as &$a) $a['drinks'] = array_values(array_diff($a['drinks'], [$id]));
        } else {
            $db['answers'] = array_values(array_filter($db['answers'], fn($a) => $a['id'] !== $id));
        }
    });
    out(['ok' => true]);
}
fail('Неизвестное действие', 404);
