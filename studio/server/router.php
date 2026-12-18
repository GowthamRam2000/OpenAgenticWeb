<?php
// Disposable PHP review host. Keep private application data outside the static allowlist.
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
if ($_SERVER['HTTP_HOST'] !== '127.0.0.1:'.$_SERVER['SERVER_PORT'] ||
    preg_match('~(?:^|/)\\.|\\x00|\\\\~', $path) ||
    (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') !== 'same-origin' && isset($_SERVER['HTTP_ORIGIN']) && $_SERVER['HTTP_ORIGIN'] !== 'http://'.$_SERVER['HTTP_HOST'])) {
    http_response_code(403); exit;
}
$entry = getenv('REVIEW_ENTRY');
if ($path === '/' || $path === '/'.$entry) {
    $_SERVER['SCRIPT_NAME'] = '/'.$entry;
    $_SERVER['SCRIPT_FILENAME'] = getcwd().'/'.$entry;
    require getcwd().'/'.$entry;
    return true;
}
if (in_array(explode('/', trim($path, '/'))[0], explode(',', getenv('REVIEW_STATIC')), true)
    && preg_match('~\\.(?:js|css|svg|png|gif|jpg|ico|woff2?|ttf|webp|map)$~i', $path) && is_file(getcwd().$path)) {
    return false;
}
http_response_code(404);
