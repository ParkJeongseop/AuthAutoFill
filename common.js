'use strict';

/* ============================================================
 * Auth Autofill (본인인증 자동완성) - 공통 모듈
 * content script(autofill.js)와 popup(script.js)이 함께 사용한다.
 * ============================================================ */

/** 브라우저 확장 API 핸들 (Firefox: browser, Chromium: chrome) */
const browserAPI = (typeof browser !== 'undefined') ? browser
                 : (typeof chrome !== 'undefined') ? chrome
                 : null;

/**
 * 설정·프로필 저장소. 모든 읽기/쓰기는 browserAPI.storage.sync 대신 이것을 쓴다.
 * - Safari 확장: 네이티브(App Group) 저장소. 컨테이너 앱(설정 화면)과 같은 데이터를 본다.
 *   확장 페이지(팝업)는 네이티브로 직접 보내고, content script는 직접 보낼 수 없어
 *   background.js(safari/Shared (Extension))가 중계한다.
 * - 삼성 인터넷 확장: 앱(samsung/app)의 저장소. 팝업과 content script 모두
 *   background.js(samsung/extension)를 거쳐 앱에 묻는다. 앱에 닿지 않으면 storage.sync를 쓴다.
 * - 그 외(Chromium/Firefox, 그리고 storage.sync를 흉내 내는 컨테이너 앱): storage.sync
 * get(callback(data)) / set(items, callback) — storage.sync의 콜백 형태와 같다.
 */
const settingsStore = (function () {
    const syncStore = {
        get: function (callback) {
            browserAPI.storage.sync.get(callback);
        },
        set: function (items, callback) {
            if (callback) {
                browserAPI.storage.sync.set(items, callback);
            } else {
                browserAPI.storage.sync.set(items);
            }
        },
    };

    let isSafariExtension = false;
    let isSamsungExtension = false;
    try {
        isSafariExtension = browserAPI.runtime.getURL('').startsWith('safari-web-extension://');
        // 삼성용 매니페스트(samsung/extension/manifest.samsung.json)에만 있는 권한
        isSamsungExtension = (browserAPI.runtime.getManifest().permissions || []).indexOf('clientService') !== -1;
    } catch (e) {
        // 확장 런타임이 없는 환경 (컨테이너 앱 등)
    }

    if (isSamsungExtension) {
        // background가 { data } 로 답한다. background에 닿지 않으면 storage.sync로 처리한다.
        const send = function (message, callback, fallback) {
            browserAPI.runtime.sendMessage({ settingsStore: message }, function (response) {
                if (browserAPI.runtime.lastError || !response) {
                    fallback();
                } else if (callback) {
                    callback(response.data || {});
                }
            });
        };
        return {
            get: function (callback) {
                send({ action: 'get' }, callback, function () {
                    syncStore.get(callback);
                });
            },
            set: function (items, callback) {
                send({ action: 'set', items: items }, function () {
                    if (callback) {
                        callback();
                    }
                }, function () {
                    syncStore.set(items, callback);
                });
            },
        };
    }

    if (!isSafariExtension) {
        return syncStore;
    }

    const isExtensionPage = location.protocol === 'safari-web-extension:';

    function send(message, callback) {
        const request = isExtensionPage
            ? browserAPI.runtime.sendNativeMessage('application.id', message)
            : browserAPI.runtime.sendMessage({ settingsStore: message });
        request.then(function (response) {
            return (response && response.data) || {};
        }, function () {
            return {};
        }).then(function (data) {
            if (callback) {
                callback(data);
            }
        });
    }

    return {
        get: function (callback) {
            send({ action: 'get' }, callback);
        },
        set: function (items, callback) {
            send({ action: 'set', items: items }, function () {
                if (callback) {
                    callback();
                }
            });
        },
    };
})();

/**
 * 기본 지원 사이트 묶음 — 확인 배너 없이 자동완성하는 도메인.
 * 각 도메인은 하위 도메인까지 포함한다 (efine.go.kr → www.efine.go.kr).
 * 팝업의 사이트 탭에서 묶음 단위로 끌 수 있고, 끈 묶음의 id만 storage의 disabledGroups에 저장한다
 * (나중에 추가한 사이트·묶음이 기본으로 켜지도록). 표시 이름은 i18n 메시지 'group_<id>'.
 * autofill.js의 SITE_HANDLERS에 있는 도메인은 모두 여기에 들어 있어야 팝업에서 끌 수 있다.
 */
const BUILTIN_SITE_GROUPS = [
    {
        id: 'phone', // 휴대폰 본인인증 업체
        hosts: [
            'nice.checkplus.co.kr', 'pcc.siren24.com', 'safe.ok-name.co.kr', 'cert.mobile-ok.com',
            'www.kmcert.com', 'cert.kcp.co.kr', 'wauth.teledit.com', 'auth.mobilians.co.kr', 'kssa.inicis.com',
        ],
    },
    {
        id: 'gov', // 정부·공공 간편인증 (README의 지원 목록)
        hosts: [
            'gov.kr', 'efamily.scourt.go.kr', 'efine.go.kr', 'egroup.go.kr', 'icl.go.kr', 'minwon.moj.go.kr',
            'kosaf.go.kr', 'epost.go.kr', 'epeople.go.kr', 'mwpt.mma.go.kr', 'yebigun1.mil.kr', 'hometax.go.kr',
            'nfqs.go.kr', 'datalab.nts.go.kr', '4insure.or.kr', 'animal.go.kr', 'egdrs.scourt.go.kr', 'kics.go.kr',
            'e-health.go.kr', 'nip.kdca.go.kr', 'eshare.go.kr', 'juminegov.go.kr', 'etax.seoul.go.kr', 'wetax.go.kr',
            'cartax.seoul.go.kr', 'apply.lh.or.kr', 'patent.go.kr', 'onmydata.go.kr', 'work24.go.kr', 'ips.go.kr',
            'easysign.anyid.go.kr',
        ],
    },
    {
        id: 'pay', // 간편결제·금융
        hosts: [
            'online-payment.kakaopay.com', 'pay.toss.im', 'kr.mpay.samsung.com', 'spay.kcp.co.kr', 'b2b.kakaobank.com',
        ],
    },
    {
        id: 'private', // 민간 사이트 (네이버, 구글 등)
        hosts: ['nid.naver.com', 'ageverification.google.co.kr'],
    },
];

/** host가 속한 기본 지원 묶음 (없으면 undefined). 부분일치가 아니라 도메인 경계로 비교한다. */
function builtinGroupOf(host) {
    return BUILTIN_SITE_GROUPS.find(function (group) {
        return group.hosts.some(function (h) {
            return host === h || host.endsWith('.' + h);
        });
    });
}
