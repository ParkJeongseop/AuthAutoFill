# Auth Autofill - 삼성 인터넷용 앱

삼성 인터넷 브라우저용 본인인증 자동완성 패키지입니다. 삼성 인터넷은 확장을 Android 앱에 담아 배포하므로,
이 폴더는 확장을 담은 앱과 삼성용 확장 설정을 관리합니다.

앱은 두 가지 일을 합니다.

- **확장 전달**: 삼성 인터넷이 앱 안의 확장 파일(`.crx`)을 가져가 설치합니다.
- **설정 화면**: 확장 팝업(`popup.html`)을 그대로 띄워 프로필과 사이트를 관리합니다. 여기서 저장한 내용은
  삼성 인터넷의 확장과 같은 저장소를 씁니다. (Safari 앱과 같은 구조)

## 프로젝트 구조

```
samsung/
├── app/
│   ├── build.gradle             # 앱 빌드 설정. 버전, 확장 ID, 서명, 확장 묶기
│   └── src/main/
│       ├── AndroidManifest.xml  # 앱 설정. 확장 ID(${extensionId})는 build.gradle이 채운다
│       ├── res/                 # 앱 이름, 아이콘, 테마
│       └── java/
│           ├── com/parkjeongseop/authautofill/samsung/
│           │   ├── SettingsActivity.java   # 설정 화면 (웹뷰 + 확장 API 흉내)
│           │   ├── SettingsStore.java      # 앱과 확장이 함께 쓰는 저장소
│           │   └── SamsungInternet.java    # 호출한 앱 확인, 추가 기능 화면 열기
│           └── com/samsung/android/sbrowser/ext/   # 삼성 인터넷이 정한 이름이라 바꿀 수 없다
│               ├── MainActivity.java       # Galaxy Store '열기' 진입점
│               ├── ExContentProvider.java  # 확장 파일 전달
│               └── ExClientService.java    # 확장 ↔ 앱 저장소 통신
├── extension/
│   ├── manifest.samsung.json    # 공용 manifest.json에 덮어쓰는 삼성용 설정 (MV2)
│   └── background.js            # 확장의 저장소 요청을 앱으로 중계
├── pack_extension.py            # 삼성용 확장을 묶어 CRX로 서명 (빌드할 때 자동 실행)
├── settings.gradle, build.gradle, gradle.properties, gradlew, gradle/   # Gradle 프로젝트
├── version-code                 # 앱 빌드 번호 (versionCode)
├── extension-key.pem            # 확장 서명 키 (gitignore, 없으면 생성)
├── debug-key.jks                # 디버그 서명 키 (gitignore, 없으면 Android 기본 디버그 키)
├── release-key.jks              # 릴리스 서명 키 (gitignore)
├── upload-key.jks               # Google Play 업로드 키 (gitignore)
├── .env                         # 서명 키 비밀번호 (gitignore)
└── local.properties             # Android SDK 위치 (gitignore)
```

확장 코드(`autofill.js`, `script.js`, `popup.html` 등)는 저장소 루트의 것을 그대로 씁니다.

## 확장과 앱이 설정을 주고받는 방법

삼성 인터넷 전용 `clientService` API를 씁니다. 공개 문서가 없는 API이고, 삼성 인터넷 31.0에서 확인했습니다.

- 확장은 `common.js`의 `settingsStore` → `extension/background.js` → `clientService` → 앱의 `ExClientService` 순서로
  앱의 저장소를 읽고 씁니다.
- 이 API는 확장의 **백그라운드 페이지**를 통해 앱에 연결합니다. 그래서 삼성용 확장은 MV2로 묶습니다
  (`manifest.samsung.json`). MV3 서비스 워커만 있으면 연결이 거절됩니다.
- 앱에 닿지 않으면 확장은 `storage.sync`에 남겨 둔 사본으로 동작합니다.
- 앱은 삼성 서명이 된 삼성 인터넷이 보낸 요청만 받습니다 (`SamsungInternet.java`).

## 사전 준비

- JDK 17 이상
- Android SDK. `ANDROID_HOME`을 지정하거나 `samsung/local.properties`에 `sdk.dir=...`을 적습니다.
  Android Studio로 `samsung/` 폴더를 열면 알아서 만들어집니다.
- Python 3, openssl (확장을 묶고 서명하는 데 씁니다)
- ADB (기기 설치 시)

일반 Android 앱과 같은 Gradle 프로젝트입니다. Gradle과 빌드 플러그인은 `./gradlew`가 처음 실행할 때 내려받습니다.

### 서명 키

확장 서명 키는 없으면 빌드할 때 만들어집니다. 디버그 키(`debug-key.jks`)가 없으면 Android 기본 디버그 키로 서명합니다.
스토어용 키는 직접 준비합니다.

```bash
# 릴리스 키 (Galaxy Store, One Store 등)
keytool -genkeypair -v -keystore release-key.jks -alias release \
  -keyalg RSA -keysize 2048 -validity 36500 \
  -storepass <비밀번호> -keypass <비밀번호> \
  -dname "CN=이름, O=조직, L=도시, C=KR"

# 업로드 키 (Google Play 전용)
keytool -genkeypair -v -keystore upload-key.jks -alias upload \
  -keyalg RSA -keysize 2048 -validity 36500 \
  -storepass <비밀번호> -keypass <비밀번호> \
  -dname "CN=이름, O=조직, L=도시, C=KR"
```

비밀번호는 `samsung/.env`나 같은 이름의 환경 변수로 줍니다.

```bash
RELEASE_KEY_PASS=...
UPLOAD_KEY_PASS=...
```

| 키 | 용도 | 비고 |
|----|------|------|
| `debug-key.jks` | 개발/테스트 | 기기에서 테스트할 때 사용 |
| `release-key.jks` | 스토어 배포 | Galaxy Store, One Store 등. 분실 시 앱 업데이트 불가 |
| `upload-key.jks` | Google Play 업로드 | 분실 시 Google에 재설정 요청 가능 |
| `extension-key.pem` | 확장(CRX) 서명 | 바뀌면 확장 ID가 바뀌어 삼성 인터넷이 새 확장으로 본다 |

> **주의**: `release-key.jks`와 `extension-key.pem`은 안전한 곳에 백업하세요.

## 빌드

```bash
cd samsung

./gradlew assembleDebug              # 디버그 APK
./gradlew installDebug               # 디버그 APK를 만들어 연결된 기기에 설치
./gradlew assembleRelease            # 릴리스 APK (Galaxy Store, One Store) - 릴리스 키 서명
./gradlew bundleRelease              # Google Play용 AAB - 릴리스 키 서명
```

| 출력 | 위치 |
|------|------|
| 디버그 APK | `app/build/outputs/apk/debug/AuthAutoFill-samsung-debug.apk` |
| 릴리스 APK | `app/build/outputs/apk/release/AuthAutoFill-samsung-release.apk` |
| AAB | `app/build/outputs/bundle/release/AuthAutoFill-samsung-release.aab` |

Google Play는 이 앱의 업로드 키로 릴리스 키를 등록해 두었으므로 AAB도 릴리스 키로 서명합니다
(업로드 키로 서명하면 "signed with the wrong key"로 거절됩니다). `-Pupload`를 붙이면 `upload-key.jks`로 서명합니다.

### 버전

- 버전 이름: 저장소 루트 `manifest.json`의 `version`. 확장과 앱이 같은 값을 씁니다.
- 빌드 번호: `version-code`. 스토어에 올릴 때마다 올립니다.

### 확장 ID

매니페스트의 `extension-id`는 기본으로 `extension-key.pem`에서 나온 ID를 씁니다. adb로 설치하는 개발용 빌드는
이 둘이 같아야 합니다. 다르면 삼성 인터넷이 확장 설치를 되풀이합니다.

스토어에 다른 ID로 등록돼 있으면 빌드할 때 지정합니다.

```bash
./gradlew assembleRelease -PextensionId=<등록한 ID>
```

## 기기에서 확인하기

1. `./gradlew installDebug`
2. 앱을 열어 프로필을 추가합니다.
3. 앱의 "삼성 인터넷 추가 기능 열기"를 눌러 본인인증 자동완성을 켭니다.
4. 삼성 인터넷에서 본인인증 창을 열면 앱에서 저장한 프로필로 채워집니다.

## 앱 정보 수정

- 앱 이름: `app/src/main/res/values/strings.xml`, `values-ko/strings.xml`의 `app_name`
- 아이콘: `app/src/main/res/mipmap-xxhdpi/ic_launcher.png`
- 패키지명: `app/build.gradle`의 `namespace`·`applicationId`, `AndroidManifest.xml`의 `authorities`, 소스의 패키지 경로,
  `extension/background.js`의 `APP_PACKAGE`
