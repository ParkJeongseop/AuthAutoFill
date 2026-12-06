package com.parkjeongseop.authautofill.samsung;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Iterator;

/**
 * 앱과 삼성 인터넷 확장이 함께 쓰는 설정·프로필 저장소.
 * 확장의 storage.sync와 같은 모양의 객체 하나를 JSON 문자열로 보관한다.
 * JS 쪽 진입점은 common.js의 settingsStore.
 */
public final class SettingsStore {

    private static final String PREFERENCES = "settings";
    private static final String KEY = "settings";

    private SettingsStore() {
    }

    private static SharedPreferences preferences(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
    }

    /** 현재 설정 전체 (JSON 객체 문자열) */
    public static synchronized String load(Context context) {
        return preferences(context).getString(KEY, "{}");
    }

    /** 넘어온 키만 덮어쓰고(storage.sync.set과 같은 동작) 바뀐 뒤의 설정 전체를 돌려준다. */
    public static synchronized String merge(Context context, String itemsJson) throws JSONException {
        JSONObject settings = new JSONObject(load(context));
        JSONObject items = new JSONObject(itemsJson);
        for (Iterator<String> keys = items.keys(); keys.hasNext(); ) {
            String key = keys.next();
            settings.put(key, items.get(key));
        }
        String result = settings.toString();
        preferences(context).edit().putString(KEY, result).apply();
        return result;
    }
}
