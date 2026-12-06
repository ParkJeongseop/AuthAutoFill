package com.parkjeongseop.authautofill.samsung;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;

import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/** 삼성 인터넷 앱과 관련된 것: 호출한 쪽이 진짜 삼성 인터넷인지 확인하고, 추가 기능 화면을 연다. */
public final class SamsungInternet {

    private static final Set<String> PACKAGES = new HashSet<>(Arrays.asList(
            "com.sec.android.app.sbrowser",
            "com.sec.android.app.sbrowser.beta"));

    /** 삼성 인터넷 서명 인증서의 SHA-256 (삼성 확장 템플릿에 들어 있던 인증서 두 개) */
    private static final Set<String> CERTIFICATES = new HashSet<>(Arrays.asList(
            "34df0e7a9f1cf1892e45c056b4973cd81ccf148a4050d11aea4ac5a65f900a42",
            "b9a42dd5fc4e054889ae4127a6274cec64e75c41733d42f5991e7019f9ea5caf"));

    private SamsungInternet() {
    }

    /** uid가 삼성 서명이 된 삼성 인터넷 앱인지 확인한다. 프로필(개인정보)을 다른 앱에 내주지 않기 위해서다. */
    public static boolean isCaller(Context context, int uid) {
        String[] packages = context.getPackageManager().getPackagesForUid(uid);
        if (packages == null) {
            return false;
        }
        for (String name : packages) {
            if (isTrusted(context, name)) {
                return true;
            }
        }
        return false;
    }

    public static boolean isTrusted(Context context, String packageName) {
        if (packageName == null || !PACKAGES.contains(packageName)) {
            return false;
        }
        try {
            @SuppressWarnings("deprecation")
            PackageInfo info = context.getPackageManager().getPackageInfo(packageName, PackageManager.GET_SIGNATURES);
            @SuppressWarnings("deprecation")
            Signature[] signatures = info.signatures;
            if (signatures == null || signatures.length == 0) {
                return false;
            }
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            for (Signature signature : signatures) {
                StringBuilder hex = new StringBuilder();
                for (byte b : digest.digest(signature.toByteArray())) {
                    hex.append(String.format("%02x", b));
                }
                if (!CERTIFICATES.contains(hex.toString())) {
                    return false;
                }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 삼성 인터넷의 '추가 기능' 화면을 연다. 패키지 이름을 붙여 보내면 삼성 인터넷이 이 앱의 확장을 설치한다.
     * 삼성 인터넷이 없으면 false.
     */
    public static boolean openAddons(Context context) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("samsunginternet://add_ons/?" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
