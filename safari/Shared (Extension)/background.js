'use strict';

/* ============================================================
 * Auth Autofill (본인인증 자동완성) - Safari 전용 background
 * content script는 네이티브 메시지를 직접 보낼 수 없어, common.js의 settingsStore가
 * 보낸 요청을 네이티브 저장소(SafariWebExtensionHandler.swift)로 중계한다.
 * ============================================================ */

/** content script가 쓸 수 있는 키 (그 밖의 설정은 팝업과 앱에서만 바꾼다) */
const CONTENT_SCRIPT_WRITABLE_KEYS = ['trustedDomains'];

browser.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    const request = message && message.settingsStore;
    if (!request) {
        return false;
    }

    let nativeMessage = { action: 'get' };
    if (request.action === 'set') {
        const items = {};
        CONTENT_SCRIPT_WRITABLE_KEYS.forEach(function (key) {
            if (request.items && key in request.items) {
                items[key] = request.items[key];
            }
        });
        nativeMessage = { action: 'set', items: items };
    }

    browser.runtime.sendNativeMessage('application.id', nativeMessage).then(sendResponse, function () {
        sendResponse({});
    });
    return true; // 응답을 비동기로 보낸다
});
