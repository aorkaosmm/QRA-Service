package com.calendarpg.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Bitmap;
import android.widget.RemoteViews;

import org.json.JSONObject;

/**
 * 홈 화면 위젯: 용사. 하나뿐인 필드에서 실제로 움직인 장면(용사 주변)을 넘겨 보여 주고,
 * 체력과 지금 하는 일(사냥 · 여관 · 던전 이동 · 보스전)도 필드와 똑같이 보여 준다.
 */
public class HeroWidgetProvider extends AppWidgetProvider {
    static final int[] FRAME_IDS = {
        R.id.wh_f0, R.id.wh_f1, R.id.wh_f2, R.id.wh_f3, R.id.wh_f4, R.id.wh_f5,
        R.id.wh_f6, R.id.wh_f7, R.id.wh_f8, R.id.wh_f9, R.id.wh_f10, R.id.wh_f11,
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetFrames.forgetWidgets();
        for (int id : ids) manager.updateAppWidget(id, build(context, id));
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        WidgetFrames.forgetWidgets();
    }

    static RemoteViews build(Context c, int widgetId) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_hero);
        v.setOnClickPendingIntent(R.id.wh_root, WidgetUpdater.openApp(c, 4000 + widgetId));
        Field field = Field.get(c);
        Bitmap[] frames = WidgetFrames.frames(c);
        for (int i = 0; i < FRAME_IDS.length; i++) v.setImageViewBitmap(FRAME_IDS[i], frames[i]);
        // 새 장면은 첫 장부터 (시간 순서대로 이어지도록)
        v.setDisplayedChild(R.id.wh_flipper, 0);
        JSONObject status = field.status();
        int maxHp = Math.max(1, status.optInt("maxHp", 1));
        v.setProgressBar(R.id.wh_hp, maxHp, Math.min(maxHp, status.optInt("hp", maxHp)), false);
        JSONObject snap = Store.snapshot(c);
        JSONObject hero = snap == null ? null : snap.optJSONObject("hero");
        if (hero == null) {
            v.setTextViewText(R.id.wh_name, Lang.t("용사 Lv.1"));
            v.setProgressBar(R.id.wh_xp, 1, 0, false);
            v.setTextViewText(R.id.wh_gold, Lang.t("앱을 열어 모험을 시작하세요"));
            return v;
        }
        v.setTextViewText(R.id.wh_name, hero.optString("name", Lang.t("용사")) + "  Lv." + hero.optInt("level", 1));
        v.setProgressBar(R.id.wh_xp, Math.max(1, hero.optInt("xpNext", 1)), hero.optInt("xp"), false);
        // 오늘 광고 보상이 남았으면 함께 보여 준다 (스냅샷이 오늘 것일 때만)
        String today = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date());
        int ads = today.equals(snap.optString("today")) ? hero.optInt("ads", 0) : 0;
        v.setTextViewText(R.id.wh_gold, field.describe() + (ads < 7 ? Lang.t("  ·  광고 ") + ads + "/7" : ""));
        return v;
    }
}
