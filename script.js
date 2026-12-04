'use strict';

/* ============================================================
 * Auth Autofill (본인인증 자동완성) - popup script
 * (browserAPI는 common.js에서 제공 — popup.html 로드 순서상 먼저 로드됨)
 * ============================================================ */

/* ----- 표시용 변환 ----- */

function getCarrierName(carrierCode) {
    let name;
    if (carrierCode == '1') {
        name = browserAPI.i18n.getMessage('carrier_SKT');
    } else if (carrierCode == '2') {
        name = browserAPI.i18n.getMessage('carrier_KT');
    } else if (carrierCode == '3') {
        name = browserAPI.i18n.getMessage('carrier_LGU');
    } else if (carrierCode == '4') {
        name = browserAPI.i18n.getMessage('carrier_SKT_MNVO');
    } else if (carrierCode == '5') {
        name = browserAPI.i18n.getMessage('carrier_KT_MNVO');
    } else if (carrierCode == '6') {
        name = browserAPI.i18n.getMessage('carrier_LGU_MNVO');
    }
    return name;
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

/* ----- 프로필 CRUD ----- */

function addProfile(prof) {
    browserAPI.storage.sync.get(function (data) {
        const profilesOb = data.profiles ? JSON.parse(data.profiles) : { profiles: [] };
        profilesOb.profiles.push(prof);
        const newIndex = profilesOb.profiles.length - 1;

        browserAPI.storage.sync.set({
            profiles: JSON.stringify(profilesOb),
            selectedProfile: newIndex,
            on: 1,
        }, function () {
            location.reload();
        });
    });
}

function selectProfile(id) {
    browserAPI.storage.sync.set({
        selectedProfile: id,
        on: 1,
    }, function () {
        location.reload();
    });
}

function deleteProfile(id) {
    browserAPI.storage.sync.get(function (data) {
        const profilesOb = JSON.parse(data.profiles);
        delete profilesOb.profiles[id];

        browserAPI.storage.sync.set({
            profiles: JSON.stringify(profilesOb),
        }, function () {
            location.reload();
        });
    });
}

/* ----- i18n ----- */

function i18n() {
    // 헤더 및 메인 텍스트
    document.getElementById('header_title').innerText = browserAPI.i18n.getMessage('auth_autofill');
    document.getElementById('toggle_label').innerText = browserAPI.i18n.getMessage('autofill_enable');
    document.getElementById('saved_profiles_title').innerText = browserAPI.i18n.getMessage('saved_profiles');
    document.getElementById('trusted_sites_title').innerText = browserAPI.i18n.getMessage('trusted_sites');
    document.getElementById('trust_all_label').innerText = browserAPI.i18n.getMessage('trust_all_label');
    document.getElementById('trust_all_warning').innerText = browserAPI.i18n.getMessage('trust_all_warning');
    document.getElementById('add_new_profile_btn').innerText = browserAPI.i18n.getMessage('add_new_profile');
    document.getElementById('add_new_profile_title').innerText = browserAPI.i18n.getMessage('add_new_profile');

    // 폼 라벨
    document.getElementById('name_label').innerText = browserAPI.i18n.getMessage('name_label');
    document.getElementById('phone_label').innerText = browserAPI.i18n.getMessage('phone_label');
    document.getElementById('carrier_label').innerText = browserAPI.i18n.getMessage('carrier_label');
    document.getElementById('birth_label').innerText = browserAPI.i18n.getMessage('birth_label');
    document.getElementById('nationality_label').innerText = browserAPI.i18n.getMessage('nationality_label');
    document.getElementById('gender_label').innerText = browserAPI.i18n.getMessage('gender_label');
    document.getElementById('auth_method_label').innerText = browserAPI.i18n.getMessage('auth_method_label');

    // 입력 필드 placeholder
    document.getElementById('name').placeholder = browserAPI.i18n.getMessage('name_placeholder');
    document.getElementById('phone_number').placeholder = browserAPI.i18n.getMessage('phone_placeholder');
    document.getElementById('birth').placeholder = browserAPI.i18n.getMessage('birth_placeholder');

    // 통신사 옵션
    document.getElementById('op_carrier').innerText = browserAPI.i18n.getMessage('carrier_select');
    document.getElementById('op_skt').innerText = browserAPI.i18n.getMessage('carrier_SKT');
    document.getElementById('op_kt').innerText = browserAPI.i18n.getMessage('carrier_KT');
    document.getElementById('op_lgu').innerText = browserAPI.i18n.getMessage('carrier_LGU');
    document.getElementById('op_skt_mvno').innerText = browserAPI.i18n.getMessage('carrier_SKT_MNVO');
    document.getElementById('op_kt_mvno').innerText = browserAPI.i18n.getMessage('carrier_KT_MNVO');
    document.getElementById('op_lgu_mvno').innerText = browserAPI.i18n.getMessage('carrier_LGU_MNVO');

    // 국적 옵션
    document.getElementById('op_citizen').innerText = browserAPI.i18n.getMessage('citizen');
    document.getElementById('op_foreigner').innerText = browserAPI.i18n.getMessage('foreigner');

    // 성별 옵션
    document.getElementById('op_gender').innerText = browserAPI.i18n.getMessage('gender_select');
    document.getElementById('op_male').innerText = browserAPI.i18n.getMessage('male');
    document.getElementById('op_female').innerText = browserAPI.i18n.getMessage('female');

    // 인증방식 옵션
    document.getElementById('op_method').innerText = browserAPI.i18n.getMessage('auth_method_select');
    document.getElementById('op_sms').innerText = browserAPI.i18n.getMessage('sms');
    document.getElementById('op_pass').innerText = browserAPI.i18n.getMessage('pass');

    // 버튼 텍스트
    document.getElementById('create_profile_btn').innerText = browserAPI.i18n.getMessage('create_profile');
    document.getElementById('cancel_btn').innerText = browserAPI.i18n.getMessage('cancel');
}

/* ----- 프로필 목록 렌더링 ----- */

/** 클래스명을 가진 <i> 아이콘 요소 생성 */
function createIcon(className) {
    const icon = document.createElement('i');
    icon.className = className;
    return icon;
}

/**
 * 프로필 1개에 대한 <li> 요소를 DOM API로 생성한다.
 * (innerHTML 대신 textContent를 사용해 사용자 입력 XSS를 방지)
 */
function createProfileElement(profile, index, isSelected) {
    const li = document.createElement('li');
    li.id = index;
    li.className = 'profile-item' + (isSelected ? ' profile-selected' : '');

    const card = document.createElement('div');
    card.className = 'profile-card';

    // 정보 영역
    const info = document.createElement('div');
    info.className = 'profile-info';

    const header = document.createElement('div');
    header.className = 'profile-header';

    const nameWrap = document.createElement('div');
    nameWrap.className = 'profile-name';
    nameWrap.appendChild(createIcon('fas fa-user-circle'));
    const nameSpan = document.createElement('span');
    nameSpan.textContent = profile.name; // 사용자 입력 — textContent로 안전하게 삽입
    nameWrap.appendChild(nameSpan);

    const badges = document.createElement('div');
    badges.className = 'profile-badges';
    const carrierBadge = document.createElement('span');
    carrierBadge.className = 'badge badge-carrier';
    carrierBadge.textContent = getCarrierName(profile.carrier);
    const methodBadge = document.createElement('span');
    methodBadge.className = 'badge badge-method';
    methodBadge.textContent = getWay(profile.way);
    badges.appendChild(carrierBadge);
    badges.appendChild(methodBadge);

    header.appendChild(nameWrap);
    header.appendChild(badges);

    const details = document.createElement('div');
    details.className = 'profile-details';
    const phoneWrap = document.createElement('div');
    phoneWrap.className = 'profile-phone';
    phoneWrap.appendChild(createIcon('fas fa-mobile-alt'));
    const phoneSpan = document.createElement('span');
    phoneSpan.textContent = formatPhoneNumber(profile.phone_number);
    phoneWrap.appendChild(phoneSpan);
    details.appendChild(phoneWrap);

    info.appendChild(header);
    info.appendChild(details);

    // 액션 영역
    const actions = document.createElement('div');
    actions.className = 'profile-actions';

    if (!isSelected) {
        const selectBtn = document.createElement('button');
        selectBtn.id = index;
        selectBtn.className = 'select profile-btn btn-select';
        selectBtn.title = '선택';
        const selectIcon = createIcon('select fas fa-check');
        selectIcon.id = index;
        selectBtn.appendChild(selectIcon);
        actions.appendChild(selectBtn);
    } else {
        const indicator = document.createElement('div');
        indicator.className = 'selected-indicator';
        indicator.appendChild(createIcon('fas fa-star'));
        actions.appendChild(indicator);
    }

    const deleteBtn = document.createElement('button');
    deleteBtn.id = index;
    deleteBtn.className = 'delete profile-btn btn-delete';
    deleteBtn.title = '삭제';
    const deleteIcon = createIcon('delete fas fa-trash');
    deleteIcon.id = index;
    deleteBtn.appendChild(deleteIcon);
    actions.appendChild(deleteBtn);

    card.appendChild(info);
    card.appendChild(actions);
    li.appendChild(card);
    return li;
}

/* ----- 엔트리 포인트 ----- */

window.onload = function () {
    // 프로필 목록 클릭 (이벤트 위임)
    const list = document.getElementById('profilesUL');
    list.addEventListener('click', function (ev) {
        const id = ev.target.id;
        const btn = ev.target.classList[0];
        if (btn === 'select') {
            selectProfile(id);
        } else if (btn === 'delete') {
            deleteProfile(id);
        }
    }, false);

    // 자동완성 on/off 토글
    document.getElementById('onoffswitch').addEventListener('change', function () {
        browserAPI.storage.sync.set({
            on: (this.checked ? 1 : 0),
        });
    });

    // 새 프로필 추가 폼 토글
    document.getElementById('showAddProfileForm').addEventListener('click', function () {
        showAddProfileForm();
    });

    document.getElementById('cancelAddProfile').addEventListener('click', function () {
        hideAddProfileForm();
        clearForm();
    });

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
    document.getElementById('addProfile').addEventListener('click', function () {
        const name = document.getElementById('name');
        const carrier = document.getElementById('carrier');
        const phone_number = document.getElementById('phone_number');
        const birth = document.getElementById('birth');
        const gender = document.getElementById('gender');
        const foreigner = document.getElementById('foreigner');
        const way = document.getElementById('way');

        if (name.value.length < 2) {
            window.alert(browserAPI.i18n.getMessage('enter_name'));
            name.focus();
            name.select();
            return false;
        }

        if (carrier.value == '-1') {
            window.alert(browserAPI.i18n.getMessage('select_carrier'));
            carrier.focus();
            return false;
        }

        // 휴대폰번호 검증 - 하이픈 제거하고 숫자만으로 검증
        const phoneNumbers = phone_number.value.replace(/\D/g, '');
        if (phoneNumbers.length < 10 || phoneNumbers.length > 11) {
            window.alert(browserAPI.i18n.getMessage('check_number'));
            phone_number.focus();
            phone_number.select();
            return false;
        }

        // 생년월일 검증 - 하이픈 제거하고 숫자만으로 검증
        const birthNumbers = birth.value.replace(/\D/g, '');
        if (birthNumbers.length != 8) {
            window.alert(browserAPI.i18n.getMessage('check_birthday'));
            birth.focus();
            birth.select();
            return false;
        }

        if (gender.value == '-1') {
            window.alert(browserAPI.i18n.getMessage('select_gender'));
            gender.focus();
            return false;
        }

        if (way.value == '-1') {
            window.alert(browserAPI.i18n.getMessage('select_auth_method'));
            way.focus();
            return false;
        }

        const profile = {
            'name': name.value,
            'carrier': carrier.value,
            'phone_number': phone_number.value.replace(/\D/g, ''),
            'birth': birth.value.replace(/\D/g, ''),
            'gender': gender.value,
            'foreigner': foreigner.value,
            'way': way.value,
        };

        addProfile(profile);
    });

    // 저장된 프로필 목록 렌더링
    browserAPI.storage.sync.get(function (data) {
        if (!(data.on === undefined)) {
            document.getElementById('onoffswitch').checked = (data.on ? true : false);
        } else {
            document.getElementById('onoffswitch').checked = true;
            browserAPI.storage.sync.set({ on: 1 });
        }

        const profilesOb = data.profiles ? JSON.parse(data.profiles) : { profiles: [] };
        const ul = document.getElementById('profilesUL');
        const selectedProfile = data.selectedProfile;

        for (let i = 0; i < profilesOb.profiles.length; i++) {
            if (profilesOb.profiles[i]) {
                ul.appendChild(createProfileElement(profilesOb.profiles[i], i, selectedProfile == i));
            }
        }
    });

    // 신뢰하는 사이트: 전체 허용 토글 + 목록
    document.getElementById('trustAllSwitch').addEventListener('change', function () {
        browserAPI.storage.sync.set({ trustAllDomains: this.checked }, renderTrusted);
    });
    renderTrusted();

    i18n();
};

/* ----- 신뢰하는 사이트 ----- */

/** 전체 허용 토글과 신뢰 도메인 목록을 다시 그린다 */
function renderTrusted() {
    browserAPI.storage.sync.get(function (data) {
        const list = data.trustedDomains || [];
        const trustAll = !!data.trustAllDomains;
        const ul = document.getElementById('trustedUL');
        const empty = document.getElementById('trusted_sites_empty');

        document.getElementById('trustAllSwitch').checked = trustAll;
        ul.textContent = '';
        ul.classList.toggle('inactive', trustAll);
        // 전체 허용 중에는 목록이 쓰이지 않는다
        empty.innerText = trustAll ? browserAPI.i18n.getMessage('trusted_sites_inactive')
            : (list.length ? '' : browserAPI.i18n.getMessage('trusted_sites_empty'));

        list.forEach(function (host) {
            const li = document.createElement('li');
            // 파비콘: Google 파비콘 서비스 (없는 도메인은 기본 지구본 아이콘이 내려온다)
            const icon = document.createElement('img');
            icon.className = 'trusted-favicon';
            icon.alt = '';
            icon.src = 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=32';
            li.appendChild(icon);
            const span = document.createElement('span');
            span.textContent = host;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'trusted-remove';
            btn.textContent = browserAPI.i18n.getMessage('remove');
            btn.addEventListener('click', function () {
                browserAPI.storage.sync.get(function (cur) {
                    browserAPI.storage.sync.set({
                        trustedDomains: (cur.trustedDomains || []).filter(function (h) { return h !== host; }),
                    }, renderTrusted);
                });
            });
            li.appendChild(span);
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

    // 010으로 시작하는 11자리 휴대폰번호인 경우에만 처리
    if (numbers.length >= 7 && numbers.startsWith('010')) {
        // 010 다음 4자리 추출
        const prefix = numbers.substring(3, 7);
        if (prefix.length === 4) {
            const carrierName = getCarrierByPrefix(prefix);
            const carrierValue = getCarrierValue(carrierName);

            // 통신사 선택
            const carrierSelect = document.getElementById('carrier');
            if (carrierSelect && carrierValue !== '-1') {
                carrierSelect.value = carrierValue;

                // 시각적 피드백 (선택된 통신사 하이라이트)
                carrierSelect.style.borderColor = '#667eea';
                carrierSelect.style.boxShadow = '0 0 0 3px rgba(102, 126, 234, 0.1)';
                setTimeout(function () {
                    carrierSelect.style.borderColor = '';
                    carrierSelect.style.boxShadow = '';
                }, 1000);
            }
        }
    }
}

/* ----- 폼 토글 ----- */

function showAddProfileForm() {
    const addProfileSection = document.getElementById('addProfileSection');
    addProfileSection.style.display = 'block';
    addProfileSection.classList.add('slide-down');

    // 첫 번째 입력 필드에 포커스
    setTimeout(function () {
        document.getElementById('name').focus();
    }, 300);
}

function hideAddProfileForm() {
    const addProfileSection = document.getElementById('addProfileSection');
    addProfileSection.classList.remove('slide-down');
    addProfileSection.classList.add('slide-up');

    setTimeout(function () {
        addProfileSection.style.display = 'none';
        addProfileSection.classList.remove('slide-up');
    }, 300);
}

function clearForm() {
    document.getElementById('name').value = '';
    document.getElementById('carrier').value = '-1';
    document.getElementById('phone_number').value = '';
    document.getElementById('birth').value = '';
    document.getElementById('gender').value = '-1';
    document.getElementById('foreigner').value = '0';
    document.getElementById('way').value = '-1';

    // 통신사 선택 박스 스타일 초기화
    const carrierSelect = document.getElementById('carrier');
    carrierSelect.style.borderColor = '';
    carrierSelect.style.boxShadow = '';
}
