package com.calendarrpg.app;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import java.util.Locale;

/** 일정 링크 열기: http · https 웹 주소만 브라우저 앱으로 연다 (javascript: · file: · intent: 등은 열지 않는다) */
final class WebLinks {
    private WebLinks() {}

    /** 웹 주소면 브라우저로 여는 Intent, 아니면 null */
    static Intent viewIntent(String url) {
        if (url == null) return null;
        String u = url.trim();
        if (u.isEmpty() || u.length() > 2000) return null;
        Uri uri = Uri.parse(u);
        String scheme = uri.getScheme();
        if (scheme == null) return null;
        scheme = scheme.toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) return null;
        String host = uri.getHost();
        if (host == null || host.isEmpty()) return null;
        Intent i = new Intent(Intent.ACTION_VIEW, uri);
        i.addCategory(Intent.CATEGORY_BROWSABLE);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return i;
    }

    /** 열었으면 true (웹 주소가 아니거나 열 앱이 없으면 false) */
    static boolean open(Context ctx, String url) {
        Intent i = viewIntent(url);
        if (i == null) return false;
        try {
            ctx.startActivity(i);
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            return false;
        }
    }
}
