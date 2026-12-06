package com.samsung.android.sbrowser.ext;

import android.app.Service;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Message;
import android.os.Messenger;
import android.os.RemoteException;
import android.util.Log;

import com.parkjeongseop.authautofill.samsung.SamsungInternet;
import com.parkjeongseop.authautofill.samsung.SettingsStore;

import java.util.ArrayList;

/**
 * 확장이 삼성 인터넷의 clientService API로 앱의 설정 저장소를 읽고 쓰는 통로.
 * 확장 쪽 진입점은 samsung/extension/background.js.
 *
 * 삼성 인터넷은 요청마다 MSG_REGISTER(답장 받을 Messenger)와 요청 메시지를 차례로 보낸다.
 * 메시지 번호와 Bundle 키는 삼성 인터넷(31.0)의 SixClientService에서 확인한 것이다. 공개 문서는 없다.
 */
public class ExClientService extends Service {

    private static final String TAG = "ExClientService";

    private static final int MSG_REGISTER = 1600;
    private static final int MSG_UNREGISTER = 1601;
    private static final int MSG_ADD_INTERFACE = 1602;    // clientService.addJsInterface
    private static final int MSG_RUN = 1603;              // clientService.runJsInterface
    private static final int MSG_REMOVE_INTERFACE = 1604; // clientService.removeJsInterface
    private static final int MSG_CLEAR_INTERFACE = 1605;  // clientService.clearJsInterface

    private static final String KEY_ID = "id";
    private static final String KEY_CALLBACK = "nativeCallback";
    private static final String KEY_METHOD = "methoadName"; // 삼성 인터넷 쪽 철자 그대로
    private static final String KEY_PARAMETERS = "paramList";
    private static final String KEY_RESULT = "returnList";

    private Messenger client;

    private final Messenger messenger = new Messenger(new Handler(Looper.getMainLooper()) {
        @Override
        public void handleMessage(Message message) {
            // 프로필에는 개인정보가 있다. 삼성 서명이 된 삼성 인터넷이 보낸 요청만 받는다.
            if (!SamsungInternet.isCaller(ExClientService.this, message.sendingUid)) {
                Log.w(TAG, "rejected uid " + message.sendingUid);
                return;
            }
            switch (message.what) {
                case MSG_REGISTER:
                    client = message.replyTo;
                    break;
                case MSG_UNREGISTER:
                    client = null;
                    break;
                case MSG_ADD_INTERFACE:
                case MSG_REMOVE_INTERFACE:
                case MSG_CLEAR_INTERFACE:
                    reply(message, null);
                    break;
                case MSG_RUN:
                    reply(message, run((Bundle) message.obj));
                    break;
                default:
                    break;
            }
        }
    });

    /**
     * 확장의 요청을 처리한다.
     * - get: 현재 설정 전체
     * - set(items JSON): 넘어온 키만 덮어쓴 뒤의 설정 전체
     * 답은 ["ok", 설정 JSON] 또는 ["error", 이유].
     */
    private ArrayList<String> run(Bundle request) {
        ArrayList<String> result = new ArrayList<>();
        try {
            String method = request.getString(KEY_METHOD);
            ArrayList<String> parameters = request.getStringArrayList(KEY_PARAMETERS);
            String settings;
            if ("get".equals(method)) {
                settings = SettingsStore.load(this);
            } else if ("set".equals(method) && parameters != null && parameters.size() == 1) {
                settings = SettingsStore.merge(this, parameters.get(0));
            } else {
                throw new IllegalArgumentException("unknown request: " + method);
            }
            result.add("ok");
            result.add(settings);
        } catch (Exception e) {
            Log.e(TAG, "run", e);
            result.clear();
            result.add("error");
            result.add(String.valueOf(e.getMessage()));
        }
        return result;
    }

    private void reply(Message message, ArrayList<String> result) {
        if (client == null || !(message.obj instanceof Bundle)) {
            return;
        }
        Bundle request = (Bundle) message.obj;
        Bundle response = new Bundle();
        response.putString(KEY_ID, request.getString(KEY_ID));
        response.putSerializable(KEY_CALLBACK, request.getSerializable(KEY_CALLBACK));
        if (result != null) {
            response.putStringArrayList(KEY_RESULT, result);
        }
        try {
            client.send(Message.obtain(null, message.what, 0, 0, response));
        } catch (RemoteException e) {
            Log.e(TAG, "reply", e);
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return messenger.getBinder();
    }
}
