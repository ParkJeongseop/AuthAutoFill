'use strict';

/* ============================================================
 * Auth Autofill (본인인증 자동완성) - 공통 모듈
 * content script(autofill.js)와 popup(script.js)이 함께 사용한다.
 * ============================================================ */

/** 브라우저 확장 API 핸들 (Firefox: browser, Chromium: chrome) */
const browserAPI = (typeof browser !== 'undefined') ? browser
                 : (typeof chrome !== 'undefined') ? chrome
                 : null;
