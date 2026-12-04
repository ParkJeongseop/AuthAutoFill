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
