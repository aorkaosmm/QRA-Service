package com.calendarrpg.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.widget.RemoteViews;

/** 홈 화면 위젯: 이번 달 달력 (화면 가득까지 늘릴 수 있음, 크기에 맞춰 다시 그린다) */
public class CalendarWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, build(context, manager, id));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, build(context, manager, id));
    }

    static RemoteViews build(Context c, AppWidgetManager m, int widgetId) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_calendar);
        v.setOnClickPendingIntent(R.id.wc_root, WidgetUpdater.openApp(c, 5000 + widgetId));
        DisplayMetrics dm = c.getResources().getDisplayMetrics();
        Bundle o = m.getAppWidgetOptions(widgetId);
        boolean land = c.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        int wDp = o == null ? 0 : o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH : AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int hDp = o == null ? 0 : o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        if (wDp <= 0) wDp = 320;
        if (hDp <= 0) hDp = 320;
        float scale = dm.density;
        // 위젯 그림 메모리 한도 안에서 (화면 크기 정도까지)
        float px = wDp * scale * hDp * scale;
        float limit = dm.widthPixels * (float) dm.heightPixels * 0.9f;
        if (px > limit) scale *= (float) Math.sqrt(limit / px);
        v.setImageViewBitmap(R.id.wc_img, CalendarRenderer.render(Store.snapshot(c), Math.round(wDp * scale), Math.round(hDp * scale), scale));
        return v;
    }
}
