package com.calendarrpg.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.os.Bundle;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.widget.RemoteViews;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Locale;

/**
 * 홈 화면 위젯: 이번 달 달력 (화면 가득까지 늘릴 수 있음).
 * 앱이 앱 안의 달력을 꾸미기(테마 · 글꼴 · 글색 · 싸인펜)까지 그대로 그림으로 떠서 넘기면 그 그림을 보여 준다.
 * 그림이 없거나 날짜가 지났으면(앱을 아직 안 열었을 때) 네이티브로 비슷하게 그린다.
 */
public class CalendarWidgetProvider extends AppWidgetProvider {
    static final String SHOT_FILE = "calendar_widget.png";
    static final String PREF_SHOT_DAY = "cal_shot_day";
    static final String PREF_SHOT_DSH = "cal_shot_dsh";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, build(context, manager, id));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, build(context, manager, id));
    }

    /** 위젯 크기 (dp) {가로, 세로} — 세로 화면은 최소 가로 × 최대 세로 */
    static int[] sizeDp(Context c, AppWidgetManager m, int widgetId) {
        Bundle o = m.getAppWidgetOptions(widgetId);
        boolean land = c.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        int wDp = o == null ? 0 : o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH : AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int hDp = o == null ? 0 : o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        return new int[] {wDp <= 0 ? 320 : wDp, hDp <= 0 ? 320 : hDp};
    }

    /** 놓인 달력 위젯 중 가장 큰 크기 (없으면 count 0) */
    static int[] largest(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, CalendarWidgetProvider.class));
        int w = 0;
        int h = 0;
        for (int id : ids) {
            int[] s = sizeDp(c, m, id);
            if ((long) s[0] * s[1] > (long) w * h) {
                w = s[0];
                h = s[1];
            }
        }
        return new int[] {ids.length, w, h};
    }

    /** 앱이 뜬 달력 그림 저장 */
    static void saveShot(Context c, String base64, String day, int dayStartHour) throws IOException {
        byte[] png = Base64.decode(base64, Base64.DEFAULT);
        File tmp = new File(c.getFilesDir(), SHOT_FILE + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(png);
        }
        File dst = new File(c.getFilesDir(), SHOT_FILE);
        if (!tmp.renameTo(dst)) throw new IOException("rename");
        Store.prefs(c).edit().putString(PREF_SHOT_DAY, day).putInt(PREF_SHOT_DSH, dayStartHour).apply();
    }

    /** 오늘(하루 시작 시각 반영) 날짜 키 */
    static String todayKey(int dayStartHour, long now) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new java.util.Date(now - dayStartHour * 3600_000L));
    }

    /** 오늘 그림이면 위젯 크기에 맞춰(비율 유지, 가운데) 돌려준다 */
    static Bitmap shotFor(Context c, int w, int h, long now) {
        SharedPreferences p = Store.prefs(c);
        String day = p.getString(PREF_SHOT_DAY, null);
        File f = new File(c.getFilesDir(), SHOT_FILE);
        if (day == null || !f.exists() || !day.equals(todayKey(p.getInt(PREF_SHOT_DSH, 0), now))) return null;
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(f.getPath(), bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
        BitmapFactory.Options opt = new BitmapFactory.Options();
        int sample = 1;
        while (bounds.outWidth / (sample * 2) >= w && bounds.outHeight / (sample * 2) >= h) sample *= 2;
        opt.inSampleSize = sample;
        Bitmap src = BitmapFactory.decodeFile(f.getPath(), opt);
        if (src == null) return null;
        float k = Math.min(w / (float) src.getWidth(), h / (float) src.getHeight());
        int dw = Math.max(1, Math.round(src.getWidth() * k));
        int dh = Math.max(1, Math.round(src.getHeight() * k));
        Bitmap out = Bitmap.createBitmap(dw, dh, Bitmap.Config.ARGB_8888);
        new Canvas(out).drawBitmap(src, null, new Rect(0, 0, dw, dh), new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG));
        src.recycle();
        return out;
    }

    static RemoteViews build(Context c, AppWidgetManager m, int widgetId) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_calendar);
        v.setOnClickPendingIntent(R.id.wc_root, WidgetUpdater.openApp(c, 5000 + widgetId));
        DisplayMetrics dm = c.getResources().getDisplayMetrics();
        int[] s = sizeDp(c, m, widgetId);
        float scale = dm.density;
        // 위젯 그림 메모리 한도 안에서 (화면 크기 정도까지)
        float px = s[0] * scale * s[1] * scale;
        float limit = dm.widthPixels * (float) dm.heightPixels * 0.9f;
        if (px > limit) scale *= (float) Math.sqrt(limit / px);
        int w = Math.round(s[0] * scale);
        int h = Math.round(s[1] * scale);
        Bitmap shot = shotFor(c, w, h, System.currentTimeMillis());
        v.setImageViewBitmap(R.id.wc_img, shot != null ? shot : CalendarRenderer.render(Store.snapshot(c), w, h, scale));
        return v;
    }
}
