'use strict';

/* ============================================================
 * Auth Autofill (본인인증 자동완성) - content script
 * 한국 휴대전화 본인인증 서비스 자동완성 브라우저 확장 프로그램
 * (browserAPI는 common.js에서 제공 — manifest content_scripts 순서상 먼저 로드됨)
 * ============================================================ */

const DEBUG = false;

/** 개발용 로그 (DEBUG=true 일 때만 출력) */
function log(msg) {
    if (DEBUG) {
        console.log(msg);
    }
}

/* ----- 상수 ----- */

const CARRIER = {
    SKT: '1',
    KT: '2',
    LGU: '3',
    SKT_MVNO: '4',
    KT_MVNO: '5',
    LGU_MVNO: '6',
};

const WAY = {
    SMS: '1',
    PASS: '2',
};

const POLL_INTERVAL = 500;
const POLL_TIMEOUT = 5 * 60 * 1000; // 5분 경과 후 폴링 자동 종료(인증 페이지 수명 초과 시 누수 방지)

/* ----- 도메인 유틸 ----- */

/**
 * 주민등록번호 7번째 자리(성별) 계산
 * 9/0: 1800년대, 1/2: 1900년대, 3/4: 2000년대,
 * 5/6: 1900년대 외국인, 7/8: 2000년대 외국인
 * @param {string} birth - 생년월일 8자리
 * @param {string} gender - 성별 코드 ('1' 남, '2' 여)
 * @param {string} foreigner - 내/외국인 코드 ('0' 내국인, '1' 외국인)
 * @returns {number|string} 주민등록번호 7번째 자리
 */
function getRrnGenderNum(birth, gender, foreigner) {
    const century = birth.substr(0, 2);
    if (century === '18') {
        return gender === '1' ? 9 : 0;
    }
    if (century === '19' && foreigner === '0') {
        return gender;
    }
    if (century === '20' && foreigner === '0') {
        return Number(gender) + 2;
    }
    if (century === '19' && foreigner === '1') {
        return Number(gender) + 4;
    }
    if (century === '20' && foreigner === '1') {
        return Number(gender) + 6;
    }
    return gender; // 예외 입력 fallback
}

/** MNO(이동통신망사업자: SKT, KT, LGU+) 여부 */
function isMNO(carrierCode) {
    return Number(carrierCode) < 4;
}

/** MVNO(가상이동통신망사업자: 알뜰폰) 여부 */
function isMVNO(carrierCode) {
    return !isMNO(carrierCode);
}

/* ----- DOM 유틸 ----- */

/** querySelector 단축 (셀렉터가 falsy면 null 반환) */
function $(selector) {
    return selector ? document.querySelector(selector) : null;
}

/** getElementById 단축 (id가 falsy면 null 반환) */
function $id(id) {
    return id ? document.getElementById(id) : null;
}

/** 요소에 이벤트 발생 (요소가 없으면 무시) */
function fire(element, eventType) {
    if (element) {
        element.dispatchEvent(new Event(eventType, { bubbles: true }));
    }
}

/** 요소 값 설정 + 선택적 이벤트 발생 (요소가 없으면 무시) */
function setValue(element, value, eventType) {
    if (!element) {
        return;
    }
    element.value = value;
    if (eventType) {
        fire(element, eventType);
    }
}

/** 요소 클릭 (요소가 없으면 무시) */
function clickEl(element) {
    if (element) {
        element.click();
    }
}

/** 요소 포커스 (요소가 없으면 무시) */
function focusEl(element) {
    if (element) {
        element.focus();
    }
}

/**
 * 통신사 코드에 따라 map에서 값을 선택
 * @param {string} code - CARRIER 코드
 * @param {object} map - { skt, kt, lgu, sktMvno, ktMvno, lguMvno } 일부/전체
 */
function pickByCarrier(code, map) {
    switch (code) {
        case CARRIER.SKT: return map.skt;
        case CARRIER.KT: return map.kt;
        case CARRIER.LGU: return map.lgu;
        case CARRIER.SKT_MVNO: return map.sktMvno;
        case CARRIER.KT_MVNO: return map.ktMvno;
        case CARRIER.LGU_MVNO: return map.lguMvno;
        default: return undefined;
    }
}

/**
 * 폴링 헬퍼. callback을 POLL_INTERVAL 주기로 반복 실행한다.
 * callback은 인자로 stop()을 받아 스스로 폴링을 멈출 수 있다.
 * @returns {number} interval ID
 */
function poll(callback) {
    const id = setInterval(function () {
        try {
            callback(function () { clearInterval(id); });
        } catch (e) {
            log(e);
        }
    }, POLL_INTERVAL);
    setTimeout(function () { clearInterval(id); }, POLL_TIMEOUT);
    return id;
}

/* ============================================================
 * MOIS "민간 간편인증 서비스" 자동완성
 * ============================================================ */

// #oacxEmbededContents 임베드 폼의 공통 셀렉터
const OACX = '#oacxEmbededContents > div:nth-child(2) > div > div.formLayout > section > form > div.tab-content > div:nth-child(1) > ul';
const oacxName = OACX + ' > li:nth-child(1) > div.ul-td > input[type=text]';
const oacxBirth8 = OACX + ' > li:nth-child(2) > div.ul-td > input';
const oacxBirth6 = OACX + ' > li.oacx-ssn > div.ul-td > input[type=text]:nth-child(1)';
const oacxRrn = OACX + ' > li.oacx-ssn > div.ul-td > input[type=password]:nth-child(2)';
const oacxPhone1 = OACX + ' > li:nth-child(4) > div.ul-td > select:nth-child(2)';
const oacxPhone1None = OACX + ' > li.none-telecom > div.ul-td > select:nth-child(2)';
const oacxPhone2 = OACX + ' > li:nth-child(4) > div.ul-td > input';
const oacxCarrier = OACX + ' > li.telecom > div.ul-td > select.one-third.mr15';
const oacxCarrier4 = OACX + ' > li:nth-child(4) > div.ul-td > select.one-third.mr15';

// #submitFm 테이블형 폼의 통신사 셀렉터
const submitFmCarrier = '#submitFm > table > tbody > tr.telecom > td > select:nth-child(1)';
const submitFmPhone1 = '#submitFm > table > tbody > tr.telecom > td > select:nth-child(2)';

/**
 * MOIS 간편인증 폼 1개를 자동완성한다.
 * cfg: { name, birth8, birth6, rrn, phone1, phone2, carrier, agree } - 각 input 셀렉터(null 허용)
 * @returns {number} interval ID
 */
function autofillMois(profile, cfg) {
    return poll(function () {
        setValue($(cfg.name), profile.name, 'input');
        setValue($(cfg.birth8), profile.birth, 'input');
        setValue($(cfg.birth6), profile.birth.substr(2, 6), 'input');
        setValue($(cfg.phone1), profile.phone_number.substr(0, 3), 'change');
        setValue($(cfg.phone2), profile.phone_number.substr(3, 8), 'input');

        const carrierEl = $(cfg.carrier);
        if (carrierEl) {
            const letter = pickByCarrier(profile.carrier, {
                skt: 'S', kt: 'K', lgu: 'L',
                sktMvno: 'S', ktMvno: 'K', lguMvno: 'L',
            });
            if (letter) {
                carrierEl.value = letter;
            }
            fire(carrierEl, 'change');
        }

        const agreeEl = $(cfg.agree);
        if (agreeEl && !agreeEl.checked) {
            agreeEl.click();
            focusEl($(cfg.rrn)); // 주민등록번호 입력 포커스
        }
    });
}

/**
 * MOIS 사이트 자동완성 실행. cfg에 altPhone1/altPhone2가 있으면
 * 전화번호 셀렉터만 바꿔 한 번 더 실행한다(페이지 변형 대응).
 */
function runMois(profile, cfg) {
    autofillMois(profile, cfg);
    if (cfg.altPhone1 !== undefined || cfg.altPhone2 !== undefined) {
        autofillMois(profile, Object.assign({}, cfg, {
            phone1: cfg.altPhone1,
            phone2: cfg.altPhone2,
        }));
    }
}

/** 모바일 신분증 자동완성 (정부24 및 미등록 사이트 폴백 공통) */
function pollMobileId(profile) {
    return poll(function () {
        setValue($('#name'), profile.name);
        setValue($('#telno'), profile.phone_number);
        const agree = $('#allAgree');
        if (agree && !agree.checked) {
            agree.click();
        }
    });
}

/**
 * MOIS 간편인증 사이트 설정 테이블.
 * 핸들러 로직이 동일하고 셀렉터만 다른 사이트들을 데이터로 관리한다.
 */
const MOIS_SITES = {
    'efamily.scourt.go.kr': { // 가족관계등록시스템
        name: null, birth8: null, birth6: null, rrn: null,
        phone1: oacxPhone1, phone2: oacxPhone2,
        carrier: OACX + ' > li.telecom > div.ul-td > select.one-third',
        agree: '#totalAgree',
    },
    'www.efine.go.kr': { // 교통민원24
        name: '#oacx_name', birth8: null, birth6: '#oacx_num1', rrn: '#oacx_num2',
        phone1: submitFmPhone1, phone2: '#oacx_phone3',
        altPhone1: '#oacx_phone1', altPhone2: '#oacx_phone2',
        carrier: submitFmCarrier, agree: '#oacx_total',
    },
    'www.egroup.go.kr': { // 기업집단포털
        name: oacxName, birth8: oacxBirth8, birth6: null, rrn: null,
        phone1: oacxPhone1, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#policy4',
    },
    'www.icl.go.kr': { // 학자금상환 시스템
        name: '#oacx_name', birth8: '#oacx_birth', birth6: null, rrn: null,
        phone1: '#submitFm > table > tbody > tr:nth-child(4) > td > select:nth-child(2)',
        phone2: '#oacx_phone3',
        carrier: '#submitFm > table > tbody > tr:nth-child(4) > td > select:nth-child(1)',
        agree: '#oacx_total',
    },
    'minwon.moj.go.kr': { // 법무부 온라인민원서비스
        name: oacxName, birth8: oacxBirth8, birth6: null, rrn: null,
        phone1: oacxPhone1, phone2: oacxPhone2, carrier: oacxCarrier4, agree: '#totalAgree',
    },
    'www.kosaf.go.kr': { // 한국장학재단
        name: oacxName, birth8: null, birth6: oacxBirth6, rrn: oacxRrn,
        phone1: oacxPhone1, phone2: oacxPhone2, carrier: oacxCarrier4, agree: '#totalAgree',
    },
    'www.epost.go.kr': { // 인터넷우체국
        name: '#oacx_name', birth8: '#oacx_birth', birth6: null, rrn: null,
        phone1: '#oacx_phone1', phone2: '#oacx_phone2',
        altPhone1: submitFmPhone1, altPhone2: '#oacx_phone3',
        carrier: submitFmCarrier, agree: '#oacx_total',
    },
    'www.epeople.go.kr': { // 국민신문고
        name: '#oacx_name', birth8: null, birth6: '#oacx_num1', rrn: '#oacx_num2',
        phone1: '#oacx_phone1', phone2: '#oacx_phone2',
        altPhone1: submitFmPhone1, altPhone2: '#oacx_phone3',
        carrier: submitFmCarrier, agree: '#oacx_total',
    },
    'cert.mma.go.kr': { // 병무민원
        name: null, birth8: null, birth6: null, rrn: null,
        phone1: oacxPhone1, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    },
    'www.nfqs.go.kr': { // 국립수산물품질관리원
        name: '#oacx_name', birth8: '#oacx_birth', birth6: null, rrn: null,
        phone1: '#oacx_phone1', phone2: '#oacx_phone2',
        altPhone1: submitFmPhone1, altPhone2: '#oacx_phone3',
        carrier: submitFmCarrier, agree: '#oacx_policy3',
    },
    'datalab.nts.go.kr': { // 국세통계센터시스템
        name: oacxName, birth8: oacxBirth8, birth6: null, rrn: null,
        phone1: oacxPhone1, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    },
    'www.4insure.or.kr': { // 4대사회보험정보연계센터
        name: oacxName, birth8: null, birth6: oacxBirth6, rrn: oacxRrn,
        phone1: oacxPhone1, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    },
    'www.animal.go.kr': { // 동물보호관리 시스템
        name: oacxName, birth8: oacxBirth8, birth6: null, rrn: null,
        phone1: oacxPhone1, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#policy4',
    },
    'egdrs.scourt.go.kr': { // 전자후견등기 시스템
        name: null, birth8: null, birth6: null, rrn: oacxRrn,
        phone1: oacxPhone1None, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    },
    'www.kics.go.kr': { // 형사사법포털
        name: oacxName, birth8: null, birth6: oacxBirth6, rrn: oacxRrn,
        phone1: oacxPhone1None, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    },
    'www.e-health.go.kr': { // 공공보건포털
        name: oacxName, birth8: null, birth6: oacxBirth6, rrn: oacxRrn,
        phone1: oacxPhone1None, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    },
    'www.eshare.go.kr': { // 공유누리
        name: '#oacx_name', birth8: '#oacx_birth', birth6: null, rrn: null,
        phone1: '#oacx_phone1', phone2: '#oacx_phone2',
        carrier: submitFmCarrier, agree: '#oacx_policy3',
    },
    'etax.seoul.go.kr': { // 서울특별시 전자고지납부시스템(ETAX)
        name: oacxName, birth8: oacxBirth8, birth6: null, rrn: null,
        phone1: oacxPhone1None, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    },
    'www.wetax.go.kr': { // 위택스
        name: oacxName, birth8: oacxBirth8, birth6: null, rrn: null,
        phone1: oacxPhone1None, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    },
    'cartax.seoul.go.kr': { // 서울특별시 교통위반단속조회 서비스
        name: '#oacx_name', birth8: null, birth6: '#oacx_num1', rrn: '#oacx_num2',
        phone1: '#oacx_phone1', phone2: '#oacx_phone2',
        carrier: submitFmCarrier, agree: '#oacx_total',
    },
    'www.patent.go.kr': { // 특허로
        name: '#oacx_name', birth8: null, birth6: '#oacx_num1', rrn: '#oacx_num2',
        phone1: '#oacx_phone1', phone2: '#oacx_phone2',
        altPhone1: '#oacx_phone1', altPhone2: '#oacx_phone3',
        carrier: submitFmCarrier, agree: '#oacx_total',
    },
    'www.onmydata.go.kr': { // 범정부 마이데이터
        name: '#userNm', birth8: '#birthday', birth6: null, rrn: null,
        phone1: '#USR_PHONE_1', phone2: '#USR_PHONE_2',
        carrier: '#USR_PHONE_0', agree: '#total_chk',
    },
};

/* ============================================================
 * 통신사 / 결제 / 특수 사이트 핸들러
 * ============================================================ */

/** 나이스신용평가정보 */
function handleNice(profile) {
    log('나이스신용평가정보');

    if ($id('telcomSK')) { // 통신사 선택페이지
        log('통신사 선택페이지');
        const telcomId = pickByCarrier(profile.carrier, {
            skt: 'telcomSK', kt: 'telcomKT', lgu: 'telcomLG',
            sktMvno: 'telcomSM', ktMvno: 'telcomKM', lguMvno: 'telcomLM',
        });
        clickEl($id(telcomId));
    } else if ($('#frm > section > div > ul > li:nth-child(1) > button')) {
        // 인증방식 선택페이지 (모바일에서 PASS 선택시)
        if (profile.way === WAY.SMS) {
            try {
                $('#frm > section > div > ul > li:nth-child(3) > button').click();
            } catch (e) {
                // 모바일 페이지
                clickEl($('#frm > section > div > ul > li:nth-child(2) > button'));
            }
        } else if (profile.way === WAY.PASS) {
            clickEl($('#frm > section > div > ul > li:nth-child(1) > button'));
        }
        clickEl($id('mobileCertAgree'));
        clickEl($id('btnMobileCertStart'));
    } else if ($id('userName')) {
        if (profile.way === WAY.SMS) {
            setValue($id('userName'), profile.name);
            clickEl($id('btnSubmit'));
            setValue($id('myNum1'), profile.birth.substr(2, 6));
            setValue($id('myNum2'), getRrnGenderNum(profile.birth, profile.gender, profile.foreigner));
            const telStep = $('#frm > div > div.group_smsway > ul > li.step_item.step_tel');
            if (telStep) {
                telStep.classList.add('on');
            }
            setValue($id('mobileNo'), profile.phone_number);
            const captchaStep = $('#frm > div > div.group_smsway > ul > li.step_item.step_captcha');
            if (captchaStep) {
                captchaStep.classList.add('on');
            }
            focusEl($id('captchaAnswer'));
        } else if (profile.way === WAY.PASS) {
            if ($id('userName')) {
                // PC
                setValue($id('userName'), profile.name);
                clickEl($('#frm > div > div.group_smsway > button'));
                setValue($id('mobileNo'), profile.phone_number);
                const captchaStep = $('#frm > div > div.group_smsway > ul > li.step_item.step_captcha');
                if (captchaStep) {
                    captchaStep.classList.add('on');
                }
                focusEl($id('captchaAnswer'));
            } else {
                // 모바일
                clickEl($id('btnTransaction'));
            }
        }
    } else if ($id('certCode')) {
        // 인증번호 입력페이지
        focusEl($id('certCode'));
    }
}

/** 서울신용평가정보 */
function handleSiren24(profile) {
    log('서울신용평가정보');
    const path = window.location.pathname;

    if (path.includes('/pcc_V3_j10.jsp')) { // 통신사 선택페이지
        log('통신사 선택 페이지');
        const idx = pickByCarrier(profile.carrier, {
            skt: 1, kt: 2, lgu: 3, sktMvno: 4, ktMvno: 5, lguMvno: 6,
        });
        clickEl($('body > div.container > section > div > ul > li:nth-child(' + idx + ') > button'));
    } else if (path.includes('/pcc_V3_j30_certHpTi00.jsp')) {
        if (profile.way === WAY.SMS) {
            clickEl($('body > div.container > section > div > ul > li:nth-child(3) > button'));
        } else if (profile.way === WAY.PASS) {
            clickEl($('body > div.container > section > div > ul > li:nth-child(1) > button'));
        }
        clickEl($('#check_txt')); // 약관 동의
        clickEl($('body > div.container > section > div > div > button')); // 다음 버튼
    } else if (path.includes('/pcc_V3_j30_certHpTi01.jsp')) {
        setValue($id('userName'), profile.name);
        clickEl($('body > div.container.h830 > section > div > div.group_smsway > button'));
        setValue($id('myNum1'), profile.birth.substr(2, 6));
        setValue($id('myNum2'), getRrnGenderNum(profile.birth, profile.gender, profile.foreigner), 'keyup');
        setValue($id('mobileNo'), profile.phone_number, 'keyup');
        focusEl($id('captchaInput'));
    } else if (path.includes('/pcc_V3_j30_certHpTiApp01.jsp')) { // PASS 인증
        setValue($id('userName'), profile.name);
        clickEl($('body > div.container > section > div > div.group_smsway > button'));
        setValue($id('mobileNo'), profile.phone_number, 'keyup');
        focusEl($id('captchaInput'));
    } else if (path.includes('/pcc_V3_j30_certHpTi03_api.jsp')) {
        // 인증번호 입력페이지
        focusEl($id('codeSms'));
    }
}

/** 코리아크레딧뷰로 */
function handleOkName(profile) {
    log('코리아크레딧뷰로');
    const isPC = !window.location.pathname.includes('MCommonSvl');

    if (!isPC) { // 모바일
        if ($('#sms_auth') && !$('#nm')) { // 인증방식 선택 페이지
            if (profile.way === WAY.SMS) {
                clickEl($('#sms_auth'));
            } else if (profile.way === WAY.PASS) {
                clickEl($('#push_auth'));
            }
        } else {
            setValue($id('nm'), profile.name);
            if ($id('ssn6')) {
                setValue($id('ssn6'), profile.birth.substr(2, 6));
                setValue($id('ssn1'), getRrnGenderNum(profile.birth, profile.gender, profile.foreigner));
            }
            setValue($id('mbphn_no'), profile.phone_number);
            focusEl($id('captchaCode'));
        }
    } else if ($('#ct > form > fieldset > ul.agency_select__items')) { // 통신사 선택페이지
        log('통신사 선택페이지');
        const carrierBtn = pickByCarrier(profile.carrier, {
            skt: 'agency-skt', kt: 'agency-kt', lgu: 'agency-lgu',
            sktMvno: 'agency-and', ktMvno: 'agency-and', lguMvno: 'agency-and',
        });
        clickEl($id(carrierBtn));
        if (carrierBtn === 'agency-and') {
            const mvnoSel = pickByCarrier(profile.carrier, {
                sktMvno: 'ul > li:nth-child(1) > div.licensee_title > a > label',
                ktMvno: 'ul > li:nth-child(2) > div.licensee_title > a > label',
                lguMvno: 'ul > li:nth-child(3) > div.licensee_title > a > label',
            });
            clickEl($(mvnoSel));
            clickEl($('#mvnoCheck'));
        }
        // 약관 동의
        clickEl($('#ct > form > fieldset > ul.agreelist.all > li > span > label:nth-child(2)'));
        // 인증하기 버튼
        clickEl($('#btnPass'));
    } else if ($id('nm')) {
        if (profile.way === WAY.SMS) {
            const onTab = $('#header > ul > li.on');
            if (onTab && onTab.innerText !== '문자(SMS)로 인증') { // sms 아닐때
                clickEl($id('sms_auth'));
            } else {
                setValue($id('nm'), profile.name);
                setValue($id('ssn6'), profile.birth.substr(2, 6));
                setValue($id('ssn1'), getRrnGenderNum(profile.birth, profile.gender, profile.foreigner));
                setValue($id('mbphn_no'), profile.phone_number);
                focusEl($id('nm'));
                focusEl($id('ssn6'));
                focusEl($id('ssn1'));
                focusEl($id('mbphn_no'));
                focusEl($id('captchaCode'));
            }
        } else if (profile.way === WAY.PASS) {
            const onTab = $('#header > ul > li.on');
            if (onTab && onTab.innerText !== 'PASS로 인증하기') { // PASS 아닐때
                clickEl($id('qr_auth'));
            } else {
                setValue($id('nm'), profile.name);
                setValue($id('mbphn_no'), profile.phone_number);
                focusEl($id('nm'));
                focusEl($id('mbphn_no'));
                focusEl($id('captchaCode'));
            }
        }
    } else if ($id('usr_cert_no')) {
        // 인증번호 입력페이지
        focusEl($id('usr_cert_no'));
    }
}

/** 드림시큐리티 */
function handleMobileOk(profile) {
    log('드림시큐리티');

    // 통신사 선택
    const idx = pickByCarrier(profile.carrier, {
        skt: 1, kt: 2, lgu: 3, sktMvno: 4, ktMvno: 5, lguMvno: 6,
    });
    clickEl($('#common_01 > section > div > ul > li:nth-child(' + idx + ') > button'));

    if (profile.way === WAY.SMS) {
        clickEl($('#common_02 > section > div > ul > li:nth-child(3) > button')); // SMS 인증 선택
        clickEl($('#user_agree_checkbox')); // 약관 동의
        clickEl($('#common_02 > section > div > div > button')); // 다음 버튼
        // 이름 입력
        setValue($('#sms_01 > section > div > div.group_smsway > ul > li.step_item.step_sms.on > div > input'), profile.name);
        clickEl($('#sms_01 > section > div > div.group_smsway > button')); // 다음 버튼
        // 주민등록번호 앞자리
        setValue($('#sms_01 > section > div > div.group_smsway > ul > li.step_item.step_id.on > div.step_box.birth1 > input'), profile.birth.substr(2, 6));
        // 주민등록번호 뒷자리
        setValue($('#sms_01 > section > div > div.group_smsway > ul > li.step_item.step_id.on > div.step_box.birth2 > input'), getRrnGenderNum(profile.birth, profile.gender, profile.foreigner), 'keyup');
        // 전화번호
        setValue($('#sms_01 > section > div > div.group_smsway > ul > li.step_item.step_tel.on > div > input'), profile.phone_number, 'keyup');
        // CAPTCHA Focus
        focusEl($('#sms_01 > section > div > div.group_smsway > ul > li.step_item.step_captcha.captcha_sms.on > div.step_box.capchaInput > input'));
    } else if (profile.way === WAY.PASS) {
        clickEl($('#common_02 > section > div > ul > li:nth-child(1) > button')); // PASS 인증 선택
        clickEl($('#user_agree_checkbox')); // 약관 동의
        clickEl($('#common_02 > section > div > div > button')); // 다음 버튼
        // 이름 입력
        setValue($('#pass_01 > section > div > div.group_smsway > ul > li.step_item.on > div > input'), profile.name);
        clickEl($('#pass_01 > section > div > div.group_smsway > button')); // 다음 버튼
        // 전화번호
        setValue($('#pass_01 > section > div > div.group_smsway > ul > li.step_item.step_tel.on > div > input'), profile.phone_number, 'keyup');
        // CAPTCHA Focus
        focusEl($('#pass_01 > section > div > div.group_smsway > ul > li.step_item.step_captcha.captcha_pass.on > div.step_box.capchaInput > input'));
    }

    poll(function () {
        // 인증번호 입력페이지
        focusEl($('#sms_02 > section > div > div > div.code_area > div.step_box > input'));
    });
}

/** 한국모바일인증 */
function handleKmcert(profile) {
    log('한국모바일인증');
    const isPC = window.location.pathname.includes('web_v');

    if (isPC) {
        // 통신사 선택페이지
        if ($id('agency-skt')) {
            const carrierBtn = pickByCarrier(profile.carrier, {
                skt: 'agency-skt', kt: 'agency-kt', lgu: 'agency-lgu',
                sktMvno: 'agency-skm', ktMvno: 'agency-ktm', lguMvno: 'agency-lgm',
            });
            clickEl($id(carrierBtn));
        }

        // 인증방식 선택페이지
        if ($('#container > section > div > ul > li.cert_item.sms > button')) {
            if (profile.way === WAY.SMS) {
                clickEl($('#container > section > div > ul > li.cert_item.sms > button'));
            } else if (profile.way === WAY.PASS) {
                clickEl($('#container > section > div > ul > li.cert_item.pass > button'));
            }
            clickEl($('#container > section > div > div > div > div > label')); // 약관 동의
            clickEl($('#btnCertAuthStart')); // 다음 버튼
        }

        // 입력 페이지
        const nameInput = $('#userName');
        if (nameInput) {
            setValue(nameInput, profile.name, 'input');
            clickEl($('#cplogn > div > button'));
        }
        setValue($('#myNum1'), profile.birth.substr(2, 6), 'input');
        setValue($('#myNum2'), getRrnGenderNum(profile.birth, profile.gender, profile.foreigner), 'input');
        setValue($('#mobileNo'), profile.phone_number, 'input');
        focusEl($('#securityNum'));
        focusEl($('#otp')); // 인증번호 입력페이지
    } else {
        // Mobile - 통신사 선택페이지
        if ($('body > div.container > section > div > button')) {
            const idx = pickByCarrier(profile.carrier, {
                skt: 1, kt: 2, lgu: 3, sktMvno: 4, ktMvno: 5, lguMvno: 6,
            });
            clickEl($('body > div.container > section > div > ul > li:nth-child(' + idx + ') > button'));
        }

        // 인증방식 선택페이지
        if ($('#authTypeSMS > button')) {
            if (profile.way === WAY.SMS) {
                clickEl($('#authTypeSMS > button'));
            } else if (profile.way === WAY.PASS) {
                clickEl($('#authTypePASS > button'));
            }
            // 약관 동의
            clickEl($('body > div.container > section.sc_content.cert_content.viewHp01 > div > div > div > div > label'));
            // 다음 버튼
            clickEl($('body > div.container > section.sc_content.cert_content.viewHp01 > div > div > button'));
        }

        // 입력 페이지
        const nameInput = $('body > div.container.h830 > section > form > div > div.group_smsway > ul > li.step_item.step_sms.on > div > input');
        if (nameInput) {
            setValue(nameInput, profile.name, 'input');
            clickEl($('body > div.container.h830 > section > form > div > div.group_smsway > button'));
        }
        const nameInputPass = $('#cplogn > div > ul > li.step_item.on > div > input');
        if (nameInputPass) {
            setValue(nameInputPass, profile.name, 'input');
            clickEl($('#cplogn > div > button'));
        }
        setValue($('body > div.container.h830 > section > form > div > div.group_smsway > ul > li.step_item.step_id.on > div.step_box.birth1 > input'), profile.birth.substr(2, 6), 'input');
        setValue($('body > div.container.h830 > section > form > div > div.group_smsway > ul > li.step_item.step_id.on > div.step_box.birth2 > input'), getRrnGenderNum(profile.birth, profile.gender, profile.foreigner), 'input');
        setValue($('body > div.container.h830 > section > form > div > div.group_smsway > ul > li.step_item.step_tel.on > div > input'), profile.phone_number, 'input');
        setValue($('#cplogn > div > ul > li.step_item.step_tel.on > div > input'), profile.phone_number, 'input');
        focusEl($('#securityNum'));
        focusEl($id('otp')); // 인증번호 입력페이지
    }
}

/** 한국사이버결제 */
function handleKcpCert(profile) {
    log('한국사이버결제');
    const path = window.location.pathname;

    if (path.includes('/telcomSelect.do')) { // 통신사 선택페이지
        const carrierBtn = pickByCarrier(profile.carrier, {
            skt: 'SKT', kt: 'KTF', lgu: 'LGT',
            sktMvno: 'SKM', ktMvno: 'KTM', lguMvno: 'LGM',
        });
        clickEl($id(carrierBtn));
    } else if (path.includes('/authMethodSelect.do')) { // 인증 방식 선택페이지
        if (profile.way === WAY.SMS) {
            clickEl($('#obj_form > section > div > ul > li:nth-child(3)'));
        } else if (profile.way === WAY.PASS) {
            clickEl($('#obj_form > section > div > ul > li:nth-child(1)'));
        }
        clickEl($('#agreeTotal')); // 약관 동의
        clickEl($('#obj_form > section > div > div > button')); // 다음 버튼
    } else if (path.includes('/smsForm.do')) {
        setValue($id('userName'), profile.name);
        clickEl($('#obj_form > section > div > div.group_smsway > ul > li.step_item.step_sms.on > button'));
        setValue($id('myNum1'), profile.birth.substr(2, 6), 'keyup');
        setValue($id('myNum2'), getRrnGenderNum(profile.birth, profile.gender, profile.foreigner), 'keyup');
        setValue($id('userPhone'), profile.phone_number, 'keyup');
        focusEl($id('inputCaptcha'));
    } else if (path.includes('/pushForm.do')) {
        setValue($id('userName'), profile.name);
        clickEl($('#obj_form > section > div > div.group_smsway > ul > li.step_item.on > button'));
        setValue($id('userPhone'), profile.phone_number, 'keyup');
        focusEl($id('inputCaptcha'));
    } else if (path.includes('/smsOtpForm.do')) {
        // 인증번호 입력페이지
        focusEl($id('codeSms'));
    }
}

/** 네이버 */
function handleNaver(profile) {
    log('네이버');

    clickEl($('#chk_agree3Lb'));
    setValue($id('nm'), profile.name);
    setValue($id('foreignYn'), profile.foreigner === '0' ? 'N' : 'Y');
    clickEl($id(profile.gender === '1' ? 'man' : 'woman'));
    setValue($id('birth_year'), profile.birth.substr(0, 4));
    setValue($id('birth_month'), Number(profile.birth.substr(4, 2)));
    setValue($id('birth_day'), Number(profile.birth.substr(6, 2)));

    const mobileCd = $id('mobile_cd');
    if (profile.carrier === CARRIER.SKT) {
        setValue(mobileCd, 'SKT');
    } else if (profile.carrier === CARRIER.KT) {
        setValue(mobileCd, 'KTF');
    } else if (profile.carrier === CARRIER.LGU) {
        setValue(mobileCd, 'LGT');
    } else {
        setValue(mobileCd, 'MVNO');
        clickEl(mobileCd);
        const mvnoId = pickByCarrier(profile.carrier, {
            sktMvno: 'mvno_skLb', ktMvno: 'mvno_ktLb', lguMvno: 'mvno_lgLb',
        });
        clickEl($id(mvnoId));
    }

    setValue($id('phone_no'), profile.phone_number);
    focusEl($('#auth_no'));
}

/** 구글 (연령 확인) */
function handleGoogle(profile) {
    log('구글');

    setValue($id('name'), profile.name);
    setValue($id('birth_year'), profile.birth.substr(0, 4));
    setValue($id('birth_month'), profile.birth.substr(4, 2));
    setValue($id('birth_date'), Number(profile.birth.substr(6, 2)));

    // 성별 선택
    clickEl($('input[name="gender"][value="' + (profile.gender === '1' ? 'Male' : 'Female') + '"]'));

    // 통신사 선택
    if (profile.carrier === CARRIER.SKT) {
        clickEl($('input[name="carrier"][value="SK"]'));
    } else if (profile.carrier === CARRIER.KT) {
        clickEl($('input[name="carrier"][value="KT"]'));
    } else if (profile.carrier === CARRIER.LGU) {
        clickEl($('input[name="carrier"][value="LG"]'));
    } else {
        clickEl($('input[name="carrier"][value="MVNO"]'));
        const mvnoValue = pickByCarrier(profile.carrier, {
            sktMvno: 'SKM', ktMvno: 'KTM', lguMvno: 'LGM',
        });
        if (mvnoValue) {
            setValue($('#mvno_options > select'), mvnoValue);
        }
    }

    setValue($id('phone_number'), profile.phone_number);

    // 내국인/외국인 선택
    const nationality = $id('nationality');
    if (nationality) {
        nationality.checked = profile.foreigner === '0';
    }
}

/** 다날 */
function handleTeledit(profile) {
    log('다날');

    const agencyId = pickByCarrier(profile.carrier, {
        skt: 'agency-sk', kt: 'agency-kt', lgu: 'agency-lgu',
        sktMvno: 'agency-and', ktMvno: 'agency-and', lguMvno: 'agency-and',
    });
    clickEl($id(agencyId));

    if (isMVNO(profile.carrier)) {
        const mvnoSel = pickByCarrier(profile.carrier, {
            sktMvno: '#layerPopupMvno > div.layer-pop > form > div.pop-con_02 > ul > li.first-item > div.licensee_title > a > label',
            ktMvno: '#layerPopupMvno > div.layer-pop > form > div.pop-con_02 > ul > li:nth-child(2) > div.licensee_title > a > label',
            lguMvno: '#layerPopupMvno > div.layer-pop > form > div.pop-con_02 > ul > li:nth-child(3) > div.licensee_title > a > label',
        });
        clickEl($(mvnoSel));
        clickEl($('#btnSelectMvno'));
    }

    clickEl($('#agree_all')); // 약관 동의

    // 인증 방식 선택
    if (profile.way === WAY.SMS) {
        clickEl($('#btnSms'));
    } else if (profile.way === WAY.PASS) {
        clickEl($('#btnPass'));
    }

    // 자동완성
    if (profile.way === WAY.SMS) {
        const tab = $('#authTabSms > a');
        if (tab && tab.title !== '선택됨') {
            clickEl($id('authTabSms'));
        }
        setValue($id('sms_username'), profile.name);
        setValue($id('sms_mynum1'), profile.birth.substr(2, 6));
        setValue($id('sms_mynum2'), getRrnGenderNum(profile.birth, profile.gender, profile.foreigner));
        setValue($id('sms_mobileno'), profile.phone_number);
        focusEl($id('inputCaptcha'));
    } else if (profile.way === WAY.PASS) {
        const tab = $('#authTabPass > a');
        if (tab && tab.title !== '선택됨') {
            clickEl($id('authTabPass'));
        }
        setValue($id('push_username'), profile.name);
        setValue($id('push_mobileno'), profile.phone_number);
        focusEl($id('inputCaptcha'));
    }
}

/** KG모빌리언스 */
function handleMobilians(profile) {
    log('KG모빌리언스');

    const agencyId = pickByCarrier(profile.carrier, {
        skt: 'agency-sk', kt: 'agency-kt', lgu: 'agency-lgu',
        sktMvno: 'agency-and', ktMvno: 'agency-and', lguMvno: 'agency-and',
    });
    clickEl($id(agencyId));

    if (isMVNO(profile.carrier)) {
        const popupSel = pickByCarrier(profile.carrier, {
            sktMvno: '#agency-popup-sk', ktMvno: '#agency-popup-kt', lguMvno: '#agency-popup-lgu',
        });
        clickEl($(popupSel));
        clickEl($('#mvnoConfirmBtn'));
    }

    clickEl($('#agree_all')); // 약관 동의

    // 인증 방식 선택
    if (profile.way === WAY.SMS) {
        clickEl($('#commidSelect > button.btn_r.btn_type6.btn_r.btn_skip2.btnSms'));
    } else if (profile.way === WAY.PASS) {
        clickEl($('#commidSelect > button.btn_r.btn_type6.btn_r.btn_skip.btnSubmit'));
    }

    // 자동완성
    if (profile.way === WAY.SMS) {
        const tab = $('#authTab > li.on > a');
        if (tab && tab.id !== 'sms_auth') {
            clickEl($id('sms_auth'));
        }
        setValue($id('smsName'), profile.name);
        setValue($id('birthYMD'), profile.birth.substr(2, 6));
        setValue($id('birthSF'), getRrnGenderNum(profile.birth, profile.gender, profile.foreigner));
        setValue($id('smsPhone'), profile.phone_number);
        focusEl($id('smsCaptchaCfm'));
    } else if (profile.way === WAY.PASS) {
        const tab = $('#authTab > li.on > a');
        if (tab && tab.id !== 'qr_auth') {
            clickEl($id('qr_auth'));
        }
        setValue($id('pushName'), profile.name);
        setValue($id('pushPhone'), profile.phone_number);
        focusEl($id('pushCaptchaCfm'));
    }
}

/** KG이니시스 */
function handleInicis(profile) {
    log('KG이니시스');

    const carrierEl = $('#carrier');
    if (carrierEl) {
        carrierEl.value = pickByCarrier(profile.carrier, {
            skt: 'SKT', kt: 'KTF', lgu: 'LGT',
            sktMvno: 'SKR', ktMvno: 'KTR', lguMvno: 'LGR',
        });
    }

    if ($('#nation_local')) {
        clickEl($(profile.foreigner === '0' ? '#nation_local' : '#nation_foreign'));
    }

    if ($('#gender_male')) {
        clickEl($(profile.gender === '1' ? '#gender_male' : '#gender_female'));
    }

    setValue($id('name'), profile.name);
    setValue($id('birth'), profile.birth);
    setValue($id('phone'), profile.phone_number);
    clickEl($id('all_check'));
    focusEl($id('code'));
}

/** 정부24 */
function handleGov(profile) {
    log('정부24');

    // 간편인증
    runMois(profile, {
        name: oacxName, birth8: oacxBirth8, birth6: null, rrn: null,
        phone1: oacxPhone1, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    });

    // 모바일 신분증
    pollMobileId(profile);
}

/** 행정안전부 'Any-ID' 간편 로그인 서비스 */
function handleAnyId(profile) {
    log('행정안전부 ‘Any-ID’ 간편 로그인 서비스');

    // PC
    autofillMois(profile, {
        name: oacxName, birth8: '#oacx_birth', birth6: oacxBirth6, rrn: oacxRrn,
        phone1: oacxPhone1, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    });

    // Mobile
    const mobileBase = '#oacxEmbededContents > div.mobileView > section > ul.userInfo';
    const mobileCfg = {
        name: mobileBase + ' > li:nth-child(1) > div.ul-td > input[type=text]',
        birth8: null,
        birth6: mobileBase + ' > li.oacx-ssn > div.ul-td > input[type=text]:nth-child(1)',
        rrn: mobileBase + ' > li.oacx-ssn > div.ul-td > input[type=password]:nth-child(2)',
        phone1: mobileBase + ' > li:nth-child(4) > div.ul-td > select:nth-child(2)',
        phone2: mobileBase + ' > li:nth-child(4) > div.ul-td > input',
        carrier: mobileBase + ' > li:nth-child(4) > div.ul-td > select.one-third.mr15',
        agree: null,
    };

    poll(function (stop) {
        const provider = $('#oacxEmbededContents > div.mobileView > section > ul.providerInfo > li > a');
        // 인증기관 선택완료시
        if (provider && !provider.title.includes('인증기관 선택')) {
            const run = autofillMois(profile, mobileCfg);
            stop();
            setTimeout(function () {
                clearInterval(run);
                clickEl($('#oacxEmbededContents > div.alertArea > div > div.btnArea > button'));
            }, 700);
        }
    });
}

/** 예비군홈페이지 */
function handleYebigun(profile) {
    log('예비군홈페이지');

    // 공동인증서(구 공인인증서) 자동완성
    if ($('#name')) {
        setValue($('#name'), profile.name);
        setValue($('#reg_no_first'), profile.birth.substr(2, 6));
    }

    runMois(profile, {
        name: '#oacx_name', birth8: null, birth6: '#oacx_num1', rrn: '#oacx_num2',
        phone1: '#oacx_phone1', phone2: '#oacx_phone2',
        altPhone1: submitFmPhone1, altPhone2: '#oacx_phone3',
        carrier: submitFmCarrier, agree: '#oacx_total',
    });
}

/** 홈택스 */
function handleHometax(profile) {
    log('홈택스');

    // 비회원로그인
    poll(function () {
        setValue($('#iptUserNm'), profile.name, 'input');
        setValue($('#iptUserJuminNo1'), profile.birth.substr(2, 6), 'input');
        const agree1 = $('#prvcClgtArgeYn_input_0');
        if (agree1 && !agree1.checked) {
            agree1.click();
        }
        const agree2 = $('#ukInfoYn_input_0');
        if (agree2 && !agree2.checked) {
            agree2.click();
            focusEl($('#iptUserJuminNo2')); // 주민등록번호 입력 포커스
        }
    });

    // 간편인증
    runMois(profile, {
        name: oacxName, birth8: oacxBirth8, birth6: null, rrn: null,
        phone1: oacxPhone1, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    });
}

/** 예방접종도우미 */
function handleKdca(profile) {
    log('예방접종도우미');
    // 한컴위드 AnySign Lite + (애니사인 라이트 플러스)
    poll(function () {
        setValue($('#name'), profile.name);
        setValue($('#birthday'), profile.birth);
        setValue($('#phone'), profile.phone_number);
        clickEl($('#B3')); // 약관동의
    });
}

/** 주민e직접 플랫폼 */
function handleJuminegov(profile) {
    log('주민e직접 플랫폼');

    poll(function () {
        setValue($('#certNm'), profile.name);
        setValue($('#certIino1'), profile.birth.substr(2, 6));
        setValue($('#certTel1'), profile.phone_number.substring(0, 3));
        setValue($('#certTel2'), profile.phone_number.substring(3, 7));
        setValue($('#certTel3'), profile.phone_number.substring(7, 12));
        const agree = $('#indiInfoUseAgreYnY');
        if (agree && !agree.checked) {
            agree.click();
            focusEl($('#certIino2'));
        }
    });

    runMois(profile, {
        name: null, birth8: null, birth6: null, rrn: null,
        phone1: null, phone2: null, carrier: submitFmCarrier, agree: '#oacx_total',
    });
}

/** LH청약센터 */
function handleLh(profile) {
    log('LH청약센터');

    poll(function () {
        // 토스인증서 / KB국민인증서
        const nameInputs = ['#toss_userName', '#kb_userName'];
        // 공동인증서 / 금융인증서 / 토스인증서 / KB국민인증서
        const birthDateInputs = ['#cert0_type0_num0', '#cert1_type0_num0', '#toss_ihidnum01', '#kb_ihidnum01'];
        const phone1Inputs = ['#toss_userPhone01', '#kb_userPhone01'];
        const phone2Inputs = ['#toss_userPhone02', '#kb_userPhone02'];
        const phone3Inputs = ['#toss_userPhone03', '#kb_userPhone03'];
        const koreanInputs = ['#radio_cert0_type0', '#radio_cert1_type0', '#toss_crtfTpCd01', '#kb_crtfTpCd01'];
        const foreignerInputs = ['#radio_cert0_type2', '#radio_cert1_type2', '#toss_crtfTpCd02', '#kb_crtfTpCd02'];

        nameInputs.forEach(function (sel) {
            setValue($(sel), profile.name);
        });
        birthDateInputs.forEach(function (sel) {
            setValue($(sel), profile.birth.substr(2, 6));
        });
        phone1Inputs.forEach(function (sel) {
            setValue($(sel), profile.phone_number.substring(0, 3));
        });
        phone2Inputs.forEach(function (sel) {
            setValue($(sel), profile.phone_number.substring(3, 7));
        });
        phone3Inputs.forEach(function (sel) {
            setValue($(sel), profile.phone_number.substring(7, 11));
        });

        // 내/외국인
        const targets = profile.foreigner === '1' ? foreignerInputs : koreanInputs;
        targets.forEach(function (sel) {
            clickEl($(sel));
        });
    });
}

/** 카카오뱅크 */
function handleKakaobank(profile) {
    log('카카오뱅크');
    setValue($('#input-phone'), profile.phone_number, 'input');
    setValue($('#input-birth'), profile.birth.substr(2, 6), 'input');
}

/** 카카오페이 */
function handleKakaopay(profile) {
    log('카카오페이');
    poll(function () {
        setValue($('#phoneNumber'), profile.phone_number, 'input');
        setValue($('#dateOfBirth'), profile.birth.substr(2, 6), 'input');
    });
}

/** 토스페이 */
function handleToss(profile) {
    log('토스페이');
    poll(function () {
        setValue($('div.form-group.css-aeb6cd.e1um61b20 > div > div > input'), profile.phone_number, 'input');
        setValue($('div.form-group.css-aeb6cd.e1m33tsd0 > div > div > input'), profile.birth.substr(2, 6), 'input');
    });
}

/** 삼성페이 */
function handleSamsungPay(profile) {
    log('삼성페이');
    poll(function () {
        const opt0 = document.querySelectorAll("[id^='sbOptions_']")[0];
        const koreanBtn = opt0 ? opt0.querySelector('li:nth-child(1) > a') : null;
        const foreignerBtn = opt0 ? opt0.querySelector('li:nth-child(2) > a') : null;
        const phoneInput = $('#phoneNumber');
        const birthInput = $('#birthday');
        const nameInput = $('#name');

        // 내/외국인
        if (profile.foreigner === '1') {
            clickEl(foreignerBtn);
        } else {
            clickEl(koreanBtn);
        }

        // 생년월일
        if (birthInput) {
            birthInput.value = profile.birth;
        }

        // 통신사 선택
        const opt1 = document.querySelectorAll("[id^='sbOptions_']")[1];
        if (opt1) {
            const idx = pickByCarrier(profile.carrier, {
                skt: 2, kt: 3, lgu: 4, sktMvno: 5, ktMvno: 6, lguMvno: 7,
            });
            if (idx) {
                clickEl(opt1.querySelector('li:nth-child(' + idx + ') > a'));
            }
        }

        // 전화번호
        if (phoneInput) {
            phoneInput.value = profile.phone_number;
        }

        // 성별 선택
        clickEl($(profile.gender === '1' ? '#male > span' : '#female > span'));

        // 이름
        if (nameInput) {
            nameInput.value = profile.name;
        }
    });
}

/** KCP 휴대폰결제 */
function handleSpayKcp(profile) {
    log('KCP 휴대폰결제');

    poll(function (stop) {
        const phoneInput1 = $('#select_hp_1');
        const phoneInput2 = $('#select_hp_2');
        const birthInput1 = $('#account_num1');
        const birthInput2 = $('#account_num2');
        const agreeInput = $('#chk_all');

        if (agreeInput && !agreeInput.checked) {
            agreeInput.click();
        }

        // 생년월일
        if (birthInput1) {
            birthInput1.value = profile.birth.substring(2, 8);
        }
        if (birthInput2) {
            birthInput2.value = getRrnGenderNum(profile.birth, profile.gender, profile.foreigner);
        }

        // 통신사 선택
        if ($('#SKT')) {
            if (profile.carrier === CARRIER.SKT) {
                clickEl($('#SKT'));
            } else if (profile.carrier === CARRIER.KT) {
                clickEl($('#KTF'));
            } else if (profile.carrier === CARRIER.LGU) {
                clickEl($('#LGT'));
            } else if (profile.carrier === CARRIER.KT_MVNO) {
                setValue($('#select_hp1'), 'KTM');
            } else if (profile.carrier === CARRIER.LGU_MVNO) {
                setValue($('#select_hp1'), 'LGM');
            }
        }

        // 전화번호
        if (phoneInput1) {
            phoneInput1.value = profile.phone_number.substring(3, 7);
        }
        if (phoneInput2) {
            phoneInput2.value = profile.phone_number.substring(7, 11);
            stop();
        }
    });
}

/** 미등록 사이트 - 기타 MOIS 임베드 추정 */
function handleFallback(profile) {
    runMois(profile, {
        name: oacxName, birth8: oacxBirth8, birth6: oacxBirth6, rrn: oacxRrn,
        phone1: oacxPhone1None, phone2: oacxPhone2, carrier: oacxCarrier, agree: '#totalAgree',
    });

    // 모바일 신분증
    pollMobileId(profile);
}

/** hostname → 핸들러 매핑 (정확히 일치하는 사이트) */
const SITE_HANDLERS = {
    'nice.checkplus.co.kr': handleNice,
    'pcc.siren24.com': handleSiren24,
    'safe.ok-name.co.kr': handleOkName,
    'cert.mobile-ok.com': handleMobileOk,
    'www.kmcert.com': handleKmcert,
    'cert.kcp.co.kr': handleKcpCert,
    'nid.naver.com': handleNaver,
    'ageverification.google.co.kr': handleGoogle,
    'wauth.teledit.com': handleTeledit,
    'auth.mobilians.co.kr': handleMobilians,
    'kssa.inicis.com': handleInicis,
    'www.gov.kr': handleGov,
    'easysign.anyid.go.kr': handleAnyId,
    'www.yebigun1.mil.kr': handleYebigun,
    'nip.kdca.go.kr': handleKdca,
    'juminegov.go.kr': handleJuminegov,
    'apply.lh.or.kr': handleLh,
    'b2b.kakaobank.com': handleKakaobank,
    'online-payment.kakaopay.com': handleKakaopay,
    'pay.toss.im': handleToss,
    'kr.mpay.samsung.com': handleSamsungPay,
    'spay.kcp.co.kr': handleSpayKcp,
};

/**
 * 현재 사이트에 맞는 자동완성을 실행한다.
 * 우선순위: 전용 핸들러 → 홈택스(부분일치) → MOIS 테이블 → 미등록 폴백
 */
function dispatch(profile) {
    const host = window.location.hostname;

    const handler = SITE_HANDLERS[host];
    if (handler) {
        handler(profile);
        return;
    }

    if (host.includes('hometax.go.kr')) {
        handleHometax(profile);
        return;
    }

    const moisCfg = MOIS_SITES[host];
    if (moisCfg) {
        runMois(profile, moisCfg);
        return;
    }

    handleFallback(profile);
}

/* ============================================================
 * 엔트리 포인트
 * ============================================================ */

window.addEventListener('load', function () {
    log('Auth Autofill (본인인증 자동완성)\n한국 휴대전화 본인인증 서비스 자동완성 브라우저 확장 프로그램');

    if (!browserAPI || !browserAPI.storage) {
        return;
    }

    browserAPI.storage.sync.get(function (data) {
        if (!data.on) {
            log('OFF');
            return;
        }
        log('ON');

        if (!data.profiles) {
            return;
        }

        let profilesOb;
        try {
            profilesOb = JSON.parse(data.profiles).profiles;
        } catch (e) {
            log(e);
            return;
        }

        const profile = profilesOb[data.selectedProfile];
        if (!profile) {
            log('선택된 프로필이 없습니다.');
            return;
        }

        dispatch(profile);
    });
});
