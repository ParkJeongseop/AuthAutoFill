package com.samsung.android.sbrowser.ext;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.util.Log;

import com.parkjeongseop.authautofill.samsung.SamsungInternet;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** 삼성 인터넷이 확장 파일을 가져가는 통로. assets의 .crx를 앱 저장소로 복사해 읽기 전용으로 내준다. */
public class ExContentProvider extends ContentProvider {

    private static final String TAG = "ExContentProvider";

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        Context context = getContext();
        if (context == null || !SamsungInternet.isTrusted(context, getCallingPackage())) {
            return null;
        }

        String name = null;
        try {
            String[] assets = context.getAssets().list("");
            for (String asset : assets == null ? new String[0] : assets) {
                if (!asset.endsWith(".crx")) {
                    continue;
                }
                try (InputStream in = context.getAssets().open(asset);
                     OutputStream out = new FileOutputStream(new File(context.getFilesDir(), asset))) {
                    byte[] buffer = new byte[8192];
                    int count;
                    while ((count = in.read(buffer)) != -1) {
                        out.write(buffer, 0, count);
                    }
                }
                name = asset;
            }
        } catch (IOException e) {
            Log.e(TAG, "copy crx", e);
        }
        if (name == null) {
            throw new FileNotFoundException();
        }
        return ParcelFileDescriptor.open(new File(context.getFilesDir(), name), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        return null;
    }

    @Override
    public String getType(Uri uri) {
        return null;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
