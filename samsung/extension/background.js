'use strict';

/* ============================================================
 * Auth Autofill (본인인증 자동완성) - 삼성 인터넷 전용 background
 * common.js의 settingsStore가 보낸 요청을 앱(samsung/app)의 저장소로 중계한다.
 *
 * 앱과의 통신은 삼성 인터넷 전용 clientService API를 쓴다. 이 API는 확장의 백그라운드
 * 페이지를 통해 앱의 ExClientService에 연결하므로, 삼성용 확장은 MV2(백그라운드 페이지)로 묶는다.
 * 앱에 닿지 않으면(앱이 없거나 API가 막힌 경우) storage.sync로 동작한다.
 * ============================================================ */

const APP_PACKAGE = 'com.parkjeongseop.authautofill.samsung';
const BRIDGE_NAME = 'settings';

/** content script가 쓸 수 있는 키 (그 밖의 설정은 팝업과 앱에서만 바꾼다) */
const CONTENT_SCRIPT_WRITABLE_KEYS = ['trustedDomains'];

/** clientService 호출을 Promise로 감싼다. 응답이 없으면 실패로 본다. */
function clientCall(method, details) {
    return new Promise(function (resolve, reject) {
        const timer = setTimeout(function () {
            reject(new Error(method + ' timeout'));
        }, 3000);
        try {
            chrome.clientService[method](details, function (result) {
                clearTimeout(timer);
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                } else {
                    resolve(result);
                }
            });
        } catch (e) {
            clearTimeout(timer);
            reject(e);
        }
    });
}

let connection = null;

/** 앱의 서비스에 연결한다. 이미 연결돼 있으면 삼성 인터넷이 바로 성공을 돌려준다. */
function connect() {
    if (!connection) {
        connection = clientCall('start', { package: APP_PACKAGE }).then(function (result) {
            if (result !== 'Success') {
                throw new Error('start: ' + result);
            }
            return clientCall('addJsInterface', { object: BRIDGE_NAME, name: BRIDGE_NAME });
        }).then(function (result) {
            if (result !== 'Success') {
                throw new Error('addJsInterface: ' + result);
            }
        });
        connection.catch(function () {
            connection = null;
        });
    }
    return connection;
}

/**
 * 앱의 저장소에 요청하고 현재 설정 전체를 돌려받는다.
 * method: 'get' | 'set' (set은 items를 덮어쓴 뒤의 설정을 돌려준다)
 */
function appRequest(method, items) {
    return connect().then(function () {
        const details = { name: BRIDGE_NAME, method: method };
        if (items) {
            details.params = [{ param: JSON.stringify(items), ptype: 'String' }];
        }
        return clientCall('runJsInterface', details);
    }).then(function (result) {
        if (!result || result[0] !== 'ok') {
            connection = null;
            throw new Error('runJsInterface: ' + JSON.stringify(result));
        }
        return JSON.parse(result[1]);
    });
}

function syncGet() {
    return new Promise(function (resolve) {
        chrome.storage.sync.get(function (data) {
            resolve(data || {});
        });
    });
}

function syncSet(items) {
    return new Promise(function (resolve) {
        chrome.storage.sync.set(items, function () {
            void chrome.runtime.lastError; // 용량 초과 등은 무시한다 (사본일 뿐이다)
            resolve();
        });
    });
}

let mirrored = null;

/** 앱에서 읽은 설정을 storage.sync에 사본으로 남긴다. 쓰기 횟수 제한이 있어 바뀌었을 때만 쓴다. */
function mirror(data) {
    const snapshot = JSON.stringify(data);
    if (snapshot !== mirrored) {
        mirrored = snapshot;
        syncSet(data);
    }
}

/**
 * 앱의 설정을 읽는다.
 * - 앱에 프로필이 아직 없고 확장에 예전 프로필이 있으면 앱으로 옮긴다 (앱 저장소를 쓰기 전 버전에서 올라온 경우).
 * - 읽은 내용은 storage.sync에 사본으로 남겨, 앱에 닿지 않을 때 쓴다.
 */
function getSettings() {
    return appRequest('get').then(function (data) {
        if (data.profiles !== undefined) {
            return data;
        }
        return syncGet().then(function (old) {
            return old.profiles === undefined ? data : appRequest('set', Object.assign({}, old, data));
        });
    }).then(function (data) {
        mirror(data);
        return data;
    });
}

function setSettings(items) {
    return appRequest('set', items).then(function (data) {
        mirror(data);
        return data;
    });
}

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    const request = message && message.settingsStore;
    if (!request) {
        return false;
    }

    // 확장 자신의 페이지(팝업)가 아니면 content script다.
    const fromExtensionPage = typeof sender.url === 'string' && sender.url.indexOf(chrome.runtime.getURL('')) === 0;

    let work;
    if (request.action === 'set') {
        let items = request.items || {};
        if (!fromExtensionPage) {
            const allowed = {};
            CONTENT_SCRIPT_WRITABLE_KEYS.forEach(function (key) {
                if (key in items) {
                    allowed[key] = items[key];
                }
            });
            items = allowed;
        }
        work = setSettings(items).catch(function () {
            return syncSet(items).then(syncGet);
        });
    } else {
        work = getSettings().catch(syncGet);
    }

    work.then(function (data) {
        sendResponse({ data: data });
    });
    return true; // 응답을 비동기로 보낸다
});
