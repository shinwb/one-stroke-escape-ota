window.APP_BUILD = 33;
window.OTA_URL = "https://shinwb.github.io/one-stroke-escape-ota/";
window.OTA_PUB = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAELWBBV7a/cgdZd0n+rBnicavLPAJ80DAVXG7d2LMwe4a9SO+6Z0x2fOrCa+0x+p4DmFp73uvaZW3AYEFVSA35IQ==";
(() => {
// OTA 서명 확인: 앱(WebView)과 publish-ota.js가 같은 코드를 쓴다. build-web.js가 www/ota-version.js에 넣는다.
// 서명 대상은 빌드번호·zip 지문·파일 목록 지문이다. 서명이 없거나 하나라도 다르면 false → 그 업데이트는 받지 않는다.
// 이유: GitHub 저장소나 계정이 뚫려도, 이 PC에만 있는 서명 키 없이는 설치된 앱에 다른 코드를 넣을 수 없게 한다.
const OTA_MSG = (build, checksum, listHash) => ['one-stroke-escape-ota-v1', build, checksum, listHash].join('\n');
async function OTA_VERIFY(m, listText, pub) {
  try {
    if (!m || !Number.isSafeInteger(m.build) || !/^[0-9a-f]{64}$/.test(m.checksum) || typeof m.sig !== 'string') return false;
    const bin = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), enc = s => new TextEncoder().encode(s);
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc(listText)));
    const listHash = Array.from(h, b => b.toString(16).padStart(2, '0')).join('');
    const key = await crypto.subtle.importKey('spki', bin(pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bin(m.sig), enc(OTA_MSG(m.build, m.checksum, listHash)));
  } catch (e) { return false; }
}


window.OTA_VERIFY = OTA_VERIFY;
})();
