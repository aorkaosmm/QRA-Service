package com.calendarrpg.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;

/** 홈 화면 위젯 다시 그리기 */
final class WidgetUpdater {
    private WidgetUpdater() {}

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, QuestWidgetProvider.class))) {
            m.updateAppWidget(id, QuestWidgetProvider.build(c, id));
        }
        for (int id : m.getAppWidgetIds(new ComponentName(c, CalendarWidgetProvider.class))) {
            try {
                m.updateAppWidget(id, CalendarWidgetProvider.build(c, m, id));
            } catch (RuntimeException ignored) {
                // 그림이 너무 크거나 홈 화면 앱이 바쁘면 다음 갱신 때
            }
        }
        updateHeroes(c);
    }

    /** 용사 위젯만 (필드 장면이 바뀔 때) */
    static void updateHeroes(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, HeroWidgetProvider.class))) {
            try {
                m.updateAppWidget(id, HeroWidgetProvider.build(c, id));
            } catch (RuntimeException ignored) {
                // 홈 화면 앱이 바쁘면 다음 장면 때 다시
            }
        }
    }

    /** 앱 열기 */
    static PendingIntent openApp(Context c, int requestCode) {
        Intent i = new Intent(c, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, requestCode, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
