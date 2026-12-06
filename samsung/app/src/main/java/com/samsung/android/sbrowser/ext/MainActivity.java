package com.samsung.android.sbrowser.ext;

import android.app.Activity;
import android.os.Bundle;

import com.parkjeongseop.authautofill.samsung.SamsungInternet;

/** Galaxy Store의 '열기'(launchAPK)와 삼성 인터넷이 부르는 진입점. 삼성 인터넷의 추가 기능 화면으로 넘기고 끝난다. */
public class MainActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        finish();
        SamsungInternet.openAddons(this);
    }
}
