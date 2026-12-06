'use strict';

/* ============================================================
 * Auth Autofill (본인인증 자동완성) - popup script
 * (browserAPI는 common.js에서 제공 — popup.html 로드 순서상 먼저 로드됨)
 * ============================================================ */

/** i18n 메시지 */
function t(key, arg) {
    return browserAPI.i18n.getMessage(key, arg);
}

/** 요소 생성 (text는 textContent로 넣어 사용자 입력 XSS를 방지) */
function el(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className || '';
    if (text) {
        node.textContent = text;
    }
    return node;
}

/** 아이콘 경로 (24x24, 선 아이콘) */
const ICONS = {
    trash: 'M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
    x: 'M18 6 6 18M6 6l12 12',
    // 기본 지원 묶음 (BUILTIN_SITE_GROUPS의 id)
    phone: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
    gov: 'M3 21h18M5 21V10M19 21V10M9 21v-6h6v6M3 10l9-6 9 6z',
    pay: 'M3 6h18v12H3zM3 10h18',
    private: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
};

function icon(name) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.appendChild(path);
    return svg;
}

/* ----- 표시용 변환 ----- */

function getCarrierName(carrierCode) {
    const key = {
        1: 'carrier_SKT', 2: 'carrier_KT', 3: 'carrier_LGU',
        4: 'carrier_SKT_MNVO', 5: 'carrier_KT_MNVO', 6: 'carrier_LGU_MNVO',
    }[carrierCode];
    return key ? t(key) : '';
}

function getWay(wayCode) {
    return wayCode == '1' ? 'SMS' : 'PASS';
}

function formatPhoneNumber(phoneNumber) {
    // 숫자만 추출
    const numbers = phoneNumber.replace(/\D/g, '');

    if (numbers.length === 11) {
        // 11자리: 000-0000-0000
        return numbers.replace(/(\d{3})(\d{4})(\d{4})/, '$1-$2-$3');
    } else if (numbers.length === 10) {
        // 10자리: 000-000-0000
        return numbers.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3');
    }
    // 기본값: 원본 반환
    return phoneNumber;
}

/** 19900101 → 1990.01.01 */
function formatBirth(birth) {
    return String(birth).replace(/(\d{4})(\d{2})(\d{2})/, '$1.$2.$3');
}

/* ----- 프로필 CRUD ----- */

function addProfile(prof) {
    settingsStore.get(function (data) {
        const profilesOb = data.profiles ? JSON.parse(data.profiles) : { profiles: [] };
        profilesOb.profiles.push(prof);
        const newIndex = profilesOb.profiles.length - 1;

        settingsStore.set({
            profiles: JSON.stringify(profilesOb),
            selectedProfile: newIndex,
            on: 1,
        }, function () {
            location.reload();
        });
    });
}

function selectProfile(id) {
    settingsStore.set({
        selectedProfile: id,
        on: 1,
    }, function () {
        location.reload();
    });
}

function deleteProfile(id) {
    settingsStore.get(function (data) {
        const profilesOb = JSON.parse(data.profiles);
        delete profilesOb.profiles[id];

        settingsStore.set({
            profiles: JSON.stringify(profilesOb),
        }, function () {
            location.reload();
        });
    });
}

/* ----- 컨테이너 앱 (Safari, 삼성 인터넷) ----- */

/**
 * 컨테이너 앱이 이 화면을 웹뷰로 띄울 때 주입하는 핸들. 확장 팝업에서는 undefined.
 * - Safari 앱 (safari/Shared (App)/ViewController.swift): { platform: 'ios' | 'mac', canOpenSettings }
 * - 삼성 인터넷용 Android 앱 (samsung/app, SettingsActivity): { platform: 'android', canOpenSettings, openSettings() }
 */
const hostApp = window.authAutofillApp;

/** 앱 안내 문구의 메시지 키. Android 앱은 삼성 인터넷용 문구('…_samsung')를 쓴다. */
function appMessageKey(key) {
    return hostApp && hostApp.platform === 'android' ? key + '_samsung' : key;
}

/** 앱에서만 보이는 확장 안내 영역을 켠다 */
function setupAppSection() {
    if (!hostApp) {
        return;
    }
    document.body.classList.add('in-app', 'in-app-' + hostApp.platform);
    document.getElementById('appSection').hidden = false;

    const button = document.getElementById('app_open_settings');
    button.hidden = !hostApp.canOpenSettings;
    document.getElementById('app_open_settings_label').textContent = t(appMessageKey('app_open_settings'));
    button.addEventListener('click', function () {
        if (hostApp.openSettings) {
            hostApp.openSettings();
        } else {
            window.webkit.messageHandlers.controller.postMessage({ action: 'openSettings' });
        }
    });
    setExtensionState(null);
}

/** 앱이 확장의 켜짐 상태를 알려줄 때 호출한다 (true/false, 알 수 없으면 null) */
function setExtensionState(enabled) {
    const status = document.getElementById('app_extension_status');
    status.textContent = t(appMessageKey(enabled === true ? 'app_extension_on'
        : enabled === false ? 'app_extension_off'
        : 'app_extension_unknown'));
    status.classList.toggle('off', enabled === false);
}

/* ----- i18n ----- */

/** 요소 id → 메시지 키 */
const I18N_TEXT = {
    header_title: 'auth_autofill',
    tabProfiles: 'tab_profiles',
    tabSites: 'tab_sites',
    profiles_empty: 'profiles_empty',
    add_new_profile_btn: 'add_new_profile',
    app_open_settings_label: 'app_open_settings',
    add_new_profile_title: 'add_new_profile',
    builtin_sites_title: 'builtin_sites',
    trusted_sites_title: 'user_sites',
    trust_all_label: 'trust_all_label',
    trust_all_warning: 'trust_all_warning',
    name_label: 'name_label',
    phone_label: 'phone_label',
    carrier_label: 'carrier_label',
    birth_label: 'birth_label',
    nationality_label: 'nationality_label',
    gender_label: 'gender_label',
    auth_method_label: 'auth_method_label',
    op_carrier: 'carrier_select',
    op_skt: 'carrier_SKT',
    op_kt: 'carrier_KT',
    op_lgu: 'carrier_LGU',
    op_skt_mvno: 'carrier_SKT_MNVO',
    op_kt_mvno: 'carrier_KT_MNVO',
    op_lgu_mvno: 'carrier_LGU_MNVO',
    op_citizen: 'citizen',
    op_foreigner: 'foreigner',
    op_male: 'male',
    op_female: 'female',
    op_sms: 'sms',
    op_pass: 'pass',
    create_profile_btn: 'create_profile',
};

function i18n() {
    Object.keys(I18N_TEXT).forEach(function (id) {
        document.getElementById(id).textContent = t(I18N_TEXT[id]);
    });

    document.getElementById('name').placeholder = t('name_placeholder');
    document.getElementById('phone_number').placeholder = t('phone_placeholder');
    document.getElementById('birth').placeholder = t('birth_placeholder');

    // 글자가 없는 컨트롤의 이름
    document.getElementById('onoffswitch').setAttribute('aria-label', t('autofill_enable'));
    document.getElementById('onoffswitch').parentNode.title = t('autofill_enable');
    document.getElementById('cancelAddProfile').setAttribute('aria-label', t('cancel'));
    document.getElementById('cancelAddProfile').title = t('cancel');
}

/* ----- 프로필 목록 렌더링 ----- */

/**
 * 프로필 1개에 대한 <li> 요소를 만든다.
 * 줄 전체가 선택 버튼이고, 오른쪽 휴지통은 두 번 눌러야 삭제된다.
 */
function createProfileElement(profile, index, isSelected) {
    const li = el('li', 'row profile' + (isSelected ? ' selected' : ''));

    const main = el('button', 'profile-main');
    main.type = 'button';
    main.setAttribute('aria-pressed', String(isSelected));
    main.addEventListener('click', function () {
        if (!isSelected) {
            selectProfile(index);
        }
    });
    main.appendChild(el('span', 'radio'));

    const info = el('span', 'profile-info');
    const name = el('span', 'profile-name', profile.name);
    name.appendChild(el('span', 'chip', getCarrierName(profile.carrier)));
    name.appendChild(el('span', 'chip', getWay(profile.way)));
    info.appendChild(name);
    info.appendChild(el('span', 'sub', formatPhoneNumber(profile.phone_number) + ' · ' + formatBirth(profile.birth)));
    main.appendChild(info);
    li.appendChild(main);

    const del = el('button', 'icon-btn');
    del.type = 'button';
    del.title = t('delete');
    del.setAttribute('aria-label', t('delete'));
    del.appendChild(icon('trash'));
    // 실수 방지: 첫 클릭은 "삭제" 글자로 바뀌기만 하고, 한 번 더 눌러야 지운다. 포커스를 잃으면 원래대로.
    del.addEventListener('click', function () {
        if (del.classList.contains('confirm')) {
            deleteProfile(index);
            return;
        }
        del.classList.add('confirm');
        del.textContent = t('delete');
    });
    del.addEventListener('blur', function () {
        del.classList.remove('confirm');
        del.textContent = '';
        del.appendChild(icon('trash'));
    });
    li.appendChild(del);
    return li;
}

/* ----- 탭 ----- */

function showTab(name) {
    ['Profiles', 'Sites'].forEach(function (tab) {
        const on = tab === name;
        document.getElementById('tab' + tab).setAttribute('aria-selected', String(on));
        document.getElementById('panel' + tab).hidden = !on;
    });
}

/* ----- 프로필 추가 폼 ----- */

/** 라디오 그룹에서 고른 값 (안 골랐으면 '-1') */
function radioValue(name) {
    const checked = document.querySelector('input[name="' + name + '"]:checked');
    return checked ? checked.value : '-1';
}

/** 입력 오류를 폼 안에 표시하고 해당 칸으로 포커스를 옮긴다 */
function showFormError(target, messageKey) {
    document.getElementById('formError').textContent = t(messageKey);
    target.classList.add('invalid');
    (target.matches('input, select') ? target : target.querySelector('input')).focus();
}

function clearFormError() {
    document.getElementById('formError').textContent = '';
    document.querySelectorAll('#profileForm .invalid').forEach(function (node) {
        node.classList.remove('invalid');
    });
}

/* ----- 엔트리 포인트 ----- */

window.onload = function () {
    // 탭
    document.getElementById('tabProfiles').addEventListener('click', function () {
        showTab('Profiles');
    });
    document.getElementById('tabSites').addEventListener('click', function () {
        showTab('Sites');
    });

    // 자동완성 on/off 토글
    document.getElementById('onoffswitch').addEventListener('change', function () {
        settingsStore.set({
            on: (this.checked ? 1 : 0),
        });
    });

    // 프로필 추가 화면 열기/닫기
    document.getElementById('showAddProfileForm').addEventListener('click', function () {
        showAddProfileForm();
    });

    document.getElementById('cancelAddProfile').addEventListener('click', function () {
        hideAddProfileForm();
        clearForm();
    });

    // 고치기 시작하면 오류 표시를 지운다
    document.getElementById('profileForm').addEventListener('input', clearFormError);

    // 휴대폰번호 실시간 포맷팅
    const phoneInput = document.getElementById('phone_number');
    phoneInput.addEventListener('input', function (e) {
        // 현재 커서 위치 저장
        const cursorPosition = e.target.selectionStart;
        const oldLength = e.target.value.length;

        // 숫자만 추출
        let numbers = e.target.value.replace(/\D/g, '');

        // 11자리 제한
        if (numbers.length > 11) {
            numbers = numbers.substring(0, 11);
        }

        // 포맷팅 적용
        let formattedValue = '';
        if (numbers.length <= 3) {
            formattedValue = numbers;
        } else if (numbers.length <= 7) {
            if (numbers.length === 10) {
                // 10자리인 경우: 000-000-0000
                formattedValue = numbers.replace(/(\d{3})(\d{3})(\d{0,4})/, '$1-$2-$3');
            } else {
                // 11자리인 경우: 000-0000-0000
                formattedValue = numbers.replace(/(\d{3})(\d{0,4})/, '$1-$2');
            }
        } else if (numbers.length <= 11) {
            if (numbers.length === 10) {
                // 10자리: 000-000-0000
                formattedValue = numbers.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3');
            } else {
                // 11자리: 000-0000-0000
                formattedValue = numbers.replace(/(\d{3})(\d{4})(\d{4})/, '$1-$2-$3');
            }
        }

        e.target.value = formattedValue;

        // 커서 위치 조정
        const lengthDiff = formattedValue.length - oldLength;
        let newCursorPosition = cursorPosition + lengthDiff;

        // 하이픈 뒤로 커서가 이동했을 때 조정
        if (formattedValue.charAt(newCursorPosition - 1) === '-') {
            newCursorPosition++;
        }

        e.target.setSelectionRange(newCursorPosition, newCursorPosition);

        // 통신사 자동 선택
        autoSelectCarrier(formattedValue);
    });

    // 생년월일 입력 포맷팅 (YYYY/MM/DD)
    const birthInput = document.getElementById('birth');
    birthInput.addEventListener('input', function (e) {
        let numbers = e.target.value.replace(/\D/g, '');

        // 8자리 제한
        if (numbers.length > 8) {
            numbers = numbers.substring(0, 8);
        }

        let formattedValue = '';
        if (numbers.length <= 4) {
            formattedValue = numbers;
        } else if (numbers.length <= 6) {
            formattedValue = numbers.replace(/(\d{4})(\d{0,2})/, '$1/$2');
        } else {
            formattedValue = numbers.replace(/(\d{4})(\d{2})(\d{0,2})/, '$1/$2/$3');
        }

        e.target.value = formattedValue;
    });

    // 프로필 생성
    document.getElementById('profileForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        clearFormError();

        const name = document.getElementById('name');
        const carrier = document.getElementById('carrier');
        const phone_number = document.getElementById('phone_number');
        const birth = document.getElementById('birth');

        if (name.value.length < 2) {
            showFormError(name, 'enter_name');
            return;
        }

        // 휴대폰번호 검증 - 하이픈 제거하고 숫자만으로 검증
        const phoneNumbers = phone_number.value.replace(/\D/g, '');
        if (phoneNumbers.length < 10 || phoneNumbers.length > 11) {
            showFormError(phone_number, 'check_number');
            return;
        }

        if (carrier.value == '-1') {
            showFormError(carrier, 'select_carrier');
            return;
        }

        // 생년월일 검증 - 구분자 제거하고 숫자만으로 검증
        const birthNumbers = birth.value.replace(/\D/g, '');
        if (birthNumbers.length != 8) {
            showFormError(birth, 'check_birthday');
            return;
        }

        if (radioValue('gender') == '-1') {
            showFormError(document.getElementById('seg_gender'), 'select_gender');
            return;
        }

        if (radioValue('way') == '-1') {
            showFormError(document.getElementById('seg_way'), 'select_auth_method');
            return;
        }

        addProfile({
            'name': name.value,
            'carrier': carrier.value,
            'phone_number': phoneNumbers,
            'birth': birthNumbers,
            'gender': radioValue('gender'),
            'foreigner': radioValue('foreigner'),
            'way': radioValue('way'),
        });
    });

    renderProfiles();

    // 신뢰하는 사이트: 전체 허용 토글 + 목록
    document.getElementById('trustAllSwitch').addEventListener('change', function () {
        settingsStore.set({ trustAllDomains: this.checked }, renderTrusted);
    });
    renderTrusted();
    renderGroups();

    i18n();
    setupAppSection();
};

/* ----- 프로필 목록 ----- */

/** 자동완성 on/off 스위치와 저장된 프로필 목록을 다시 그린다 */
function renderProfiles() {
    settingsStore.get(function (data) {
        if (!(data.on === undefined)) {
            document.getElementById('onoffswitch').checked = (data.on ? true : false);
        } else {
            document.getElementById('onoffswitch').checked = true;
            settingsStore.set({ on: 1 });
        }

        const profilesOb = data.profiles ? JSON.parse(data.profiles) : { profiles: [] };
        const ul = document.getElementById('profilesUL');
        const selectedProfile = data.selectedProfile;

        ul.textContent = '';
        for (let i = 0; i < profilesOb.profiles.length; i++) {
            if (profilesOb.profiles[i]) {
                ul.appendChild(createProfileElement(profilesOb.profiles[i], i, selectedProfile == i));
            }
        }
        document.getElementById('profiles_empty').hidden = ul.children.length > 0;
    });
}

/**
 * 저장소 내용을 화면에 다시 반영한다 (입력 중인 폼은 건드리지 않는다).
 * 컨테이너 앱이 다시 활성화될 때 호출한다 — 그 사이 확장에서 바뀐 설정(허용한 사이트 등)을 보여 주기 위해서다.
 */
function refreshFromStore() {
    renderProfiles();
    renderGroups();
    renderTrusted();
}

/* ----- 기본 지원 사이트 묶음 ----- */

/** 묶음별 켜기/끄기 스위치를 그린다. 끈 묶음의 id만 disabledGroups에 저장한다. */
function renderGroups() {
    settingsStore.get(function (data) {
        const disabled = data.disabledGroups || [];
        const ul = document.getElementById('groupsUL');
        ul.textContent = '';

        BUILTIN_SITE_GROUPS.forEach(function (group) {
            const li = el('li', 'row');
            li.appendChild(icon(group.id));

            const info = el('div', 'group-info');
            info.appendChild(el('div', '', t('group_' + group.id)));
            // 어떤 도메인이 들어 있는지 펼쳐 볼 수 있다
            const details = el('details', 'sub');
            details.appendChild(el('summary', '', t('site_count', String(group.hosts.length))));
            group.hosts.forEach(function (host) {
                details.appendChild(el('div', '', host));
            });
            info.appendChild(details);
            li.appendChild(info);

            const sw = el('label', 'switch');
            const input = el('input');
            input.type = 'checkbox';
            input.checked = !disabled.includes(group.id);
            input.setAttribute('aria-label', t('group_' + group.id));
            input.addEventListener('change', function () {
                settingsStore.get(function (cur) {
                    const rest = (cur.disabledGroups || []).filter(function (id) { return id !== group.id; });
                    settingsStore.set({ disabledGroups: input.checked ? rest : rest.concat(group.id) });
                });
            });
            sw.appendChild(input);
            sw.appendChild(el('span', 'slider'));
            li.appendChild(sw);
            ul.appendChild(li);
        });
    });
}

/* ----- 신뢰하는 사이트 ----- */

/** 전체 허용 토글과 신뢰 도메인 목록을 다시 그린다 */
function renderTrusted() {
    settingsStore.get(function (data) {
        const list = data.trustedDomains || [];
        const trustAll = !!data.trustAllDomains;
        const ul = document.getElementById('trustedUL');
        const empty = document.getElementById('trusted_sites_empty');

        document.getElementById('trustAllSwitch').checked = trustAll;
        ul.textContent = '';
        ul.classList.toggle('inactive', trustAll);
        // 전체 허용 중에는 목록이 쓰이지 않는다
        empty.textContent = trustAll ? t('trusted_sites_inactive')
            : (list.length ? '' : t('trusted_sites_empty'));

        list.forEach(function (host) {
            const li = el('li', 'row site');
            // 파비콘: Google 파비콘 서비스 (없는 도메인은 기본 지구본 아이콘이 내려온다)
            const favicon = el('img', 'trusted-favicon');
            favicon.alt = '';
            favicon.src = 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=32';
            li.appendChild(favicon);
            li.appendChild(el('span', 'row-text', host));

            const btn = el('button', 'icon-btn');
            btn.type = 'button';
            btn.title = t('remove');
            btn.setAttribute('aria-label', t('remove') + ' ' + host);
            btn.appendChild(icon('x'));
            btn.addEventListener('click', function () {
                settingsStore.get(function (cur) {
                    settingsStore.set({
                        trustedDomains: (cur.trustedDomains || []).filter(function (h) { return h !== host; }),
                    }, renderTrusted);
                });
            });
            li.appendChild(btn);
            ul.appendChild(li);
        });
    });
}

/* ----- 휴대폰번호 → 통신사 자동 선택 ----- */

/**
 * 010 다음 4자리(식별번호) → 통신사 매핑 테이블.
 * 출처: 전기통신번호관리세칙 별표.
 */
const CARRIER_PREFIX_RANGES = [
    { start: 2000, end: 2099, carrier: 'SKT' },
    { start: 2100, end: 2179, carrier: 'SKT' },
    { start: 2180, end: 2199, carrier: 'KT' },
    { start: 2200, end: 2299, carrier: 'LG U+' },
    { start: 2300, end: 2399, carrier: 'LG U+' },
    { start: 2400, end: 2499, carrier: 'LG U+' },
    { start: 2500, end: 2599, carrier: 'KT' },
    { start: 2600, end: 2699, carrier: 'KT' },
    { start: 2700, end: 2799, carrier: 'KT' },
    { start: 2800, end: 2899, carrier: 'KT' },
    { start: 2900, end: 2999, carrier: 'KT' },
    { start: 3000, end: 3099, carrier: 'KT' },
    { start: 3100, end: 3199, carrier: 'SKT' },
    { start: 3200, end: 3299, carrier: 'KT' },
    { start: 3300, end: 3399, carrier: 'KT' },
    { start: 3400, end: 3499, carrier: 'KT' },
    { start: 3500, end: 3599, carrier: 'SKT' },
    { start: 3600, end: 3699, carrier: 'SKT' },
    { start: 3700, end: 3799, carrier: 'SKT' },
    { start: 3800, end: 3899, carrier: 'SKT' },
    { start: 3900, end: 3999, carrier: 'LG U+' },
    { start: 4000, end: 4099, carrier: 'SKT' },
    { start: 4100, end: 4199, carrier: 'SKT' },
    { start: 4200, end: 4299, carrier: 'KT' },
    { start: 4300, end: 4399, carrier: 'KT' },
    { start: 4400, end: 4499, carrier: 'KT' },
    { start: 4500, end: 4599, carrier: 'SKT' },
    { start: 4600, end: 4699, carrier: 'SKT' },
    { start: 4700, end: 4799, carrier: 'SKT' },
    { start: 4800, end: 4899, carrier: 'SKT' },
    { start: 4900, end: 4999, carrier: 'SKT' },
    { start: 5000, end: 5099, carrier: 'SKT' },
    { start: 5100, end: 5199, carrier: 'KT' },
    { start: 5200, end: 5299, carrier: 'SKT' },
    { start: 5300, end: 5399, carrier: 'SKT' },
    { start: 5400, end: 5499, carrier: 'SKT' },
    { start: 5500, end: 5599, carrier: 'LG U+' },
    { start: 5600, end: 5699, carrier: 'LG U+' },
    { start: 5700, end: 5799, carrier: 'LG U+' },
    { start: 5800, end: 5899, carrier: 'LG U+' },
    { start: 5900, end: 5969, carrier: 'SKT' },
    { start: 5970, end: 5999, carrier: '미배정' },
    { start: 6000, end: 6099, carrier: '미배정' },
    { start: 6100, end: 6199, carrier: '미배정' },
    { start: 6200, end: 6299, carrier: 'SKT' },
    { start: 6300, end: 6399, carrier: 'SKT' },
    { start: 6400, end: 6499, carrier: 'SKT' },
    { start: 6500, end: 6599, carrier: 'KT' },
    { start: 6600, end: 6699, carrier: 'KT' },
    { start: 6700, end: 6799, carrier: 'KT' },
    { start: 6800, end: 6899, carrier: 'KT' },
    { start: 6900, end: 6999, carrier: '미배정' },
    { start: 7000, end: 7099, carrier: '미배정' },
    { start: 7100, end: 7199, carrier: 'SKT' },
    { start: 7200, end: 7299, carrier: 'KT' },
    { start: 7300, end: 7399, carrier: 'KT' },
    { start: 7400, end: 7499, carrier: 'KT' },
    { start: 7500, end: 7599, carrier: 'LG U+' },
    { start: 7600, end: 7699, carrier: 'LG U+' },
    { start: 7700, end: 7799, carrier: 'LG U+' },
    { start: 7800, end: 7899, carrier: '미배정' },
    { start: 7900, end: 7999, carrier: 'LG U+' },
    { start: 8000, end: 8099, carrier: 'LG U+' },
    { start: 8100, end: 8199, carrier: 'LG U+' },
    { start: 8200, end: 8299, carrier: 'LG U+' },
    { start: 8300, end: 8399, carrier: 'LG U+' },
    { start: 8400, end: 8499, carrier: 'LG U+' },
    { start: 8500, end: 8599, carrier: 'SKT' },
    { start: 8600, end: 8699, carrier: 'SKT' },
    { start: 8700, end: 8799, carrier: 'SKT' },
    { start: 8800, end: 8899, carrier: 'SKT' },
    { start: 8900, end: 8999, carrier: 'SKT' },
    { start: 9000, end: 9099, carrier: 'SKT' },
    { start: 9100, end: 9199, carrier: 'SKT' },
    { start: 9200, end: 9299, carrier: 'SKT' },
    { start: 9300, end: 9399, carrier: 'SKT' },
    { start: 9400, end: 9499, carrier: 'SKT' },
    { start: 9500, end: 9599, carrier: 'KT' },
    { start: 9600, end: 9699, carrier: 'KT' },
    { start: 9700, end: 9799, carrier: 'KT' },
    { start: 9800, end: 9899, carrier: 'KT' },
    { start: 9900, end: 9999, carrier: 'KT' },
];

function getCarrierByPrefix(prefix) {
    const prefixNum = parseInt(prefix, 10);
    for (const range of CARRIER_PREFIX_RANGES) {
        if (prefixNum >= range.start && prefixNum <= range.end) {
            return range.carrier;
        }
    }
    return 'Unknown';
}

function getCarrierValue(carrierName) {
    switch (carrierName) {
        case 'SKT':
            return '1';
        case 'KT':
            return '2';
        case 'LG U+':
            return '3';
        default:
            return '-1';
    }
}

function autoSelectCarrier(phoneNumber) {
    // 숫자만 추출
    const numbers = phoneNumber.replace(/\D/g, '');

    // 010으로 시작하는 휴대폰번호인 경우에만 처리 (010 다음 4자리로 판별)
    if (numbers.length < 7 || !numbers.startsWith('010')) {
        return;
    }
    const carrierValue = getCarrierValue(getCarrierByPrefix(numbers.substring(3, 7)));
    if (carrierValue === '-1') {
        return;
    }
    const carrierSelect = document.getElementById('carrier');
    carrierSelect.value = carrierValue;

    // 자동으로 골랐다는 것을 잠깐 강조해 알린다
    carrierSelect.classList.add('flash');
    setTimeout(function () {
        carrierSelect.classList.remove('flash');
    }, 1000);
}

/* ----- 프로필 추가 화면 전환 ----- */

function showAddProfileForm() {
    document.getElementById('viewMain').hidden = true;
    document.getElementById('addProfileSection').hidden = false;
    document.getElementById('name').focus();
}

function hideAddProfileForm() {
    document.getElementById('addProfileSection').hidden = true;
    document.getElementById('viewMain').hidden = false;
}

function clearForm() {
    document.getElementById('profileForm').reset();
    clearFormError();
}
