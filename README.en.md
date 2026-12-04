# Auth Autofill (본인인증 자동완성)
A browser extension that autofills identity verification services in South Korea

[한국어](./README.md) | English

## Install
<a href="https://chrome.google.com/webstore/detail/auth-autofill/picheccdgiofpnkjbkekgkcighblblem" target="_blank"><img src="https://imgur.com/3C4iKO0.png" width="64" height="64"></a>
<a href="https://store.whale.naver.com/detail/ncfnbaompehfhemgcpfkokcecnmohigo" target="_blank"><img src="https://i.imgur.com/9jjV1z7.png" width="64" height="64"></a>
<a href="https://addons.mozilla.org/ko/firefox/addon/auth-autofill/" target="_blank"><img src="https://imgur.com/ihXsdDO.png" width="64" height="64"></a>
<a href="https://microsoftedge.microsoft.com/addons/detail/본인인증-자동완성-auth-autofill/lifloelaookkeeajgkoobphhdkinfhlp" target="_blank"><img src="https://imgur.com/vMcaXaw.png" width="64" height="64"></a>
<a href="https://addons.opera.com/ko/extensions/details/bonininjeung-jadongwanseong-auth-autofill/" target="_blank"><img src="https://imgur.com/nSJ9htU.png" width="64" height="64"></a>
<a href="https://apps.apple.com/kr/app/%EB%B3%B8%EC%9D%B8%EC%9D%B8%EC%A6%9D-%EC%9E%90%EB%8F%99%EC%99%84%EC%84%B1-for-safari/id1550426920" target="_blank"><img src="https://imgur.com/ENbaWUu.png" width="64" height="64"></a>
<a href="https://play.google.com/store/apps/details?id=com.parkjeongseop.authautofill.samsung" target="_blank"><img src="./publish/img/samsung-internet.png" width="64" height="64"></a>

## About
![Profiles](./publish/img/AuthAutofillScreen_profiles_en.png)
![Supported sites](./publish/img/AuthAutofillScreen_sites_en.png)
![Confirmation banner](./publish/img/AuthAutofillScreen_banner_en.png)

Verifying your identity by mobile phone in Korea opens a pop-up that takes several clicks and the same typing every time. This extension fills in your saved details automatically, the way a browser autofills an ID and password.

Save a profile with your name, mobile number, nationality (Korean or foreigner), carrier, date of birth, and preferred method (SMS, carrier PASS app). When a verification window opens, the selected profile is filled in for you, so all that is left is the CAPTCHA and the SMS code.

Built-in sites can be turned on or off by group in the "Sites" tab of the popup. On any other site the extension shows a confirmation banner first, and fills in your details only after you choose "Just once" or "Always allow this site".

Your personal information is never collected on a server. It is stored only in your browser's storage.

## Motivation
In 2014 Korea banned collecting resident registration numbers without a legal basis. Verification by resident registration number disappeared, and although certificates, i-PIN, and credit card verification appeared, SMS verification became the most convenient and common method. There are two kinds: "number verification", which only proves that you use a phone number (as KakaoTalk does), and "identity verification", which proves who you are by matching the subscriber's personal details. Number verification needs only a phone number. Identity verification makes you type the same name and date of birth every time, splits the process over several pages, steers you toward the carrier's app instead of SMS, and nudges you toward paid monthly add-ons through optional consent boxes. This extension was built to remove that friction by entering the details for you.

## Contributing
Contributions are welcome, whether code or feedback from using the extension.

# Supported verification services
## Ministry of the Interior and Safety "simple authentication" (간편인증)
 * [Government24 (정부24)](https://www.gov.kr)
 * [Family Relations Registration System](https://efamily.scourt.go.kr)
 * [eFine traffic civil service (교통민원24)](https://www.efine.go.kr)
 * [Business Group Portal](https://www.egroup.go.kr)
 * [Student loan repayment system](https://www.icl.go.kr)
 * [Ministry of Justice online civil service](https://minwon.moj.go.kr)
 * [Korea Student Aid Foundation](https://www.kosaf.go.kr)
 * [Korea Post (인터넷우체국)](https://www.epost.go.kr)
 * [e-People (국민신문고)](https://www.epeople.go.kr)
 * [Military Manpower Administration civil service](https://mwpt.mma.go.kr)
 * [Reserve Forces website](https://www.yebigun1.mil.kr)
 * [Hometax (홈택스)](https://www.hometax.go.kr)
 * [National Fishery Products Quality Management Service](https://www.nfqs.go.kr)
 * [National Tax Statistics Center](https://datalab.nts.go.kr)
 * [4 Social Insurance Information System](https://www.4insure.or.kr/)
 * [Animal Protection Management System](https://www.animal.go.kr)
 * [Electronic guardianship registry](https://egdrs.scourt.go.kr)
 * [Criminal Justice Portal](https://www.kics.go.kr)
 * [Public Health Portal](https://www.e-health.go.kr)
 * [Immunization helper (예방접종도우미)](https://nip.kdca.go.kr)
 * [eShare (공유누리)](https://www.eshare.go.kr)
 * [Resident e-Direct platform (주민e직접)](https://juminegov.go.kr)
 * [Seoul ETAX](https://etax.seoul.go.kr)
 * [Wetax (위택스)](https://www.wetax.go.kr)
 * [Seoul traffic violation lookup](https://cartax.seoul.go.kr)
 * [LH housing application center](https://apply.lh.or.kr)
 * [Patent-ro (특허로)](https://www.patent.go.kr)
 * [Government MyData](https://www.onmydata.go.kr)
 * [Work24 (고용24)](https://work24.go.kr)
 * [Gukmin Biseo (국민비서)](https://www.ips.go.kr)
 * [Any-ID simple login](https://www.mois.go.kr/frt/bbs/type010/commonSelectBoardArticle.do?bbsId=BBSMSTR_000000000008&nttId=97826) (brokered service)
    * [Cheongwon24 (청원24)](https://www.cheongwon.go.kr)
    * [Document24 (문서24)](https://docu.gdoc.go.kr)
    * [Labor portal](https://labor.moel.go.kr)
    * [Veterans benefits system (나만의 예우시스템)](https://pmp.mpva.go.kr)
    * [Veterans career transition support](https://www.vnet.go.kr)
    * [People's Proposal (국민제안)](https://withpeople.president.go.kr)
    * [KONOS organ, tissue and blood](https://www.konos.go.kr)
    * [Rare disease helpline](https://helpline.kdca.go.kr)
    * [Hometown donation (고향사랑e음)](https://www.ilovegohyang.go.kr/)
    * [Seoul Welfare Portal](https://wis.seoul.go.kr/)
    * [Seoul Metropolitan Office of Education libraries](https://lib.sen.go.kr)
    * [Suwon City](https://www.suwon.go.kr)
    * [Incheon Metropolitan City](http://www.incheon.go.kr)

## Mobile phone identity verification providers
 * [NICE Information Service](http://www.namecheck.co.kr)
 * [Danal](https://www.danal.co.kr)
 * [Dream Security](http://www.mobile-ok.com)
 * [SCI Information Service](http://www.seoulcredit.co.kr)
 * [NHN KCP](http://www.kcp.co.kr)
 * [KG Mobilians](https://www.mobilians.co.kr)
 * [KG Inicis](https://www.inicis.com)
 * [Korea Credit Bureau](http://ok-name.co.kr)
 * [Korea Mobile Certification](http://www.kmcert.com)

## Mobile ID (모바일신분증)
 * [Government24 (정부24)](https://www.gov.kr)
 * [Work24 (고용24)](https://work24.go.kr)
 * [Document24 (문서24)](https://docu.gdoc.go.kr)
 * [Cheongwon24 (청원24)](https://www.cheongwon.go.kr)
 * [Gukmin Biseo (국민비서)](https://www.ips.go.kr)

## Other
 * [Naver](https://nid.naver.com)
 * [Google Korea](https://www.google.co.kr)
 * [KakaoBank](https://auth.kakaobank.com/guide/guideIdentificationPage)

## Payments
 * [Toss Pay](https://pay.toss.im)
 * [Kakao Pay](https://kakaopay.com)
 * [Samsung Pay](https://www.samsung.com/sec/apps/samsung-wallet/)
 * [NHN KCP mobile payment](http://www.kcp.co.kr)


![Promotion tile](./publish/img/small_promotion_tile.png)
